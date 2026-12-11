import type { ProductCategory } from '../types';

export interface CatalogItem {
  name: string;
  brand: string;
  category: ProductCategory;
  hsn: string;
  gstRate: number;
  purchaseUnit: string;
  saleUnit: string;
  conversionFactor: number;
  mrp: number;
  salePrice: number;
  barcode?: string;
  isRx: boolean;
  source: 'OFFLINE_CATALOG' | 'OPEN_BEAUTY_FACTS' | 'OPEN_FDA' | 'RXNAV';
}

export const OFFLINE_CATALOG: CatalogItem[] = [
  { name: 'Dolo 650mg Tablet', brand: 'Micro Labs • Paracetamol 650mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 34, salePrice: 32, barcode: '8906000010011', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Crocin Advance 500mg', brand: 'GSK • Paracetamol 500mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 20, mrp: 21, salePrice: 20, barcode: '8901571010212', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Calpol 650mg Tablet', brand: 'GSK • Paracetamol 650mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 31, salePrice: 30, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Augmentin 625 Duo Tablet', brand: 'GSK • Amoxycillin + Clavulanic Acid', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 205, salePrice: 198, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Azithral 500mg Tablet', brand: 'Alembic • Azithromycin 500mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 132, salePrice: 125, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Pan-D Capsule', brand: 'Alkem • Pantoprazole + Domperidone', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 210, salePrice: 198, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Pan 40 Tablet', brand: 'Alkem • Pantoprazole 40mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 155, salePrice: 145, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Montair LC Tablet', brand: 'Cipla • Montelukast + Levocetirizine', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 245, salePrice: 230, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Allegra 120mg Tablet', brand: 'Sanofi • Fexofenadine 120mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 225, salePrice: 212, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Cetirizine 10mg (Okacet)', brand: 'Cipla • Cetirizine 10mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 22, salePrice: 20, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Shelcal 500mg Tablet', brand: 'Torrent • Calcium + Vitamin D3', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 144, salePrice: 136, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Becosules Capsule', brand: 'Pfizer • Vitamin B-Complex + C', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 55, salePrice: 52, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Limcee 500mg Chewable', brand: 'Abbott • Vitamin C 500mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 25, salePrice: 24, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Neurobion Forte Tablet', brand: 'P&G • Vitamin B1 B6 B12', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 42, salePrice: 40, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Combiflam Tablet', brand: 'Sanofi • Ibuprofen + Paracetamol', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 48, salePrice: 45, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Zerodol-SP Tablet', brand: 'Ipca • Aceclofenac + Paracetamol + Serratiopeptidase', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 128, salePrice: 120, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Telma 40 Tablet', brand: 'Glenmark • Telmisartan 40mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 224, salePrice: 210, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Glycomet-GP 1 Tablet', brand: 'USV • Glimepiride + Metformin', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 148, salePrice: 140, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Ecosprin 75 Tablet', brand: 'USV • Aspirin 75mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 6, salePrice: 6, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Atorva 10mg Tablet', brand: 'Zydus • Atorvastatin 10mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 98, salePrice: 92, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Thyronorm 50mcg Tablet', brand: 'Abbott • Levothyroxine 50mcg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 10, mrp: 185, salePrice: 175, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Meftal-Spas Tablet', brand: 'Blue Cross • Mefenamic Acid + Dicyclomine', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 56, salePrice: 52, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Cyclopam Tablet', brand: 'Indoco • Dicyclomine + Paracetamol', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 60, salePrice: 56, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Omez 20mg Capsule', brand: 'Dr. Reddy • Omeprazole 20mg', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 64, salePrice: 60, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Saridon Tablet', brand: 'Bayer • Propyphenazone + Paracetamol + Caffeine', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 20, mrp: 45, salePrice: 43, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Vicks Action 500 Advanced', brand: 'P&G • Paracetamol + Phenylephrine', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 20, mrp: 58, salePrice: 55, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Digene Mint Tablet', brand: 'Abbott • Antacid', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Strip', conversionFactor: 10, mrp: 26, salePrice: 25, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Eno Lemon Sachet', brand: 'Haleon • Fruit Salt', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Sachet', conversionFactor: 30, mrp: 10, salePrice: 10, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Electral ORS Powder 21.8g', brand: 'FDC • Oral Rehydration Salts', category: 'Tablets & Capsules', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Sachet', conversionFactor: 20, mrp: 22, salePrice: 21, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Benadryl Cough Syrup 150ml', brand: 'JNTL • Diphenhydramine + Ammonium Chloride', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 145, salePrice: 138, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Ascoril LS Syrup 100ml', brand: 'Glenmark • Ambroxol + Levosalbutamol + Guaiphenesin', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 128, salePrice: 120, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Grilinctus Syrup 100ml', brand: 'Franco-Indian • Dextromethorphan + Chlorpheniramine', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 134, salePrice: 126, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Corex DX Syrup 100ml', brand: 'Pfizer • Dextromethorphan + Chlorpheniramine', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 152, salePrice: 144, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Cremaffin Plus Syrup 225ml', brand: 'Abbott • Liquid Paraffin + Milk of Magnesia', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 275, salePrice: 260, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Gelusil MPS Liquid 200ml', brand: 'Pfizer • Antacid + Anti-gas', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 156, salePrice: 148, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Otrivin Oxy Fast Relief Nasal Drops', brand: 'Haleon • Oxymetazoline 0.05%', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 10, mrp: 108, salePrice: 102, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Refresh Tears Eye Drops 10ml', brand: 'Allergan • Carboxymethylcellulose 0.5%', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 10, mrp: 160, salePrice: 150, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Liv.52 DS Syrup 200ml', brand: 'Himalaya • Hepatoprotective', category: 'Syrups & Drops', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 220, salePrice: 208, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Cetaphil Gentle Skin Cleanser 250ml', brand: 'Galderma • Skincare Cleanser', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 6, mrp: 699, salePrice: 650, barcode: '3499320003858', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Bioderma Sensibio H2O 250ml', brand: 'Bioderma • Micellar Water', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 6, mrp: 790, salePrice: 740, barcode: '3401395376706', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Minimalist Niacinamide 10% Serum', brand: 'Minimalist • Niacinamide + Zinc', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 6, mrp: 599, salePrice: 560, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Minimalist SPF 50 Sunscreen 50g', brand: 'Minimalist • Multi-Vitamin SPF 50', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Box', saleUnit: 'Tube', conversionFactor: 6, mrp: 399, salePrice: 375, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Nivea Soft Light Moisturising Cream 200ml', brand: 'Nivea • Vitamin E + Jojoba Oil', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Jar', conversionFactor: 12, mrp: 399, salePrice: 370, barcode: '4005808764969', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Himalaya Purifying Neem Face Wash 150ml', brand: 'Himalaya • Neem & Turmeric', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Tube', conversionFactor: 12, mrp: 220, salePrice: 205, barcode: '8901138513016', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Garnier Micellar Cleansing Water 125ml', brand: 'Garnier • Sensitive Skin', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 225, salePrice: 210, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'La Shield Sunscreen Gel SPF 40 50g', brand: 'Glenmark • Matte Sunscreen', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Box', saleUnit: 'Tube', conversionFactor: 6, mrp: 795, salePrice: 745, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Venusia Max Intensive Lotion 300g', brand: 'Dr. Reddy • Moisturizing Cream', category: 'Cosmetics & Skincare', hsn: '3304', gstRate: 18, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 6, mrp: 685, salePrice: 640, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Candid Dusting Powder 120g', brand: 'Glenmark • Clotrimazole 1%', category: 'Cosmetics & Skincare', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 12, mrp: 158, salePrice: 148, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Boroline Antiseptic Cream 40g', brand: 'GD Pharma • Boric Acid + Zinc Oxide', category: 'Cosmetics & Skincare', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Tube', conversionFactor: 12, mrp: 85, salePrice: 80, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Scalpe Plus Anti-Dandruff Shampoo 75ml', brand: 'Glenmark • Ketoconazole + ZPTO', category: 'Hair Care', hsn: '3305', gstRate: 18, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 10, mrp: 295, salePrice: 278, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Nizral 2% Solution 50ml', brand: 'JNTL • Ketoconazole 2%', category: 'Hair Care', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 10, mrp: 360, salePrice: 340, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Mintop 5% Solution 60ml', brand: 'Dr. Reddy • Minoxidil 5%', category: 'Hair Care', hsn: '3004', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Bottle', conversionFactor: 6, mrp: 980, salePrice: 920, isRx: true, source: 'OFFLINE_CATALOG' },
  { name: 'Loreal Total Repair 5 Shampoo 340ml', brand: "L'Oreal Paris • Hair Care", category: 'Hair Care', hsn: '3305', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 399, salePrice: 375, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Indulekha Bringha Hair Oil 100ml', brand: 'HUL • Ayurvedic Hair Oil', category: 'Hair Care', hsn: '3305', gstRate: 18, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 432, salePrice: 405, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Omron HEM-7120 Digital BP Monitor', brand: 'Omron Healthcare', category: 'Surgicals & Devices', hsn: '9018', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Unit', conversionFactor: 1, mrp: 2350, salePrice: 2150, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Accu-Chek Active Glucometer Kit', brand: 'Roche Diabetes Care', category: 'Surgicals & Devices', hsn: '9018', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Unit', conversionFactor: 1, mrp: 1599, salePrice: 1450, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Accu-Chek Active Test Strips 50s', brand: 'Roche • Glucose Strips', category: 'Surgicals & Devices', hsn: '3822', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Pack', conversionFactor: 1, mrp: 999, salePrice: 920, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Dr. Morepen Pulse Oximeter', brand: 'Morepen Laboratories', category: 'Surgicals & Devices', hsn: '9018', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Unit', conversionFactor: 1, mrp: 1499, salePrice: 1250, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Dr. Morepen Digital Thermometer', brand: 'Morepen Laboratories', category: 'Surgicals & Devices', hsn: '9025', gstRate: 18, purchaseUnit: 'Box', saleUnit: 'Piece', conversionFactor: 10, mrp: 175, salePrice: 155, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Dettol Antiseptic Liquid 550ml', brand: 'Reckitt • Chloroxylenol', category: 'Surgicals & Devices', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 245, salePrice: 232, barcode: '8901396387206', isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Savlon Antiseptic Liquid 500ml', brand: 'ITC • Chlorhexidine', category: 'Surgicals & Devices', hsn: '3004', gstRate: 12, purchaseUnit: 'Case', saleUnit: 'Bottle', conversionFactor: 12, mrp: 215, salePrice: 205, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Hansaplast Washproof Bandage 100s', brand: 'Beiersdorf • Adhesive Strips', category: 'Surgicals & Devices', hsn: '3005', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Box', conversionFactor: 1, mrp: 250, salePrice: 235, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Dispovan 5ml Syringe (Box of 100)', brand: 'HMD • Sterile Syringe', category: 'Surgicals & Devices', hsn: '9018', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Piece', conversionFactor: 100, mrp: 12, salePrice: 10, isRx: false, source: 'OFFLINE_CATALOG' },
  { name: 'Surgical Latex Gloves (Pair)', brand: 'Sterile Examination Gloves', category: 'Surgicals & Devices', hsn: '4015', gstRate: 12, purchaseUnit: 'Box', saleUnit: 'Pair', conversionFactor: 50, mrp: 35, salePrice: 30, isRx: false, source: 'OFFLINE_CATALOG' },
];

export function searchOfflineCatalog(query: string): CatalogItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  return OFFLINE_CATALOG.filter((item) => {
    const hay = `${item.name} ${item.brand} ${item.hsn} ${item.barcode || ''} ${item.category}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  }).slice(0, 12);
}

async function fetchWithTimeout(url: string, ms = 3500): Promise<Response> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(id);
  }
}

export async function lookupCatalogOnline(queryOrBarcode: string): Promise<CatalogItem[]> {
  const q = queryOrBarcode.trim();
  if (q.length < 2) return [];
  const isBarcode = /^\d{8,14}$/.test(q);
  const results: CatalogItem[] = [];

  // 1. OpenBeautyFacts (great for Cosmetics, Skincare, Hair Care & EAN Barcodes)
  try {
    if (isBarcode) {
      const r = await fetchWithTimeout(`https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(q)}.json`);
      if (r.ok) {
        const data = (await r.json()) as {
          status?: number;
          product?: { product_name?: string; brands?: string; categories?: string };
        };
        if (data.status === 1 && data.product?.product_name) {
          results.push({
            name: data.product.product_name,
            brand: data.product.brands || 'Cosmetics / Personal Care',
            category: 'Cosmetics & Skincare',
            hsn: '3304',
            gstRate: 18,
            purchaseUnit: 'Box',
            saleUnit: 'Unit',
            conversionFactor: 1,
            mrp: 0,
            salePrice: 0,
            barcode: q,
            isRx: false,
            source: 'OPEN_BEAUTY_FACTS',
          });
        }
      }
    } else {
      const r = await fetchWithTimeout(
        `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=4`
      );
      if (r.ok) {
        const data = (await r.json()) as {
          products?: Array<{ product_name?: string; brands?: string; code?: string }>;
        };
        (data.products || []).forEach((p) => {
          if (p.product_name) {
            results.push({
              name: p.product_name,
              brand: p.brands || 'Skincare / Cosmetic',
              category: 'Cosmetics & Skincare',
              hsn: '3304',
              gstRate: 18,
              purchaseUnit: 'Box',
              saleUnit: 'Unit',
              conversionFactor: 1,
              mrp: 0,
              salePrice: 0,
              barcode: p.code || '',
              isRx: false,
              source: 'OPEN_BEAUTY_FACTS',
            });
          }
        });
      }
    }
  } catch {
    // offline or timeout
  }

  // 2. OpenFDA Drug NDC API (Medicines & Pharmaceutics)
  try {
    const fdaUrl = isBarcode
      ? `https://api.fda.gov/drug/ndc.json?search=packaging.package_ndc:${encodeURIComponent(q)}&limit=3`
      : `https://api.fda.gov/drug/ndc.json?search=brand_name:${encodeURIComponent(q)}+OR+generic_name:${encodeURIComponent(q)}&limit=5`;
    const r = await fetchWithTimeout(fdaUrl);
    if (r.ok) {
      const data = (await r.json()) as {
        results?: Array<{
          brand_name?: string;
          generic_name?: string;
          dosage_form?: string;
          labeler_name?: string;
          product_type?: string;
        }>;
      };
      (data.results || []).forEach((d) => {
        if (d.brand_name) {
          const isSyrup = /solution|syrup|liquid|drops|suspension/i.test(d.dosage_form || '');
          results.push({
            name: d.brand_name,
            brand: [d.labeler_name, d.generic_name].filter(Boolean).join(' • '),
            category: isSyrup ? 'Syrups & Drops' : 'Tablets & Capsules',
            hsn: '3004',
            gstRate: 12,
            purchaseUnit: 'Box',
            saleUnit: isSyrup ? 'Bottle' : 'Strip',
            conversionFactor: isSyrup ? 1 : 10,
            mrp: 0,
            salePrice: 0,
            barcode: isBarcode ? q : '',
            isRx: /prescription/i.test(d.product_type || ''),
            source: 'OPEN_FDA',
          });
        }
      });
    }
  } catch {
    // offline or timeout
  }

  // 3. RxNav (NIH) fallback for medicine salt names if OpenFDA returned empty
  if (!isBarcode && results.length === 0) {
    try {
      const r = await fetchWithTimeout(`https://rxnav.ncbi.nlm.nih.gov/REST/drugs.json?name=${encodeURIComponent(q)}`);
      if (r.ok) {
        const data = (await r.json()) as {
          drugGroup?: { conceptGroup?: Array<{ conceptProperties?: Array<{ name?: string }> }> };
        };
        const groups = data.drugGroup?.conceptGroup || [];
        for (const g of groups) {
          for (const cp of g.conceptProperties || []) {
            if (cp.name && results.length < 5) {
              results.push({
                name: cp.name,
                brand: 'RxNav Medicine Reference',
                category: 'Tablets & Capsules',
                hsn: '3004',
                gstRate: 12,
                purchaseUnit: 'Box',
                saleUnit: 'Strip',
                conversionFactor: 10,
                mrp: 0,
                salePrice: 0,
                isRx: true,
                source: 'RXNAV',
              });
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return results.slice(0, 10);
}

