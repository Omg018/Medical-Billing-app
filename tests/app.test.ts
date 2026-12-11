import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import nacl from 'tweetnacl';
import {
  amountInWords,
  calculateBillSummary,
  convertEstimateToInvoice,
  createDocument,
  deleteBill,
  editBill,
} from '../src/core/billing.ts';
import {
  createPurchase,
  deletePurchase,
  editPurchase,
  getExpiryStatus,
  payPurchaseDue,
  saveProduct,
} from '../src/core/inventory.ts';
import { recordKhataPayment, saveCustomerParty } from '../src/core/khata.ts';
import {
  addStaffUser,
  authenticateUser,
  changeCredentials,
  deleteStaffUser,
  getRoleCapabilities,
  updateStaffUser,
  verifyLogin,
} from '../src/core/auth.ts';
import {
  b64UrlToUint8,
  evaluateStoredLicense,
  uint8ToB64Url,
  utf8Encode,
  verifyActivationKey,
} from '../src/core/license.ts';
import { createFreshState, createSampleDemoData } from '../src/core/demoData.ts';
import { parseMedCareBackupJson } from '../src/core/backup.ts';
import { buildImportantNotifications } from '../src/core/notifications.ts';
import { searchOfflineCatalog } from '../src/core/catalog.ts';
import { addExpense, deleteExpense, editExpense } from '../src/core/expenses.ts';
import { parsePurchaseCsvOrText } from '../src/core/purchaseImport.ts';
import { buildReport, REPORT_CATALOG } from '../src/core/reports.ts';
import { generateGstr1Package, generateGstr2Package, generateGstr3BPackage } from '../src/core/gstr.ts';
import type { LicensePayload } from '../src/types.ts';

test('TC-01: Inclusive, Exclusive, Inter-State, Composition GST & Discount math', () => {
  const item = {
    key: '1',
    productId: null,
    name: 'Cetaphil',
    hsn: '3304',
    qty: 1,
    selectedUnit: 'SALE' as const,
    unitLabel: 'Bottle',
    unitMultiplier: 1,
    rate: 500,
    gstRate: 18,
    itemDiscPct: 0,
    batchNo: 'B1',
    expiryDate: '2028-01',
    serialNo: '',
  };

  // Inclusive Intra-state
  const inc = calculateBillSummary([item], 0, 'INTRA', 'INCLUSIVE', false).summary;
  assert.equal(inc.grandTotal, 500);
  assert.equal(inc.taxableAmount, 423.73);
  assert.equal(inc.totalGst, 76.27);
  assert.equal(Math.round((inc.cgst + inc.sgst) * 100) / 100, 76.27);
  assert.equal(inc.igst, 0);

  // Exclusive Inter-state
  const exc = calculateBillSummary([item], 0, 'INTER', 'EXCLUSIVE', false).summary;
  assert.equal(exc.taxableAmount, 500);
  assert.equal(exc.igst, 90);
  assert.equal(exc.grandTotal, 590);

  // Composition mode
  const comp = calculateBillSummary([item], 10, 'INTRA', 'EXCLUSIVE', true).summary;
  assert.equal(comp.totalGst, 0);
  assert.equal(comp.grandTotal, 450);

  // Amount in words
  assert.equal(amountInWords(1250), 'Rupees One Thousand Two Hundred Fifty Only');
});

