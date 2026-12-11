import type {
  AppState,
  Bill,
  BillItem,
  BillSummary,
  CartItem,
  DocType,
  LineCalcResult,
  PayMode,
  PriceMode,
  PricingTier,
  Product,
  TaxMode,
} from '../types';

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function getTierUnitPrice(product: Product, tier: PricingTier, selectedUnit: 'SALE' | 'PURCHASE'): number {
  const base =
    tier === 'WHOLESALE' && product.wholesalePrice > 0
      ? product.wholesalePrice
      : tier === 'CLINIC_VIP' && product.clinicPrice > 0
        ? product.clinicPrice
        : product.salePrice;
  const mult = selectedUnit === 'PURCHASE' ? Math.max(1, product.conversionFactor || 1) : 1;
  return round2(base * mult);
}

export function calculateLineItem(
  item: CartItem,
  billDiscPct: number,
  taxMode: TaxMode,
  priceMode: PriceMode,
  isComposition: boolean
): LineCalcResult {
  const qty = Math.max(0, Number(item.qty || 0));
  const rate = Math.max(0, Number(item.rate || 0));
  const itemDiscPct = Math.min(100, Math.max(0, Number(item.itemDiscPct || 0)));
  const bDiscPct = Math.min(100, Math.max(0, Number(billDiscPct || 0)));
  const effectiveGst = isComposition ? 0 : Math.max(0, Number(item.gstRate || 0));

  const gross = round2(qty * rate);
  const itemDiscAmount = round2(gross * (itemDiscPct / 100));
  const afterItemDisc = round2(gross - itemDiscAmount);
  const billDiscAmount = round2(afterItemDisc * (bDiscPct / 100));
  const netAfterDisc = round2(afterItemDisc - billDiscAmount);

  let taxable = 0;
  let totalGst = 0;
  let lineTotal = 0;

  if (effectiveGst === 0) {
    taxable = netAfterDisc;
    totalGst = 0;
    lineTotal = netAfterDisc;
  } else if (priceMode === 'INCLUSIVE') {
    taxable = round2(netAfterDisc / (1 + effectiveGst / 100));
    totalGst = round2(netAfterDisc - taxable);
    lineTotal = netAfterDisc;
  } else {
    taxable = netAfterDisc;
    totalGst = round2(taxable * (effectiveGst / 100));
    lineTotal = round2(taxable + totalGst);
  }

  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (taxMode === 'INTER') {
    igst = totalGst;
  } else {
    cgst = round2(totalGst / 2);
    sgst = round2(totalGst - cgst);
  }

  return {
    gross,
    itemDiscAmount,
    afterItemDisc,
    billDiscAmount,
    netBeforeRound: lineTotal,
    taxable,
    cgst,
    sgst,
    igst,
    totalGst,
    lineTotal,
  };
}

