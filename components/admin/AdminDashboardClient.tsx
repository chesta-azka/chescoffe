'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Coffee,
  LayoutGrid,
  LogOut,
  ReceiptText,
  Settings2,
  Store,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { useAuth } from '@/context/AuthContext';
import { AdminGuard } from '@/components/AdminGuard';
import { AdminOrdersTab } from '@/components/admin/AdminOrdersTab';
import { AdminMenuTab } from '@/components/admin/AdminMenuTab';
import { AdminSettingsTab } from '@/components/admin/AdminSettingsTab';
import type { ProductFormValues } from '@/components/admin/AdminProductModal';
import { DEFAULT_PRODUCTS, DEFAULT_STORE_SETTINGS } from '@/lib/seed-data';
import { DEFAULT_ADDONS } from '@/lib/cart-utils';
import {
  computeTodaySummary,
  isIncomingOrderStatus,
  type AdminOrderItem,
  type AdminOrderRecord,
} from '@/lib/admin-utils';
import { playNewOrderBeep } from '@/lib/audio';
import { buildPublicTrackingPayload } from '@/lib/tracking';
import { computeNextLoyaltyAfterCompletedOrder } from '@/lib/courier-utils';
import type { OrderStatus, Product, StoreSettings } from '@/types';

type AdminTab = 'orders' | 'menu' | 'settings';