test('TC-02 & TC-03: Dual-UOM stock deduction, Estimate isolation, Convert & Credit Note', () => {
  const st = createFreshState();
  const prod = saveProduct(st, {
    name: 'Dolo 650',
    brand: 'Micro',
    category: 'Tablets & Capsules',
    hsn: '3004',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Strip',
    conversionFactor: 10,
    currentStock: 50,
    minStockAlert: 5,
    purchasePrice: 20,
    mrp: 35,
    salePrice: 30,
    wholesalePrice: 25,
    clinicPrice: 28,
    batchNo: 'D1',
    expiryDate: '2028-05',
    rack: 'A1',
    isRx: false,
    trackSerial: false,
  });

  // Estimate must NOT deduct stock
  const est = createDocument(st, {
    docType: 'ESTIMATE',
    items: [
      {
        key: 'e1',
        productId: prod.id,
        name: prod.name,
        hsn: prod.hsn,
        qty: 2,
        selectedUnit: 'PURCHASE',
        unitLabel: 'Box',
        unitMultiplier: 10,
        rate: 300,
        gstRate: 12,
        itemDiscPct: 0,
        batchNo: 'D1',
        expiryDate: '2028-05',
        serialNo: '',
      },
    ],
    billDiscPct: 0,
    taxMode: 'INTRA',
    priceMode: 'INCLUSIVE',
    isComposition: false,
    pricingTier: 'RETAIL',
    payMode: 'CASH',
    customerId: null,
    customerName: 'Walk-in',
    customerPhone: '',
    customerGstin: '',
    customerAddress: '',
    doctorId: null,
    doctorName: '',
    referralPct: 0,
  });
  assert.equal(prod.currentStock, 50);

  // Convert Estimate -> Tax Invoice deducts 2 Boxes = 20 Strips -> 30 left
  const inv = convertEstimateToInvoice(st, est.id);
  assert.equal(inv.docType, 'TAX_INVOICE');
  assert.equal(prod.currentStock, 30);

  // Sales Return (Credit Note) for 5 Strips restocks to 35
  createDocument(st, {
    docType: 'CREDIT_NOTE',
    items: [
      {
        key: 'c1',
        productId: prod.id,
        name: prod.name,
        hsn: prod.hsn,
        qty: 5,
        selectedUnit: 'SALE',
        unitLabel: 'Strip',
        unitMultiplier: 1,
        rate: 30,
        gstRate: 12,
        itemDiscPct: 0,
        batchNo: 'D1',
        expiryDate: '2028-05',
        serialNo: '',
      },
    ],
    billDiscPct: 0,
    taxMode: 'INTRA',
    priceMode: 'INCLUSIVE',
    isComposition: false,
    pricingTier: 'RETAIL',
    payMode: 'CASH',
    customerId: null,
    customerName: 'Walk-in',
    customerPhone: '',
    customerGstin: '',
    customerAddress: '',
    doctorId: null,
    doctorName: '',
    referralPct: 0,
  });
  assert.equal(prod.currentStock, 35);
});

test('TC-04 & TC-05: Expiry detection and Purchase add, edit, pay due, delete', () => {
  const ref = new Date('2026-06-15T00:00:00Z');
  assert.equal(getExpiryStatus('2026-06', ref), 'EXPIRED');
  assert.equal(getExpiryStatus('2026-08', ref), 'NEAR_EXPIRY');
  assert.equal(getExpiryStatus('2027-01', ref), 'OK');

  const st = createFreshState();
  const prod = saveProduct(st, {
    name: 'Amox 500',
    brand: 'Cipla',
    category: 'Tablets & Capsules',
    hsn: '3004',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Strip',
    conversionFactor: 10,
    currentStock: 10,
    minStockAlert: 5,
    purchasePrice: 50,
    mrp: 80,
    salePrice: 75,
    wholesalePrice: 65,
    clinicPrice: 70,
    batchNo: 'OLD',
    expiryDate: '2027-01',
    rack: 'B1',
    isRx: true,
    trackSerial: false,
  });

  const pur = createPurchase(st, {
    supplierName: 'Apollo Dist',
    invoiceRef: 'INV-101',
    payMode: 'CREDIT',
    paidAmount: 200,
    notes: '',
    items: [
      {
        productId: prod.id,
        name: prod.name,
        qty: 3,
        selectedUnit: 'PURCHASE',
        unitLabel: 'Box',
        unitMultiplier: 10,
        costRate: 500,
        gstRate: 12,
        batchNo: 'NEW-B1',
        expiryDate: '2028-04',
      },
    ],
  });
  assert.equal(prod.currentStock, 40); // 10 + 30
  assert.equal(pur.totalAmount, 1500);
  assert.equal(pur.balanceDue, 1300);
  assert.equal(pur.status, 'DUE');

  // Edit purchase to 2 Boxes (20 Strips) -> stock becomes 10 + 20 = 30
  editPurchase(st, pur.id, {
    supplierName: 'Apollo Dist',
    invoiceRef: 'INV-101',
    payMode: 'CREDIT',
    paidAmount: 200,
    notes: 'Updated',
    items: [
      {
        productId: prod.id,
        name: prod.name,
        qty: 2,
        selectedUnit: 'PURCHASE',
        unitLabel: 'Box',
        unitMultiplier: 10,
        costRate: 500,
        gstRate: 12,
        batchNo: 'NEW-B2',
        expiryDate: '2028-06',
      },
    ],
  });
  assert.equal(prod.currentStock, 30);
  assert.equal(pur.totalAmount, 1000);
  assert.equal(pur.balanceDue, 800);

  // Pay due completely
  payPurchaseDue(st, pur.id, 800, 'UPI', 'UTR-99');
  assert.equal(pur.balanceDue, 0);
  assert.equal(pur.status, 'PAID');

  // Delete purchase -> deducts 20 -> back to 10
  deletePurchase(st, pur.id);
  assert.equal(prod.currentStock, 10);
});

