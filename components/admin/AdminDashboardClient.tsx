'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  Bell,
  BellRing,
  Bot,
  CheckCircle2,
  ClipboardList,
  Coffee,
  CupSoda,
  ExternalLink,
  ImageIcon,
  Loader2,
  LogOut,
  MapPin,
  MessageSquareQuote,
  Navigation,
  Radio,
  Settings,
  Store,
  Ticket,
  TicketPercent,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  onDisconnect,
  ref as rtdbRef,
  remove as rtdbRemove,
  set as rtdbSet,
} from 'firebase/database';
import { db, rtdb } from '@/lib/firebase/client';
import { adminFetch } from '@/lib/adminFetch';
import {
  buildGoogleMapsNavigationLink,
  COURIER_THROTTLE_MS,
  shouldEmitLocationUpdate,
} from '@/lib/tracking';
import { shouldAcceptCourierGpsPoint } from '@/lib/gps-filter';
import type { Coordinates } from '@/lib/shipping';
import { useAuth } from '@/context/AuthContext';
import { useUI } from '@/context/UIContext';
import { AdminGuard } from '@/components/AdminGuard';
import { AdminOrdersTab } from '@/components/admin/AdminOrdersTab';
import { AdminMenuTab } from '@/components/admin/AdminMenuTab';
import { AdminVouchersTab } from '@/components/admin/AdminVouchersTab';
import { AdminBannersTab } from '@/components/admin/AdminBannersTab';
import { AdminReviewsTab } from '@/components/admin/AdminReviewsTab';
import { AdminProfitTab } from '@/components/admin/AdminProfitTab';
import { WaBotCard } from '@/components/admin/WaBotCard';
import { AdminManualOrderModal } from '@/components/admin/AdminManualOrderModal';
import {
  AdminSettingsTab,
  type AdminStoreSettingsUpdate,
} from '@/components/admin/AdminSettingsTab';
import type { ProductFormValues } from '@/components/admin/AdminProductModal';
import { DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import { DEFAULT_PRODUCT_STOCK } from '@/lib/order-hardening';
import {
  buildDefaultHppMap,
  stripProductHpp,
} from '@/lib/product-variants';
import {
  computeTodaySummary,
  isIncomingOrderStatus,
  isUnpaidQrisOrder,
  mapRawOrderToAdminRecord,
  type AdminOrderRecord,
} from '@/lib/admin-utils';
import {
  createInitialOrderAlertState,
  detectNewAlertOrders,
  type OrderAlertTrackerState,
} from '@/lib/admin-alerts';
import {
  isOrderAudioUnlocked,
  loadAdminSoundEnabled,
  playNewOrderBeep,
  playUrgentOrderAlarm,
  saveAdminSoundEnabled,
  unlockOrderAudio,
} from '@/lib/audio';
import {
  getBrowserNotificationPermission,
  getSavedAdminFcmToken,
  registerAdminFcmPush,
  sendAdminTestPush,
  subscribeForegroundAdminPush,
} from '@/lib/fcm-client';
import type {
  AdminProduct,
  AdminProductVariant,
  OrderStatus,
  ProductVariantId,
  StoreMode,
  StoreSettings,
} from '@/types';
import { isStoreOpenFromMode, resolveStoreMode } from '@/lib/store-mode';

type AdminTab =
  | 'orders'
  | 'menu'
  | 'vouchers'
  | 'banners'
  | 'profit'
  | 'reviews'
  | 'wa_bot'
  | 'settings';

const TAB_META: Record<AdminTab, { title: string; subtitle: string }> = {
  orders: {
    title: 'Pesanan Masuk',
    subtitle: 'Monitor antrean pesanan realtime, verifikasi pin GPS, pick-up gerbang, & COD.',
  },
  menu: {
    title: 'Manajemen Menu',
    subtitle: 'Kelola 3 varian ukuran, modal HPP rahasia, stok, & galeri foto.',
  },
  vouchers: {
    title: 'Promo & Voucher',
    subtitle: 'Atur kode voucher diskon, subsidi ongkir, & kuota anti-boncos.',
  },
  banners: {
    title: 'Promo & Banner',
    subtitle: 'Kelola slide promo carousel di beranda dan katalog menu.',
  },
  profit: {
    title: 'Dashboard Profit Bersih',
    subtitle: 'Pantau total omzet, modal HPP + subsidi promo, dan estimasi laba bersih.',
  },
  reviews: {
    title: 'Ulasan Pembeli',
    subtitle: 'Pantau rating pelanggan terverifikasi & moderasi komentar.',
  },
  wa_bot: {
    title: 'Bot WA (Pairing Code)',
    subtitle: 'Kelola koneksi nomor mesin Bot WA, 8 digit Pairing Code, status RAM, & reset sesi.',
  },
  settings: {
    title: 'Pengaturan Toko',
    subtitle: 'Saklar buka/tutup kedai, Nomor Admin penerima notif, pick-up gerbang, & ongkir.',
  },
};

function AdminDashboardContent() {
  const { user, isAdmin, signOut } = useAuth();
  const { showToast } = useUI();

  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const soundEnabled = useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined') return () => {};
      const handler = () => onStoreChange();
      window.addEventListener('storage', handler);
      window.addEventListener('chescoffe:admin-sound-changed', handler);
      return () => {
        window.removeEventListener('storage', handler);
        window.removeEventListener('chescoffe:admin-sound-changed', handler);
      };
    },
    () => loadAdminSoundEnabled(),
    () => true
  );

  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersRefreshing, setOrdersRefreshing] = useState(false);

  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);

  const [settings, setSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );

  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [blacklistingOrderId, setBlacklistingOrderId] = useState<string | null>(
    null
  );
  const [manualOrderOpen, setManualOrderOpen] = useState(false);
  const [togglingProductId, setTogglingProductId] = useState<string | null>(
    null
  );
  const [togglingFeaturedId, setTogglingFeaturedId] = useState<string | null>(
    null
  );
  const [newOrderToast, setNewOrderToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [pushStatus, setPushStatus] = useState<
    'idle' | 'loading' | 'active' | 'unsupported'
  >('idle');
  const [testingPush, setTestingPush] = useState(false);

  const alertTrackerRef = useRef<OrderAlertTrackerState>(
    createInitialOrderAlertState()
  );
  const soundEnabledRef = useRef(soundEnabled);
  const hppByProductRef = useRef<Map<string, Record<ProductVariantId, number>>>(
    new Map()
  );

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Detect browser Web Audio unlock state & existing FCM push registration on mount
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setAudioUnlocked(isOrderAudioUnlocked());
      const perm = getBrowserNotificationPermission();
      if (perm === 'unsupported') {
        setPushStatus('unsupported');
      } else if (perm === 'granted' && getSavedAdminFcmToken()) {
        setPushStatus('active');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Process incoming orders from BOTH onSnapshot AND API polling identically
  const processIncomingOrders = useCallback(
    (nextOrders: AdminOrderRecord[]) => {
      // Strictly isolate unpaid QRIS orders (BELUM_BAYAR / UNPAID) out of Admin dashboard, alerts, and summary
      const confirmedOrders = nextOrders.filter((o) => !isUnpaidQrisOrder(o));
      const evaluation = detectNewAlertOrders(
        alertTrackerRef.current,
        confirmedOrders
      );
      alertTrackerRef.current = evaluation.nextState;

      if (evaluation.newlyUrgent.length > 0) {
        if (soundEnabledRef.current) {
          playUrgentOrderAlarm();
        }
        const urgent = evaluation.newlyUrgent[0];
        const msg = `URGENT: ${urgent.order_code} (${urgent.customer_name}) perlu pengecekan stok/refund!`;
        setNewOrderToast(msg);
        showToast(msg, 'error');
      } else if (evaluation.newlyIncoming.length > 0) {
        if (soundEnabledRef.current) {
          playNewOrderBeep();
        }
        const newest = evaluation.newlyIncoming[0];
        const msg = `Orderan baru masuk: ${newest.order_code} (${newest.customer_name})`;
        setNewOrderToast(msg);
        showToast(msg, 'success');
      }

      setOrders(confirmedOrders);
      setOrdersLoading(false);
    },
    [showToast]
  );

  // Protected Admin SDK fetch for orders (100% immune to client Firestore Rules)
  const fetchOrdersFromApi = useCallback(
    async (showSpinner = false) => {
      if (!user || !isAdmin) return;
      if (showSpinner) setOrdersRefreshing(true);
      try {
        const data = await adminFetch<{ orders?: AdminOrderRecord[] }>(
          '/api/admin/orders?limit=50',
          { method: 'GET' }
        );
        if (Array.isArray(data.orders)) {
          processIncomingOrders(data.orders);
        } else {
          setOrdersLoading(false);
        }
      } catch (err) {
        console.warn('Admin API orders fetch warning:', err);
        setOrdersLoading(false);
      } finally {
        if (showSpinner) setOrdersRefreshing(false);
      }
    },
    [user, isAdmin, processIncomingOrders]
  );

  // Protected Admin SDK fetch for products + secret HPP map (always updates state)
  const fetchAdminProducts = useCallback(async () => {
    if (!user || !isAdmin) return;
    try {
      const data = await adminFetch<{ products?: AdminProduct[] }>(
        '/api/admin/products',
        { method: 'GET' }
      );
      if (!Array.isArray(data.products)) {
        setProductsLoading(false);
        return;
      }

      const nextMap = new Map<string, Record<ProductVariantId, number>>();
      for (const prod of data.products) {
        const hppRecord = buildDefaultHppMap(prod.variants ?? []);
        for (const v of prod.variants ?? []) {
          if (typeof v.hpp === 'number') {
            hppRecord[v.id] = v.hpp;
          }
        }
        nextMap.set(prod.id, hppRecord);
      }
      hppByProductRef.current = nextMap;
      setProducts(data.products);
      setProductsLoading(false);
    } catch (err) {
      console.warn('Admin API products fetch warning:', err);
      setProductsLoading(false);
    }
  }, [user, isAdmin]);

  const callAdminApi = useCallback(
    async <T = Record<string, unknown>>(
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      body?: Record<string, unknown>
    ): Promise<T> => {
      return adminFetch<T>(url, { method, body });
    },
    []
  );

  // 1. Hybrid Real-Time Orders Sync:
  //    a) Immediate Admin SDK fetch via /api/admin/orders (guaranteed non-empty)
  //    b) Live Firestore onSnapshot(orders, created_at desc, limit 50) ONLY when verified admin
  //    c) Automatic 10-second polling fallback via /api/admin/orders if onSnapshot errors or db unavailable
  useEffect(() => {
    if (!user || !isAdmin) return;

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const startPollingFallback = () => {
      if (pollTimer || cancelled) return;
      pollTimer = setInterval(() => {
        if (!cancelled) {
          void fetchOrdersFromApi(false);
        }
      }, 10000);
    };

    // Initial load via protected Admin SDK API
    void Promise.resolve().then(() => {
      if (!cancelled) {
        return fetchOrdersFromApi(false);
      }
    });

    if (!db) {
      startPollingFallback();
      return () => {
        cancelled = true;
        if (pollTimer) clearInterval(pollTimer);
      };
    }

    const ordersQuery = query(
      collection(db, 'orders'),
      orderBy('created_at', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        if (cancelled) return;
        const nextOrders = snapshot.docs
          .map((d) =>
            mapRawOrderToAdminRecord(d.id, d.data() as Record<string, unknown>)
          )
          .filter((o) => !isUnpaidQrisOrder(o));
        // Guard against empty snapshot if orders exist only with alternate timestamp field
        if (nextOrders.length > 0 || alertTrackerRef.current.initialized) {
          processIncomingOrders(nextOrders);
        } else {
          setOrdersLoading(false);
        }
      },
      (err) => {
        console.warn(
          'Admin orders onSnapshot fallback to 10s API polling:',
          err.message
        );
        if (!cancelled) {
          void fetchOrdersFromApi(false);
          startPollingFallback();
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [user, isAdmin, fetchOrdersFromApi, processIncomingOrders]);

  // 2. Hybrid Products Sync: Admin SDK API initial fetch + live Firestore listener
  useEffect(() => {
    if (!user || !isAdmin) return;

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        return fetchAdminProducts();
      }
    });

    if (!db) {
      return () => {
        cancelled = true;
      };
    }

    const productsQuery = query(
      collection(db, 'products'),
      orderBy('sort_order', 'asc')
    );

    const unsubscribe = onSnapshot(
      productsQuery,
      (snapshot) => {
        if (cancelled) return;
        const list: AdminProduct[] = snapshot.docs.map((d) => {
          const data = d.data();
          const stock =
            typeof data.stock === 'number' && Number.isFinite(data.stock)
              ? Math.max(0, Math.round(data.stock))
              : DEFAULT_PRODUCT_STOCK;
          const clean = stripProductHpp({
            id: d.id,
            name: String(data.name ?? ''),
            slug: String(data.slug ?? d.id),
            description: String(data.description ?? ''),
            category: (data.category as AdminProduct['category']) ?? 'Coffee',
            base_price: Number(data.base_price ?? 0),
            image_url: String(
              data.image_url ?? '/images/coffee-aren-latte.jpg'
            ),
            images: Array.isArray(data.images) ? data.images : undefined,
            variants: Array.isArray(data.variants) ? data.variants : undefined,
            is_available: Boolean(data.is_available),
            stock,
            is_featured: Boolean(data.is_featured),
            sort_order: Number(data.sort_order ?? 10),
            allowed_temperatures: Array.isArray(data.allowed_temperatures)
              ? data.allowed_temperatures
              : ['Ice', 'Hot'],
            allowed_sugar_levels: Array.isArray(data.allowed_sugar_levels)
              ? data.allowed_sugar_levels
              : ['Normal', 'Less Sugar', 'No Sugar'],
            addons: Array.isArray(data.addons) ? data.addons : DEFAULT_ADDONS,
          });
          const secretHpp = hppByProductRef.current.get(d.id);
          const fallbackHpp = buildDefaultHppMap(clean.variants ?? []);
          const variants: AdminProductVariant[] = (clean.variants ?? []).map(
            (v) => ({
              ...v,
              hpp:
                secretHpp && typeof secretHpp[v.id] === 'number'
                  ? secretHpp[v.id]
                  : fallbackHpp[v.id],
            })
          );
          return {
            ...clean,
            variants,
          };
        });
        setProducts(list);
        setProductsLoading(false);
      },
      (err) => {
        console.warn('Admin products onSnapshot fallback to API:', err.message);
        if (!cancelled) {
          void fetchAdminProducts();
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [user, isAdmin, fetchAdminProducts]);

  // 2b. Foreground FCM message listener (chime + Dynamic Island toast while /admin is open)
  useEffect(() => {
    if (!user || !isAdmin) return;
    let unsubscribeFcm: (() => void) | null = null;
    let cancelled = false;

    void subscribeForegroundAdminPush((payload) => {
      const title =
        payload.notification?.title ||
        payload.data?.title ||
        'Orderan Baru Chescoffe!';
      const body =
        payload.notification?.body ||
        payload.data?.body ||
        'Ada pesanan baru masuk.';
      if (soundEnabledRef.current) {
        playNewOrderBeep();
      }
      setNewOrderToast(`${title} ${body}`);
      showToast(`${title} ${body}`, 'success');
      void fetchOrdersFromApi(false);
    }).then((unsub) => {
      if (cancelled) {
        unsub();
      } else {
        unsubscribeFcm = unsub;
      }
    });

    return () => {
      cancelled = true;
      if (unsubscribeFcm) unsubscribeFcm();
    };
  }, [user, isAdmin, showToast, fetchOrdersFromApi]);

  // 3. Real-time sync for store_settings/main, canonical settings/store, & uncached /api/store-status
  useEffect(() => {
    let cancelled = false;

    const refreshStoreStatusFromApi = async () => {
      try {
        const res = await fetch(`/api/store-status?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          storeMode?: unknown;
          isOpen?: boolean;
        };
        const nextMode = resolveStoreMode({
          storeMode: json.storeMode,
          isOpen: json.isOpen,
        });
        if (!cancelled) {
          setSettings((prev) => ({
            ...prev,
            store_mode: nextMode,
            is_open: isStoreOpenFromMode(nextMode),
          }));
        }
      } catch {
        // Non-blocking fallback
      }
    };

    void refreshStoreStatusFromApi();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshStoreStatusFromApi();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    if (!db) {
      return () => {
        cancelled = true;
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }

    const unsubMain = onSnapshot(
      doc(db, 'store_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<StoreSettings>;
          setSettings((prev) => {
            const resolvedMode = resolveStoreMode({
              store_mode: data.store_mode ?? prev.store_mode,
              is_open:
                typeof data.is_open === 'boolean' ? data.is_open : undefined,
            });
            return {
              ...DEFAULT_STORE_SETTINGS,
              ...prev,
              ...data,
              store_mode: data.store_mode ?? prev.store_mode ?? resolvedMode,
              is_open:
                typeof data.is_open === 'boolean' ? data.is_open : prev.is_open,
              id: snap.id,
            };
          });
        }
      },
      (err) => {
        console.warn('Admin store_settings listener warning:', err.message);
      }
    );

    const unsubCanonical = onSnapshot(
      doc(db, 'settings', 'store'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            storeMode?: unknown;
            store_mode?: unknown;
            isOpen?: unknown;
            is_open?: unknown;
          };
          const nextMode = resolveStoreMode(data);
          setSettings((prev) => ({
            ...prev,
            store_mode: nextMode,
            is_open: isStoreOpenFromMode(nextMode),
          }));
        }
      },
      (err) => {
        console.warn('Admin settings/store listener warning:', err.message);
      }
    );

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubMain();
      unsubCanonical();
    };
  }, []);

  const todaySummary = useMemo(() => computeTodaySummary(orders), [orders]);
  const incomingWaitingCount = useMemo(
    () => orders.filter((o) => isIncomingOrderStatus(o.status)).length,
    [orders]
  );

  // Repeat gentle F&B bell chime every 15s while unread incoming orders wait and sound is ON
  useEffect(() => {
    if (!soundEnabled || incomingWaitingCount === 0) return;
    const timer = setInterval(() => {
      if (soundEnabledRef.current) {
        playNewOrderBeep();
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [soundEnabled, incomingWaitingCount]);

  // In-Admin Live GPS Broadcaster + Screen Wake Lock API state
  const [activeGpsOrderCode, setActiveGpsOrderCode] = useState<string | null>(
    null
  );
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [sendingSignalOrderCode, setSendingSignalOrderCode] = useState<string | null>(
    null
  );
  const gpsWatchIdRef = useRef<number | null>(null);
  const gpsLastEmitRef = useRef<number | null>(null);
  const gpsLastCoordsRef = useRef<Coordinates | null>(null);
  const activeGpsOrderRef = useRef<string | null>(null);
  const wakeLockSentinelRef = useRef<WakeLockSentinel | null>(null);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockSentinelRef.current;
    wakeLockSentinelRef.current = null;
    setWakeLockActive(false);
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore already-released Wake Lock sentinel
      }
    }
  }, []);

  const acquireWakeLock = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined') return false;
    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
    };
    if (!navWithWakeLock.wakeLock) {
      setWakeLockActive(false);
      return false;
    }
    try {
      const sentinel = await navWithWakeLock.wakeLock.request('screen');
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        if (wakeLockSentinelRef.current === sentinel) {
          wakeLockSentinelRef.current = null;
          setWakeLockActive(false);
        }
      });
      return true;
    } catch {
      setWakeLockActive(false);
      return false;
    }
  }, []);

  const stopLiveGpsBroadcast = useCallback(() => {
    const prevOrder = activeGpsOrderRef.current;
    activeGpsOrderRef.current = null;

    if (
      gpsWatchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    gpsLastEmitRef.current = null;
    gpsLastCoordsRef.current = null;
    setActiveGpsOrderCode(null);

    if (rtdb && prevOrder) {
      const trackingNodeRef = rtdbRef(rtdb, `courier_tracking/${prevOrder}`);
      const legacyLocationRef = rtdbRef(rtdb, `courier_locations/${prevOrder}`);
      void Promise.all([
        onDisconnect(trackingNodeRef).cancel().catch(() => {}),
        onDisconnect(legacyLocationRef).cancel().catch(() => {}),
        rtdbRemove(trackingNodeRef).catch(() => {}),
        rtdbRemove(legacyLocationRef).catch(() => {}),
      ]);
    }

    void releaseWakeLock();
  }, [releaseWakeLock]);

  const startLiveGpsBroadcast = useCallback(
    async (orderCode: string) => {
      stopLiveGpsBroadcast();

      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        showToast(
          'Browser tidak mendukung GPS. Gunakan halaman Mode Kurir.',
          'info'
        );
        return;
      }

      activeGpsOrderRef.current = orderCode;
      setActiveGpsOrderCode(orderCode);
      const locked = await acquireWakeLock();
      showToast(
        locked
          ? `GPS Live aktif untuk #${orderCode} · Layar terkunci menyala`
          : `GPS Live aktif untuk #${orderCode}`,
        'success'
      );

      if (rtdb) {
        const trackingNodeRef = rtdbRef(rtdb, `courier_tracking/${orderCode}`);
        const legacyLocationRef = rtdbRef(rtdb, `courier_locations/${orderCode}`);
        void Promise.all([
          onDisconnect(trackingNodeRef).remove().catch(() => {}),
          onDisconnect(legacyLocationRef).remove().catch(() => {}),
        ]);
      }

      const emitGpsSample = (pos: GeolocationPosition, isInitialFix: boolean) => {
        if (activeGpsOrderRef.current !== orderCode) return;
        const now = Date.now();
        const decision = shouldAcceptCourierGpsPoint(gpsLastCoordsRef.current, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
          accuracy: pos.coords.accuracy,
          updatedAt: now,
        });

        if (!decision.accepted) {
          return;
        }

        if (
          !isInitialFix &&
          !shouldEmitLocationUpdate(
            gpsLastEmitRef.current,
            now,
            COURIER_THROTTLE_MS
          )
        ) {
          return;
        }

        gpsLastEmitRef.current = now;
        gpsLastCoordsRef.current = {
          lat: decision.point.lat,
          lng: decision.point.lng,
        };

        if (rtdb) {
          const rtdbPayload = {
            lat: decision.point.lat,
            lng: decision.point.lng,
            heading: decision.point.heading,
            speed: decision.point.speed,
            accuracy: decision.point.accuracy,
            updatedAt: decision.point.updatedAt,
          };
          void Promise.all([
            rtdbSet(rtdbRef(rtdb, `courier_tracking/${orderCode}`), rtdbPayload),
            rtdbSet(rtdbRef(rtdb, `courier_locations/${orderCode}`), {
              ...rtdbPayload,
              order_id: orderCode,
              updated_at: decision.point.updatedAt,
            }),
          ]).catch(() => {
            // Silent RTDB write retry on next GPS tick
          });
        }
      };

      const geoOptions: PositionOptions = {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 10000,
      };

      // 1. Immediate device GPS fix (zero hardcoded outlet coordinates)
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          emitGpsSample(pos, true);
        },
        () => {
          // Non-blocking: watchPosition & Mode Kurir stay available
        },
        geoOptions
      );

      // 2. Continuous watchPosition with jitter & accuracy filtering
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          emitGpsSample(pos, false);
        },
        () => {
          // Non-blocking: admin can still navigate via Google Maps
        },
        geoOptions
      );

      gpsWatchIdRef.current = watchId;
    },
    [acquireWakeLock, showToast, stopLiveGpsBroadcast]
  );

  // Re-acquire Wake Lock automatically when returning from Google Maps to /admin tab
  useEffect(() => {
    if (!activeGpsOrderCode) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !wakeLockSentinelRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [activeGpsOrderCode, acquireWakeLock]);

  // Ensure GPS watch + Wake Lock are always cleaned up on unmount
  useEffect(() => {
    return () => {
      if (
        gpsWatchIdRef.current !== null &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
      const sentinel = wakeLockSentinelRef.current;
      wakeLockSentinelRef.current = null;
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, []);

  const activeGpsOrder = useMemo(
    () =>
      activeGpsOrderCode
        ? orders.find((o) => o.order_code === activeGpsOrderCode) ?? null
        : null,
    [activeGpsOrderCode, orders]
  );
  const activeGpsMapsUrl = activeGpsOrder
    ? buildGoogleMapsNavigationLink(
        activeGpsOrder.delivery_lat,
        activeGpsOrder.delivery_lng
      )
    : null;

  // Atomic Order Status Update handler via POST /api/admin/orders/status (orders + public_tracking batch sync)
  const handleUpdateOrderStatus = async (
    orderCode: string,
    nextStatus: OrderStatus,
    startLiveGps = false
  ) => {
    if (updatingOrderId === orderCode) return;
    setActionError(null);
    setUpdatingOrderId(orderCode);
    try {
      await callAdminApi('/api/admin/orders/status', 'POST', {
        orderId: orderCode,
        orderCode,
        status: nextStatus,
      });
      await fetchOrdersFromApi(false);

      if (nextStatus === 'KURIR_JALAN' && startLiveGps) {
        await startLiveGpsBroadcast(orderCode);
      } else {
        if (nextStatus === 'SELESAI' && activeGpsOrderCode === orderCode) {
          stopLiveGpsBroadcast();
        }
        showToast(
          `Status pesanan ${orderCode} diperbarui ke ${nextStatus}.`,
          'success'
        );
      }
    } catch (err) {
      console.error('Update order status failed:', err);
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui status pesanan. Pastikan akun Google admin sudah terverifikasi.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Quick Courier Signal handler (Hujan/Macet +5m or Saya di Depan Gerbang)
  const handleCourierSignal = async (
    orderCode: string,
    action: 'DELAY_5M' | 'ARRIVED_GATE'
  ) => {
    if (sendingSignalOrderCode === orderCode) return;
    setActionError(null);
    setSendingSignalOrderCode(orderCode);
    try {
      await callAdminApi(
        `/api/admin/orders/${encodeURIComponent(orderCode)}/courier-signal`,
        'POST',
        { action }
      );
      await fetchOrdersFromApi(false);
      showToast(
        action === 'DELAY_5M'
          ? `Info Hujan / Macet (+5 mnt) terkirim ke pembeli #${orderCode}.`
          : `Notifikasi tiba di gerbang terkirim ke pembeli #${orderCode}.`,
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengirim sinyal kurir ke pembeli.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setSendingSignalOrderCode(null);
    }
  };

  // Mark COD order as fiktif: cancel order, restore stock, & blacklist buyer phone via Admin API route
  const handleBlacklistCod = async (order: AdminOrderRecord) => {
    setActionError(null);
    setBlacklistingOrderId(order.order_code);
    try {
      await callAdminApi('/api/admin/blacklist', 'POST', {
        phone: order.customer_phone,
        userId: order.user_id || order.customer_uid,
        orderCode: order.order_code,
        cancelOrder: true,
        reason: `Order COD fiktif dari pesanan ${order.order_code}`,
      });
      await Promise.all([fetchOrdersFromApi(false), fetchAdminProducts()]);
      const msg = `Order #${order.order_code} ditandai fiktif, dibatalkan & WA +${order.customer_phone} diblokir dari COD.`;
      setNewOrderToast(msg);
      showToast(msg, 'info');
    } catch (err) {
      console.error('Blacklist COD failed:', err);
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menandai order fiktif & memblokir COD.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setBlacklistingOrderId(null);
    }
  };

  // Menu toggle availability handler via Admin API route
  const handleToggleProductAvailability = async (product: AdminProduct) => {
    setActionError(null);
    setTogglingProductId(product.id);
    try {
      await callAdminApi(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        'PATCH',
        { is_available: !product.is_available }
      );
      await fetchAdminProducts();
      showToast(
        `${product.name} ${!product.is_available ? 'tersedia kembali' : 'ditandai habis'}.`,
        'info'
      );
    } catch (err) {
      console.error('Toggle product availability failed:', err);
      const msg =
        err instanceof Error
          ? err.message
          : `Gagal mengubah ketersediaan ${product.name}.`;
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setTogglingProductId(null);
    }
  };

  // Menu toggle featured (landing page) handler via Admin API route
  const handleToggleProductFeatured = async (product: AdminProduct) => {
    setActionError(null);
    setTogglingFeaturedId(product.id);
    try {
      await callAdminApi(
        `/api/admin/products/${encodeURIComponent(product.id)}`,
        'PATCH',
        { is_featured: !product.is_featured }
      );
      await fetchAdminProducts();
      showToast(
        `${product.name} ${!product.is_featured ? 'ditampilkan di unggulan' : 'dihapus dari unggulan'}.`,
        'info'
      );
    } catch (err) {
      console.error('Toggle product featured failed:', err);
      const msg =
        err instanceof Error
          ? err.message
          : `Gagal mengubah status unggulan ${product.name}.`;
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      setTogglingFeaturedId(null);
    }
  };

  // Menu create / edit handler via Admin API route (persists variants & secret HPP)
  const handleSaveProduct = async (values: ProductFormValues) => {
    setActionError(null);
    try {
      if (values.id) {
        await callAdminApi(
          `/api/admin/products/${encodeURIComponent(values.id)}`,
          'PATCH',
          {
            name: values.name,
            description: values.description,
            category: values.category,
            base_price: values.base_price,
            stock: values.stock,
            image_url: values.image_url,
            images: values.images,
            variants: values.variants,
            is_available: values.is_available,
            is_featured: values.is_featured,
            sort_order: values.sort_order,
          }
        );
        showToast(`Menu "${values.name}" berhasil diperbarui.`, 'success');
      } else {
        await callAdminApi('/api/admin/products', 'POST', {
          id: values.slug,
          name: values.name,
          description: values.description,
          category: values.category,
          base_price: values.base_price,
          stock: values.stock,
          image_url: values.image_url,
          images: values.images,
          variants: values.variants,
          is_available: values.is_available,
          is_featured: values.is_featured,
          sort_order: values.sort_order,
        });
        showToast(`Menu baru "${values.name}" berhasil ditambahkan.`, 'success');
      }
      await fetchAdminProducts();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menyimpan perubahan menu.';
      setActionError(msg);
      showToast(msg, 'error');
      throw err;
    }
  };

  // Menu delete handler via Admin API route
  const handleDeleteProduct = async (productId: string) => {
    setActionError(null);
    try {
      await callAdminApi(
        `/api/admin/products/${encodeURIComponent(productId)}`,
        'DELETE'
      );
      hppByProductRef.current.delete(productId);
      await fetchAdminProducts();
      showToast('Menu berhasil dihapus.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghapus menu.';
      setActionError(msg);
      showToast(msg, 'error');
      throw err;
    }
  };

  // Seed default menu items via Admin API route
  const handleSeedDefaultProducts = async () => {
    setActionError(null);
    try {
      await callAdminApi('/api/admin/products', 'POST', { seedDefaults: true });
      await fetchAdminProducts();
      showToast('Katalog menu awal berhasil dimuat.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal mengisi menu awal.';
      setActionError(msg);
      showToast(msg, 'error');
      throw err;
    }
  };

  // Switch 3-mode store status (OPEN | PICKUP_ONLY | CLOSED) via Admin API route
  const handleChangeStoreMode = async (nextMode: StoreMode) => {
    setActionError(null);
    const previousOpen = settings.is_open;
    const previousMode = settings.store_mode ?? (previousOpen ? 'OPEN' : 'CLOSED');
    setSettings((prev) => ({
      ...prev,
      store_mode: nextMode,
      is_open: isStoreOpenFromMode(nextMode),
    }));
    try {
      const res = await adminFetch<{
        ok?: boolean;
        storeMode?: StoreMode;
        isOpen?: boolean;
      }>('/api/admin/store-status', {
        method: 'POST',
        body: { storeMode: nextMode },
      });
      const confirmedMode = resolveStoreMode({
        storeMode: res.storeMode ?? nextMode,
        isOpen: res.isOpen,
      });
      setSettings((prev) => ({
        ...prev,
        store_mode: confirmedMode,
        is_open: isStoreOpenFromMode(confirmedMode),
      }));
      showToast(
        confirmedMode === 'OPEN'
          ? 'Kedai Sekarang BUKA'
          : confirmedMode === 'PICKUP_ONLY'
            ? 'Mode Pick-Up Only Aktif'
            : 'Kedai Sekarang TUTUP',
        'success'
      );
    } catch (err) {
      setSettings((prev) => ({
        ...prev,
        store_mode: previousMode,
        is_open: previousOpen,
      }));
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengubah mode operasional toko.';
      setActionError(msg);
      showToast(msg, 'error');
      throw err;
    }
  };

  // Save shipping fees, pickup gate, first-buyer promo & COD max limit via Admin API route
  const handleSaveStoreSettings = async (partial: AdminStoreSettingsUpdate) => {
    setActionError(null);
    await callAdminApi(
      '/api/admin/settings',
      'PATCH',
      partial as unknown as Record<string, unknown>
    );
    setSettings((prev) => ({
      ...prev,
      ...partial,
    }));
  };

  const handleUnlockAndTestAudio = async () => {
    const unlocked = await unlockOrderAudio();
    setAudioUnlocked(unlocked || isOrderAudioUnlocked());
    playNewOrderBeep();
    showToast('Suara notifikasi orderan aktif.', 'success');
  };

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    saveAdminSoundEnabled(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('chescoffe:admin-sound-changed'));
    }
    if (next) {
      const unlocked = await unlockOrderAudio();
      setAudioUnlocked(unlocked || isOrderAudioUnlocked());
      playNewOrderBeep();
    }
  };

  const handleTestSound = async () => {
    const unlocked = await unlockOrderAudio();
    setAudioUnlocked(unlocked || isOrderAudioUnlocked());
    playNewOrderBeep();
  };

  const handleEnableFcmPush = async () => {
    if (pushStatus === 'loading') return;
    setActionError(null);
    setPushStatus('loading');
    let nextStatus: 'idle' | 'active' | 'unsupported' = 'idle';
    try {
      const result = await registerAdminFcmPush();
      if (result.ok) {
        nextStatus = 'active';
        showToast(
          'Notifikasi HP (Layar Mati) aktif! Orderan baru akan berbunyi meski layar mati.',
          'success'
        );
      } else {
        if (result.unsupported) {
          nextStatus = 'unsupported';
        }
        const errMsg =
          result.error || 'Gagal mengaktifkan notifikasi HP (layar mati).';
        setActionError(errMsg);
        showToast(errMsg, 'error');
      }
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Gagal mengaktifkan notifikasi HP (layar mati).';
      setActionError(errMsg);
      showToast(errMsg, 'error');
    } finally {
      setPushStatus(nextStatus);
    }
  };

  const handleSendTestPush = async () => {
    if (testingPush) return;
    setTestingPush(true);
    try {
      const result = await sendAdminTestPush();
      if (result.ok) {
        showToast(
          `Notifikasi tes terkirim ke ${result.sent ?? 1} perangkat!`,
          'success'
        );
      } else {
        showToast(
          result.error || 'Gagal mengirim notifikasi tes ke perangkat.',
          'error'
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengirim tes notifikasi.',
        'error'
      );
    } finally {
      setTestingPush(false);
    }
  };

  const currentTabMeta = TAB_META[activeTab];

  return (
    <div className="min-h-screen bg-[#F5F7F6] text-[#0A1410] flex flex-col lg:flex-row">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E5E7EB] z-40">
        {/* Sidebar Brand */}
        <div className="h-16 px-6 border-b border-[#E5E7EB] flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#003D29] text-white flex items-center justify-center shrink-0">
            <Coffee className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
                CHESCOFFE
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563]">
                ADMIN
              </span>
            </div>
            <p className="text-[11px] text-[#4B5563] truncate">
              Barista &amp; Dispatch
            </p>
          </div>
        </div>

        {/* Store Status Quick Card */}
        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] hover:border-[#003D29]/30 transition-colors flex items-center justify-between text-left"
          >
            <span className="flex items-center gap-2 text-xs font-medium text-[#0A1410]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  settings.store_mode === 'PICKUP_ONLY'
                    ? 'bg-amber-500'
                    : settings.is_open
                      ? 'bg-[#003D29]'
                      : 'bg-[#B91C1C]'
                }`}
              />
              <span>
                {settings.store_mode === 'PICKUP_ONLY'
                  ? 'Pick-Up Only'
                  : settings.is_open
                    ? 'Outlet Buka'
                    : 'Outlet Tutup'}
              </span>
            </span>
            <span className="font-mono tabular-nums text-[11px] text-[#4B5563]">
              {settings.open_hour}–{settings.close_hour}
            </span>
          </button>
        </div>

        {/* Vertical Sidebar Navigation */}
        <nav
          aria-label="Navigasi Sidebar Admin"
          className="flex-1 px-3 py-4 space-y-1 overflow-y-auto"
        >
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ClipboardList className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Pesanan Masuk</span>
            </span>
            {incomingWaitingCount > 0 && (
              <span
                className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                  activeTab === 'orders'
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#B45309]/15 text-[#B45309]'
                }`}
              >
                {incomingWaitingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'menu'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <CupSoda className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Manajemen Menu</span>
            </span>
            <span
              className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                activeTab === 'menu'
                  ? 'bg-white/15 text-white'
                  : 'bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563]'
              }`}
            >
              {products.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profit')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'profit'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <TrendingUp className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Profit Bersih</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('vouchers')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'vouchers'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Ticket className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Voucher Promo</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('banners')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'banners'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ImageIcon className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Banner Promo</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'reviews'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <MessageSquareQuote className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Ulasan Pembeli</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('wa_bot')}
            data-testid="admin-nav-wa-bot"
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'wa_bot'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Bot className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">Bot WA</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Settings className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span className="truncate">Pengaturan Toko</span>
            </span>
          </button>
        </nav>

        {/* Sidebar Footer Controls */}
        <div className="p-4 border-t border-[#E5E7EB] space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={
                soundEnabled
                  ? 'Matikan suara orderan'
                  : 'Aktifkan suara orderan'
              }
              className="flex-1 h-9 px-3 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-between gap-1.5 min-w-0 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#003D29] shrink-0" strokeWidth={1.5} />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#4B5563] shrink-0" strokeWidth={1.5} />
                )}
                <span className="truncate">Suara Orderan</span>
              </span>
              <span
                className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                  soundEnabled
                    ? 'bg-[#E6F2EE] text-[#003D29]'
                    : 'bg-[#E5E7EB]/60 text-[#4B5563]'
                }`}
              >
                {soundEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleTestSound()}
              title="Tes Suara Orderan"
              className="h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
            >
              Tes Suara
            </button>
          </div>

          {pushStatus === 'active' ? (
            <div className="flex items-center gap-1.5">
              <div className="flex-1 h-9 px-3 rounded-lg bg-[#E6F2EE] border border-[#003D29]/30 text-xs font-semibold text-[#003D29] flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#003D29] shrink-0" strokeWidth={1.75} />
                <span className="truncate">Notif HP Aktif</span>
              </div>
              <button
                type="button"
                onClick={() => void handleSendTestPush()}
                disabled={testingPush}
                className="h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors shrink-0 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {testingPush ? 'Mengirim...' : 'Tes Notif'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleEnableFcmPush()}
              disabled={pushStatus === 'loading' || pushStatus === 'unsupported'}
              className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                {pushStatus === 'loading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={1.5} />
                ) : (
                  <BellRing className="w-3.5 h-3.5 text-[#003D29] shrink-0" strokeWidth={1.5} />
                )}
                <span className="truncate">
                  {pushStatus === 'unsupported'
                    ? 'Notif Perlu PWA'
                    : 'Aktifkan Notif HP (Layar Mati)'}
                </span>
              </span>
            </button>
          )}

          <Link
            href="/"
            className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] text-xs font-medium text-[#0A1410] hover:border-[#003D29]/40 transition-colors flex items-center gap-2"
          >
            <Store className="w-4 h-4 text-[#4B5563]" strokeWidth={1.5} />
            <span>Lihat Storefront</span>
          </Link>

          <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono text-[#4B5563] truncate">
              {user?.email}
            </p>
            <button
              type="button"
              onClick={signOut}
              aria-label="Keluar akun admin"
              className="w-8 h-8 rounded-lg bg-[#F5F7F6] border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors flex items-center justify-center shrink-0"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 min-h-screen">
        {/* Mobile Sticky Top Header */}
        <header className="lg:hidden sticky top-0 z-40 bg-white/80 backdrop-blur-md backdrop-saturate-150 border-b border-black/5 px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#003D29] text-white flex items-center justify-center shrink-0">
              <Coffee className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-[-0.02em] text-[#0A1410]">
                  CHESCOFFE
                </span>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white border border-[#E5E7EB] text-[#4B5563]">
                  ADMIN
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTestSound}
              className="h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] whitespace-nowrap"
            >
              Tes Suara
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={
                soundEnabled
                  ? 'Matikan suara orderan'
                  : 'Aktifkan suara orderan'
              }
              className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] flex items-center justify-center"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#003D29]" strokeWidth={1.5} />
              ) : (
                <VolumeX className="w-4 h-4 text-[#4B5563]" strokeWidth={1.5} />
              )}
            </button>

            <Link
              href="/"
              aria-label="Buka Storefront"
              className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] text-[#0A1410] flex items-center justify-center"
            >
              <Store className="w-4 h-4" strokeWidth={1.5} />
            </Link>

            <button
              type="button"
              onClick={signOut}
              aria-label="Keluar akun admin"
              className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </header>

        {/* Desktop Sticky Top Header */}
        <header className="hidden lg:flex sticky top-0 z-30 h-16 bg-white/80 backdrop-blur-md backdrop-saturate-150 border-b border-black/5 px-8 items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]">
              {currentTabMeta.title}
            </h1>
            <p className="text-xs text-[#4B5563] truncate">
              {currentTabMeta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {pushStatus === 'active' ? (
              <div className="inline-flex items-center gap-1.5">
                <span className="h-9 px-3 rounded-xl bg-[#E6F2EE] border border-[#003D29]/30 text-xs font-semibold text-[#003D29] inline-flex items-center gap-1.5 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <span>Notif HP Aktif</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleSendTestPush()}
                  disabled={testingPush}
                  className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  {testingPush ? 'Mengirim...' : 'Tes Notif'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleEnableFcmPush()}
                disabled={pushStatus === 'loading' || pushStatus === 'unsupported'}
                className="h-9 px-3 rounded-xl bg-[#003D29] border border-[#003D29] text-white hover:bg-[#002B1D] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                {pushStatus === 'loading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" strokeWidth={1.5} />
                ) : (
                  <BellRing className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                )}
                <span>
                  {pushStatus === 'unsupported'
                    ? 'Pasang PWA utk Notif'
                    : 'Aktifkan Notif HP (Layar Mati)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleToggleSound()}
              className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                soundEnabled
                  ? 'bg-[#E6F2EE] border-[#003D29]/25 text-[#003D29]'
                  : 'bg-white border-[#E5E7EB] text-[#4B5563]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              ) : (
                <VolumeX className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              )}
              <span>Suara: {soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleTestSound()}
              className="h-9 px-3 rounded-xl bg-white border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 hover:text-[#003D29] transition-colors cursor-pointer whitespace-nowrap"
            >
              Tes Suara
            </button>

            <div className="flex items-center gap-4 px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[#4B5563]">Order Hari Ini</span>
                <span className="font-mono tabular-nums font-semibold text-[#0A1410]">
                  {todaySummary.totalIncomingOrders}
                </span>
              </div>
              <span className="w-px h-3.5 bg-[#E5E7EB]" />
              <div className="flex items-center gap-1.5">
                <span className="text-[#4B5563]">Sedang Diantar</span>
                <span className="font-mono tabular-nums font-semibold text-[#B45309]">
                  {todaySummary.onDeliveryCount}
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Live New Order Notification Banner */}
        {newOrderToast && (
          <div className="bg-[#003D29] text-white px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium min-w-0">
              <Bell
                className="w-4 h-4 text-[#F59E0B] shrink-0"
                strokeWidth={1.5}
              />
              <span className="truncate">{newOrderToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setNewOrderToast(null)}
              aria-label="Tutup notifikasi"
              className="text-zinc-300 hover:text-white shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        )}

        {/* Active Tab Workspace */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-24 lg:pb-10 space-y-5">
          {/* Compact Audio Unlock & Lock-Screen Push Action Strip */}
          {((soundEnabled && !audioUnlocked) || pushStatus !== 'active') && (
            <div className="rounded-2xl bg-white border border-[#003D29]/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_16px_rgba(0,61,41,0.05)]">
              {soundEnabled && !audioUnlocked ? (
                <button
                  type="button"
                  onClick={() => void handleUnlockAndTestAudio()}
                  className="flex items-center gap-2.5 text-left text-xs font-medium text-[#0A1410] hover:text-[#003D29] transition-colors cursor-pointer min-w-0"
                >
                  <span className="w-8 h-8 rounded-xl bg-[#E6F2EE] text-[#003D29] flex items-center justify-center shrink-0">
                    <Volume2 className="w-4 h-4" strokeWidth={1.75} />
                  </span>
                  <span className="leading-snug">
                    <strong className="font-semibold text-[#003D29]">
                      Klik di sini untuk aktifkan suara notifikasi orderan
                    </strong>
                    <span className="block text-[11px] text-[#4B5563]">
                      Browser mengunci audio otomatis sampai Anda klik 1 kali.
                    </span>
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs text-[#4B5563]">
                  <BellRing className="w-4 h-4 text-[#003D29] shrink-0" strokeWidth={1.5} />
                  <span>
                    Aktifkan push notification agar orderan tetap berbunyi saat layar HP mati.
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleTestSound()}
                  className="h-9 px-3 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-xs font-semibold text-[#0A1410] hover:border-[#003D29]/40 hover:text-[#003D29] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Tes Suara
                </button>

                {pushStatus !== 'active' && (
                  <button
                    type="button"
                    onClick={() => void handleEnableFcmPush()}
                    disabled={pushStatus === 'loading' || pushStatus === 'unsupported'}
                    className="h-9 px-3.5 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {pushStatus === 'loading' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <BellRing className="w-3.5 h-3.5" strokeWidth={1.5} />
                    )}
                    <span>
                      {pushStatus === 'unsupported'
                        ? 'Pasang PWA utk Notif'
                        : 'Aktifkan Notif HP (Layar Mati)'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {pushStatus === 'active' && (
            <div className="lg:hidden rounded-2xl bg-[#E6F2EE]/80 border border-[#003D29]/20 px-4 py-2.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#003D29]">
                <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>Notif HP Aktif</span>
              </span>
              <button
                type="button"
                onClick={() => void handleSendTestPush()}
                disabled={testingPush}
                className="h-8 px-3 rounded-lg bg-white border border-[#003D29]/20 text-xs font-semibold text-[#003D29] hover:bg-white/90 transition-colors cursor-pointer disabled:opacity-60"
              >
                {testingPush ? 'Mengirim...' : 'Tes Notif'}
              </button>
            </div>
          )}

          {actionError && (
            <div
              role="alert"
              className="bg-white border border-[#B91C1C]/35 rounded-xl px-4 py-3 text-xs text-[#B91C1C] flex items-center justify-between gap-3"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Tutup pesan error"
                className="text-[#B91C1C] shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.5} />
              </button>
            </div>
          )}

          {/* Sticky Live GPS + Screen Wake Lock Active Banner */}
          {activeGpsOrderCode && (
            <div
              role="status"
              data-testid="admin-live-gps-banner"
              className="rounded-2xl glass-forest text-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <Radio
                    className="w-4 h-4 text-emerald-300 animate-pulse"
                    strokeWidth={2}
                  />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white leading-tight">
                    GPS Live Aktif
                    {wakeLockActive ? ' · Layar Terkunci Menyala' : ''}
                  </p>
                  <p className="text-[11px] text-[#E6F2EE]/85 font-mono tabular-nums truncate mt-0.5">
                    Menyiarkan lokasi kurir untuk #{activeGpsOrderCode}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeGpsMapsUrl && (
                  <a
                    href={activeGpsMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-full bg-white text-[#003D29] hover:bg-[#E6F2EE] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>Buka Rute di Google Maps</span>
                    <ExternalLink className="w-3 h-3" strokeWidth={2} />
                  </a>
                )}

                <button
                  type="button"
                  onClick={stopLiveGpsBroadcast}
                  className="h-9 px-3 rounded-full bg-white/15 border border-white/25 text-white hover:bg-white/25 text-xs font-semibold cursor-pointer"
                >
                  Matikan GPS
                </button>
              </div>
            </div>
          )}

          {activeTab === 'orders' && (
            <AdminOrdersTab
              orders={orders}
              isLoading={ordersLoading}
              isRefreshing={ordersRefreshing}
              updatingOrderId={updatingOrderId}
              sendingSignalOrderCode={sendingSignalOrderCode}
              blacklistingOrderId={blacklistingOrderId}
              activeGpsOrderCode={activeGpsOrderCode}
              wakeLockActive={wakeLockActive}
              onUpdateStatus={handleUpdateOrderStatus}
              onCourierSignal={handleCourierSignal}
              onBlacklistCod={handleBlacklistCod}
              onRefreshOrders={() => fetchOrdersFromApi(true)}
              onOpenManualOrder={() => setManualOrderOpen(true)}
            />
          )}

          {activeTab === 'menu' && (
            <AdminMenuTab
              products={products}
              isLoading={productsLoading}
              togglingProductId={togglingProductId}
              togglingFeaturedId={togglingFeaturedId}
              onToggleAvailability={handleToggleProductAvailability}
              onToggleFeatured={handleToggleProductFeatured}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onSeedDefaults={handleSeedDefaultProducts}
            />
          )}

          {activeTab === 'profit' && <AdminProfitTab orders={orders} />}

          {(activeTab === 'vouchers' || activeTab === 'banners') && (
            <div className="space-y-4">
              <div className="lg:hidden inline-flex items-center p-1 rounded-xl bg-white border border-black/5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('vouchers')}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'vouchers'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Voucher Promo
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('banners')}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'banners'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Banner Carousel
                </button>
              </div>
              {activeTab === 'vouchers' ? (
                <AdminVouchersTab />
              ) : (
                <AdminBannersTab />
              )}
            </div>
          )}

          {(activeTab === 'settings' ||
            activeTab === 'wa_bot' ||
            activeTab === 'reviews') && (
            <div className="space-y-4">
              <div className="lg:hidden inline-flex items-center p-1 rounded-xl bg-white border border-black/5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'settings'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Pengaturan
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('wa_bot')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'wa_bot'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Bot WA
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'reviews'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Ulasan
                </button>
              </div>
              {activeTab === 'wa_bot' ? (
                <WaBotCard />
              ) : activeTab === 'reviews' ? (
                <AdminReviewsTab />
              ) : (
                <AdminSettingsTab
                  key={`${settings.delivery_base_fee}-${settings.delivery_per_km_fee}-${settings.max_delivery_km}-${settings.admin_whatsapp ?? ''}-${settings.cod_max_amount ?? 75000}-${settings.pickup_gate_name ?? ''}-${settings.pickup_gate_lat ?? ''}-${settings.pickup_gate_lng ?? ''}-${String(settings.first_buyer_promo_enabled)}-${settings.first_buyer_promo_type ?? ''}-${settings.first_buyer_promo_value ?? ''}-${settings.first_buyer_promo_max_discount ?? ''}`}
                  settings={settings}
                  summary={todaySummary}
                  onChangeStoreMode={handleChangeStoreMode}
                  onSaveSettings={handleSaveStoreSettings}
                  onOpenWaBotTab={() => setActiveTab('wa_bot')}
                />
              )}
            </div>
          )}
        </main>

        <AdminManualOrderModal
          isOpen={manualOrderOpen}
          onClose={() => setManualOrderOpen(false)}
          products={products}
          onOrderCreated={async (orderCode) => {
            await Promise.all([fetchOrdersFromApi(false), fetchAdminProducts()]);
            showToast(
              `Pesanan Kasir Mini #${orderCode} berhasil dicatat.`,
              'success'
            );
          }}
        />
      </div>

      {/* Mobile Floating Pill Apple Glass Bottom Bar (Admin Isolated, 5 Tabs) */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none">
        <nav
          aria-label="Navigasi Mobile Dashboard Admin"
          className="pointer-events-auto max-w-md mx-auto bg-white/75 backdrop-blur-md backdrop-saturate-150 border border-white/60 shadow-[0_8px_30px_rgba(0,61,41,0.14)] rounded-full px-1.5 py-1.5 grid grid-cols-5 gap-1"
        >
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`relative min-h-[44px] rounded-full text-[10px] transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-[#003D29] text-white font-semibold shadow-xs'
                : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
            }`}
          >
            <div className="relative">
              <ClipboardList className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              {incomingWaitingCount > 0 && (
                <span
                  className={`absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full font-mono tabular-nums text-[9px] font-bold flex items-center justify-center leading-none ${
                    activeTab === 'orders'
                      ? 'bg-[#E6F2EE] text-[#003D29]'
                      : 'bg-[#B45309] text-white'
                  }`}
                >
                  {incomingWaitingCount > 9 ? '9+' : incomingWaitingCount}
                </span>
              )}
            </div>
            <span className="truncate">Order</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`min-h-[44px] rounded-full text-[10px] transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'menu'
                ? 'bg-[#003D29] text-white font-semibold shadow-xs'
                : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
            }`}
          >
            <CupSoda className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Menu</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveTab(activeTab === 'vouchers' ? 'banners' : 'vouchers')
            }
            className={`min-h-[44px] rounded-full text-[10px] transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'vouchers' || activeTab === 'banners'
                ? 'bg-[#003D29] text-white font-semibold shadow-xs'
                : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
            }`}
          >
            <TicketPercent className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Promo</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profit')}
            className={`min-h-[44px] rounded-full text-[10px] transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'profit'
                ? 'bg-[#003D29] text-white font-semibold shadow-xs'
                : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
            }`}
          >
            <TrendingUp className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Profit</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`min-h-[44px] rounded-full text-[10px] transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activeTab === 'settings' ||
              activeTab === 'wa_bot' ||
              activeTab === 'reviews'
                ? 'bg-[#003D29] text-white font-semibold shadow-xs'
                : 'text-[#4B5563] hover:text-[#0A1410] font-medium'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">Toko</span>
          </button>
        </nav>
      </div>
    </div>
  );
}

export function AdminDashboardClient() {
  return (
    <AdminGuard>
      <AdminDashboardContent />
    </AdminGuard>
  );
}
