export type DocType = 'TAX_INVOICE' | 'COUNTER_SALE' | 'ESTIMATE' | 'CREDIT_NOTE';
export type TaxMode = 'INTRA' | 'INTER'; // INTRA = CGST+SGST, INTER = IGST
export type PriceMode = 'INCLUSIVE' | 'EXCLUSIVE';
export type PricingTier = 'RETAIL' | 'WHOLESALE' | 'CLINIC_VIP';
export type ProductCategory =
  | 'Tablets & Capsules'
  | 'Syrups & Drops'
  | 'Cosmetics & Skincare'
  | 'Hair Care'
  | 'Surgicals & Devices';
export type PayMode = 'CASH' | 'UPI' | 'CARD' | 'BANK' | 'CREDIT';
export type PartyType = 'Patient' | 'Doctor / Clinic' | 'Wholesale';

export interface Product {
  id: number;
  name: string;
  brand: string;
  category: ProductCategory;
  hsn: string;
  gstRate: number; // 0, 5, 12, 18, 28
  purchaseUnit: string; // e.g., Box
  saleUnit: string; // e.g., Strip
  conversionFactor: number; // e.g., 10 Strips per Box
  currentStock: number; // stored in base saleUnit
  minStockAlert: number;
  purchasePrice: number; // per saleUnit (or base unit)
  mrp: number;
  salePrice: number; // Retail
  wholesalePrice: number;
  clinicPrice: number;
  batchNo: string;
  expiryDate: string; // YYYY-MM
  rack: string;
  barcode?: string;
  isRx: boolean;
  trackSerial: boolean;
}

export interface CartItem {
  key: string;
  productId: number | null;
  name: string;
  hsn: string;
  qty: number;
  selectedUnit: 'SALE' | 'PURCHASE';
  unitLabel: string;
  unitMultiplier: number; // 1 for saleUnit, conversionFactor for purchaseUnit
  rate: number;
  gstRate: number;
  itemDiscPct: number;
  batchNo: string;
  expiryDate: string;
  serialNo: string;
}

export interface LineCalcResult {
  gross: number;
  itemDiscAmount: number;
  afterItemDisc: number;
  billDiscAmount: number;
  netBeforeRound: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  lineTotal: number;
}

export interface BillSummary {
  subtotal: number;
  itemDiscountTotal: number;
  billDiscPct: number;
  billDiscountAmount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  exactTotal: number;
  roundOff: number;
  grandTotal: number;
  slabMap: Record<number, { rate: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }>;
}

export interface BillItem extends CartItem, LineCalcResult {}

export interface Bill {
  id: number;
  docNo: string;
  docType: DocType;
  dateIso: string; // YYYY-MM-DD
  dateDisplay: string;
  timeDisplay: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  customerAddress: string;
  doctorId: number | null;
  doctorName: string;
  referralPct: number;
  referralCommission: number;
  payMode: PayMode;
  paidAmount: number;
  balanceDue: number;
  taxMode: TaxMode;
  priceMode: PriceMode;
  isComposition: boolean;
  pricingTier: PricingTier;
  summary: BillSummary;
  items: BillItem[];
  convertedToInvoiceId?: number;
}

export interface PurchaseItem {
  productId: number | null;
  name: string;
  qty: number;
  selectedUnit: 'SALE' | 'PURCHASE';
  unitLabel: string;
  unitMultiplier: number;
  costRate: number;
  gstRate: number;
  batchNo: string;
  expiryDate: string;
  lineTotal: number;
}

export interface PurchasePayment {
  dateDisplay: string;
  amount: number;
  mode: Exclude<PayMode, 'CREDIT'>;
  ref: string;
}

export interface Purchase {
  id: number;
  supplierName: string;
  invoiceRef: string;
  dateIso: string;
  dateDisplay: string;
  payMode: PayMode;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: 'PAID' | 'DUE';
  notes: string;
  items: PurchaseItem[];
  payments: PurchasePayment[];
}

export interface KhataTxn {
  dateDisplay: string;
  type: 'OPENING' | 'BILL' | 'RETURN' | 'PAYMENT' | 'COMMISSION';
  amount: number;
  mode: string;
  note: string;
}

export interface CustomerParty {
  id: number;
  name: string;
  phone: string;
  type: PartyType;
  gstin: string;
  address: string;
  balance: number; // pending Udhaar
  commissionEarned: number;
  defaultReferralPct: number;
  txns: KhataTxn[];
}

export interface ShopSettings {
  shopName: string;
  phone: string;
  gstin: string;
  stateCode: string;
  dlNo: string;
  upiId: string;
  bankDetails: string;
  address: string;
  terms: string;
  logo: string;
  stamp: string;
  theme: 'light' | 'dark';
  defaultTaxMode: TaxMode;
  defaultPriceMode: PriceMode;
  isComposition: boolean;
  defaultGstRate: number;
  defaultPricingTier: PricingTier;
  tierLabels: { RETAIL: string; WHOLESALE: string; CLINIC_VIP: string };
  enableBatchExpiry: boolean;
  enableSerialTracking: boolean;
  enableKhata: boolean;
  enableBankQr: boolean;
  dailyDriveBackup: boolean;
  lastBackupDate: string;
}

export type UserRole = 'ADMIN' | 'STAFF';

export interface AuthState {
  username: string;
  password: string;
}

export interface StaffUser {
  id: number;
  username: string;
  password: string;
  displayName: string;
  role: 'STAFF';
  createdAt: string;
}

export type ExpenseCategory =
  | 'Shop Rent'
  | 'Electricity & Wi-Fi'
  | 'Staff Salary'
  | 'Delivery / Freight'
  | 'Tea & Petty Cash'
  | 'Packaging & Bags'
  | 'Maintenance'
  | 'Other';

export interface Expense {
  id: number;
  dateIso: string;
  dateDisplay: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  payMode: Exclude<PayMode, 'CREDIT'>;
  notes: string;
}

export interface PosDraft {
  items: CartItem[];
  billDiscPct: number;
  taxMode: TaxMode;
  priceMode: PriceMode;
  pricingTier: PricingTier;
  payMode: PayMode;
  paidAmountStr: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  doctorId: number | null;
  referralPct: number;
  editingBillId?: number | null;
}

export interface AppState {
  setupCompleted: boolean;
  auth: AuthState;
  staffUsers: StaffUser[];
  settings: ShopSettings;
  counters: Record<DocType, number>;
  products: Product[];
  customers: CustomerParty[];
  purchases: Purchase[];
  bills: Bill[];
  expenses: Expense[];
  cart: CartItem[];
  posDrafts?: Partial<Record<DocType, PosDraft>>;
  nextId: number;
}

export type LicensePlan = 'DAYS' | 'ANNUAL' | 'LIFETIME';

export interface LicensePayload {
  v: 1;
  machineId: string; // MC-XXXX-XXXX-XXXX or '*'
  plan: LicensePlan;
  days?: number;
  shopName: string;
  issuedAt: number;
  expiresAt: number | null; // null for LIFETIME
}

export interface StoredLicenseRecord {
  key: string;
  payload: LicensePayload;
  activatedAt: number;
}

export interface LicenseStatus {
  required: boolean;
  active: boolean;
  deviceId: string;
  reason?: 'NOT_ACTIVATED' | 'EXPIRED' | 'CLOCK_TAMPERED' | 'INVALID';
  payload?: LicensePayload;
  daysLeft?: number | null;
  clockTampered?: boolean;
}

