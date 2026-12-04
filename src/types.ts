export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  email_verified: number;
  account_status?: 'active' | 'suspended';
  created_at?: string;
  isSuperAdmin: boolean;
}

export interface SecurityState {
  pinEnabled: boolean;
  hasPin: boolean;
  pinLength: number | null;
  autoLockMinutes: number;
  pinVerified: boolean;
  lockedUntil: number | null;
}

export interface SubscriptionState {
  plan: 'free' | 'pro';
  isPro: boolean;
  activationType: string | null;
  expiresAt: string | null;
  activatedAt: string | null;
  activatedBy: string | null;
}

export interface AuthMeResponse {
  authenticated: boolean;
  pinLocked: boolean;
  user: UserProfile;
  security: SecurityState;
  subscription: SubscriptionState | null;
}

export interface Store {
  id: string;
  user_id: string;
  name: string;
  slug: string;
  logo_url: string;
  description: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  currency: string;
  theme_accent: string;
  theme_style: 'minimal' | 'editorial' | 'dark';
  is_published: number;
  shipping_fee: number;
  free_shipping_threshold: number;
  cod_enabled: number;
  announcement_text: string;
  created_at: string;
}

export interface ProductImage {
  id: string;
  image_url: string;
  sort_order: number;
}

export interface ProductVariant {
  id: string;
  variant_name: string;
  variant_value: string;
  price_adjustment: number;
  stock_quantity: number;
}

export interface Product {
  id: string;
  store_id: string;
  user_id?: string;
  store_name?: string;
  store_currency?: string;
  title: string;
  description: string;
  price: number;
  discount_price: number | null;
  category: string;
  stock_quantity: number;
  is_available: number;
  created_at: string;
  images: ProductImage[];
  variants: ProductVariant[];
}

export interface Customer {
  id: string;
  store_id: string;
  store_name?: string;
  store_currency?: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  total_orders: number;
  total_spent: number;
  created_at: string;
}

export type OrderStatus = 'Pending' | 'Confirmed' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_title: string;
  variant_label: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface Order {
  id: string;
  store_id: string;
  store_name?: string;
  store_currency?: string;
  customer_id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  delivery_address: string;
  subtotal: number;
  shipping_fee: number;
  total_amount: number;
  payment_method: string;
  status: OrderStatus;
  stock_deducted: number;
  notes: string;
  created_at: string;
  items: OrderItem[];
}

export interface AnalyticsData {
  kpis: {
    totalSales: number;
    totalOrders: number;
    averageOrderValue: number;
    pendingOrders: number;
    deliveredOrders: number;
    totalProducts: number;
    totalCustomers: number;
  };
  revenueSeries: Array<{ period: string; revenue: number; orders: number }>;
  customerGrowth: Array<{ period: string; new_customers: number }>;
  bestSellingProducts: Array<{ product_title: string; units_sold: number; revenue: number }>;
  recentOrders: Array<{
    id: string;
    order_number: string;
    customer_name: string;
    total_amount: number;
    status: OrderStatus;
    created_at: string;
    store_currency: string;
  }>;
}

export interface ActivationCode {
  id: string;
  code: string;
  code_type: 'lifetime' | 'expiring' | 'one_time' | 'daily_one_time';
  duration_days: number | null;
  expires_at: string | null;
  max_uses: number;
  uses_count: number;
  is_revoked: number;
  revoked_at: string | null;
  created_by_email: string;
  notes: string;
  created_at: string;
  redeemed_by_emails?: string | null;
}

export interface AdminUserRow {
  id: string;
  full_name: string;
  email: string;
  email_verified: number;
  account_status: 'active' | 'suspended';
  created_at: string;
  stores_count: number;
  products_count: number;
  orders_count: number;
  subscription: SubscriptionState;
}

export interface CartItem {
  product: Product;
  variant: ProductVariant | null;
  quantity: number;
}
