import type { AppState } from '../types';
import { createDocument } from './billing';
import { createPurchase, saveProduct } from './inventory';
import { saveCustomerParty } from './khata';

export function createFreshState(): AppState {
  return {
    setupCompleted: false,
    auth: { username: 'admin', password: '1234' },
    staffUsers: [
      {
        id: 1,
        username: 'staff',
        password: '1234',
        displayName: 'Counter Staff',
        role: 'STAFF',
        createdAt: 'Default',
      },
    ],
    settings: {
      shopName: 'MedCare Medical & Cosmetics',
      phone: '',
      gstin: '',
      stateCode: '27',
      dlNo: '',
      upiId: '',
      bankDetails: '',
      address: '',
      terms: 'Goods once sold will not be taken back without original bill. Check batch & expiry before use.',
      logo: '',
      stamp: '',
      theme: 'light',
      defaultTaxMode: 'INTRA',
      defaultPriceMode: 'INCLUSIVE',
      isComposition: false,
      defaultGstRate: 12,
      defaultPricingTier: 'RETAIL',
      tierLabels: { RETAIL: 'Retail', WHOLESALE: 'Wholesale', CLINIC_VIP: 'Clinic / VIP' },
      enableBatchExpiry: true,
      enableSerialTracking: false,
      enableKhata: true,
      enableBankQr: true,
      dailyDriveBackup: true,
      lastBackupDate: '',
    },
    counters: { TAX_INVOICE: 1, COUNTER_SALE: 1, ESTIMATE: 1, CREDIT_NOTE: 1 },
    products: [],
    customers: [],
    purchases: [],
    bills: [],
    expenses: [],
    cart: [],
    posDrafts: {},
    nextId: 1,
  };
}