test('TC-06 & TC-09: Khata balance, Doctor commission, Login & Password change', () => {
  const st = createFreshState();
  const dr = saveCustomerParty(st, {
    name: 'Dr. Rao',
    phone: '9999999999',
    type: 'Doctor / Clinic',
    gstin: '',
    address: '',
    balance: 0,
    defaultReferralPct: 10,
  });
  const cust = saveCustomerParty(st, {
    name: 'Suresh',
    phone: '8888888888',
    type: 'Patient',
    gstin: '',
    address: '',
    balance: 100,
    defaultReferralPct: 0,
  });

  createDocument(st, {
    docType: 'TAX_INVOICE',
    items: [
      {
        key: 'k1',
        productId: null,
        name: 'Cream',
        hsn: '3304',
        qty: 1,
        selectedUnit: 'SALE',
        unitLabel: 'Tube',
        unitMultiplier: 1,
        rate: 200,
        gstRate: 0,
        itemDiscPct: 0,
        batchNo: '',
        expiryDate: '',
        serialNo: '',
      },
    ],
    billDiscPct: 0,
    taxMode: 'INTRA',
    priceMode: 'INCLUSIVE',
    isComposition: false,
    pricingTier: 'RETAIL',
    payMode: 'CREDIT',
    paidAmount: 0,
    customerId: cust.id,
    customerName: cust.name,
    customerPhone: cust.phone,
    customerGstin: '',
    customerAddress: '',
    doctorId: dr.id,
    doctorName: dr.name,
    referralPct: 10,
  });

  assert.equal(cust.balance, 300);
  assert.equal(dr.commissionEarned, 20);
  recordKhataPayment(st, cust.id, 150, 'CASH', 'Part payment');
  assert.equal(cust.balance, 150);

  // Auth checks
  assert.equal(verifyLogin(st, 'admin', '1234'), true);
  assert.equal(changeCredentials(st, 'wrong', 'admin2', '9999').ok, false);
  assert.equal(changeCredentials(st, '1234', 'owner', '5678').ok, true);
  assert.equal(verifyLogin(st, 'owner', '5678'), true);
});

test('TC-10: Offline Ed25519 VCK1 license signing, verification, expiry & clock-rollback guard', () => {
  const keypairPath = path.resolve(process.cwd(), 'private-keys', 'ed25519-keypair.json');
  const kp = JSON.parse(fs.readFileSync(keypairPath, 'utf8'));
  const sk = b64UrlToUint8(kp.secretKeyB64Url);

  const signPayload = (payload: LicensePayload) => {
    const pBytes = utf8Encode(JSON.stringify(payload));
    const sig = nacl.sign.detached(pBytes, sk);
    return `VCK1.${uint8ToB64Url(pBytes)}.${uint8ToB64Url(sig)}`;
  };

  const now = 1_780_000_000_000;
  const deviceId = 'MC-ABCD-1234-EF56';

  // Valid 30-day key
  const daysKey = signPayload({
    v: 1,
    machineId: deviceId,
    plan: 'DAYS',
    days: 30,
    shopName: 'Sai MedCare',
    issuedAt: now,
    expiresAt: now + 30 * 86_400_000,
  });
  assert.equal(verifyActivationKey(daysKey, deviceId, now).valid, true);
  assert.equal(verifyActivationKey(daysKey, 'MC-9999-9999-9999', now).valid, false);

  // Valid 1-Year (365 Days) key
  const annualKey = signPayload({
    v: 1,
    machineId: deviceId,
    plan: 'ANNUAL',
    days: 365,
    shopName: 'Sai MedCare',
    issuedAt: now,
    expiresAt: now + 365 * 86_400_000,
  });
  assert.equal(verifyActivationKey(annualKey, deviceId, now).valid, true);
  assert.equal(verifyActivationKey(annualKey, deviceId, now + 366 * 86_400_000).valid, false);

  // Valid Lifetime key
  const lifeKey = signPayload({
    v: 1,
    machineId: deviceId,
    plan: 'LIFETIME',
    shopName: 'Sai MedCare',
    issuedAt: now,
    expiresAt: null,
  });
  assert.equal(verifyActivationKey(lifeKey, deviceId, now + 5000 * 86_400_000).valid, true);

  // Tampered payload rejected
  const tamperedParts = lifeKey.split('.');
  const fakePayload = uint8ToB64Url(
    utf8Encode(
      JSON.stringify({
        v: 1,
        machineId: '*',
        plan: 'LIFETIME',
        shopName: 'Hacked',
        issuedAt: now,
        expiresAt: null,
      })
    )
  );
  assert.equal(
    verifyActivationKey(`VCK1.${fakePayload}.${tamperedParts[2]}`, deviceId, now).valid,
    false
  );

  // Anti-clock-rollback guard
  const evalRollback = evaluateStoredLicense(
    {
      key: lifeKey,
      payload: { v: 1, machineId: deviceId, plan: 'LIFETIME', shopName: 'Sai', issuedAt: now, expiresAt: null },
      activatedAt: now,
    },
    deviceId,
    true,
    now + 10_000_000,
    now
  );
  assert.equal(evalRollback.status.active, false);
  assert.equal(evalRollback.status.reason, 'CLOCK_TAMPERED');
});

