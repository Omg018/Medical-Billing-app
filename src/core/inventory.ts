import type { AppState, PayMode, Product, Purchase, PurchaseItem } from '../types';
import { round2 } from './billing';

export type ExpiryStatus = 'EXPIRED' | 'NEAR_EXPIRY' | 'OK';

export function getExpiryStatus(expiryYm: string, refDate: Date = new Date()): ExpiryStatus {
  if (!expiryYm || !/^\d{4}-\d{2}$/.test(expiryYm)) return 'OK';
  const curYm = `${refDate.getFullYear()}-${String(refDate.getMonth() + 1).padStart(2, '0')}`;
  const future = new Date(refDate.getFullYear(), refDate.getMonth() + 3, 1);
  const nearYm = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}`;
  if (expiryYm <= curYm) return 'EXPIRED';
  if (expiryYm <= nearYm) return 'NEAR_EXPIRY';
  return 'OK';
}

export function saveProduct(state: AppState, data: Omit<Product, 'id'>, editId?: number): Product {
  const normalized: Omit<Product, 'id'> = {
    ...data,
    conversionFactor: Math.max(1, Number(data.conversionFactor || 1)),
    currentStock: Math.max(0, Number(data.currentStock || 0)),
    minStockAlert: Math.max(0, Number(data.minStockAlert || 0)),
    purchasePrice: Math.max(0, Number(data.purchasePrice || 0)),
    mrp: Math.max(0, Number(data.mrp || 0)),
    salePrice: Math.max(0, Number(data.salePrice || 0)),
    wholesalePrice: Math.max(0, Number(data.wholesalePrice || 0)),
    clinicPrice: Math.max(0, Number(data.clinicPrice || 0)),
    gstRate: Math.max(0, Number(data.gstRate || 0)),
  };

  if (editId != null) {
    const idx = state.products.findIndex((p) => p.id === editId);
    if (idx === -1) throw new Error('Product not found');
    const updated: Product = { id: editId, ...normalized };
    state.products[idx] = updated;
    return updated;
  }

  const created: Product = { id: state.nextId++, ...normalized };
  state.products.unshift(created);
  return created;
}

export function deleteProduct(state: AppState, productId: number): void {
  state.products = state.products.filter((p) => p.id !== productId);
}

export interface PurchaseInput {
  supplierName: string;
  invoiceRef: string;
  dateIso?: string;
  payMode: PayMode;
  paidAmount: number;
  notes: string;
  items: Omit<PurchaseItem, 'lineTotal'>[];
  autoCreateMissingProducts?: boolean;
  now?: Date;
}

function applyPurchaseItemsToStock(state: AppState, items: PurchaseItem[], sign: 1 | -1, autoCreate: boolean): void {
  for (const it of items) {
    const delta = round2(it.qty * Math.max(1, it.unitMultiplier || 1) * sign);
    let prod = it.productId != null ? state.products.find((p) => p.id === it.productId) : undefined;
    if (!prod && sign === 1 && autoCreate && it.name.trim()) {
      prod = state.products.find((p) => p.name.toLowerCase() === it.name.trim().toLowerCase());
      if (!prod) {
        prod = saveProduct(state, {
          name: it.name.trim(),
          brand: '',
          category: 'Tablets & Capsules',
          hsn: '',
          gstRate: it.gstRate,
          purchaseUnit: it.selectedUnit === 'PURCHASE' ? it.unitLabel : 'Box',
          saleUnit: it.selectedUnit === 'SALE' ? it.unitLabel : 'Strip',
          conversionFactor: Math.max(1, it.unitMultiplier || 1),
          currentStock: 0,
          minStockAlert: 5,
          purchasePrice: round2(it.costRate / Math.max(1, it.unitMultiplier || 1)),
          mrp: round2((it.costRate / Math.max(1, it.unitMultiplier || 1)) * 1.25),
          salePrice: round2((it.costRate / Math.max(1, it.unitMultiplier || 1)) * 1.2),
          wholesalePrice: 0,
          clinicPrice: 0,
          batchNo: it.batchNo,
          expiryDate: it.expiryDate,
          rack: '',
          isRx: false,
          trackSerial: false,
        });
      }
      it.productId = prod.id;
    }
    if (prod) {
      prod.currentStock = round2(Math.max(0, prod.currentStock + delta));
      if (sign === 1) {
        if (it.batchNo) prod.batchNo = it.batchNo;
        if (it.expiryDate) prod.expiryDate = it.expiryDate;
        const unitCost = round2(it.costRate / Math.max(1, it.unitMultiplier || 1));
        if (unitCost > 0) prod.purchasePrice = unitCost;
      }
    }
  }
}

export function createPurchase(state: AppState, input: PurchaseInput): Purchase {
  if (input.items.length === 0) throw new Error('Purchase must contain at least 1 item');

  const now = input.now || new Date();
  const dateIso = input.dateIso || now.toISOString().slice(0, 10);
  const dateDisplay = new Date(dateIso + 'T00:00:00').toLocaleDateString('en-IN');

  const items: PurchaseItem[] = input.items.map((it) => ({
    ...it,
    qty: Math.max(1, Number(it.qty || 1)),
    unitMultiplier: Math.max(1, Number(it.unitMultiplier || 1)),
    costRate: Math.max(0, Number(it.costRate || 0)),
    lineTotal: round2(Math.max(1, Number(it.qty || 1)) * Math.max(0, Number(it.costRate || 0))),
  }));

  const totalAmount = round2(items.reduce((s, it) => s + it.lineTotal, 0));
  const paidAmount =
    input.payMode === 'CREDIT'
      ? Math.max(0, Math.min(totalAmount, Number(input.paidAmount || 0)))
      : Math.max(0, Math.min(totalAmount, Number(input.paidAmount ?? totalAmount)));
  const balanceDue = round2(Math.max(0, totalAmount - paidAmount));
  const status: 'PAID' | 'DUE' = balanceDue <= 0.005 ? 'PAID' : 'DUE';

  applyPurchaseItemsToStock(state, items, 1, input.autoCreateMissingProducts !== false);

  const payments: Purchase['payments'] =
    paidAmount > 0 && input.payMode !== 'CREDIT'
      ? [{ dateDisplay, amount: paidAmount, mode: input.payMode, ref: input.invoiceRef }]
      : paidAmount > 0
        ? [{ dateDisplay, amount: paidAmount, mode: 'CASH', ref: 'Advance' }]
        : [];

  const purchase: Purchase = {
    id: state.nextId++,
    supplierName: input.supplierName.trim(),
    invoiceRef: input.invoiceRef.trim(),
    dateIso,
    dateDisplay,
    payMode: input.payMode,
    totalAmount,
    paidAmount,
    balanceDue,
    status,
    notes: input.notes.trim(),
    items,
    payments,
  };

  state.purchases.unshift(purchase);
  return purchase;
}

export function editPurchase(state: AppState, purchaseId: number, input: PurchaseInput): Purchase {
  const existing = state.purchases.find((p) => p.id === purchaseId);
  if (!existing) throw new Error('Purchase not found');

  // 1. Revert old purchase stock cleanly
  applyPurchaseItemsToStock(state, existing.items, -1, false);

  const dateIso = input.dateIso || existing.dateIso;
  const dateDisplay = new Date(dateIso + 'T00:00:00').toLocaleDateString('en-IN');

  const updatedItems: PurchaseItem[] = input.items.map((it) => ({
    ...it,
    qty: Math.max(1, Number(it.qty || 1)),
    unitMultiplier: Math.max(1, Number(it.unitMultiplier || 1)),
    costRate: Math.max(0, Number(it.costRate || 0)),
    lineTotal: round2(Math.max(1, Number(it.qty || 1)) * Math.max(0, Number(it.costRate || 0))),
  }));

  const totalAmount = round2(updatedItems.reduce((s, it) => s + it.lineTotal, 0));
  const paidAmount = Math.max(0, Math.min(totalAmount, Number(input.paidAmount ?? existing.paidAmount)));
  const balanceDue = round2(Math.max(0, totalAmount - paidAmount));
  const status: 'PAID' | 'DUE' = balanceDue <= 0.005 ? 'PAID' : 'DUE';

  // 2. Apply updated items to stock
  applyPurchaseItemsToStock(state, updatedItems, 1, input.autoCreateMissingProducts !== false);

  existing.supplierName = input.supplierName.trim();
  existing.invoiceRef = input.invoiceRef.trim();
  existing.dateIso = dateIso;
  existing.dateDisplay = dateDisplay;
  existing.payMode = input.payMode;
  existing.totalAmount = totalAmount;
  existing.paidAmount = paidAmount;
  existing.balanceDue = balanceDue;
  existing.status = status;
  existing.notes = input.notes.trim();
  existing.items = updatedItems;

  return existing;
}

export function payPurchaseDue(
  state: AppState,
  purchaseId: number,
  amount: number,
  mode: Exclude<PayMode, 'CREDIT'>,
  ref: string,
  now: Date = new Date()
): Purchase {
  const p = state.purchases.find((x) => x.id === purchaseId);
  if (!p) throw new Error('Purchase not found');
  const pay = round2(Math.max(0, Math.min(p.balanceDue, Number(amount || 0))));
  if (pay <= 0) throw new Error('Payment amount must be greater than zero');

  p.paidAmount = round2(p.paidAmount + pay);
  p.balanceDue = round2(Math.max(0, p.totalAmount - p.paidAmount));
  p.status = p.balanceDue <= 0.005 ? 'PAID' : 'DUE';
  p.payments.unshift({
    dateDisplay: now.toLocaleDateString('en-IN'),
    amount: pay,
    mode,
    ref: ref.trim(),
  });
  return p;
}

export function deletePurchase(state: AppState, purchaseId: number): void {
  const existing = state.purchases.find((p) => p.id === purchaseId);
  if (!existing) return;
  applyPurchaseItemsToStock(state, existing.items, -1, false);
  state.purchases = state.purchases.filter((p) => p.id !== purchaseId);
}