const TAB_META: Record<AdminTab, { title: string; subtitle: string }> = {
  orders: {
    title: 'Pesanan Masuk',
    subtitle: 'Monitor antrean pesanan realtime & proses ke mode kurir.',
  },
  menu: {
    title: 'Manajemen Menu',
    subtitle: 'Kelola stok harian, menu unggulan landing page, dan foto Cloudinary.',
  },
  settings: {
    title: 'Pengaturan Toko',
    subtitle: 'Ringkasan harian, status buka/tutup outlet, dan tarif ongkir.',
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
    delivery_fee: Number(data.delivery_fee ?? 0),
    grand_total: Number(data.grand_total ?? 0),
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
  const { user, signOut } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(Boolean(db));

  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(Boolean(db));

  const [settings, setSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS
  );

  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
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
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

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

        if (hasLoadedInitialOrdersRef.current) {
          const newlyArrived = nextOrders.filter(
            (o) =>
              isIncomingOrderStatus(o.status) &&
              !knownIncomingOrderIdsRef.current.has(o.order_code)
          );

          if (newlyArrived.length > 0) {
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

  // 2. Real-time Firestore listener for products
  useEffect(() => {
    if (!db) {
      return;
    }

    const productsQuery = query(
      collection(db, 'products'),
      orderBy('sort_order', 'asc')
    );

    const unsubscribe = onSnapshot(
      productsQuery,
      (snapshot) => {
        const list: Product[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ''),
            slug: String(data.slug ?? d.id),
            description: String(data.description ?? ''),
            category: (data.category as Product['category']) ?? 'Coffee',
            base_price: Number(data.base_price ?? 0),
            image_url: String(
              data.image_url ?? '/images/coffee-aren-latte.jpg'
            ),
            is_available: Boolean(data.is_available),
            is_featured: Boolean(data.is_featured),
            sort_order: Number(data.sort_order ?? 10),
            allowed_temperatures: Array.isArray(data.allowed_temperatures)
              ? data.allowed_temperatures
              : ['Ice', 'Hot'],
            allowed_sugar_levels: Array.isArray(data.allowed_sugar_levels)
              ? data.allowed_sugar_levels
              : ['Normal', 'Less Sugar', 'No Sugar'],
            addons: Array.isArray(data.addons) ? data.addons : DEFAULT_ADDONS,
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

    return () => unsubscribe();
  }, []);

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

  // Order status update handler
  const handleUpdateOrderStatus = async (
    orderCode: string,
    nextStatus: OrderStatus,
    redirectToCourier = false
  ) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    setUpdatingOrderId(orderCode);
    try {
      const matchedOrder = orders.find((o) => o.order_code === orderCode);
      let stampAwarded = false;

      if (nextStatus === 'SELESAI' && matchedOrder && !matchedOrder.loyalty_stamp_awarded) {
        const buyerUid =
          matchedOrder.user_id ||
          (matchedOrder.customer_uid && matchedOrder.customer_uid !== 'guest'
            ? matchedOrder.customer_uid
            : null);

        if (buyerUid) {
          try {
            const userRef = doc(db, 'users', buyerUid);
            await runTransaction(db, async (tx) => {
              const userSnap = await tx.get(userRef);
              if (!userSnap.exists()) return;
              const userData = userSnap.data() as {
                stamps?: number;
                freeDrinksAvailable?: number;
              };
              const nextLoyalty = computeNextLoyaltyAfterCompletedOrder(
                Number(userData.stamps ?? 0),
                Number(userData.freeDrinksAvailable ?? 0)
              );
              tx.update(userRef, {
                stamps: nextLoyalty.nextStamps,
                freeDrinksAvailable: nextLoyalty.nextFreeDrinksAvailable,
              });
            });
            stampAwarded = true;
          } catch (loyaltyErr) {
            console.warn('Loyalty stamp auto-increment skipped:', loyaltyErr);
          }
        }
      }

      await updateDoc(doc(db, 'orders', orderCode), {
        status: nextStatus,
        ...(nextStatus === 'SELESAI' ? { completedAt: serverTimestamp() } : {}),
        ...(stampAwarded ? { loyalty_stamp_awarded: true } : {}),
        updated_at: serverTimestamp(),
      });

      if (matchedOrder) {
        const publicPayload = buildPublicTrackingPayload({
          order_code: matchedOrder.order_code,
          customer_name: matchedOrder.customer_name,
          status: nextStatus,
          payment_method: matchedOrder.payment_method,
          delivery_lat: matchedOrder.delivery_lat,
          delivery_lng: matchedOrder.delivery_lng,
          distance_km: matchedOrder.distance_km,
          subtotal: matchedOrder.subtotal,
          member_discount_amount: matchedOrder.member_discount_amount,
          free_drink_discount_amount: matchedOrder.free_drink_discount_amount,
          delivery_fee: matchedOrder.delivery_fee,
          grand_total: matchedOrder.grand_total,
          deliveryProofPhoto: matchedOrder.deliveryProofPhoto,
          items_summary: matchedOrder.items_summary,
        });
        await setDoc(
          doc(db, 'public_tracking', orderCode),
          {
            ...publicPayload,
            ...(nextStatus === 'SELESAI'
              ? { completedAt: serverTimestamp() }
              : {}),
            updated_at: serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (redirectToCourier) {
        router.push(`/kurir/${encodeURIComponent(orderCode)}`);
      }
    } catch (err) {
      console.error('Update order status failed:', err);
      setActionError(
        'Gagal memperbarui status pesanan. Pastikan akun Google admin sudah terverifikasi.'
      );
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Menu toggle availability handler
  const handleToggleProductAvailability = async (product: Product) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    setTogglingProductId(product.id);
    try {
      await updateDoc(doc(db, 'products', product.id), {
        is_available: !product.is_available,
        updated_at: serverTimestamp(),
      });
    } catch (err) {
      console.error('Toggle product availability failed:', err);
      setActionError(`Gagal mengubah ketersediaan ${product.name}.`);
    } finally {
      setTogglingProductId(null);
    }
  };

  // Menu toggle featured (landing page) handler
  const handleToggleProductFeatured = async (product: Product) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    setTogglingFeaturedId(product.id);
    try {
      await updateDoc(doc(db, 'products', product.id), {
        is_featured: !product.is_featured,
        updated_at: serverTimestamp(),
      });
    } catch (err) {
      console.error('Toggle product featured failed:', err);
      setActionError(`Gagal mengubah status unggulan ${product.name}.`);
    } finally {
      setTogglingFeaturedId(null);
    }
  };

  // Menu create / edit handler
  const handleSaveProduct = async (values: ProductFormValues) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    if (values.id) {
      await updateDoc(doc(db, 'products', values.id), {
        name: values.name,
        slug: values.slug,
        description: values.description,
        category: values.category,
        base_price: values.base_price,
        image_url: values.image_url,
        is_available: values.is_available,
        is_featured: values.is_featured,
        sort_order: values.sort_order,
        updated_at: serverTimestamp(),
      });
    } else {
      const newDocId = values.slug;
      await setDoc(doc(db, 'products', newDocId), {
        name: values.name,
        slug: values.slug,
        description: values.description,
        category: values.category,
        base_price: values.base_price,
        image_url: values.image_url,
        is_available: values.is_available,
        is_featured: values.is_featured,
        sort_order: values.sort_order,
        allowed_temperatures: ['Ice', 'Hot'],
        allowed_sugar_levels: ['Normal', 'Less Sugar', 'No Sugar'],
        addons: DEFAULT_ADDONS,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
  };

  // Menu delete handler
  const handleDeleteProduct = async (productId: string) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    await deleteDoc(doc(db, 'products', productId));
  };

  // Seed default menu items when Firestore products collection is empty
  const handleSeedDefaultProducts = async () => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    for (const item of DEFAULT_PRODUCTS) {
      await setDoc(doc(db, 'products', item.id), {
        name: item.name,
        slug: item.slug,
        description: item.description,
        category: item.category,
        base_price: item.base_price,
        image_url: item.image_url,
        is_available: item.is_available,
        is_featured: Boolean(item.is_featured),
        sort_order: item.sort_order,
        allowed_temperatures: item.allowed_temperatures,
        allowed_sugar_levels: item.allowed_sugar_levels,
        addons: item.addons,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    }
  };

  // Toggle store open/close (writes full validated StoreSettings document)
  const handleToggleStoreOpen = async (nextOpen: boolean) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    await setDoc(doc(db, 'store_settings', 'main'), {
      store_name: settings.store_name || DEFAULT_STORE_SETTINGS.store_name,
      tagline: settings.tagline || DEFAULT_STORE_SETTINGS.tagline,
      is_open: nextOpen,
      open_hour: settings.open_hour || DEFAULT_STORE_SETTINGS.open_hour,
      close_hour: settings.close_hour || DEFAULT_STORE_SETTINGS.close_hour,
      address: settings.address || DEFAULT_STORE_SETTINGS.address,
      member_discount_rate:
        settings.member_discount_rate ??
        DEFAULT_STORE_SETTINGS.member_discount_rate,
      min_order_delivery:
        settings.min_order_delivery ??
        DEFAULT_STORE_SETTINGS.min_order_delivery,
      delivery_base_fee:
        settings.delivery_base_fee ?? DEFAULT_STORE_SETTINGS.delivery_base_fee,
      delivery_per_km_fee:
        settings.delivery_per_km_fee ??
        DEFAULT_STORE_SETTINGS.delivery_per_km_fee,
      max_delivery_km:
        settings.max_delivery_km ?? DEFAULT_STORE_SETTINGS.max_delivery_km,
      store_lat: settings.store_lat ?? DEFAULT_STORE_SETTINGS.store_lat,
      store_lng: settings.store_lng ?? DEFAULT_STORE_SETTINGS.store_lng,
      admin_whatsapp:
        settings.admin_whatsapp ?? DEFAULT_STORE_SETTINGS.admin_whatsapp,
      updated_at: serverTimestamp(),
    });
  };

  // Save shipping fees & admin WhatsApp
  const handleSaveStoreSettings = async (partial: {
    delivery_base_fee: number;
    delivery_per_km_fee: number;
    max_delivery_km: number;
    admin_whatsapp: string;
  }) => {
    setActionError(null);
    if (!db) {
      setActionError('Sambungan database Firebase sedang diputuskan.');
      return;
    }
    await setDoc(doc(db, 'store_settings', 'main'), {
      store_name: settings.store_name || DEFAULT_STORE_SETTINGS.store_name,
      tagline: settings.tagline || DEFAULT_STORE_SETTINGS.tagline,
      is_open: settings.is_open,
      open_hour: settings.open_hour || DEFAULT_STORE_SETTINGS.open_hour,
      close_hour: settings.close_hour || DEFAULT_STORE_SETTINGS.close_hour,
      address: settings.address || DEFAULT_STORE_SETTINGS.address,
      member_discount_rate:
        settings.member_discount_rate ??
        DEFAULT_STORE_SETTINGS.member_discount_rate,
      min_order_delivery:
        settings.min_order_delivery ??
        DEFAULT_STORE_SETTINGS.min_order_delivery,
      delivery_base_fee: partial.delivery_base_fee,
      delivery_per_km_fee: partial.delivery_per_km_fee,
      max_delivery_km: partial.max_delivery_km,
      store_lat: settings.store_lat ?? DEFAULT_STORE_SETTINGS.store_lat,
      store_lng: settings.store_lng ?? DEFAULT_STORE_SETTINGS.store_lng,
      admin_whatsapp: partial.admin_whatsapp,
      updated_at: serverTimestamp(),
    });
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playNewOrderBeep();
  };

  const currentTabMeta = TAB_META[activeTab];

  return (
    <div className="min-h-screen bg-[#F9FAF8] text-[#111827] flex flex-col lg:flex-row">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E5E7EB] z-40">
        {/* Sidebar Brand */}
        <div className="h-16 px-6 border-b border-[#E5E7EB] flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#006041] text-white flex items-center justify-center shrink-0">
            <Coffee className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-[-0.02em] text-[#111827]">
                CHESCOFFE
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#F9FAF8] border border-[#E5E7EB] text-[#4B5563]">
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
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F9FAF8] border border-[#E5E7EB] hover:border-[#006041]/30 transition-colors flex items-center justify-between text-left"
          >
            <span className="flex items-center gap-2 text-xs font-medium text-[#111827]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  settings.is_open ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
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
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
              activeTab === 'orders'
                ? 'bg-[#006041] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F9FAF8]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <ReceiptText className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Pesanan Masuk</span>
            </span>
            {todaySummary.pendingPackCount > 0 && (
              <span
                className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                  activeTab === 'orders'
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#B45309]/15 text-[#B45309]'
                }`}
              >
                {todaySummary.pendingPackCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
              activeTab === 'menu'
                ? 'bg-[#006041] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F9FAF8]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <LayoutGrid className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Manajemen Menu</span>
            </span>
            <span
              className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                activeTab === 'menu'
                  ? 'bg-white/15 text-white'
                  : 'bg-[#F9FAF8] border border-[#E5E7EB] text-[#4B5563]'
              }`}
            >
              {products.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`w-full h-11 px-3.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
              activeTab === 'settings'
                ? 'bg-[#006041] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F9FAF8]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Settings2 className="w-4 h-4 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Pengaturan Toko</span>
            </span>
          </button>
        </nav>

        {/* Sidebar Footer Controls */}
        <div className="p-4 border-t border-[#E5E7EB] space-y-2">
          <button
            type="button"
            onClick={handleToggleSound}
            aria-label={
              soundEnabled
                ? 'Matikan suara notifikasi pesanan'
                : 'Aktifkan suara notifikasi pesanan'
            }
            className="w-full h-9 px-3 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center justify-between"
          >
            <span className="inline-flex items-center gap-2">
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#15803D]" strokeWidth={1.5} />
              ) : (
                <VolumeX className="w-4 h-4 text-[#4B5563]" strokeWidth={1.5} />
              )}
              <span>Notifikasi Suara</span>
            </span>
            <span className="text-[11px] text-[#4B5563]">
              {soundEnabled ? 'Aktif' : 'Bisu'}
            </span>
          </button>

          <Link
            href="/"
            className="w-full h-9 px-3 rounded-lg bg-white border border-[#E5E7EB] text-xs font-medium text-[#111827] hover:border-[#006041]/40 transition-colors flex items-center gap-2"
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
              className="w-8 h-8 rounded-lg bg-[#F9FAF8] border border-[#E5E7EB] text-[#4B5563] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 transition-colors flex items-center justify-center shrink-0"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 min-h-screen">
        {/* Mobile Sticky Top Header */}
        <header className="lg:hidden sticky top-0 z-40 bg-[#F9FAF8]/95 backdrop-blur-sm border-b border-[#E5E7EB] px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#006041] text-white flex items-center justify-center shrink-0">
              <Coffee className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-[-0.02em] text-[#111827]">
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
              onClick={handleToggleSound}
              aria-label={
                soundEnabled
                  ? 'Matikan suara notifikasi pesanan'
                  : 'Aktifkan suara notifikasi pesanan'
              }
              className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] flex items-center justify-center"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#15803D]" strokeWidth={1.5} />
              ) : (
                <VolumeX className="w-4 h-4 text-[#4B5563]" strokeWidth={1.5} />
              )}
            </button>

            <Link
              href="/"
              aria-label="Buka Storefront"
              className="w-9 h-9 rounded-lg bg-white border border-[#E5E7EB] text-[#111827] flex items-center justify-center"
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
        <header className="hidden lg:flex sticky top-0 z-30 h-16 bg-[#F9FAF8]/95 backdrop-blur-sm border-b border-[#E5E7EB] px-8 items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base font-semibold tracking-[-0.02em] text-[#111827]">
              {currentTabMeta.title}
            </h1>
            <p className="text-xs text-[#4B5563] truncate">
              {currentTabMeta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-4 px-3.5 py-2 rounded-xl bg-white border border-[#E5E7EB] text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[#4B5563]">Order Hari Ini</span>
                <span className="font-mono tabular-nums font-semibold text-[#111827]">
                  {todaySummary.totalIncomingOrders}
                </span>
              </div>
              <span className="w-px h-3.5 bg-[#E5E5E0]" />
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
          <div className="bg-[#006041] text-white px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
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
              className="text-zinc-400 hover:text-white shrink-0"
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
              onUpdateStatus={handleUpdateOrderStatus}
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

          {activeTab === 'settings' && (
            <AdminSettingsTab
              key={`${settings.delivery_base_fee}-${settings.delivery_per_km_fee}-${settings.max_delivery_km}-${settings.admin_whatsapp ?? ''}`}
              settings={settings}
              summary={todaySummary}
              onToggleStoreOpen={handleToggleStoreOpen}
              onSaveSettings={handleSaveStoreSettings}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi Mobile Dashboard Admin"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-sm border-t border-[#E5E7EB] px-3 py-2"
      >
        <div className="grid grid-cols-3 gap-1.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`h-11 px-2 rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'orders'
                ? 'bg-[#006041] text-white'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <ReceiptText className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span className="truncate">Pesanan</span>
            {todaySummary.pendingPackCount > 0 && (
              <span
                className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                  activeTab === 'orders'
                    ? 'bg-[#B45309] text-white'
                    : 'bg-[#B45309]/15 text-[#B45309]'
                }`}
              >
                {todaySummary.pendingPackCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className={`h-11 px-2 rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'menu'
                ? 'bg-[#006041] text-white'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span className="truncate">Menu</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`h-11 px-2 rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'settings'
                ? 'bg-[#006041] text-white'
                : 'text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <Settings2 className="w-4 h-4 shrink-0" strokeWidth={1.5} />
            <span className="truncate">Toko</span>
          </button>
        </div>
      </nav>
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