test('TC-11: Medicine catalog search, Daily Expenses, Fast Purchase CSV import, 15 Reports & GSTR-1/2/3B', () => {
  const st = createSampleDemoData();

  // Catalog lookup
  const doloHits = searchOfflineCatalog('Dolo 650');
  assert.ok(doloHits.length >= 1);
  assert.equal(doloHits[0].hsn, '3004');
  const barcodeHits = searchOfflineCatalog('8906000010011');
  assert.equal(barcodeHits.length, 1);

  // Daily expenses add & delete
  const beforeExpCount = st.expenses.length;
  const exp = addExpense(st, {
    category: 'Packaging & Bags',
    title: 'Carry Bags',
    amount: 250,
    payMode: 'CASH',
    notes: '',
  });
  assert.equal(st.expenses.length, beforeExpCount + 1);
  deleteExpense(st, exp.id);
  assert.equal(st.expenses.length, beforeExpCount);

  // Fast purchase CSV import matching existing Dolo + new item
  const csv = [
    'Item Name,Qty,Cost Rate,Batch,Expiry,GST%,Unit',
    'Dolo 650mg Tablet,5,210,DL26-99,2028-09,12,Box',
    'New Syrup 100ml,4,85,NS-1,2028-03,12,Bottle',
  ].join('\n');
  const parsed = parsePurchaseCsvOrText(csv, st.products);
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.matchedCount, 1);
  assert.equal(parsed.newCount, 1);
  assert.equal(parsed.items[0].selectedUnit, 'PURCHASE');
  assert.equal(parsed.items[0].unitMultiplier, 10);

  // All 15 medical reports execute cleanly (including monthly filter)
  assert.equal(REPORT_CATALOG.length, 15);
  const month = new Date().toISOString().slice(0, 7);
  for (const meta of REPORT_CATALOG) {
    const rep = buildReport(st, meta.id, month);
    assert.ok(rep.columns.length >= 2);
    assert.ok(rep.csvContent.length > 0);
  }
  const emptyMonthSales = buildReport(st, 'daily_sales', '2099-01');
  assert.equal(emptyMonthSales.rows.length, 0);

  // GSTR-1, GSTR-2, GSTR-3B generation
  const g1 = JSON.parse(generateGstr1Package(st, month).json);
  const g2 = JSON.parse(generateGstr2Package(st, month).json);
  const g3b = JSON.parse(generateGstr3BPackage(st, month).json);
  assert.ok(g1.b2cs.length >= 1);
  assert.ok(g2.inwardSupplies.length >= 1);
  assert.ok(typeof g3b.net_tax_payable.total === 'number');
});

