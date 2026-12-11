import type { AppState } from '../types';
import { isSaleDocType, round2 } from './billing';
import { getExpiryStatus } from './inventory';

export type ReportId =
  | 'daily_sales'
  | 'item_sales'
  | 'category_sales'
  | 'profit_margin'
  | 'stock_valuation'
  | 'low_stock_shortbook'
  | 'expiry_report'
  | 'schedule_h_rx'
  | 'purchase_register'
  | 'supplier_dues'
  | 'khata_aging'
  | 'doctor_commission'
  | 'payment_collection'
  | 'expense_cashflow'
  | 'hsn_gst';

export interface ReportMeta {
  id: ReportId;
  title: string;
  desc: string;
}

export const REPORT_CATALOG: ReportMeta[] = [
  { id: 'daily_sales', title: '1. Daily Sales Summary', desc: 'Date-wise Invoices, Returns & Net Sales' },
  { id: 'item_sales', title: '2. Item-Wise Sales', desc: 'Top-selling medicines & cosmetics by qty & value' },
  { id: 'category_sales', title: '3. Category Sales & Stock', desc: 'Tablets, Syrups, Cosmetics, Hair & Surgicals' },
  { id: 'profit_margin', title: '4. Profit & Margin Report', desc: 'Estimated gross profit from purchase vs sale rate' },
  { id: 'stock_valuation', title: '5. Stock Valuation', desc: 'Inventory worth at Purchase Cost & Sale MRP' },
  { id: 'low_stock_shortbook', title: '6. Shortbook / Low Stock', desc: 'Items below min alert ready for reorder' },
  { id: 'expiry_report', title: '7. Near-Expiry & Expired', desc: 'Expired & <= 90-day batches with stock value' },
  { id: 'schedule_h_rx', title: '8. Schedule H (Rx) Register', desc: 'Compliance log of Rx medicine sales & doctors' },
  { id: 'purchase_register', title: '9. Purchase Register', desc: 'All distributor stock-in invoices & statuses' },
  { id: 'supplier_dues', title: '10. Supplier Outstanding Dues', desc: 'Pending distributor balances payable' },
  { id: 'khata_aging', title: '11. Customer Khata (Udhaar)', desc: 'Party-wise pending receivables & phones' },
  { id: 'doctor_commission', title: '12. Doctor Referral Comm.', desc: 'Clinic/Doctor referrals & earned commissions' },
  { id: 'payment_collection', title: '13. Payment Mode Collection', desc: 'Cash, UPI, Card, Bank & Khata breakdown' },
  { id: 'expense_cashflow', title: '14. Expenses & Net Cashflow', desc: 'Receipts minus purchases & daily expenses' },
  { id: 'hsn_gst', title: '15. HSN-Wise GST Summary', desc: 'HSN, Qty, Taxable, CGST, SGST, IGST for CA' },
];

export interface ReportOutput {
  title: string;
  kpis: Array<{ label: string; value: string }>;
  columns: string[];
  rows: string[][];
  csvContent: string;
}

const fmt = (n: number) => '₹' + Number(n || 0).toFixed(2);

function toCsv(columns: string[], rows: string[][]): string {
  const escCsv = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [columns.map(escCsv).join(','), ...rows.map((r) => r.map(escCsv).join(','))].join('\n');
}

