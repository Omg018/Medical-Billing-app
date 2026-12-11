import type { AppState } from '../types';
import { isSaleDocType, round2 } from './billing';

function filterMonth<T extends { dateIso: string }>(arr: T[], monthYm: string): T[] {
  if (!monthYm) return arr;
  return arr.filter((x) => x.dateIso.startsWith(monthYm));
}

export function generateGstr1Package(state: AppState, monthYm: string) {
  const bills = filterMonth(state.bills, monthYm);
  const invs = bills.filter((b) => isSaleDocType(b.docType));
  const cdnr = bills.filter((b) => b.docType === 'CREDIT_NOTE');

  const b2b = invs
    .filter((b) => Boolean(b.customerGstin))
    .map((b) => ({
      ctin: b.customerGstin,
      inum: b.docNo,
      idt: b.dateIso,
      val: b.summary.grandTotal,
      txval: b.summary.taxableAmount,
      camt: b.summary.cgst,
      samt: b.summary.sgst,
      iamt: b.summary.igst,
    }));

  const b2csMap: Record<string, { sply_ty: string; rt: number; txval: number; camt: number; samt: number; iamt: number }> = {};
  invs
    .filter((b) => !b.customerGstin)
    .forEach((b) => {
      Object.values(b.summary.slabMap).forEach((s) => {
        const key = `${b.taxMode}_${s.rate}`;
        if (!b2csMap[key]) {
          b2csMap[key] = { sply_ty: b.taxMode, rt: s.rate, txval: 0, camt: 0, samt: 0, iamt: 0 };
        }
        b2csMap[key].txval = round2(b2csMap[key].txval + s.taxable);
        b2csMap[key].camt = round2(b2csMap[key].camt + s.cgst);
        b2csMap[key].samt = round2(b2csMap[key].samt + s.sgst);
        b2csMap[key].iamt = round2(b2csMap[key].iamt + s.igst);
      });
    });

  const payload = {
    gstin: state.settings.gstin || 'UNREGISTERED',
    fp: monthYm || 'ALL',
    b2b,
    b2cs: Object.values(b2csMap),
    cdnr: cdnr.map((c) => ({
      nt_num: c.docNo,
      nt_dt: c.dateIso,
      val: c.summary.grandTotal,
      txval: c.summary.taxableAmount,
      camt: c.summary.cgst,
      samt: c.summary.sgst,
      iamt: c.summary.igst,
    })),
  };

  const csvRows = [
    ['Section', 'Doc No', 'Date', 'Party / GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'].join(','),
    ...invs.map((b) =>
      [
        b.customerGstin ? 'B2B' : 'B2CS',
        b.docNo,
        b.dateIso,
        `"${(b.customerGstin || b.customerName).replace(/"/g, '""')}"`,
        b.summary.taxableAmount,
        b.summary.cgst,
        b.summary.sgst,
        b.summary.igst,
        b.summary.grandTotal,
      ].join(',')
    ),
    ...cdnr.map((c) =>
      [
        'CDNR',
        c.docNo,
        c.dateIso,
        `"${(c.customerGstin || c.customerName).replace(/"/g, '""')}"`,
        -c.summary.taxableAmount,
        -c.summary.cgst,
        -c.summary.sgst,
        -c.summary.igst,
        -c.summary.grandTotal,
      ].join(',')
    ),
  ].join('\n');

  return { json: JSON.stringify(payload, null, 2), csv: csvRows };
}