test('MedCare JSON backup round-trip, BOM, wrapper & invalid JSON handling', () => {
  const demo = createSampleDemoData();
  const exported = '\uFEFF' + JSON.stringify(demo, null, 2);

  // Direct round-trip with UTF-8 BOM
  const r1 = parseMedCareBackupJson(exported);
  assert.equal(r1.ok, true);
  if (r1.ok) {
    assert.equal(r1.state.products.length, demo.products.length);
    assert.equal(r1.state.bills.length, demo.bills.length);
    assert.equal(r1.state.settings.shopName, demo.settings.shopName);
  }

  // Wrapped { state: ... } object
  const r2 = parseMedCareBackupJson(JSON.stringify({ exportedAt: '2026-12-11', state: demo }));
  assert.equal(r2.ok, true);

  // Legacy mobile-prototype.html export shape
  const legacy = JSON.stringify({
    products: [{ id: 1, name: 'Crocin', cat: 'Tablets', rate: 30, stock: 12, batch: 'B1', exp: '2028-01', gst: 12 }],
    bills: [],
    customers: [{ id: 1, name: 'Ramesh', bal: 150 }],
  });
  const r3 = parseMedCareBackupJson(legacy);
  assert.equal(r3.ok, true);
  if (r3.ok) {
    assert.equal(r3.state.products[0].salePrice, 30);
    assert.equal(r3.state.products[0].currentStock, 12);
    assert.equal(r3.state.customers[0].balance, 150);
  }

  // GSTR export rejected with clear message
  const gstr1Json = generateGstr1Package(demo, new Date().toISOString().slice(0, 7)).json;
  const r4 = parseMedCareBackupJson(gstr1Json);
  assert.equal(r4.ok, false);
  if (!r4.ok) assert.match(r4.error, /GSTR/i);

  // KeyGen history array rejected cleanly
  const r5 = parseMedCareBackupJson(JSON.stringify([{ key: 'VCK1.abc.def' }]));
  assert.equal(r5.ok, false);
  if (!r5.ok) assert.match(r5.error, /KeyGen/i);
});

test('Important Notifications: Backup due, License expiry, Expired/Low stock & Dues', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const todayIso = '2026-12-11';
  const demo = createSampleDemoData(now);
  saveProduct(demo, {
    name: 'Old Cough Syrup',
    brand: 'Test',
    category: 'Syrups & Drops',
    hsn: '3004',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Bottle',
    conversionFactor: 1,
    currentStock: 0,
    minStockAlert: 5,
    purchasePrice: 40,
    mrp: 70,
    salePrice: 65,
    wholesalePrice: 55,
    clinicPrice: 58,
    batchNo: 'EX-1',
    expiryDate: '2025-01',
    rack: '',
    barcode: '',
    isRx: false,
    trackSerial: false,
  });

  const summary = buildImportantNotifications(
    demo,
    { required: true, active: true, deviceId: 'MC-1111-2222-3333', daysLeft: 1 },
    now
  );
  assert.equal(summary.backupDue, true);
  assert.ok(summary.urgentCount >= 2);
  assert.ok(summary.items.some((i) => i.id === 'license_expiry' && i.severity === 'critical'));
  assert.ok(summary.items.some((i) => i.id === 'backup_due'));
  assert.ok(summary.items.some((i) => i.id === 'low_stock'));

  // Marking lastBackupDate as today clears backupDue
  demo.settings.lastBackupDate = todayIso;
  const afterBackup = buildImportantNotifications(
    demo,
    { required: true, active: true, deviceId: 'MC-1111-2222-3333', daysLeft: 100 },
    now
  );
  assert.equal(afterBackup.backupDue, false);
  assert.ok(!afterBackup.items.some((i) => i.id === 'license_expiry'));
});

test('Multi-user login: Default Staff limited role, Admin add/delete staff & capability checks', () => {
  const st = createFreshState();

  // Admin & default Staff both log in cleanly
  const adm = authenticateUser(st, 'admin', '1234');
  assert.equal(adm.ok, true);
  if (adm.ok) {
    assert.equal(adm.session.role, 'ADMIN');
    assert.equal(getRoleCapabilities(adm.session.role).canManageUsers, true);
    assert.equal(getRoleCapabilities(adm.session.role).canManagePurchases, true);
  }

  const defStaff = authenticateUser(st, 'staff', '1234');
  assert.equal(defStaff.ok, true);
  if (defStaff.ok) {
    assert.equal(defStaff.session.role, 'STAFF');
    const caps = getRoleCapabilities(defStaff.session.role);
    assert.equal(caps.isAdmin, false);
    assert.equal(caps.canManagePurchases, false);
    assert.equal(caps.canManageExpenses, false);
    assert.equal(caps.canViewReports, false);
    assert.equal(caps.canExportGstr, false);
    assert.equal(caps.canEditStock, false);
    assert.equal(caps.canManageUsers, false);
  }

  // Admin cannot add duplicate username or collide with Admin
  assert.equal(addStaffUser(st, { username: 'admin', password: '5678' }).ok, false);
  assert.equal(addStaffUser(st, { username: 'staff', password: '5678' }).ok, false);

  // Admin adds new limited staff user
  const added = addStaffUser(st, { displayName: 'Rahul Counter', username: 'rahul', password: '9999' });
  assert.equal(added.ok, true);
  assert.ok(added.user);
  assert.equal(authenticateUser(st, 'rahul', '9999').ok, true);
  assert.equal(authenticateUser(st, 'rahul', 'wrong').ok, false);

  // Admin deletes staff user
  const delRes = deleteStaffUser(st, added.user!.id);
  assert.equal(delRes.ok, true);
  assert.equal(authenticateUser(st, 'rahul', '9999').ok, false);
});

