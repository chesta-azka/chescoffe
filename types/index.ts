export type ProductCategory = 'Coffee' | 'Non-Coffee' | 'Literan';

export type TemperatureOption = 'Ice' | 'Hot';

export type SugarLevelOption = 'Normal' | 'Less Sugar' | 'No Sugar';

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
  is_available: boolean;
  is_featured: boolean;
  sort_order: number;
  allowed_temperatures: TemperatureOption[];
  allowed_sugar_levels: SugarLevelOption[];
  addons: ProductOption[];
  created_at?: string;
  updated_at?: string;
}

export interface CartItem {
  cart_item_id: string;
  product_id: string;
  product_name: string;
  product_image: string;
  category: ProductCategory;
  base_price: number;
  temperature: TemperatureOption;
  sugar_level: SugarLevelOption;
  selected_addons: ProductOption[];
  note: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export type OrderStatus =
  | 'MENUNGGU'
  | 'DITERIMA'
  | 'DIBUAT'
  | 'DITERIMA_KURIR'
  | 'KURIR_JALAN'
  | 'SELESAI'
  | 'DIBATALKAN'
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
  items: CartItem[];
  subtotal: number;
  member_discount_rate: number;
  member_discount_amount: number;
  used_free_drink?: boolean;
  free_drink_discount_amount?: number;
  delivery_fee: number;
  grand_total: number;
  status: OrderStatus;
  payment_method: 'qris' | 'cod' | 'cash' | 'ewallet';
  payment_provider?: 'rbpay';
  payment_reference?: string;
  payment_url?: string | null;
  qris_string?: string | null;
  paid_at?: string | null;
  deliveryProofPhoto?: string | null;
  completedAt?: string | null;
  loyalty_stamp_awarded?: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface StoreSettings {
  id: string;
  store_name: string;
  tagline: string;
  is_open: boolean;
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
  admin_whatsapp?: string;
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
  createdAt?: string | null;
}

