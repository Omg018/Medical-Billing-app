import type { Product, PurchaseItem } from '../types';
import { round2 } from './billing';

export interface ParsedPurchaseImportResult {
  items: Omit<PurchaseItem, 'lineTotal'>[];
  matchedCount: number;
  newCount: number;
  warnings: string[];
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if ((ch === ',' || ch === '\t' || ch === ';') && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeExpiryYm(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  const m1 = s.match(/^(\d{2})[\/\-](\d{4})$/);
  if (m1) return `${m1[2]}-${m1[1]}`;
  const m2 = s.match(/^(\d{2})[\/\-](\d{2})$/);
  if (m2) return `20${m2[2]}-${m2[1]}`;
  return '';
}

export function parsePurchaseCsvOrText(rawText: string, existingProducts: Product[]): ParsedPurchaseImportResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: Omit<PurchaseItem, 'lineTotal'>[] = [];
  const warnings: string[] = [];
  let matchedCount = 0;
  let newCount = 0;

  if (lines.length === 0) {
    return { items, matchedCount, newCount, warnings: ['No lines found to import'] };
  }

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols.some((c) =>
    ['name', 'item', 'product', 'medicine', 'qty', 'quantity', 'rate', 'ptr', 'cost'].includes(c)
  );

  const findCol = (aliases: string[], fallbackIdx: number) => {
    if (!hasHeader) return fallbackIdx;
    const idx = firstCols.findIndex((h) => aliases.some((a) => h.includes(a)));
    return idx;
  };

  const nameIdx = findCol(['name', 'item', 'product', 'medicine'], 0);
  const qtyIdx = findCol(['qty', 'quantity'], 1);
  const rateIdx = findCol(['rate', 'ptr', 'cost', 'price'], 2);
  const batchIdx = findCol(['batch'], 3);
  const expIdx = findCol(['exp', 'expiry'], 4);
  const gstIdx = findCol(['gst', 'tax'], -1);
  const unitIdx = findCol(['unit', 'pack'], -1);
  const barcodeIdx = findCol(['barcode', 'ean', 'code'], -1);

  const startRow = hasHeader ? 1 : 0;
  for (let i = startRow; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const name = (nameIdx >= 0 ? cols[nameIdx] : cols[0] || '').trim();
    if (!name) {
      warnings.push(`Row ${i + 1}: Missing item name`);
      continue;
    }

    const qty = Math.max(1, Number((qtyIdx >= 0 ? cols[qtyIdx] : '1') || 1));
    const costRate = Math.max(0, Number((rateIdx >= 0 ? cols[rateIdx] : '0') || 0));
    const batchNo = batchIdx >= 0 ? (cols[batchIdx] || '').trim() : '';
    const expiryDate = expIdx >= 0 ? normalizeExpiryYm(cols[expIdx] || '') : '';
    const gstRate = gstIdx >= 0 ? Math.max(0, Number(cols[gstIdx] || 12)) : 12;
    const barcode = barcodeIdx >= 0 ? (cols[barcodeIdx] || '').trim() : '';
    const unitRaw = unitIdx >= 0 ? (cols[unitIdx] || '').trim() : '';

    const matched = existingProducts.find(
      (p) =>
        (barcode && p.barcode && p.barcode === barcode) ||
        p.name.toLowerCase() === name.toLowerCase()
    );

    if (matched) matchedCount++;
    else newCount++;

    const isPurUnit = matched && unitRaw.toLowerCase() === matched.purchaseUnit.toLowerCase();
    const selectedUnit: 'SALE' | 'PURCHASE' = isPurUnit ? 'PURCHASE' : 'SALE';
    const unitMultiplier = selectedUnit === 'PURCHASE' && matched ? matched.conversionFactor : 1;
    const unitLabel = unitRaw || matched?.saleUnit || 'Strip';

    items.push({
      productId: matched ? matched.id : null,
      name: matched ? matched.name : name,
      qty: round2(qty),
      selectedUnit,
      unitLabel,
      unitMultiplier,
      costRate: round2(costRate),
      gstRate: matched ? matched.gstRate : gstRate,
      batchNo,
      expiryDate,
    });
  }

  return { items, matchedCount, newCount, warnings };
}

export function generateSamplePurchaseCsv(): string {
  return [
    'Item Name,Qty,Cost Rate,Batch,Expiry,GST%,Unit',
    'Dolo 650mg Tablet,20,21.50,DL26-10,2028-06,12,Strip',
    'Pan-D Capsule,10,145.00,PD26-04,2027-11,12,Strip',
    'Cetaphil Gentle Skin Cleanser 250ml,6,465.00,CT-902,2028-09,18,Bottle',
  ].join('\n');
}