export function buildReport(state: AppState, reportId: ReportId, monthYm: string = ''): ReportOutput {
  const byMonth = <T extends { dateIso: string }>(arr: T[]) =>
    monthYm ? arr.filter((x) => x.dateIso.startsWith(monthYm)) : arr;

  const periodBills = byMonth(state.bills);
  const periodPurchases = byMonth(state.purchases);
  const periodExpenses = byMonth(state.expenses);

  const invs = periodBills.filter((b) => isSaleDocType(b.docType));
  const returns = periodBills.filter((b) => b.docType === 'CREDIT_NOTE');

  const baseTitle = REPORT_CATALOG.find((r) => r.id === reportId)?.title || 'Report';
  let title = monthYm ? `${baseTitle} (${monthYm})` : baseTitle;
  let kpis: Array<{ label: string; value: string }> = [];
  let columns: string[] = [];
  let rows: string[][] = [];

  switch (reportId) {
    case 'daily_sales': {
      const byDay: Record<string, { inv: number; ret: number; sales: number; gst: number }> = {};
      invs.forEach((b) => {
        if (!byDay[b.dateIso]) byDay[b.dateIso] = { inv: 0, ret: 0, sales: 0, gst: 0 };
        byDay[b.dateIso].inv++;
        byDay[b.dateIso].sales += b.summary.grandTotal;
        byDay[b.dateIso].gst += b.summary.totalGst;
      });
      returns.forEach((b) => {
        if (!byDay[b.dateIso]) byDay[b.dateIso] = { inv: 0, ret: 0, sales: 0, gst: 0 };
        byDay[b.dateIso].ret++;
        byDay[b.dateIso].sales -= b.summary.grandTotal;
        byDay[b.dateIso].gst -= b.summary.totalGst;
      });
      const days = Object.keys(byDay).sort().reverse();
      columns = ['Date', 'Inv', 'Ret', 'Net Sales', 'Net GST'];
      rows = days.map((d) => [d, String(byDay[d].inv), String(byDay[d].ret), fmt(byDay[d].sales), fmt(byDay[d].gst)]);
      const total = days.reduce((s, d) => s + byDay[d].sales, 0);
      kpis = [
        { label: 'Days', value: String(days.length) },
        { label: 'Net Sales', value: fmt(total) },
      ];
      break;
    }

    case 'item_sales': {
      const map: Record<string, { qty: number; amt: number }> = {};
      invs.forEach((b) =>
        b.items.forEach((it) => {
          if (!map[it.name]) map[it.name] = { qty: 0, amt: 0 };
          map[it.name].qty += it.qty * Math.max(1, it.unitMultiplier || 1);
          map[it.name].amt += it.lineTotal;
        })
      );
      const sorted = Object.entries(map).sort((a, b) => b[1].amt - a[1].amt);
      columns = ['Item', 'Base Qty', 'Sales Amt'];
      rows = sorted.map(([n, v]) => [n, String(v.qty), fmt(v.amt)]);
      kpis = [
        { label: 'Items Sold', value: String(sorted.length) },
        { label: 'Gross Rev', value: fmt(sorted.reduce((s, [, v]) => s + v.amt, 0)) },
      ];
      break;
    }

    case 'category_sales': {
      const catStock: Record<string, { items: number; stockVal: number; sales: number }> = {};
      state.products.forEach((p) => {
        if (!catStock[p.category]) catStock[p.category] = { items: 0, stockVal: 0, sales: 0 };
        catStock[p.category].items++;
        catStock[p.category].stockVal += p.currentStock * p.salePrice;
      });
      invs.forEach((b) =>
        b.items.forEach((it) => {
          const prod = state.products.find((p) => p.id === it.productId);
          const cat = prod?.category || 'Tablets & Capsules';
          if (!catStock[cat]) catStock[cat] = { items: 0, stockVal: 0, sales: 0 };
          catStock[cat].sales += it.lineTotal;
        })
      );
      columns = ['Category', 'Items', 'Stock Value', 'Sales'];
      rows = Object.entries(catStock).map(([c, v]) => [c, String(v.items), fmt(v.stockVal), fmt(v.sales)]);
      kpis = [{ label: 'Categories', value: String(rows.length) }];
      break;
    }

    case 'profit_margin': {
      let totalRev = 0;
      let totalCost = 0;
      columns = ['Bill', 'Item', 'Sale', 'Cost', 'Profit'];
      invs.forEach((b) =>
        b.items.forEach((it) => {
          const prod = state.products.find((p) => p.id === it.productId);
          const unitCost = prod?.purchasePrice || it.rate * 0.75;
          const cost = round2(it.qty * Math.max(1, it.unitMultiplier || 1) * unitCost);
          const profit = round2(it.lineTotal - cost);
          totalRev += it.lineTotal;
          totalCost += cost;
          rows.push([b.docNo, it.name, fmt(it.lineTotal), fmt(cost), fmt(profit)]);
        })
      );
      const totalProfit = round2(totalRev - totalCost);
      const marginPct = totalRev > 0 ? round2((totalProfit / totalRev) * 100) : 0;
      kpis = [
        { label: 'Est. Profit', value: fmt(totalProfit) },
        { label: 'Margin %', value: `${marginPct}%` },
      ];
      break;
    }

    case 'stock_valuation': {
      let costVal = 0;
      let saleVal = 0;
      columns = ['Item', 'Stock', 'Cost Val', 'Sale Val'];
      rows = state.products.map((p) => {
        const cv = round2(p.currentStock * p.purchasePrice);
        const sv = round2(p.currentStock * p.salePrice);
        costVal += cv;
        saleVal += sv;
        return [p.name, `${p.currentStock} ${p.saleUnit}`, fmt(cv), fmt(sv)];
      });
      kpis = [
        { label: 'Cost Value', value: fmt(costVal) },
        { label: 'Sale Value', value: fmt(saleVal) },
      ];
      break;
    }

    case 'low_stock_shortbook': {
      const lows = state.products.filter((p) => p.currentStock <= p.minStockAlert);
      columns = ['Item', 'Rack', 'Stock', 'Min', 'Suggest Order'];
      rows = lows.map((p) => {
        const suggest = Math.max(p.minStockAlert * 2 - p.currentStock, p.conversionFactor);
        return [p.name, p.rack || '-', `${p.currentStock}`, String(p.minStockAlert), `${suggest} ${p.saleUnit}`];
      });
      kpis = [{ label: 'Shortage Items', value: String(lows.length) }];
      break;
    }

    case 'expiry_report': {
      const alerts = state.products
        .filter((p) => getExpiryStatus(p.expiryDate) !== 'OK')
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      columns = ['Item', 'Batch', 'Expiry', 'Status', 'Stock Val'];
      let val = 0;
      rows = alerts.map((p) => {
        const st = getExpiryStatus(p.expiryDate);
        const sv = round2(p.currentStock * p.purchasePrice);
        val += sv;
        return [p.name, p.batchNo || '-', p.expiryDate, st === 'EXPIRED' ? 'EXPIRED' : 'NEAR EXP', fmt(sv)];
      });
      kpis = [
        { label: 'Alert Batches', value: String(alerts.length) },
        { label: 'At-Risk Cost', value: fmt(val) },
      ];
      break;
    }

    case 'schedule_h_rx': {
      const rxIds = new Set(state.products.filter((p) => p.isRx).map((p) => p.id));
      columns = ['Date', 'Bill', 'Patient', 'Doctor', 'Rx Medicine', 'Qty'];
      invs.forEach((b) =>
        b.items.forEach((it) => {
          if (it.productId != null && rxIds.has(it.productId)) {
            rows.push([
              b.dateDisplay,
              b.docNo,
              b.customerName,
              b.doctorName || '-',
              `${it.name} (${it.batchNo || '-'})`,
              `${it.qty} ${it.unitLabel}`,
            ]);
          }
        })
      );
      kpis = [{ label: 'Rx Entries', value: String(rows.length) }];
      break;
    }

    case 'purchase_register': {
      columns = ['Date', 'Supplier', 'Ref', 'Total', 'Status'];
      rows = periodPurchases.map((p) => [p.dateDisplay, p.supplierName, p.invoiceRef || '-', fmt(p.totalAmount), p.status]);
      kpis = [
        { label: 'Bills', value: String(periodPurchases.length) },
        { label: 'Total', value: fmt(periodPurchases.reduce((s, p) => s + p.totalAmount, 0)) },
      ];
      break;
    }

    case 'supplier_dues': {
      const dues = periodPurchases.filter((p) => p.balanceDue > 0);
      columns = ['Supplier', 'Ref', 'Total', 'Paid', 'Due'];
      rows = dues.map((p) => [p.supplierName, p.invoiceRef || '-', fmt(p.totalAmount), fmt(p.paidAmount), fmt(p.balanceDue)]);
      kpis = [
        { label: 'Due Bills', value: String(dues.length) },
        { label: 'Total Due', value: fmt(dues.reduce((s, p) => s + p.balanceDue, 0)) },
      ];
      break;
    }

    case 'khata_aging': {
      const dues = state.customers.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance);
      columns = ['Party', 'Type', 'Phone', 'Pending Due'];
      rows = dues.map((c) => [c.name, c.type, c.phone || '-', fmt(c.balance)]);
      kpis = [
        { label: 'Pending Parties', value: String(dues.length) },
        { label: 'Total Udhaar', value: fmt(dues.reduce((s, c) => s + c.balance, 0)) },
      ];
      break;
    }

    case 'doctor_commission': {
      const drs = state.customers.filter((c) => c.type === 'Doctor / Clinic');
      columns = ['Doctor / Clinic', 'Phone', 'Default %', 'Earned'];
      rows = drs.map((d) => [d.name, d.phone || '-', `${d.defaultReferralPct}%`, fmt(d.commissionEarned)]);
      kpis = [
        { label: 'Doctors', value: String(drs.length) },
        { label: 'Total Comm.', value: fmt(drs.reduce((s, d) => s + d.commissionEarned, 0)) },
      ];
      break;
    }

    case 'payment_collection': {
      const modes: Record<string, number> = { CASH: 0, UPI: 0, CARD: 0, BANK: 0, CREDIT: 0 };
      invs.forEach((b) => {
        modes[b.payMode] = round2((modes[b.payMode] || 0) + b.summary.grandTotal);
      });
      columns = ['Mode', 'Amount'];
      rows = Object.entries(modes).map(([m, a]) => [m, fmt(a)]);
      kpis = [{ label: 'Total Billed', value: fmt(Object.values(modes).reduce((s, v) => s + v, 0)) }];
      break;
    }

    case 'expense_cashflow': {
      const totalReceipts = invs.reduce((s, b) => s + b.paidAmount, 0);
      const totalPurPaid = periodPurchases.reduce((s, p) => s + p.paidAmount, 0);
      const totalExp = periodExpenses.reduce((s, e) => s + e.amount, 0);
      const netCash = round2(totalReceipts - totalPurPaid - totalExp);
      columns = ['Date', 'Category', 'Title', 'Mode', 'Amount'];
      rows = periodExpenses.map((e) => [e.dateDisplay, e.category, e.title, e.payMode, fmt(e.amount)]);
      kpis = [
        { label: 'Total Expenses', value: fmt(totalExp) },
        { label: 'Net Cashflow', value: fmt(netCash) },
      ];
      break;
    }

    case 'hsn_gst': {
      const hsnMap: Record<string, { qty: number; taxable: number; cgst: number; sgst: number; igst: number }> = {};
      const add = (sign: 1 | -1, b: (typeof invs)[number]) => {
        b.items.forEach((it) => {
          const code = it.hsn || 'UNSET';
          if (!hsnMap[code]) hsnMap[code] = { qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
          hsnMap[code].qty += sign * it.qty;
          hsnMap[code].taxable = round2(hsnMap[code].taxable + sign * it.taxable);
          hsnMap[code].cgst = round2(hsnMap[code].cgst + sign * it.cgst);
          hsnMap[code].sgst = round2(hsnMap[code].sgst + sign * it.sgst);
          hsnMap[code].igst = round2(hsnMap[code].igst + sign * it.igst);
        });
      };
      invs.forEach((b) => add(1, b));
      returns.forEach((b) => add(-1, b));
      columns = ['HSN', 'Qty', 'Taxable', 'CGST', 'SGST', 'IGST'];
      rows = Object.entries(hsnMap).map(([h, v]) => [
        h,
        String(v.qty),
        fmt(v.taxable),
        fmt(v.cgst),
        fmt(v.sgst),
        fmt(v.igst),
      ]);
      kpis = [{ label: 'HSN Groups', value: String(rows.length) }];
      break;
    }
  }

  return {
    title,
    kpis,
    columns,
    rows,
    csvContent: toCsv(columns, rows),
  };
}

