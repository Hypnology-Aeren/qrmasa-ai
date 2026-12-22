export type UserRole = 'CUSTOMER' | 'RESTAURANT' | 'ADMIN';

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  CUSTOMER: 'Müşteri',
  RESTAURANT: 'Restoran',
  ADMIN: 'Yönetici',
};

export interface User {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  managedVenueId?: number | null;
  managedVenueName?: string | null;
  allergies: string[];
  dislikedIngredients: string[];
}

export interface SavedCard {
  id: number;
  card_holder: string;
  card_brand: string;
  masked_pan: string;
  last4: string;
  expiry_month: string;
  expiry_year: string;
}

export interface Venue {
  id: number;
  slug: string;
  name: string;
  description: string;
  address: string;
  phone?: string;
  cover_image?: string;
  coverImage?: string;
  table_count?: number;
  product_count?: number;
  is_open?: boolean;
  isOpen?: boolean;
}

export interface CafeTable {
  id: number;
  venue_id?: number;
  venue_slug?: string;
  venue_name?: string;
  is_active?: boolean;
  table_code?: string;
  tableCode?: string;
  table_name?: string;
  tableName?: string;
  capacity: number;
  qr_code_payload?: string;
  qrCodePayload?: string;
  active_session_token?: string | null;
  active_session_id?: number | null;
  total_amount?: number;
  paid_amount?: number;
  remaining_amount?: number;
  all_orders_served?: boolean;
}

export interface TableSession {
  id: number;
  sessionToken: string;
  shareCode?: string;
  status: 'OPEN' | 'PARTIALLY_PAID' | 'CLOSED';
  createdAt?: string;
}

export interface Category {
  id: number;
  venue_id: number;
  name: string;
  icon: string;
  sort_order: number;
}

export interface ProductIngredient {
  name: string;
  removable: boolean;
}

export interface ProductExtra {
  id: string;
  name: string;
  price: number;
}

export interface Product {
  id: number;
  venueId: number;
  categoryId: number;
  categoryName: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  stock: number;
  isAvailable: boolean;
  rawIsAvailable?: boolean;
  isPopular: boolean;
  orderCount: number;
  spiceLevel: number;
  satietyLevel: 'LIGHT' | 'MEDIUM' | 'FILLING';
  calories: number;
  prepTimeMinutes: number;
  dietaryTags: string[];
  allergens: string[];
  ingredients: ProductIngredient[];
  optionalExtras: ProductExtra[];
}

export interface CartItem {
  cartItemId: string;
  product: Product;
  quantity: number;
  removedIngredients: string[];
  addedExtras: ProductExtra[];
  itemNote: string;
  unitPrice: number;
  lineTotal: number;
}

export type OrderStatus = 'PENDING' | 'PREPARING' | 'READY' | 'SERVED' | 'CANCELLED';

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  productName: string;
  quantity: number;
  basePrice?: number;
  extrasPrice?: number;
  unitPrice: number;
  lineTotal: number;
  removedIngredients: string[];
  addedExtras: ProductExtra[];
  itemNote: string;
  isPaid: boolean;
}

export interface Order {
  id: number;
  venueId: number;
  tableSessionId: number;
  tableCode?: string;
  tableName?: string;
  sessionStatus?: 'OPEN' | 'PARTIALLY_PAID' | 'CLOSED';
  customerName: string;
  status: OrderStatus;
  note: string;
  cancelReason?: string;
  totalAmount: number;
  isPaid?: boolean;
  unpaidAmount?: number;
  sessionRemainingAmount?: number;
  paymentMethod?: 'CASH' | 'CARD' | 'MIXED' | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface PaymentRecord {
  id: number;
  payer_name: string;
  payment_mode: 'FULL' | 'EQUAL_SPLIT' | 'ITEM_SPLIT' | 'CUSTOM';
  split_info: Record<string, any>;
  amount: number;
  currency: string;
  provider?: string;
  status: string;
  masked_card: string;
  transaction_ref: string;
  completed_at: string;
}

export interface BillSummary {
  session: {
    id: number;
    sessionToken: string;
    shareCode?: string;
    status: string;
    venueId: number;
    venueName: string;
    tableId: number;
    tableCode: string;
    tableName: string;
  };
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  isFullyPaid: boolean;
  orders: Order[];
  unpaidItems: OrderItem[];
  payments: PaymentRecord[];
}

export interface AIRecommendationItem {
  product: Product;
  reason: string;
  suggestedRemovedIngredients: string[];
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  recommendations?: AIRecommendationItem[];
  provider?: string;
}

export interface VenueReview {
  id: number;
  venueId: number;
  venueName?: string;
  customerName: string;
  rating: number;
  comment: string;
  isHidden?: boolean;
  createdAt: string;
}

export interface VenueReviewSummary {
  averageRating: number;
  totalReviews: number;
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

export interface ServiceRequest {
  id: number;
  venueId: number;
  tableId: number;
  tableCode?: string;
  tableName?: string;
  requestType: 'WAITER' | 'WATER_NAPKIN' | 'BILL_CASH' | string;
  note: string;
  status: 'PENDING' | 'RESOLVED';
  createdAt: string;
  resolvedAt?: string | null;
}

export interface OrderHistoryItem {
  id: number;
  venueId: number;
  venueName: string;
  tableName: string;
  status: OrderStatus;
  note: string;
  cancelReason?: string;
  totalAmount: number;
  createdAt: string;
  items: Array<{
    id: number;
    productId: number;
    productName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    removedIngredients: string[];
    addedExtras: ProductExtra[];
  }>;
}