export function generateGstr2Package(state: AppState, monthYm: string) {
  const purchases = filterMonth(state.purchases, monthYm);
  const rows = purchases.map((p) => {
    let taxable = 0;
    let itcGst = 0;
    p.items.forEach((it) => {
      const tx = round2(it.lineTotal / (1 + (it.gstRate || 0) / 100));
      taxable += tx;
      itcGst += round2(it.lineTotal - tx);
    });
    taxable = round2(taxable);
    itcGst = round2(itcGst);
    return {
      supplierName: p.supplierName,
      invoiceRef: p.invoiceRef || `PUR-${p.id}`,
      dateIso: p.dateIso,
      taxable,
      cgstItc: round2(itcGst / 2),
      sgstItc: round2(itcGst - round2(itcGst / 2)),
      total: p.totalAmount,
      status: p.status,
    };
  });

  const payload = {
    gstin: state.settings.gstin || 'UNREGISTERED',
    fp: monthYm || 'ALL',
    inwardSupplies: rows,
  };

  const csv = [
    ['Supplier', 'Invoice Ref', 'Date', 'Taxable', 'CGST ITC', 'SGST ITC', 'Total', 'Status'].join(','),
    ...rows.map((r) =>
      [`"${r.supplierName.replace(/"/g, '""')}"`, r.invoiceRef, r.dateIso, r.taxable, r.cgstItc, r.sgstItc, r.total, r.status].join(',')
    ),
  ].join('\n');

  return { json: JSON.stringify(payload, null, 2), csv };
}

export function generateGstr3BPackage(state: AppState, monthYm: string) {
  const bills = filterMonth(state.bills, monthYm);
  const invs = bills.filter((b) => isSaleDocType(b.docType));
  const returns = bills.filter((b) => b.docType === 'CREDIT_NOTE');

  const outTaxable = round2(
    invs.reduce((s, b) => s + b.summary.taxableAmount, 0) - returns.reduce((s, b) => s + b.summary.taxableAmount, 0)
  );
  const outCgst = round2(invs.reduce((s, b) => s + b.summary.cgst, 0) - returns.reduce((s, b) => s + b.summary.cgst, 0));
  const outSgst = round2(invs.reduce((s, b) => s + b.summary.sgst, 0) - returns.reduce((s, b) => s + b.summary.sgst, 0));
  const outIgst = round2(invs.reduce((s, b) => s + b.summary.igst, 0) - returns.reduce((s, b) => s + b.summary.igst, 0));

  const g2 = JSON.parse(generateGstr2Package(state, monthYm).json) as {
    inwardSupplies: Array<{ cgstItc: number; sgstItc: number }>;
  };
  const itcCgst = round2(g2.inwardSupplies.reduce((s, r) => s + r.cgstItc, 0));
  const itcSgst = round2(g2.inwardSupplies.reduce((s, r) => s + r.sgstItc, 0));

  const netPayableCgst = round2(Math.max(0, outCgst - itcCgst));
  const netPayableSgst = round2(Math.max(0, outSgst - itcSgst));
  const netPayableIgst = round2(Math.max(0, outIgst));

  const payload = {
    gstin: state.settings.gstin || 'UNREGISTERED',
    ret_period: monthYm || 'ALL',
    sup_details_3_1: {
      outward_taxable: outTaxable,
      igst: outIgst,
      cgst: outCgst,
      sgst: outSgst,
    },
    itc_elg_4: {
      cgst_itc: itcCgst,
      sgst_itc: itcSgst,
      igst_itc: 0,
    },
    net_tax_payable: {
      igst: netPayableIgst,
      cgst: netPayableCgst,
      sgst: netPayableSgst,
      total: round2(netPayableIgst + netPayableCgst + netPayableSgst),
    },
  };

  const csv = [
    ['Section', 'Taxable', 'IGST', 'CGST', 'SGST', 'Total Tax'].join(','),
    ['3.1 Outward Supplies (Net)', outTaxable, outIgst, outCgst, outSgst, round2(outIgst + outCgst + outSgst)].join(','),
    ['4. Eligible ITC (Purchases)', 0, 0, itcCgst, itcSgst, round2(itcCgst + itcSgst)].join(','),
    ['6.1 Net GST Payable', outTaxable, netPayableIgst, netPayableCgst, netPayableSgst, payload.net_tax_payable.total].join(','),
  ].join('\n');

  return { json: JSON.stringify(payload, null, 2), csv };
}