export function createSampleDemoData(now: Date = new Date()): AppState {
  const st = createFreshState();
  st.setupCompleted = true;
  st.settings.shopName = 'Sai MedCare Pharmacy & Cosmetics';
  st.settings.phone = '9820112233';
  st.settings.gstin = '27AABCS1429B1Z5';
  st.settings.dlNo = 'MH-MZ4-20B-112233 / 21B-112234';
  st.settings.upiId = 'saimedcare@okaxis';
  st.settings.bankDetails = 'HDFC Bank • A/C: 50200012345678 • IFSC: HDFC0000123';
  st.settings.address = 'Shop 4, Station Road, Mumbai - 400001';

  const curYear = now.getFullYear();
  const nearMonth = String(((now.getMonth() + 1) % 12) + 1).padStart(2, '0');
  const nearYear = now.getMonth() + 2 >= 12 ? curYear + 1 : curYear;

  const p1 = saveProduct(st, {
    name: 'Dolo 650mg Tablet',
    brand: 'Micro Labs • Paracetamol',
    category: 'Tablets & Capsules',
    hsn: '3004',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Strip',
    conversionFactor: 10,
    currentStock: 45,
    minStockAlert: 10,
    purchasePrice: 22,
    mrp: 34,
    salePrice: 32,
    wholesalePrice: 27,
    clinicPrice: 29,
    batchNo: 'DL26-09',
    expiryDate: `${curYear + 1}-08`,
    rack: 'A-1',
    barcode: '8906000010011',
    isRx: false,
    trackSerial: false,
  });

  const p2 = saveProduct(st, {
    name: 'Augmentin 625 Duo',
    brand: 'GSK • Amoxycillin',
    category: 'Tablets & Capsules',
    hsn: '3004',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Strip',
    conversionFactor: 10,
    currentStock: 8,
    minStockAlert: 10,
    purchasePrice: 155,
    mrp: 205,
    salePrice: 198,
    wholesalePrice: 175,
    clinicPrice: 185,
    batchNo: 'AG25-11',
    expiryDate: `${nearYear}-${nearMonth}`,
    rack: 'A-3',
    isRx: true,
    trackSerial: false,
  });

  const p3 = saveProduct(st, {
    name: 'Cetaphil Gentle Cleanser 250ml',
    brand: 'Galderma',
    category: 'Cosmetics & Skincare',
    hsn: '3304',
    gstRate: 18,
    purchaseUnit: 'Case',
    saleUnit: 'Bottle',
    conversionFactor: 6,
    currentStock: 14,
    minStockAlert: 4,
    purchasePrice: 480,
    mrp: 699,
    salePrice: 650,
    wholesalePrice: 560,
    clinicPrice: 590,
    batchNo: 'CT-441',
    expiryDate: `${curYear + 2}-05`,
    rack: 'C-2',
    barcode: '3499320003858',
    isRx: false,
    trackSerial: false,
  });

  saveProduct(st, {
    name: 'Omron Digital BP Monitor',
    brand: 'Omron Healthcare',
    category: 'Surgicals & Devices',
    hsn: '9018',
    gstRate: 12,
    purchaseUnit: 'Box',
    saleUnit: 'Unit',
    conversionFactor: 1,
    currentStock: 4,
    minStockAlert: 2,
    purchasePrice: 1650,
    mrp: 2350,
    salePrice: 2150,
    wholesalePrice: 1890,
    clinicPrice: 1950,
    batchNo: 'OM-2026',
    expiryDate: '',
    rack: 'S-1',
    isRx: false,
    trackSerial: true,
  });

  const dr = saveCustomerParty(
    st,
    {
      name: 'Dr. Mehta Skin & Care Clinic',
      phone: '9811223344',
      type: 'Doctor / Clinic',
      gstin: '',
      address: '2nd Floor, Orchid Plaza',
      balance: 0,
      defaultReferralPct: 10,
    },
    undefined,
    now
  );

  const pat = saveCustomerParty(
    st,
    {
      name: 'Ramesh Sharma',
      phone: '9899887766',
      type: 'Patient',
      gstin: '',
      address: 'B-12, Green Park',
      balance: 450,
      defaultReferralPct: 0,
    },
    undefined,
    now
  );

  createPurchase(st, {
    supplierName: 'Apollo Pharma Distributors',
    invoiceRef: 'APD-8821',
    payMode: 'CREDIT',
    paidAmount: 500,
    notes: 'Monthly stock refill',
    items: [
      {
        productId: p1.id,
        name: p1.name,
        qty: 2,
        selectedUnit: 'PURCHASE',
        unitLabel: 'Box',
        unitMultiplier: 10,
        costRate: 220,
        gstRate: 12,
        batchNo: p1.batchNo,
        expiryDate: p1.expiryDate,
      },
      {
        productId: p3.id,
        name: p3.name,
        qty: 2,
        selectedUnit: 'SALE',
        unitLabel: 'Bottle',
        unitMultiplier: 1,
        costRate: 480,
        gstRate: 18,
        batchNo: p3.batchNo,
        expiryDate: p3.expiryDate,
      },
    ],
    now,
  });

  createDocument(st, {
    docType: 'TAX_INVOICE',
    items: [
      {
        key: 'demo-1',
        productId: p1.id,
        name: p1.name,
        hsn: p1.hsn,
        qty: 2,
        selectedUnit: 'SALE',
        unitLabel: p1.saleUnit,
        unitMultiplier: 1,
        rate: p1.salePrice,
        gstRate: p1.gstRate,
        itemDiscPct: 0,
        batchNo: p1.batchNo,
        expiryDate: p1.expiryDate,
        serialNo: '',
      },
      {
        key: 'demo-2',
        productId: p3.id,
        name: p3.name,
        hsn: p3.hsn,
        qty: 1,
        selectedUnit: 'SALE',
        unitLabel: p3.saleUnit,
        unitMultiplier: 1,
        rate: p3.salePrice,
        gstRate: p3.gstRate,
        itemDiscPct: 5,
        batchNo: p3.batchNo,
        expiryDate: p3.expiryDate,
        serialNo: '',
      },
    ],
    billDiscPct: 0,
    taxMode: 'INTRA',
    priceMode: 'INCLUSIVE',
    isComposition: false,
    pricingTier: 'RETAIL',
    payMode: 'UPI',
    customerId: pat.id,
    customerName: pat.name,
    customerPhone: pat.phone,
    customerGstin: '',
    customerAddress: pat.address,
    doctorId: dr.id,
    doctorName: dr.name,
    referralPct: 10,
    now,
  });

  createDocument(st, {
    docType: 'TAX_INVOICE',
    items: [
      {
        key: 'demo-3',
        productId: p2.id,
        name: p2.name,
        hsn: p2.hsn,
        qty: 1,
        selectedUnit: 'SALE',
        unitLabel: p2.saleUnit,
        unitMultiplier: 1,
        rate: p2.salePrice,
        gstRate: p2.gstRate,
        itemDiscPct: 0,
        batchNo: p2.batchNo,
        expiryDate: p2.expiryDate,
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
    customerId: pat.id,
    customerName: pat.name,
    customerPhone: pat.phone,
    customerGstin: '',
    customerAddress: pat.address,
    doctorId: null,
    doctorName: '',
    referralPct: 0,
    now,
  });

  const dateIso = now.toISOString().slice(0, 10);
  const dateDisplay = now.toLocaleDateString('en-IN');
  st.expenses.push(
    {
      id: st.nextId++,
      dateIso,
      dateDisplay,
      category: 'Tea & Petty Cash',
      title: 'Staff Tea & Courier',
      amount: 140,
      payMode: 'CASH',
      notes: 'Daily counter petty cash',
    },
    {
      id: st.nextId++,
      dateIso,
      dateDisplay,
      category: 'Electricity & Wi-Fi',
      title: 'Shop Internet Recharge',
      amount: 499,
      payMode: 'UPI',
      notes: 'Monthly fiber plan',
    }
  );

  return st;
}

