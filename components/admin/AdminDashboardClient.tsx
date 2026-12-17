'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  ClipboardList,
  Coffee,
  CupSoda,
  ImageIcon,
  LogOut,
  MessageSquareQuote,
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
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import { AdminGuard } from '@/components/AdminGuard';
import { AdminOrdersTab } from '@/components/admin/AdminOrdersTab';
import { AdminMenuTab } from '@/components/admin/AdminMenuTab';
import { AdminVouchersTab } from '@/components/admin/AdminVouchersTab';
import { AdminBannersTab } from '@/components/admin/AdminBannersTab';
import { AdminReviewsTab } from '@/components/admin/AdminReviewsTab';
import { AdminProfitTab } from '@/components/admin/AdminProfitTab';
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
  isUrgentOrderStatus,
  type AdminOrderItem,
  type AdminOrderRecord,
} from '@/lib/admin-utils';
import {
  loadAdminSoundEnabled,
  playNewOrderBeep,
  playUrgentOrderAlarm,
  saveAdminSoundEnabled,
} from '@/lib/audio';
import type {
  AdminProduct,
  AdminProductVariant,
  OrderStatus,
  ProductVariantId,
  StoreSettings,
} from '@/types';

type AdminTab =
  | 'orders'
  | 'menu'
  | 'vouchers'
  | 'banners'
  | 'profit'
  | 'reviews'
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
  settings: {
    title: 'Pengaturan Toko',
    subtitle: 'Saklar buka/tutup kedai, titik pick-up gerbang, promo order pertama, & ongkir.',
  },
};

function toEpochMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'seconds' in value &&
    typeof (value as { seconds: unknown }).seconds === 'number'
  ) {
    return (value as { seconds: number }).seconds * 1000;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

function mapFirestoreOrder(id: string, data: DocumentData): AdminOrderRecord {
  const rawItems = Array.isArray(data.items_summary) ? data.items_summary : [];
  const items: AdminOrderItem[] = rawItems.map((entry: Record<string, unknown>) => ({
    product_id: String(entry.product_id ?? ''),
    product_name: String(entry.product_name ?? 'Menu Chescoffe'),
    variant_id:
      entry.variant_id === 'cup' ||
      entry.variant_id === '250ml' ||
      entry.variant_id === '1liter'
        ? entry.variant_id
        : undefined,
    variant_label:
      typeof entry.variant_label === 'string' ? entry.variant_label : undefined,
    temperature: String(entry.temperature ?? 'Ice'),
    sugar_level: String(entry.sugar_level ?? 'Normal'),
    selected_addons: Array.isArray(entry.selected_addons)
      ? (entry.selected_addons as AdminOrderItem['selected_addons'])
      : [],
    note: typeof entry.note === 'string' ? entry.note : '',
    quantity: Number(entry.quantity ?? 1),
    unit_price: Number(entry.unit_price ?? 0),
    line_total: Number(entry.line_total ?? 0),
  }));

  return {
    id,
    order_code: String(data.order_code ?? id),
    user_id: typeof data.user_id === 'string' ? data.user_id : null,
    customer_uid: String(data.customer_uid ?? 'guest'),
    customer_name: String(data.customer_name ?? 'Pelanggan'),
    customer_phone: String(data.customer_phone ?? ''),
    customer_email:
      typeof data.customer_email === 'string' ? data.customer_email : null,
    is_member: Boolean(data.is_member),
    fulfillment_type:
      data.fulfillment_type === 'pickup' ? 'pickup' : 'delivery',
    separate_ice: Boolean(data.separate_ice),
    delivery_address: String(data.delivery_address ?? ''),
    delivery_landmark:
      typeof data.delivery_landmark === 'string'
        ? data.delivery_landmark
        : undefined,
    delivery_lat:
      typeof data.delivery_lat === 'number' ? data.delivery_lat : null,
    delivery_lng:
      typeof data.delivery_lng === 'number' ? data.delivery_lng : null,
    distance_km: typeof data.distance_km === 'number' ? data.distance_km : null,
    item_count: Number(data.item_count ?? items.length),
    subtotal: Number(data.subtotal ?? 0),
    member_discount_rate: Number(data.member_discount_rate ?? 0),
    member_discount_amount: Number(data.member_discount_amount ?? 0),
    used_free_drink: Boolean(data.used_free_drink),
    free_drink_discount_amount: Number(data.free_drink_discount_amount ?? 0),
    voucher_code:
      typeof data.voucher_code === 'string' ? data.voucher_code : null,
    voucher_discount_amount: Number(data.voucher_discount_amount ?? 0),
    first_buyer_promo_amount: Number(data.first_buyer_promo_amount ?? 0),
    shipping_subsidy_amount: Number(data.shipping_subsidy_amount ?? 0),
    delivery_fee: Number(data.delivery_fee ?? 0),
    grand_total: Number(data.grand_total ?? 0),
    totalHpp: typeof data.totalHpp === 'number' ? data.totalHpp : undefined,
    totalSubsidy:
      typeof data.totalSubsidy === 'number' ? data.totalSubsidy : undefined,
    estimatedProfit:
      typeof data.estimatedProfit === 'number'
        ? data.estimatedProfit
        : undefined,
    status: (data.status as OrderStatus) ?? 'MENUNGGU',
    payment_method: String(data.payment_method ?? 'qris'),
    deliveryProofPhoto:
      typeof data.deliveryProofPhoto === 'string'
        ? data.deliveryProofPhoto
        : null,
    loyalty_stamp_awarded: Boolean(data.loyalty_stamp_awarded),
    items_summary: items,
    created_at_ms: toEpochMs(data.created_at),
    updated_at_ms: toEpochMs(data.updated_at),
  };
}

function AdminDashboardContent() {
  const router = useRouter();
  const { user, signOut, getIdToken } = useAuth();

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
  const [ordersLoading, setOrdersLoading] = useState(Boolean(db));

  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(Boolean(db));

  const [settings, setSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );

  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [blacklistingOrderId, setBlacklistingOrderId] = useState<string | null>(
    null
  );
  const [togglingProductId, setTogglingProductId] = useState<string | null>(
    null
  );
  const [togglingFeaturedId, setTogglingFeaturedId] = useState<string | null>(
    null
  );
  const [newOrderToast, setNewOrderToast] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const hasLoadedInitialOrdersRef = useRef(false);
  const knownIncomingOrderIdsRef = useRef<Set<string>>(new Set());
  const knownUrgentOrderIdsRef = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  const hppByProductRef = useRef<Map<string, Record<ProductVariantId, number>>>(
    new Map()
  );

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const fetchAdminHppMap = useCallback(async () => {
    try {
      let token = await getIdToken();
      if (!token) token = await getIdToken(true);
      if (!token) return;

      const res = await fetch('/api/admin/products', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { products?: AdminProduct[] };
      if (!Array.isArray(data.products)) return;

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

      setProducts((prev) =>
        prev.length > 0
          ? prev.map((prod) => {
              const secretHpp = nextMap.get(prod.id);
              if (!secretHpp || !prod.variants) return prod;
              return {
                ...prod,
                variants: prod.variants.map((v) => ({
                  ...v,
                  hpp: secretHpp[v.id] ?? v.hpp,
                })),
              };
            })
          : data.products!
      );
    } catch {
      // Keep graceful fallback
    }
  }, [getIdToken]);

  const callAdminApi = useCallback(
    async <T = Record<string, unknown>>(
      url: string,
      method: 'POST' | 'PATCH' | 'DELETE',
      body?: Record<string, unknown>
    ): Promise<T> => {
      let token = await getIdToken();
      if (!token) {
        token = await getIdToken(true);
      }
      if (!token) {
        throw new Error('Sesi admin tidak valid atau kedaluwarsa. Silakan masuk ulang.');
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
      } & T;

      if (!res.ok) {
        throw new Error(payload.error || 'Gagal memproses permintaan admin.');
      }

      return payload;
    },
    [getIdToken]
  );

  // 1. Real-time Firestore listener for orders (created_at desc)
  useEffect(() => {
    if (!db) {
      return;
    }

    const ordersQuery = query(
      collection(db, 'orders'),
      orderBy('created_at', 'desc')
    );

    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const nextOrders = snapshot.docs.map((d) =>
          mapFirestoreOrder(d.id, d.data())
        );

        const incomingIds = new Set(
          nextOrders
            .filter((o) => isIncomingOrderStatus(o.status))
            .map((o) => o.order_code)
        );
        const urgentIds = new Set(
          nextOrders
            .filter((o) => isUrgentOrderStatus(o.status))
            .map((o) => o.order_code)
        );

        if (hasLoadedInitialOrdersRef.current) {
          const newlyUrgent = nextOrders.filter(
            (o) =>
              isUrgentOrderStatus(o.status) &&
              !knownUrgentOrderIdsRef.current.has(o.order_code)
          );
          const newlyArrived = nextOrders.filter(
            (o) =>
              isIncomingOrderStatus(o.status) &&
              !knownIncomingOrderIdsRef.current.has(o.order_code)
          );

          if (newlyUrgent.length > 0) {
            if (soundEnabledRef.current) {
              playUrgentOrderAlarm();
            }
            const urgent = newlyUrgent[0];
            setNewOrderToast(
              `URGENT: ${urgent.order_code} (${urgent.customer_name}) memerlukan pengecekan stok/refund!`
            );
          } else if (newlyArrived.length > 0) {
            if (soundEnabledRef.current) {
              playNewOrderBeep();
            }
            const newest = newlyArrived[0];
            setNewOrderToast(
              `Pesanan baru masuk: ${newest.order_code} (${newest.customer_name})`
            );
          }
        } else {
          hasLoadedInitialOrdersRef.current = true;
        }

        knownIncomingOrderIdsRef.current = incomingIds;
        knownUrgentOrderIdsRef.current = urgentIds;
        setOrders(nextOrders);
        setOrdersLoading(false);
      },
      (err) => {
        console.error('Admin orders listener error:', err);
        setOrdersLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // 2. Real-time Firestore listener for products + Admin HPP sync
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        return fetchAdminHppMap();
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
        console.error('Admin products listener error:', err);
        setProductsLoading(false);
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [fetchAdminHppMap]);

  // 3. Real-time Firestore listener for store_settings/main
  useEffect(() => {
    if (!db) {
      return;
    }

    const unsubscribe = onSnapshot(
      doc(db, 'store_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setSettings({
            ...DEFAULT_STORE_SETTINGS,
            ...(data as Partial<StoreSettings>),
            id: snap.id,
          });
        }
      },
      (err) => {
        console.error('Admin store settings listener error:', err);
      }
    );

    return () => unsubscribe();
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

  // Order status update handler via hardened Admin API route
  const handleUpdateOrderStatus = async (
    orderCode: string,
    nextStatus: OrderStatus,
    redirectToCourier = false
  ) => {
    setActionError(null);
    setUpdatingOrderId(orderCode);
    try {
      await callAdminApi(
        `/api/admin/orders/${encodeURIComponent(orderCode)}/status`,
        'PATCH',
        { status: nextStatus }
      );

      if (redirectToCourier) {
        router.push(`/kurir/${encodeURIComponent(orderCode)}`);
      }
    } catch (err) {
      console.error('Update order status failed:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Gagal memperbarui status pesanan. Pastikan akun Google admin sudah terverifikasi.'
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Blacklist COD buyer handler via Admin API route
  const handleBlacklistCod = async (order: AdminOrderRecord) => {
    setActionError(null);
    setBlacklistingOrderId(order.order_code);
    try {
      await callAdminApi('/api/admin/blacklist', 'POST', {
        phone: order.customer_phone,
        userId: order.user_id || order.customer_uid,
        orderCode: order.order_code,
        reason: `Blacklist COD dari pesanan ${order.order_code}`,
      });
      setNewOrderToast(
        `Blacklist COD aktif untuk ${order.customer_name} (+${order.customer_phone}).`
      );
    } catch (err) {
      console.error('Blacklist COD failed:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Gagal menambahkan pembeli ke Blacklist COD.'
      );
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
    } catch (err) {
      console.error('Toggle product availability failed:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : `Gagal mengubah ketersediaan ${product.name}.`
      );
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
    } catch (err) {
      console.error('Toggle product featured failed:', err);
      setActionError(
        err instanceof Error
          ? err.message
          : `Gagal mengubah status unggulan ${product.name}.`
      );
    } finally {
      setTogglingFeaturedId(null);
    }
  };

  // Menu create / edit handler via Admin API route (persists variants & secret HPP)
  const handleSaveProduct = async (values: ProductFormValues) => {
    setActionError(null);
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
    }
    await fetchAdminHppMap();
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
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal menghapus menu.'
      );
      throw err;
    }
  };

  // Seed default menu items via Admin API route
  const handleSeedDefaultProducts = async () => {
    setActionError(null);
    try {
      await callAdminApi('/api/admin/products', 'POST', { seedDefaults: true });
      await fetchAdminHppMap();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal mengisi menu awal.'
      );
      throw err;
    }
  };

  // Toggle store open/close via Admin API route
  const handleToggleStoreOpen = async (nextOpen: boolean) => {
    setActionError(null);
    await callAdminApi('/api/admin/settings', 'PATCH', { is_open: nextOpen });
  };

  // Save shipping fees, pickup gate & first-buyer promo via Admin API route
  const handleSaveStoreSettings = async (partial: AdminStoreSettingsUpdate) => {
    setActionError(null);
    await callAdminApi(
      '/api/admin/settings',
      'PATCH',
      partial as unknown as Record<string, unknown>
    );
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    saveAdminSoundEnabled(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('chescoffe:admin-sound-changed'));
    }
    if (next) playNewOrderBeep();
  };

  const handleTestSound = () => {
    playNewOrderBeep();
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
                  settings.is_open ? 'bg-[#003D29]' : 'bg-[#B91C1C]'
                }`}
              />
              <span>{settings.is_open ? 'Outlet Buka' : 'Outlet Tutup'}</span>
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
            onClick={() => setActiveTab('settings')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-[#003D29] text-white'
                : 'text-[#4B5563] hover:text-[#0A1410] hover:bg-[#F5F7F6]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Settings className="w-4 h-4 shrink-0" strokeWidth={1.5} />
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
              onClick={handleTestSound}
              title="Tes Suara Orderan"
              className="h-9 px-2.5 rounded-lg bg-white border border-[#E5E7EB] text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
            >
              Tes Suara
            </button>
          </div>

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
            <button
              type="button"
              onClick={handleToggleSound}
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
              <span>Suara Orderan: {soundEnabled ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={handleTestSound}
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

          {activeTab === 'orders' && (
            <AdminOrdersTab
              orders={orders}
              isLoading={ordersLoading}
              updatingOrderId={updatingOrderId}
              blacklistingOrderId={blacklistingOrderId}
              onUpdateStatus={handleUpdateOrderStatus}
              onBlacklistCod={handleBlacklistCod}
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

          {(activeTab === 'settings' || activeTab === 'reviews') && (
            <div className="space-y-4">
              <div className="lg:hidden inline-flex items-center p-1 rounded-xl bg-white border border-black/5 shadow-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'settings'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Pengaturan Toko
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('reviews')}
                  className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeTab === 'reviews'
                      ? 'bg-[#003D29] text-white'
                      : 'text-[#4B5563]'
                  }`}
                >
                  Ulasan Pembeli
                </button>
              </div>
              {activeTab === 'reviews' ? (
                <AdminReviewsTab />
              ) : (
                <AdminSettingsTab
                  key={`${settings.delivery_base_fee}-${settings.delivery_per_km_fee}-${settings.max_delivery_km}-${settings.admin_whatsapp ?? ''}-${settings.pickup_gate_name ?? ''}-${settings.pickup_gate_lat ?? ''}-${settings.pickup_gate_lng ?? ''}-${String(settings.first_buyer_promo_enabled)}-${settings.first_buyer_promo_type ?? ''}-${settings.first_buyer_promo_value ?? ''}-${settings.first_buyer_promo_max_discount ?? ''}`}
                  settings={settings}
                  summary={todaySummary}
                  onToggleStoreOpen={handleToggleStoreOpen}
                  onSaveSettings={handleSaveStoreSettings}
                />
              )}
            </div>
          )}
        </main>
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
              activeTab === 'settings' || activeTab === 'reviews'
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
