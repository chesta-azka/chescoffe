export type ProductCategory = 'Coffee' | 'Non-Coffee' | 'Literan';

export type TemperatureOption = 'Ice' | 'Hot';

export type SugarLevelOption =
  | 'Normal Sugar'
  | 'Less Sugar'
  | 'No Sugar'
  | 'Normal';

export type IceLevelOption =
  | 'Normal'
  | 'Normal Ice'
  | 'Less Ice'
  | 'No Ice'
  | 'Pisah Es';

export type ProductVariantId = 'cup' | '250ml' | '1liter';

export type ProductVariantType = 'CUP' | 'BOTTLE_250' | 'LITER_1';

export interface ProductVariant {
  id: ProductVariantId;
  type: ProductVariantType;
  label: string;
  price: number;
  compareAtPrice?: number | null;
  stock: number;
  isAvailable: boolean;
}

export interface AdminProductVariant extends ProductVariant {
  hpp: number;
}

export interface ProductOption {
  id: string;
  label: string;
  price_delta: number;
  type: 'temperature' | 'sugar' | 'addon';
  is_default?: boolean;
  is_available?: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  base_price: number;
  image_url: string;
  images?: string[];
  variants?: ProductVariant[];
  is_available: boolean;
  stock?: number;
  is_featured: boolean;
  sort_order: number;
  allowed_temperatures: TemperatureOption[];
  allowed_sugar_levels: SugarLevelOption[];
  addons: ProductOption[];
  created_at?: string;
  updated_at?: string;
}

export interface AdminProduct extends Omit<Product, 'variants'> {
  variants?: AdminProductVariant[];
}