export function calculateBillSummary(
  items: CartItem[],
  billDiscPct: number,
  taxMode: TaxMode,
  priceMode: PriceMode,
  isComposition: boolean
): { summary: BillSummary; computedItems: BillItem[] } {
  const bDisc = Math.min(100, Math.max(0, Number(billDiscPct || 0)));
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let billDiscountAmount = 0;
  let taxableAmount = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  let totalGst = 0;
  let exactTotal = 0;

  const slabMap: BillSummary['slabMap'] = {};
  const computedItems: BillItem[] = items.map((c) => {
    const calc = calculateLineItem(c, bDisc, taxMode, priceMode, isComposition);
    subtotal += calc.gross;
    itemDiscountTotal += calc.itemDiscAmount;
    billDiscountAmount += calc.billDiscAmount;
    taxableAmount += calc.taxable;
    cgst += calc.cgst;
    sgst += calc.sgst;
    igst += calc.igst;
    totalGst += calc.totalGst;
    exactTotal += calc.lineTotal;

    const slabRate = isComposition ? 0 : Number(c.gstRate || 0);
    if (!slabMap[slabRate]) {
      slabMap[slabRate] = { rate: slabRate, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
    }
    slabMap[slabRate].taxable = round2(slabMap[slabRate].taxable + calc.taxable);
    slabMap[slabRate].cgst = round2(slabMap[slabRate].cgst + calc.cgst);
    slabMap[slabRate].sgst = round2(slabMap[slabRate].sgst + calc.sgst);
    slabMap[slabRate].igst = round2(slabMap[slabRate].igst + calc.igst);
    slabMap[slabRate].total = round2(slabMap[slabRate].total + calc.lineTotal);

    return { ...c, ...calc };
  });

  exactTotal = round2(exactTotal);
  const grandTotal = Math.round(exactTotal);
  const roundOff = round2(grandTotal - exactTotal);

  return {
    summary: {
      subtotal: round2(subtotal),
      itemDiscountTotal: round2(itemDiscountTotal),
      billDiscPct: bDisc,
      billDiscountAmount: round2(billDiscountAmount),
      taxableAmount: round2(taxableAmount),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      totalGst: round2(totalGst),
      exactTotal,
      roundOff,
      grandTotal,
      slabMap,
    },
    computedItems,
  };
}

export function isSaleDocType(docType: DocType): boolean {
  return docType === 'TAX_INVOICE' || docType === 'COUNTER_SALE';
}

export function nextDocumentNo(state: AppState, docType: DocType): string {
  const seq = state.counters[docType] || 1;
  state.counters[docType] = seq + 1;
  const prefix =
    docType === 'ESTIMATE'
      ? 'EST'
      : docType === 'CREDIT_NOTE'
        ? 'CN'
        : docType === 'COUNTER_SALE'
          ? 'CS'
          : 'MED';
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}

export interface CreateDocInput {
  docType: DocType;
  items: CartItem[];
  billDiscPct: number;
  taxMode: TaxMode;
  priceMode: PriceMode;
  isComposition: boolean;
  pricingTier: PricingTier;
  payMode: PayMode;
  paidAmount?: number;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  customerAddress: string;
  doctorId: number | null;
  doctorName: string;
  referralPct: number;
  now?: Date;
}

export function createDocument(state: AppState, input: CreateDocInput): Bill {
  if (input.items.length === 0) {
    throw new Error('Cannot save an empty bill');
  }

  const { summary, computedItems } = calculateBillSummary(
    input.items,
    input.billDiscPct,
    input.taxMode,
    input.priceMode,
    input.isComposition
  );

  const now = input.now || new Date();
  const dateIso = now.toISOString().slice(0, 10);
  const dateDisplay = now.toLocaleDateString('en-IN');
  const timeDisplay = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const customerName = input.customerName.trim() || 'Walk-in Customer';
  const paidAmount =
    input.payMode === 'CREDIT'
      ? Math.max(0, Math.min(summary.grandTotal, Number(input.paidAmount ?? 0)))
      : input.paidAmount !== undefined
        ? Math.max(0, Math.min(summary.grandTotal, Number(input.paidAmount)))
        : summary.grandTotal;
  const balanceDue = round2(Math.max(0, summary.grandTotal - paidAmount));

  const refPct = Math.max(0, Math.min(100, Number(input.referralPct || 0)));
  const referralCommission =
    isSaleDocType(input.docType) && input.doctorId ? round2(summary.taxableAmount * (refPct / 100)) : 0;

  let resolvedCustomerId = input.customerId;

  // Apply Stock & Khata mutations ONLY for TAX_INVOICE / COUNTER_SALE and CREDIT_NOTE (never for ESTIMATE)
  if (isSaleDocType(input.docType)) {
    for (const line of computedItems) {
      if (line.productId != null) {
        const prod = state.products.find((p) => p.id === line.productId);
        if (prod) {
          const baseUnits = line.qty * Math.max(1, line.unitMultiplier || 1);
          prod.currentStock = round2(Math.max(0, prod.currentStock - baseUnits));
        }
      }
    }

    if (state.settings.enableKhata && balanceDue > 0) {
      let party =
        resolvedCustomerId != null
          ? state.customers.find((c) => c.id === resolvedCustomerId)
          : state.customers.find((c) => c.name.toLowerCase() === customerName.toLowerCase());
      if (!party) {
        party = {
          id: state.nextId++,
          name: customerName,
          phone: input.customerPhone.trim(),
          type: 'Patient',
          gstin: input.customerGstin.trim().toUpperCase(),
          address: input.customerAddress.trim(),
          balance: 0,
          commissionEarned: 0,
          defaultReferralPct: 0,
          txns: [],
        };
        state.customers.unshift(party);
      }
      resolvedCustomerId = party.id;
      party.balance = round2(party.balance + balanceDue);
      party.txns.unshift({
        dateDisplay,
        type: 'BILL',
        amount: balanceDue,
        mode: input.payMode,
        note: `Invoice Due`,
      });
    }

    if (input.doctorId != null && referralCommission > 0) {
      const dr = state.customers.find((c) => c.id === input.doctorId);
      if (dr) {
        dr.commissionEarned = round2(dr.commissionEarned + referralCommission);
        dr.txns.unshift({
          dateDisplay,
          type: 'COMMISSION',
          amount: referralCommission,
          mode: `${refPct}%`,
          note: `Referral on ${customerName}`,
        });
      }
    }
  } else if (input.docType === 'CREDIT_NOTE') {
    for (const line of computedItems) {
      if (line.productId != null) {
        const prod = state.products.find((p) => p.id === line.productId);
        if (prod) {
          const baseUnits = line.qty * Math.max(1, line.unitMultiplier || 1);
          prod.currentStock = round2(prod.currentStock + baseUnits);
        }
      }
    }

    if (state.settings.enableKhata && input.payMode === 'CREDIT') {
      const party =
        resolvedCustomerId != null
          ? state.customers.find((c) => c.id === resolvedCustomerId)
          : state.customers.find((c) => c.name.toLowerCase() === customerName.toLowerCase());
      if (party) {
        resolvedCustomerId = party.id;
        party.balance = round2(Math.max(0, party.balance - summary.grandTotal));
        party.txns.unshift({
          dateDisplay,
          type: 'RETURN',
          amount: summary.grandTotal,
          mode: 'CREDIT_NOTE',
          note: 'Sales Return Credit',
        });
      }
    }
  }

  const docNo = nextDocumentNo(state, input.docType);
  const bill: Bill = {
    id: state.nextId++,
    docNo,
    docType: input.docType,
    dateIso,
    dateDisplay,
    timeDisplay,
    customerId: resolvedCustomerId,
    customerName,
    customerPhone: input.customerPhone.trim(),
    customerGstin: input.customerGstin.trim().toUpperCase(),
    customerAddress: input.customerAddress.trim(),
    doctorId: input.doctorId,
    doctorName: input.doctorName.trim(),
    referralPct: refPct,
    referralCommission,
    payMode: input.payMode,
    paidAmount,
    balanceDue,
    taxMode: input.taxMode,
    priceMode: input.priceMode,
    isComposition: input.isComposition,
    pricingTier: input.pricingTier,
    summary,
    items: computedItems,
  };

  state.bills.unshift(bill);
  return bill;
}

function revertBillEffects(state: AppState, bill: Bill): void {
  if (isSaleDocType(bill.docType)) {
    for (const line of bill.items) {
      if (line.productId != null) {
        const prod = state.products.find((p) => p.id === line.productId);
        if (prod) {
          const baseUnits = line.qty * Math.max(1, line.unitMultiplier || 1);
          prod.currentStock = round2(prod.currentStock + baseUnits);
        }
      }
    }
    if (state.settings.enableKhata && bill.balanceDue > 0 && bill.customerId != null) {
      const party = state.customers.find((c) => c.id === bill.customerId);
      if (party) {
        party.balance = round2(Math.max(0, party.balance - bill.balanceDue));
        party.txns.unshift({
          dateDisplay: new Date().toLocaleDateString('en-IN'),
          type: 'RETURN',
          amount: bill.balanceDue,
          mode: 'REVERSAL',
          note: `Reverted ${bill.docNo}`,
        });
      }
    }
    if (bill.doctorId != null && bill.referralCommission > 0) {
      const dr = state.customers.find((c) => c.id === bill.doctorId);
      if (dr) {
        dr.commissionEarned = round2(Math.max(0, dr.commissionEarned - bill.referralCommission));
      }
    }
  } else if (bill.docType === 'CREDIT_NOTE') {
    for (const line of bill.items) {
      if (line.productId != null) {
        const prod = state.products.find((p) => p.id === line.productId);
        if (prod) {
          const baseUnits = line.qty * Math.max(1, line.unitMultiplier || 1);
          prod.currentStock = round2(Math.max(0, prod.currentStock - baseUnits));
        }
      }
    }
    if (state.settings.enableKhata && bill.payMode === 'CREDIT' && bill.customerId != null) {
      const party = state.customers.find((c) => c.id === bill.customerId);
      if (party) {
        party.balance = round2(party.balance + bill.summary.grandTotal);
      }
    }
  }
}

export function deleteBill(state: AppState, billId: number): void {
  const idx = state.bills.findIndex((b) => b.id === billId);
  if (idx === -1) return;
  const [bill] = state.bills.splice(idx, 1);
  revertBillEffects(state, bill);
  state.bills.forEach((b) => {
    if (b.convertedToInvoiceId === billId) {
      delete b.convertedToInvoiceId;
    }
  });
}

export function editBill(state: AppState, billId: number, input: Omit<CreateDocInput, 'now'>): Bill {
  const idx = state.bills.findIndex((b) => b.id === billId);
  if (idx === -1) throw new Error('Bill not found');
  const old = state.bills[idx];
  revertBillEffects(state, old);
  state.bills.splice(idx, 1);

  const sameType = input.docType === old.docType;
  const prevCounter = state.counters[input.docType] || 1;
  const updated = createDocument(state, input);
  state.bills.shift(); // remove prepended copy from index 0

  if (sameType) {
    state.counters[input.docType] = prevCounter;
    updated.docNo = old.docNo;
  }
  updated.id = old.id;
  updated.dateIso = old.dateIso;
  updated.dateDisplay = old.dateDisplay;
  updated.timeDisplay = old.timeDisplay;
  if (old.convertedToInvoiceId) {
    updated.convertedToInvoiceId = old.convertedToInvoiceId;
  }

  state.bills.splice(idx, 0, updated);
  return updated;
}

export function convertEstimateToInvoice(state: AppState, estimateId: number, now?: Date): Bill {
  const est = state.bills.find((b) => b.id === estimateId);
  if (!est) throw new Error('Estimate not found');
  if (est.docType !== 'ESTIMATE') throw new Error('Document is not an estimate');
  if (est.convertedToInvoiceId) throw new Error('Estimate already converted');

  const cartItems: CartItem[] = est.items.map((it) => ({
    key: it.key,
    productId: it.productId,
    name: it.name,
    hsn: it.hsn,
    qty: it.qty,
    selectedUnit: it.selectedUnit,
    unitLabel: it.unitLabel,
    unitMultiplier: it.unitMultiplier,
    rate: it.rate,
    gstRate: it.gstRate,
    itemDiscPct: it.itemDiscPct,
    batchNo: it.batchNo,
    expiryDate: it.expiryDate,
    serialNo: it.serialNo,
  }));

  const inv = createDocument(state, {
    docType: 'TAX_INVOICE',
    items: cartItems,
    billDiscPct: est.summary.billDiscPct,
    taxMode: est.taxMode,
    priceMode: est.priceMode,
    isComposition: est.isComposition,
    pricingTier: est.pricingTier,
    payMode: est.payMode,
    paidAmount: est.paidAmount,
    customerId: est.customerId,
    customerName: est.customerName,
    customerPhone: est.customerPhone,
    customerGstin: est.customerGstin,
    customerAddress: est.customerAddress,
    doctorId: est.doctorId,
    doctorName: est.doctorName,
    referralPct: est.referralPct,
    now,
  });

  est.convertedToInvoiceId = inv.id;
  return inv;
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsToWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
}

function intToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  let n = Math.floor(Math.abs(num));
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const rest = n % 100;

  if (crore > 0) parts.push(`${intToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(' ').trim();
}

export function amountInWords(amount: number): string {
  const rounded = Math.round(Math.max(0, amount));
  return `Rupees ${intToIndianWords(rounded)} Only`;
}

