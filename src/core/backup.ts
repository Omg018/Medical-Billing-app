import type {
  AppState,
  CustomerParty,
  Product,
  ProductCategory,
} from '../types';
import { createFreshState } from './demoData';

export type BackupParseResult =
  | { ok: true; state: AppState }
  | { ok: false; error: string };

const CATEGORY_SET: Set<string> = new Set([
  'Tablets & Capsules',
  'Syrups & Drops',
  'Cosmetics & Skincare',
  'Hair Care',
  'Surgicals & Devices',
]);

function mapCategory(raw: unknown): ProductCategory {
  const s = String(raw || '').trim();
  if (CATEGORY_SET.has(s)) return s as ProductCategory;
  const lower = s.toLowerCase();
  if (lower.includes('syrup') || lower.includes('drop')) return 'Syrups & Drops';
  if (lower.includes('cosmetic') || lower.includes('skin')) return 'Cosmetics & Skincare';
  if (lower.includes('hair')) return 'Hair Care';
  if (lower.includes('surg') || lower.includes('device') || lower.includes('equip')) return 'Surgicals & Devices';
  return 'Tablets & Capsules';
}

function toNum(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeProduct(raw: Record<string, unknown>, idx: number): Product {
  const salePrice = toNum(raw.salePrice ?? raw.rate, 0);
  const mrp = toNum(raw.mrp, salePrice);
  const purchasePrice = toNum(raw.purchasePrice, Math.round(salePrice * 0.72 * 100) / 100);
  const saleUnit = String(raw.saleUnit ?? raw.unit ?? 'Strip').trim() || 'Strip';
  const purchaseUnit = String(raw.purchaseUnit ?? 'Box').trim() || 'Box';
  const conversionFactor = Math.max(1, toNum(raw.conversionFactor, 1));
  return {
    id: Math.max(1, Math.floor(toNum(raw.id, idx + 1))),
    name: String(raw.name || `Item ${idx + 1}`).trim(),
    brand: String(raw.brand ?? raw.cat ?? '').trim(),
    category: mapCategory(raw.category ?? raw.cat),
    hsn: String(raw.hsn ?? '3004').trim() || '3004',
    gstRate: Math.max(0, toNum(raw.gstRate ?? raw.gst, 12)),
    purchaseUnit,
    saleUnit,
    conversionFactor,
    currentStock: toNum(raw.currentStock ?? raw.stock, 0),
    minStockAlert: Math.max(0, toNum(raw.minStockAlert, 10)),
    purchasePrice,
    mrp,
    salePrice,
    wholesalePrice: toNum(raw.wholesalePrice, salePrice),
    clinicPrice: toNum(raw.clinicPrice, salePrice),
    batchNo: String(raw.batchNo ?? raw.batch ?? '').trim(),
    expiryDate: String(raw.expiryDate ?? raw.exp ?? '').trim(),
    rack: String(raw.rack ?? '').trim(),
    barcode: raw.barcode ? String(raw.barcode).trim() : '',
    isRx: Boolean(raw.isRx),
    trackSerial: Boolean(raw.trackSerial),
  };
}

function normalizeCustomer(raw: Record<string, unknown>, idx: number): CustomerParty {
  const rawType = String(raw.type ?? 'Patient');
  const type =
    rawType === 'Doctor / Clinic' || rawType === 'Wholesale'
      ? rawType
      : rawType.toLowerCase().includes('doc') || rawType.toLowerCase().includes('clinic')
        ? 'Doctor / Clinic'
        : rawType.toLowerCase().includes('whole')
          ? 'Wholesale'
          : 'Patient';
  return {
    id: Math.max(1, Math.floor(toNum(raw.id, idx + 1))),
    name: String(raw.name || `Party ${idx + 1}`).trim(),
    phone: String(raw.phone ?? '').trim(),
    type,
    gstin: String(raw.gstin ?? '').trim(),
    address: String(raw.address ?? '').trim(),
    balance: toNum(raw.balance ?? raw.bal, 0),
    commissionEarned: toNum(raw.commissionEarned, 0),
    defaultReferralPct: toNum(raw.defaultReferralPct, type === 'Doctor / Clinic' ? 5 : 0),
    txns: Array.isArray(raw.txns) ? raw.txns : [],
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Parses and validates a MedCare JSON backup string, handling UTF-8 BOM,
 * optional wrapper objects, GSTR/KeyGen mis-imports, and legacy prototype exports.
 */
export function parseMedCareBackupJson(rawJson: string): BackupParseResult {
  const cleaned = String(rawJson || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { ok: false, error: 'Selected JSON file is empty' };
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: 'Invalid JSON file (could not parse syntax)' };
  }

  if (Array.isArray(decoded)) {
    return { ok: false, error: 'This is a KeyGen / list JSON file, not a MedCare backup' };
  }
  if (!isPlainObject(decoded)) {
    return { ok: false, error: 'File is not a MedCare backup JSON object' };
  }

  let root: Record<string, unknown> = decoded;
  for (const wrapperKey of ['state', 'backup', 'data']) {
    const candidate = decoded[wrapperKey];
    if (
      isPlainObject(candidate) &&
      (Array.isArray(candidate.products) ||
        Array.isArray(candidate.bills) ||
        Array.isArray(candidate.customers) ||
        isPlainObject(candidate.settings))
    ) {
      root = candidate;
      break;
    }
  }

  if (
    root.form === 'GSTR-1' ||
    root.form === 'GSTR-2' ||
    root.form === 'GSTR-3B' ||
    Array.isArray(root.b2b) ||
    Array.isArray(root.b2cs) ||
    Array.isArray(root.inwardSupplies) ||
    isPlainObject(root.sup_details_3_1)
  ) {
    return { ok: false, error: 'This is a GSTR return JSON file, not a MedCare backup' };
  }

  const knownKeys = ['products', 'bills', 'customers', 'purchases', 'settings', 'counters'];
  const presentCount = knownKeys.filter((k) => k in root).length;
  const hasCoreCollection =
    Array.isArray(root.products) ||
    Array.isArray(root.bills) ||
    Array.isArray(root.customers) ||
    Array.isArray(root.purchases);

  if (presentCount < 2 || !hasCoreCollection) {
    return { ok: false, error: 'Selected JSON is not a valid MedCare backup file' };
  }

  const base = createFreshState();
  const rawSettings = isPlainObject(root.settings) ? root.settings : {};
  const rawAuth = isPlainObject(root.auth) ? root.auth : {};
  const rawCounters = isPlainObject(root.counters) ? root.counters : {};

  const products = Array.isArray(root.products)
    ? root.products.filter(isPlainObject).map((p, idx) => normalizeProduct(p, idx))
    : [];
  const customers = Array.isArray(root.customers)
    ? root.customers.filter(isPlainObject).map((c, idx) => normalizeCustomer(c, idx))
    : [];
  const bills = Array.isArray(root.bills) ? (root.bills as AppState['bills']) : [];
  const purchases = Array.isArray(root.purchases) ? (root.purchases as AppState['purchases']) : [];
  const expenses = Array.isArray(root.expenses) ? (root.expenses as AppState['expenses']) : [];
  const cart = Array.isArray(root.cart) ? (root.cart as AppState['cart']) : [];

  const maxExistingId = Math.max(
    1,
    ...products.map((p) => p.id),
    ...customers.map((c) => c.id),
    ...bills.map((b) => Number(b.id) || 0),
    ...purchases.map((p) => Number(p.id) || 0),
    ...expenses.map((e) => Number(e.id) || 0)
  );

  const normalized: AppState = {
    setupCompleted:
      typeof root.setupCompleted === 'boolean'
        ? root.setupCompleted
        : Boolean(rawSettings.shopName || products.length || bills.length),
    auth: {
      username: String(rawAuth.username || base.auth.username),
      password: String(rawAuth.password || base.auth.password),
    },
    staffUsers: Array.isArray(root.staffUsers)
      ? (root.staffUsers as AppState['staffUsers'])
      : base.staffUsers,
    settings: {
      ...base.settings,
      ...rawSettings,
      theme: rawSettings.theme === 'dark' ? 'dark' : 'light',
      tierLabels: {
        ...base.settings.tierLabels,
        ...(isPlainObject(rawSettings.tierLabels) ? (rawSettings.tierLabels as AppState['settings']['tierLabels']) : {}),
      },
    },
    counters: {
      TAX_INVOICE: Math.max(1, Math.floor(toNum(rawCounters.TAX_INVOICE, bills.length + 1))),
      COUNTER_SALE: Math.max(1, Math.floor(toNum(rawCounters.COUNTER_SALE, 1))),
      ESTIMATE: Math.max(1, Math.floor(toNum(rawCounters.ESTIMATE, 1))),
      CREDIT_NOTE: Math.max(1, Math.floor(toNum(rawCounters.CREDIT_NOTE, 1))),
    },
    products,
    customers,
    purchases,
    bills,
    expenses,
    cart,
    posDrafts: isPlainObject(root.posDrafts) ? (root.posDrafts as AppState['posDrafts']) : {},
    nextId: Math.max(maxExistingId + 1, Math.floor(toNum(root.nextId, maxExistingId + 1))),
  };

  return { ok: true, state: normalized };
}