export interface CartItem {
  cart_item_id: string;
  product_id: string;
  product_name: string;
  product_image: string;
  category: ProductCategory;
  variant_id?: ProductVariantId;
  variant_type?: ProductVariantType;
  variant_label?: string;
  base_price: number;
  temperature: TemperatureOption;
  sugar_level: SugarLevelOption;
  ice_level?: IceLevelOption;
  selected_addons: ProductOption[];
  note: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export type OrderStatus =
  | 'BELUM_BAYAR'
  | 'PENDING_COD'
  | 'CONFIRMED_COD'
  | 'PAID'
  | 'MENUNGGU'
  | 'DITERIMA'
  | 'DIBUAT'
  | 'SIAP_ANTAR'
  | 'SIAP_DIAMBIL'
  | 'DITERIMA_KURIR'
  | 'KURIR_JALAN'
  | 'SELESAI'
  | 'DIBATALKAN'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'PERLU_CEK_ADMIN'
  | 'STOK_HABIS_REFUND'
  | 'MENUNGGU_PEMBAYARAN'
  | 'PESANAN_MASUK'
  | 'LAGI_DIPACK'
  | 'SEDANG_DIRACIK'
  | 'DIANTAR_KURIR'
  | 'pending_payment'
  | 'confirmed'
  | 'brewing'
  | 'ready_for_pickup'
  | 'on_delivery'
  | 'completed'
  | 'cancelled';

export interface OrderCustomer {
  uid: string | null;
  is_member: boolean;
  name: string;
  phone: string;
  email?: string | null;
  delivery_address?: string;
  delivery_landmark?: string;
  lat?: number;
  lng?: number;
  distance_km?: number;
}

export interface Order {
  id: string;
  order_code: string;
  user_id?: string | null;
  customer_uid: string | null;
  is_member?: boolean;
  customer: OrderCustomer;
  fulfillment_type: 'pickup' | 'delivery';
  separate_ice?: boolean;
  items: CartItem[];
  subtotal: number;
  member_discount_rate: number;
  member_discount_amount: number;
  used_free_drink?: boolean;
  free_drink_discount_amount?: number;
  voucher_code?: string | null;
  voucher_discount_amount?: number;
  first_buyer_promo_amount?: number;
  shipping_subsidy_amount?: number;
  delivery_fee: number;
  grand_total: number;
  courier_tip?: number;
  totalHpp?: number;
  totalSubsidy?: number;
  estimatedProfit?: number;
  status: OrderStatus;
  payment_method: 'qris' | 'cod' | 'cash' | 'ewallet';
  payment_status?: 'UNPAID' | 'PAID' | 'COD_PENDING' | string;
  paymentStatus?: 'UNPAID' | 'PAID' | 'COD_PENDING' | string;
  payment_provider?: 'rbpay';
  payment_reference?: string;
  payment_url?: string | null;
  qris_string?: string | null;
  qris_image_url?: string | null;
  payment_expires_at?: string | number | null;
  paymentExpiresAt?: number | null;
  codExpiresAt?: number | null;
  stockLockedUntil?: number | null;
  paid_at?: string | null;
  deliveryProofPhoto?: string | null;
  courierNote?: string | null;
  courierDelayMinutes?: number;
  courierNoteUpdatedAt?: number | null;
  arrivedAtGate?: boolean;
  courierArrivedAtGate?: boolean;
  courierArrivedAtGateAt?: number | null;
  isManualOrder?: boolean;
  fiktifMarkedAt?: number | null;
  completedAt?: string | null;
  loyalty_stamp_awarded?: boolean;
  stampAwarded?: boolean;
  gift?: GiftOrderMeta | null;
  extra_crystal_ice?: boolean;
  crystal_ice_fee?: number;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface GiftOrderMeta {
  isGift: boolean;
  recipientName: string;
  cupMessage: string;
}

export interface StampHistoryEntry {
  id: string;
  delta: number;
  reason: string;
  orderCode?: string | null;
  actor?: string | null;
  createdAt: string;
}

export type AuditLogCategory = 'ORDER' | 'ADMIN' | 'SECURITY';

export interface AuditLogEntry {
  id: string;
  category: AuditLogCategory;
  action: string;
  actor: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  createdAtMs: number;
}

export interface LivePresenceUser {
  sessionId: string;
  uid: string | null;
  name: string;
  isGuest: boolean;
  currentPath: string;
  lastActive: number;
}

export interface AdminCustomerOrderSummary {
  orderCode: string;
  createdAt: string;
  grandTotal: number;
  status: string;
  itemSummary: string;
  paymentMethod: string;
}

export interface AdminCustomerRecord {
  uid: string;
  displayName: string;
  email: string;
  phone: string;
  photoURL: string | null;
  stamps: number;
  freeDrinksAvailable: number;
  totalOrders: number;
  totalSpent: number;
  isBlacklisted: boolean;
  lastSeenMs: number | null;
  createdAt: string | null;
  stampHistory: StampHistoryEntry[];
  orders: AdminCustomerOrderSummary[];
}

export type VoucherType = 'FIXED' | 'PERCENT' | 'FREE_ONGKIR';

export interface Voucher {
  code: string;
  type: VoucherType;
  value: number;
  maxDiscount: number | null;
  minOrder: number;
  quota: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  created_at?: string;
  updated_at?: string;
}

export type StoreMode = 'OPEN' | 'PICKUP_ONLY' | 'CLOSED';

export interface StoreSettings {
  id: string;
  store_name: string;
  tagline: string;
  is_open: boolean;
  store_mode?: StoreMode;
  open_hour: string;
  close_hour: string;
  address: string;
  member_discount_rate: number;
  min_order_delivery: number;
  delivery_base_fee: number;
  delivery_per_km_fee: number;
  max_delivery_km: number;
  store_lat: number;
  store_lng: number;
  pickup_gate_name?: string;
  pickup_gate_lat?: number;
  pickup_gate_lng?: number;
  first_buyer_promo_enabled?: boolean;
  first_buyer_promo_type?: 'FIXED' | 'PERCENT';
  first_buyer_promo_value?: number;
  first_buyer_promo_max_discount?: number;
  admin_whatsapp?: string;
  cod_max_amount?: number;
  announcement?: string;
  updated_at?: string;
}

export interface CourierLocation {
  order_id?: string;
  courier_id?: string;
  courier_name?: string;
  lat: number;
  lng: number;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  speed_kmh?: number;
  distance_remaining_km?: number;
  eta_minutes?: number;
  updatedAt?: number;
  updated_at?: number;
}

export interface UserLoyaltyProfile {
  uid: string;
  email: string;
  displayName: string;
  stamps: number;
  freeDrinksAvailable: number;
  welcomeBonusClaimed?: boolean;
  phone?: string;
  address?: string;
  landmark?: string;
  addressDetail?: import('@/lib/address').AddressDetail;
  savedLat?: number | null;
  savedLng?: number | null;
  photoURL?: string | null;
  emailVerified?: boolean;
  isBlacklisted?: boolean;
  lastSeenMs?: number | null;
  stamp_history?: StampHistoryEntry[];
  createdAt?: string | null;
}

export interface PublicCustomerReview {
  orderCode: string;
  maskedName: string;
  rating: number;
  comment: string;
  photoURL?: string | null;
  createdAtMs: number;
}

export interface PromoBanner {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}


