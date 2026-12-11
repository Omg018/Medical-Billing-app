import QRCode from 'qrcode';
import { amountInWords, isSaleDocType } from './core/billing';
import type { Bill, ShopSettings } from './types';

const fmt = (n: number) => '₹' + Number(n || 0).toFixed(2);
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

export async function buildA4InvoiceHtml(bill: Bill, settings: ShopSettings): Promise<string> {
  let qrDataUrl = '';
  if (settings.enableBankQr && settings.upiId && bill.summary.grandTotal > 0 && isSaleDocType(bill.docType)) {
    const upiUri = `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(
      settings.shopName || 'MedCare'
    )}&am=${bill.summary.grandTotal.toFixed(2)}&cu=INR&tn=${encodeURIComponent(bill.docNo)}`;
    try {
      qrDataUrl = await QRCode.toDataURL(upiUri, { width: 110, margin: 1 });
    } catch {
      qrDataUrl = '';
    }
  }

  const docTitle =
    bill.docType === 'ESTIMATE'
      ? 'ESTIMATE / QUOTATION'
      : bill.docType === 'CREDIT_NOTE'
        ? 'CREDIT NOTE (SALES RETURN)'
        : bill.docType === 'COUNTER_SALE'
          ? bill.isComposition
            ? 'COUNTER BILL OF SUPPLY'
            : 'COUNTER SALE / TAX INVOICE'
          : bill.isComposition
            ? 'BILL OF SUPPLY'
            : 'TAX INVOICE';

  const taxColLabel = bill.isComposition ? 'GST' : bill.taxMode === 'INTER' ? 'IGST' : 'CGST+SGST';

  const innerBody = `
    <div class="a4-doc">
      <div class="a4-head">
        <div class="a4-shop">
          ${settings.logo ? `<img src="${settings.logo}" class="a4-logo" alt="Logo" />` : ''}
          <div>
            <div class="a4-shop-name">${esc(settings.shopName)}</div>
            ${settings.address ? `<div class="a4-sub">${esc(settings.address)}</div>` : ''}
            <div class="a4-sub">
              ${settings.phone ? `Ph: ${esc(settings.phone)}` : ''}
              ${settings.dlNo ? `${settings.phone ? ' • ' : ''}DL: ${esc(settings.dlNo)}` : ''}
            </div>
            ${settings.gstin ? `<div class="a4-sub"><strong>GSTIN:</strong> ${esc(settings.gstin)} ${settings.stateCode ? `(State: ${esc(settings.stateCode)})` : ''}</div>` : ''}
          </div>
        </div>
        <div class="a4-doc-meta">
          <div class="a4-doc-type">${docTitle}</div>
          <div><strong>No:</strong> ${esc(bill.docNo)}</div>
          <div><strong>Date:</strong> ${esc(bill.dateDisplay)} ${esc(bill.timeDisplay)}</div>
          <div><strong>Pay Mode:</strong> ${esc(bill.payMode)}</div>
        </div>
      </div>

      <div class="a4-party-bar">
        <div>
          <strong>Billed To:</strong> ${esc(bill.customerName)}
          ${bill.customerPhone ? ` • Ph: ${esc(bill.customerPhone)}` : ''}
          ${bill.customerGstin ? ` • GSTIN: ${esc(bill.customerGstin)}` : ''}
          ${bill.customerAddress ? `<div class="a4-sub">${esc(bill.customerAddress)}</div>` : ''}
        </div>
        <div style="text-align:right;">
          ${bill.doctorName ? `<div><strong>Rx By / Ref:</strong> ${esc(bill.doctorName)}</div>` : ''}
          <div><strong>Supply:</strong> ${bill.taxMode === 'INTER' ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}</div>
        </div>
      </div>

      <table class="a4-tbl">
        <thead>
          <tr>
            <th style="width:22px;">#</th>
            <th>Item</th>
            <th>Batch</th>
            <th>Expiry</th>
            <th>HSN</th>
            <th class="r">Qty</th>
            <th class="r">Rate</th>
            <th class="r">Disc%</th>
            <th class="r">Taxable</th>
            <th class="r">${taxColLabel}</th>
            <th class="r">Total</th>
          </tr>
        </thead>
        <tbody>
          ${bill.items
            .map((it, idx) => {
              const expFormatted = /^\d{4}-\d{2}$/.test(it.expiryDate || '')
                ? `${it.expiryDate.slice(5, 7)}/${it.expiryDate.slice(0, 4)}`
                : it.expiryDate || '-';
              return `<tr>
                <td>${idx + 1}</td>
                <td><strong>${esc(it.name)}</strong>${it.serialNo ? `<div class="a4-item-meta">SN:${esc(it.serialNo)}</div>` : ''}</td>
                <td>${esc(it.batchNo || '-')}</td>
                <td style="white-space:nowrap;">${esc(expFormatted)}</td>
                <td>${esc(it.hsn || '-')}</td>
                <td class="r">${it.qty} ${esc(it.unitLabel)}</td>
                <td class="r">${fmt(it.rate)}</td>
                <td class="r">${it.itemDiscPct ? it.itemDiscPct + '%' : '-'}</td>
                <td class="r">${fmt(it.taxable)}</td>
                <td class="r">${bill.isComposition ? '0%' : `${it.gstRate}% (${fmt(it.totalGst)})`}</td>
                <td class="r"><strong>${fmt(it.lineTotal)}</strong></td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>

      <div class="a4-foot">
        <div class="a4-foot-left">
          <div class="a4-words"><strong>Amount in Words:</strong> ${esc(amountInWords(bill.summary.grandTotal))}</div>
          ${
            qrDataUrl || settings.bankDetails || settings.upiId
              ? `<div class="a4-pay-box">
                  ${qrDataUrl ? `<img src="${qrDataUrl}" class="a4-qr" alt="UPI QR" />` : ''}
                  <div>
                    ${settings.upiId ? `<div><strong>UPI ID:</strong> ${esc(settings.upiId)}</div>` : ''}
                    ${settings.bankDetails ? `<div class="a4-sub">${esc(settings.bankDetails)}</div>` : ''}
                  </div>
                </div>`
              : ''
          }
          ${settings.terms ? `<div class="a4-terms"><strong>Terms:</strong> ${esc(settings.terms)}</div>` : ''}
        </div>

        <div class="a4-foot-right">
          <table class="a4-sum-tbl">
            <tr><td>Subtotal</td><td class="r">${fmt(bill.summary.subtotal)}</td></tr>
            ${bill.summary.itemDiscountTotal > 0 ? `<tr><td>Item Discount</td><td class="r">-${fmt(bill.summary.itemDiscountTotal)}</td></tr>` : ''}
            ${bill.summary.billDiscountAmount > 0 ? `<tr><td>Bill Disc (${bill.summary.billDiscPct}%)</td><td class="r">-${fmt(bill.summary.billDiscountAmount)}</td></tr>` : ''}
            <tr><td>Taxable Value</td><td class="r">${fmt(bill.summary.taxableAmount)}</td></tr>
            ${
              bill.isComposition
                ? ''
                : bill.taxMode === 'INTER'
                  ? `<tr><td>IGST</td><td class="r">${fmt(bill.summary.igst)}</td></tr>`
                  : `<tr><td>CGST</td><td class="r">${fmt(bill.summary.cgst)}</td></tr>
                     <tr><td>SGST</td><td class="r">${fmt(bill.summary.sgst)}</td></tr>`
            }
            ${Math.abs(bill.summary.roundOff) >= 0.005 ? `<tr><td>Round Off</td><td class="r">${bill.summary.roundOff >= 0 ? '+' : ''}${bill.summary.roundOff.toFixed(2)}</td></tr>` : ''}
            <tr class="a4-grand"><td>Grand Total</td><td class="r">${fmt(bill.summary.grandTotal)}</td></tr>
            ${bill.balanceDue > 0 ? `<tr><td>Paid / Due</td><td class="r">${fmt(bill.paidAmount)} / <strong style="color:#dc2626">${fmt(bill.balanceDue)}</strong></td></tr>` : ''}
          </table>
          <div class="a4-sign">
            ${settings.stamp ? `<img src="${settings.stamp}" class="a4-stamp" alt="Sign" />` : '<div style="height:36px;"></div>'}
            <div class="a4-sign-line">Authorized Signatory</div>
          </div>
        </div>
      </div>
    </div>
  `;

  return `<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: A4; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
    .a4-doc { width: 100%; border: 1px solid #cbd5e1; padding: 12px; box-sizing: border-box; }
    .a4-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 8px; gap: 12px; }
    .a4-shop { display: flex; gap: 10px; align-items: flex-start; }
    .a4-logo { height: 48px; width: 48px; object-fit: contain; border-radius: 6px; }
    .a4-shop-name { font-size: 16px; font-weight: 800; }
    .a4-sub { font-size: 10px; color: #334155; margin-top: 2px; }
    .a4-doc-meta { text-align: right; white-space: nowrap; font-size: 10.5px; }
    .a4-doc-type { font-size: 13px; font-weight: 800; color: #0f766e; margin-bottom: 3px; }
    .a4-party-bar { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-bottom: 1px solid #cbd5e1; font-size: 10.5px; }
    .a4-tbl { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 10px; }
    .a4-tbl th, .a4-tbl td { border: 1px solid #cbd5e1; padding: 5px; vertical-align: top; }
    .a4-tbl th { background: #f1f5f9; text-align: left; }
    .a4-item-meta { font-size: 9px; color: #475569; margin-top: 1px; }
    .r { text-align: right !important; }
    .a4-foot { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; margin-top: 8px; }
    .a4-foot-left { flex: 1; }
    .a4-words { font-size: 10.5px; margin-bottom: 8px; }
    .a4-pay-box { display: flex; gap: 8px; align-items: center; padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; margin-bottom: 6px; }
    .a4-qr { width: 72px; height: 72px; }
    .a4-terms { font-size: 9.5px; color: #475569; margin-top: 4px; }
    .a4-foot-right { width: 225px; }
    .a4-sum-tbl { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    .a4-sum-tbl td { padding: 2px 4px; }
    .a4-grand td { font-size: 13px; font-weight: 800; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a; padding: 5px 4px; }
    .a4-sign { text-align: right; margin-top: 10px; }
    .a4-stamp { height: 38px; object-fit: contain; }
    .a4-sign-line { border-top: 1px solid #64748b; font-size: 9.5px; padding-top: 2px; display: inline-block; min-width: 120px; text-align: center; }
  </style>
</head>
<body>${innerBody}</body>
</html>`;
}