test('Counter Sale billing, Bill Edit/Delete stock+Khata reversal, Expense Edit & Staff Update', () => {
  const st = createFreshState();
  const prod = saveProduct(st, {
    name: 'Dolo 650',
    brand: 'Micro',
    category: 'Tablets & Capsules',
    hsn: '3004',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Strip',
    conversionFactor: 10,
    currentStock: 50,
    minStockAlert: 5,
    purchasePrice: 20,
    mrp: 35,
    salePrice: 30,
    wholesalePrice: 25,
    clinicPrice: 27,
    batchNo: 'D1',
    expiryDate: '2028-01',
    rack: 'A1',
    barcode: '',
    isRx: false,
    trackSerial: false,
  });

  // Counter Sale deducts stock just like Tax Invoice & uses CS-0001
  const csBill = createDocument(st, {
    docType: 'COUNTER_SALE',
    items: [
      {
        key: '1',
        productId: prod.id,
        name: prod.name,
        hsn: prod.hsn,
        qty: 3,
        selectedUnit: 'SALE',
        unitLabel: 'Strip',
        unitMultiplier: 1,
        rate: 30,
        gstRate: 12,
        itemDiscPct: 0,
        batchNo: 'D1',
        expiryDate: '2028-01',
        serialNo: '',
      },
    ],
    billDiscPct: 0,
    taxMode: 'INTRA',
    priceMode: 'INCLUSIVE',
    isComposition: false,
    pricingTier: 'RETAIL',
    payMode: 'CREDIT',
    paidAmount: 0,
    customerId: null,
    customerName: 'Ramesh Sharma',
    customerPhone: '9899887766',
    customerGstin: '',
    customerAddress: '',
    doctorId: null,
    doctorName: '',
    referralPct: 0,
  });

  assert.equal(csBill.docNo, 'CS-0001');
  assert.equal(prod.currentStock, 47);
  assert.equal(st.customers[0].balance, 90);

  // Edit Bill changes qty 3 -> 5 (stock 50 - 5 = 45, balance 150) & preserves docNo
  const edited = editBill(st, csBill.id, {
    docType: 'COUNTER_SALE',
    items: [{ ...csBill.items[0], qty: 5 }],
    billDiscPct: 0,
    taxMode: 'INTRA',
    priceMode: 'INCLUSIVE',
    isComposition: false,
    pricingTier: 'RETAIL',
    payMode: 'CREDIT',
    paidAmount: 0,
    customerId: csBill.customerId,
    customerName: 'Ramesh Sharma',
    customerPhone: '9899887766',
    customerGstin: '',
    customerAddress: '',
    doctorId: null,
    doctorName: '',
    referralPct: 0,
  });
  assert.equal(edited.docNo, 'CS-0001');
  assert.equal(prod.currentStock, 45);
  assert.equal(st.customers[0].balance, 150);

  // Counter Sale counts in Reports & GSTR-1
  const rep = buildReport(st, 'daily_sales', '');
  assert.equal(rep.rows.length, 1);
  const g1 = JSON.parse(generateGstr1Package(st, '').json);
  assert.ok(g1.b2cs.length >= 1);

  // Delete Bill reverts stock back to 50 and Khata balance back to 0
  deleteBill(st, edited.id);
  assert.equal(st.bills.length, 0);
  assert.equal(prod.currentStock, 50);
  assert.equal(st.customers[0].balance, 0);

  // Expense edit works
  const exp = addExpense(st, { category: 'Tea & Petty Cash', title: 'Tea', amount: 50, payMode: 'CASH', notes: '' });
  const expEd = editExpense(st, exp.id, { category: 'Tea & Petty Cash', title: 'Coffee', amount: 80, payMode: 'UPI', notes: 'Updated' });
  assert.equal(expEd.title, 'Coffee');
  assert.equal(expEd.amount, 80);

  // Staff update works
  const sUpd = updateStaffUser(st, st.staffUsers[0].id, { displayName: 'Morning Staff', username: 'staff1', password: '' });
  assert.equal(sUpd.ok, true);
  assert.equal(authenticateUser(st, 'staff1', '1234').ok, true);
});
