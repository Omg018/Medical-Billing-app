import './styles.css';
import {
  consumeExternalImportJson,
  copyTextNative,
  directPrintA4,
  getDeviceId,
  hasNativeNotificationPermission,
  initSafeAreaAndBars,
  isActivationRequired,
  isDemoMode,
  pickNativeBackupJson,
  requestNativeNotificationPermission,
  saveBackupToDownloads,
  shareOrDownloadFile,
  shareOrDownloadJson,
  startVoiceSearch,
  syncNativeImportantAlerts,
} from './bridges/native';
import {
  addStaffUser,
  authenticateUser,
  changeCredentials,
  deleteStaffUser,
  getRoleCapabilities,
  updateStaffUser,
  type AuthSession,
} from './core/auth';
import { parseMedCareBackupJson } from './core/backup';
import {
  calculateBillSummary,
  convertEstimateToInvoice,
  createDocument,
  deleteBill,
  editBill,
  getTierUnitPrice,
  isSaleDocType,
  round2,
} from './core/billing';
import { lookupCatalogOnline, searchOfflineCatalog, type CatalogItem } from './core/catalog';
import { createFreshState, createSampleDemoData } from './core/demoData';
import { addExpense, deleteExpense, editExpense, EXPENSE_CATEGORIES } from './core/expenses';
import { generateGstr1Package, generateGstr2Package, generateGstr3BPackage } from './core/gstr';
import {
  createPurchase,
  deleteProduct,
  deletePurchase,
  editPurchase,
  getExpiryStatus,
  payPurchaseDue,
  saveProduct,
} from './core/inventory';
import { deleteCustomerParty, recordKhataPayment, saveCustomerParty } from './core/khata';
import { evaluateStoredLicense, verifyActivationKey } from './core/license';
import { buildImportantNotifications, type NotificationAction } from './core/notifications';
import { generateSamplePurchaseCsv, parsePurchaseCsvOrText } from './core/purchaseImport';
import { buildReport, REPORT_CATALOG, type ReportId } from './core/reports';
import { buildA4InvoiceHtml } from './print';
import { startBarcodeScanner, type ScannerSession } from './scanner';
import type {
  AppState,
  Bill,
  CartItem,
  DocType,
  ExpenseCategory,
  LicenseStatus,
  PayMode,
  PosDraft,
  PriceMode,
  PricingTier,
  ProductCategory,
  PurchaseItem,
  StoredLicenseRecord,
  TaxMode,
} from './types';

const STATE_KEY = 'medcare_app_state_v1';
const LICENSE_KEY = 'medcare_license_record_v1';
const MAX_SEEN_KEY = 'medcare_max_seen_ts_v1';

const fmt = (n: number) => '₹' + Number(n || 0).toFixed(2);
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

let state: AppState = createFreshState();
let loggedIn = false;
let currentSession: AuthSession = { role: 'ADMIN', username: 'admin', displayName: 'Owner (Admin)', userId: null };
let activeTab: 'home' | 'bill' | 'stock' | 'khata' | 'more' = 'home';
let homeListMode: 'bills' | 'purchases' = 'bills';
let stockFilter: 'all' | 'medicine' | 'cosmetic' | 'expiring' | 'low' = 'all';
let khataFilter: 'all' | 'due' | 'doctor' = 'all';
let moreSection: 'bills' | 'purchases' | 'expenses' | 'reports' | 'gst' | 'settings' = 'bills';
let purchaseFilter: 'all' | 'due' = 'all';
let billHistoryFilter: 'ALL' | DocType = 'ALL';
let billMonthFilter = new Date().toISOString().slice(0, 7);
let billHistoryQuery = '';
let selectedReportId: ReportId = 'daily_sales';
let reportMonthFilter = new Date().toISOString().slice(0, 7);
let gstrMonthFilter = new Date().toISOString().slice(0, 7);

let draftDocType: DocType = 'TAX_INVOICE';
let draftTaxMode: TaxMode = 'INTRA';
let draftPriceMode: PriceMode = 'INCLUSIVE';
let draftPricingTier: PricingTier = 'RETAIL';
let draftPayMode: PayMode = 'CASH';
let draftCustomerId: number | null = null;
let draftDoctorId: number | null = null;
let draftReferralPct = 0;
let editingBillId: number | null = null;

let licenseStatus: LicenseStatus = { required: false, active: true, deviceId: 'MC-WEB-DEMO' };
let draftPurchaseItems: Omit<PurchaseItem, 'lineTotal'>[] = [];
let onlineCatalogResults: CatalogItem[] = [];
let onlineCatalogLoading = false;
let lastCatalogSearchTerm = '';

let activeScanner: ScannerSession | null = null;
let scanTargetContext: 'bill' | 'stock' = 'bill';
let scannedCatalogMatch: CatalogItem | null = null;
let pendingExternalJson = '';

function loadState(): void {
  const raw = localStorage.getItem(STATE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<AppState>;
      const base = createFreshState();
      state = {
        ...base,
        ...parsed,
        auth: { ...base.auth, ...(parsed.auth || {}) },
        staffUsers: Array.isArray(parsed.staffUsers) ? parsed.staffUsers : base.staffUsers,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        counters: { TAX_INVOICE: 1, COUNTER_SALE: 1, ESTIMATE: 1, CREDIT_NOTE: 1, ...(parsed.counters || {}) },
        products: Array.isArray(parsed.products) ? parsed.products : [],
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
        bills: Array.isArray(parsed.bills) ? parsed.bills : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        cart: Array.isArray(parsed.cart) ? parsed.cart : [],
        posDrafts: parsed.posDrafts && typeof parsed.posDrafts === 'object' ? parsed.posDrafts : {},
      };
    } catch {
      state = createFreshState();
    }
  } else if (isDemoMode()) {
    state = createSampleDemoData();
    saveState();
  }
  draftTaxMode = state.settings.defaultTaxMode;
  draftPriceMode = state.settings.defaultPriceMode;
  draftPricingTier = state.settings.defaultPricingTier;
  applyTheme(state.settings.theme);
}

function saveState(): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    toast('Storage quota nearly full');
  }
}

function applyTheme(theme: 'light' | 'dark'): void {
  state.settings.theme = theme;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  const hBtn = document.getElementById('headerThemeBtn');
  const lBtn = document.getElementById('loginThemeBtn');
  if (hBtn) hBtn.textContent = theme === 'dark' ? '☀️' : '🌙';
  if (lBtn) lBtn.textContent = theme === 'dark' ? '☀️ Light' : '🌙 Dark';
}

function toast(msg: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout((window as unknown as { _tt?: number })._tt);
  (window as unknown as { _tt?: number })._tt = window.setTimeout(() => el.classList.remove('show'), 2400);
}

function refreshLicense(): void {
  const devId = getDeviceId();
  const req = isActivationRequired();
  let rec: StoredLicenseRecord | null = null;
  try {
    const raw = localStorage.getItem(LICENSE_KEY);
    if (raw) rec = JSON.parse(raw) as StoredLicenseRecord;
  } catch {
    rec = null;
  }
  const maxSeen = Number(localStorage.getItem(MAX_SEEN_KEY) || '0');
  const { status, nextMaxSeen } = evaluateStoredLicense(rec, devId, req, maxSeen, Date.now());
  localStorage.setItem(MAX_SEEN_KEY, String(nextMaxSeen));
  licenseStatus = status;

  const overlay = document.getElementById('licenseOverlay')!;
  const alertBox = document.getElementById('licAlertBox')!;
  const badge = document.getElementById('loginLicBadge')!;
  document.getElementById('licDeviceCode')!.textContent = status.deviceId;
  document.getElementById('licModalDevCode')!.textContent = status.deviceId;

  if (status.required && !status.active) {
    overlay.style.display = 'flex';
    if (status.reason === 'EXPIRED') {
      alertBox.style.display = 'block';
      alertBox.textContent = 'Your license has expired. Enter a new activation key to continue.';
    } else if (status.reason === 'CLOCK_TAMPERED') {
      alertBox.style.display = 'block';
      alertBox.textContent = 'Device clock rollback detected. Enable Automatic Date & Time in Android Settings.';
    } else {
      alertBox.style.display = 'none';
    }
    badge.className = 'badge bad';
    badge.textContent = 'Activation Required';
  } else {
    overlay.style.display = 'none';
    badge.className = 'badge ok';
    if (!status.required) {
      badge.textContent = 'Web Demo Mode';
    } else if (status.payload?.plan === 'LIFETIME') {
      badge.textContent = 'Lifetime License';
    } else {
      badge.textContent = `${status.payload?.plan === 'ANNUAL' ? '1 Year' : (status.payload?.days || '') + ' Days'} (${status.daysLeft}d left)`;
    }
  }
}

function activateWithKey(rawKey: string): { ok: boolean; message: string } {
  const devId = getDeviceId();
  const maxSeen = Number(localStorage.getItem(MAX_SEEN_KEY) || '0');
  if (Date.now() + 300_000 < maxSeen) {
    return { ok: false, message: 'Device date/time rolled back. Set Automatic Date & Time first.' };
  }
  const res = verifyActivationKey(rawKey, devId, Date.now());
  if (!res.valid || !res.payload) {
    return { ok: false, message: res.error || 'Invalid activation key' };
  }
  const rec: StoredLicenseRecord = {
    key: rawKey.trim(),
    payload: res.payload,
    activatedAt: Date.now(),
  };
  localStorage.setItem(LICENSE_KEY, JSON.stringify(rec));
  refreshLicense();
  return {
    ok: true,
    message: `Activated ${res.payload.plan === 'LIFETIME' ? 'Lifetime' : res.payload.plan === 'ANNUAL' ? '1 Year' : (res.payload.days || '') + ' Days'} license!`,
  };
}

function openSheet(id: string): void {
  document.getElementById(id)?.classList.add('open');
}

function closeSheet(id: string): void {
  if (id === 'sheetScanner') stopActiveScanner();
  document.getElementById(id)?.classList.remove('open');
}

function stopActiveScanner(): void {
  activeScanner?.stop();
  activeScanner = null;
}

function resizeUploadImage(file: File, onReady: (dataUrl: string) => void): void {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 320;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
      onReady(canvas.toDataURL('image/png'));
    };
    img.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
}

async function triggerDirectPrint(bill: Bill): Promise<void> {
  const html = await buildA4InvoiceHtml(bill, state.settings);
  directPrintA4(html, bill.docNo);
}

function mountShell(): void {
  const appShellHtml = `
  <div class="app-shell">
    <div id="toast" class="toast"></div>

    <!-- OFFLINE ED25519 ACTIVATION GATE (APK) -->
    <div id="licenseOverlay" class="login-overlay" style="z-index:55; display:none;">
      <div class="login-card">
        <div style="text-align:center; margin-bottom:12px;">
          <img src="./app-logo.png" alt="Logo" style="width:62px; height:62px; object-fit:contain; background:transparent;" />
          <div style="font-size:17px; font-weight:800; margin-top:6px;">MedCare App Activation</div>
          <div class="muted">Offline Ed25519 License Key Gate</div>
        </div>
        <div id="licAlertBox" style="display:none; padding:8px 10px; border-radius:10px; background:var(--danger-soft); color:var(--danger); font-size:11px; font-weight:600; margin-bottom:10px;"></div>
        <div class="device-box">
          <div>
            <div class="muted" style="font-size:10px;">Your Device ID</div>
            <strong style="font-family:Consolas,monospace; font-size:13px;" id="licDeviceCode">MC-0000-0000-0000</strong>
          </div>
          <div style="display:flex; gap:5px;">
            <button type="button" class="btn btn-outline" style="height:28px; font-size:10px; padding:0 8px;" id="copyDevIdBtn">Copy ID</button>
            <button type="button" class="btn btn-success" style="height:28px; font-size:10px; padding:0 8px;" id="waDevIdBtn">WhatsApp</button>
          </div>
        </div>
        <form id="licActivateForm">
          <div class="form-group">
            <label for="licKeyInput">Activation Key (VCK1...)</label>
            <textarea id="licKeyInput" required placeholder="Paste VCK1.<payload>.<signature>"></textarea>
          </div>
          <button type="submit" class="btn btn-primary btn-full">Activate App Offline</button>
        </form>
        <div style="display:flex; align-items:center; justify-content:center; gap:6px; margin-top:12px;" class="muted">
          <img src="./omniverse-logo.png" alt="Omniverse Logix" style="width:16px; height:16px; object-fit:contain;" />
          <span>Created by <strong>Omniverse Logix</strong></span>
        </div>
      </div>
    </div>

    <!-- LOGIN SCREEN -->
    <div id="loginOverlay" class="login-overlay">
      <div class="login-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <span class="badge ok" id="loginLicBadge">Active</span>
          <button type="button" class="btn btn-outline" style="height:28px; font-size:11px;" id="loginThemeBtn">🌙 Dark</button>
        </div>
        <div style="text-align:center; margin-bottom:12px;">
          <img src="./app-logo.png" id="loginLogoImg" alt="Logo" style="width:64px; height:64px; object-fit:contain; background:transparent;" />
          <div style="font-size:16px; font-weight:800; margin-top:6px;" id="loginShopTitle">MedCare Medical &amp; Cosmetics</div>
          <div class="muted">Sign in as Admin (Full) or Staff (Limited)</div>
        </div>
        <div id="loginUserChips" class="pill-row" style="justify-content:center; margin-bottom:10px; flex-wrap:wrap;"></div>
        <form id="loginForm">
          <div class="form-group"><label for="loginUser">Username</label><input id="loginUser" type="text" required value="admin" /></div>
          <div class="form-group"><label for="loginPass">Password</label><input id="loginPass" type="password" required placeholder="Default: 1234" /></div>
          <button type="submit" class="btn btn-primary btn-full" style="margin-top:6px;">Login to App</button>
        </form>
        <div class="muted" id="loginHintText" style="text-align:center; margin-top:8px;">Admin: <strong>admin</strong> / <strong>1234</strong> • Limited Staff: <strong>staff</strong> / <strong>1234</strong></div>
        <div style="display:flex; align-items:center; justify-content:center; gap:6px; margin-top:10px; padding-top:8px; border-top:1px solid var(--border);" class="muted">
          <img src="./omniverse-logo.png" alt="Omniverse Logix" style="width:16px; height:16px; object-fit:contain;" />
          <span>Created by <strong>Omniverse Logix</strong></span>
        </div>
      </div>
    </div>

    <!-- TOP BAR -->
    <header class="topbar">
      <div class="brand">
        <img src="./app-logo.png" id="headerLogoImg" class="brand-logo" alt="Logo" />
        <div style="min-width:0;">
          <div class="brand-title" id="headerShopName">MedCare Medical &amp; Cosmetics</div>
          <div class="brand-sub" id="headerShopSub">Offline GST &amp; Stock Billing</div>
        </div>
      </div>
      <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
        <button type="button" class="icon-btn" id="headerNotifBtn" title="Important Alerts &amp; Backup Reminders">🔔<span class="icon-badge" id="headerNotifBadge" style="display:none;">0</span></button>
        <button type="button" class="icon-btn" id="headerThemeBtn" title="Light / Dark Theme">🌙</button>
      </div>
    </header>

    <!-- MAIN WORKSPACE -->
    <main class="content">
      <!-- 1. HOME -->
      <section id="screen-home" class="screen active">
        <div id="dailyBackupBar" class="reminder-bar" style="display:none;">
          <span>☁️ <span id="dailyBackupBarText">Daily backup due today</span></span>
          <button type="button" class="btn btn-primary" style="height:26px; font-size:10px; padding:0 8px;" id="homeBackupNowBtn">Backup Now</button>
        </div>

        <div class="kpi-grid-4">
          <button type="button" class="kpi-box" id="kpiBtnSales"><div class="kpi-label">Today Sales</div><div class="kpi-val" id="kpiSales">₹0</div><div class="kpi-sub">Report ↗</div></button>
          <button type="button" class="kpi-box" id="kpiBtnCounts"><div class="kpi-label">Bills / Pur</div><div class="kpi-val" id="kpiCounts">0 / 0</div><div class="kpi-sub">Bills ↗</div></button>
          <button type="button" class="kpi-box" id="kpiBtnKhata"><div class="kpi-label">Khata Due</div><div class="kpi-val" id="kpiKhata" style="color:var(--warn)">₹0</div><div class="kpi-sub">Khata ↗</div></button>
          <button type="button" class="kpi-box" id="kpiBtnAlerts"><div class="kpi-label">Alerts</div><div class="kpi-val" id="kpiAlerts" style="color:var(--danger)">0</div><div class="kpi-sub">Check ↗</div></button>
        </div>

        <!-- Dashboard Insight Widgets (Admin Only Clickable Redirects) -->
        <div class="insight-strip" id="homeInsightStrip">
          <button type="button" class="insight-card" id="insMonthSalesBtn">
            <div><div class="l">This Month Sales</div><div class="v" id="insMonthSales">₹0</div></div>
            <span class="go">↗</span>
          </button>
          <button type="button" class="insight-card" id="insMonthPurBtn">
            <div><div class="l">Supplier Due</div><div class="v" id="insSupplierDue" style="color:var(--danger)">₹0</div></div>
            <span class="go">↗</span>
          </button>
          <button type="button" class="insight-card" id="insMonthExpBtn">
            <div><div class="l">Month Expenses</div><div class="v" id="insMonthExp">₹0</div></div>
            <span class="go">↗</span>
          </button>
          <button type="button" class="insight-card" id="insStockValBtn">
            <div><div class="l">Stock Worth (Sale)</div><div class="v" id="insStockVal" style="color:var(--accent)">₹0</div></div>
            <span class="go">↗</span>
          </button>
        </div>

        <div class="action-grid">
          <button type="button" class="tile hero" data-go-tab="bill">
            <div>
              <div class="t" style="font-size:14px;">+ New Bill (Direct A4 Print)</div>
              <div class="d">Search stock, scan barcode, dual-UOM, GST &amp; A4</div>
            </div>
            <span class="ico">🧾</span>
          </button>
          <button type="button" class="tile" id="homeAddStockBtn"><span class="ico">💊</span><div><div class="t">+ Add Stock</div><div class="d">Search / Scan</div></div></button>
          <button type="button" class="tile" id="homeAddPurchaseBtn"><span class="ico">📦</span><div><div class="t">+ Purchase</div><div class="d">Stock-In / CSV</div></div></button>
          <button type="button" class="tile" id="homeReportsBtn"><span class="ico">📊</span><div><div class="t">15 Reports</div><div class="d" id="homeExpirySub">GST / Expiry</div></div></button>
          <button type="button" class="tile" id="homeExpenseBtn"><span class="ico">💸</span><div><div class="t">Expenses</div><div class="d">Daily Cashflow</div></div></button>
          <button type="button" class="tile" id="homeStaffStockBtn" style="display:none;"><span class="ico">💊</span><div><div class="t">Check Stock</div><div class="d">Rates &amp; Expiry</div></div></button>
          <button type="button" class="tile" id="homeStaffKhataBtn" style="display:none;"><span class="ico">📒</span><div><div class="t">Khata Due</div><div class="d">Collect Payment</div></div></button>
        </div>

        <div class="card-fill">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:6px; flex-shrink:0;">
            <div class="pill-row">
              <button type="button" class="pill active" data-homelist="bills">Recent Bills</button>
              <button type="button" class="pill" data-homelist="purchases">Purchases</button>
            </div>
            <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 8px;" id="homeViewAllBtn">View All</button>
          </div>
          <div class="scroll-zone" id="homeRecentZone"></div>
        </div>
      </section>

      <!-- 2. BILL (POS) -->
      <section id="screen-bill" class="screen">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-shrink:0;">
          <div class="pill-row" style="flex:1; min-width:0;">
            <button type="button" class="pill active" data-doctype="TAX_INVOICE">Invoice</button>
            <button type="button" class="pill" data-doctype="COUNTER_SALE">Counter Sale</button>
            <button type="button" class="pill" data-doctype="ESTIMATE">Estimate</button>
            <button type="button" class="pill" data-doctype="CREDIT_NOTE">Return</button>
          </div>
          <button type="button" class="btn btn-outline" style="height:28px; font-size:10px; flex-shrink:0;" id="toggleBillMetaBtn">+ Party / Tax</button>
        </div>

        <div id="billEditBanner" class="reminder-bar" style="display:none;">
          <span id="billEditBannerText">Editing saved bill</span>
          <button type="button" class="btn btn-outline" style="height:24px; font-size:10px; padding:0 8px;" id="cancelBillEditBtn">Cancel Edit</button>
        </div>

        <div class="card" style="padding:8px;">
          <div class="form-row">
            <input id="billCustName" type="text" placeholder="Customer / Patient Name" />
            <input id="billCustPhone" type="tel" placeholder="Mobile (Optional)" />
          </div>
          <div id="billExtraBox" style="display:none; margin-top:6px;">
            <div class="form-row" style="margin-bottom:6px;">
              <select id="billPartyPick"><option value="">-- Select Khata Party --</option></select>
              <select id="billDoctorPick"><option value="">-- Ref Doctor (Comm) --</option></select>
            </div>
            <div class="form-row-3">
              <select id="billTaxMode"><option value="INTRA">CGST+SGST</option><option value="INTER">IGST</option></select>
              <select id="billPriceMode"><option value="INCLUSIVE">Incl. GST</option><option value="EXCLUSIVE">Excl. GST</option></select>
              <select id="billTier"><option value="RETAIL">Retail</option><option value="WHOLESALE">Wholesale</option><option value="CLINIC_VIP">Clinic/VIP</option></select>
            </div>
            <div class="form-row" style="margin-top:6px;">
              <input id="billRefPct" type="number" min="0" max="100" step="0.5" placeholder="Dr Comm %" />
              <input id="billCustGstin" type="text" placeholder="Party GSTIN (Optional)" />
            </div>
          </div>
          <!-- LIVE STOCK SEARCH + SCAN + VOICE + ADD CUSTOM -->
          <div style="display:flex; gap:5px; margin-top:6px; align-items:center;">
            <div class="search-wrap">
              <input id="billStockSearch" type="text" autocomplete="off" placeholder="Search stock (name, salt, batch, barcode)..." />
              <div id="billStockResults" class="search-results"></div>
            </div>
            <button type="button" class="btn btn-outline" style="width:36px; padding:0;" id="billScanBtn" title="Scan Barcode">📷</button>
            <button type="button" class="btn btn-outline" style="width:36px; padding:0;" id="billVoiceBtn" title="Voice Search">🎙️</button>
            <button type="button" class="btn btn-primary" style="padding:0 10px;" id="openCustomBillItemBtn">+ Item</button>
          </div>
        </div>

        <div class="scroll-zone" id="cartListZone"></div>

        <div class="card" style="padding:8px 10px; border-color:var(--primary);">
          <div style="display:grid; grid-template-columns:1fr 68px 80px 1fr; gap:5px; align-items:center; margin-bottom:6px;">
            <select id="billPayMode">
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="BANK">Bank</option>
              <option value="CREDIT">Khata</option>
            </select>
            <input id="billDiscPct" type="number" min="0" max="100" step="0.5" value="0" placeholder="Disc%" />
            <input id="billPaidInput" type="number" min="0" step="0.01" placeholder="Paid ₹" />
            <div style="text-align:right;">
              <div class="muted" style="font-size:9px;" id="billGstText">GST ₹0.00</div>
              <div style="font-size:15px; font-weight:800; color:var(--primary);" id="billGrandTotal">₹0.00</div>
            </div>
          </div>
          <button type="button" class="btn btn-success btn-full" id="saveDirectPrintBtn">Save &amp; Direct A4 Print</button>
        </div>
      </section>

      <!-- 3. STOCK -->
      <section id="screen-stock" class="screen">
        <div class="card" style="padding:8px;">
          <div style="display:flex; gap:5px; margin-bottom:6px;">
            <input id="stockSearch" type="text" placeholder="Search stock or medicine catalog..." style="flex:1; min-width:0;" />
            <button type="button" class="btn btn-outline" style="width:36px; padding:0;" id="stockScanBtn" title="Scan Medicine">📷</button>
            <button type="button" class="btn btn-outline" style="width:36px; padding:0;" id="stockVoiceBtn" title="Voice Search">🎙️</button>
            <button type="button" class="btn btn-primary" style="padding:0 10px;" id="stockAddBtn">+ Add</button>
          </div>
          <div class="pill-row">
            <button type="button" class="pill active" data-sfilter="all">All</button>
            <button type="button" class="pill" data-sfilter="medicine">Medicines</button>
            <button type="button" class="pill" data-sfilter="cosmetic">Cosmetics</button>
            <button type="button" class="pill" data-sfilter="expiring">Expiring</button>
            <button type="button" class="pill" data-sfilter="low">Low Stock</button>
          </div>
        </div>
        <div class="scroll-zone" id="stockListZone"></div>
      </section>

      <!-- 4. KHATA -->
      <section id="screen-khata" class="screen">
        <div class="kpi-grid-2">
          <div class="kpi-box"><div class="kpi-label">Pending Khata</div><div class="kpi-val" id="khataTotalDue" style="color:var(--warn)">₹0</div></div>
          <div class="kpi-box"><div class="kpi-label">Dr Commissions</div><div class="kpi-val" id="khataTotalComm" style="color:var(--primary)">₹0</div></div>
        </div>
        <div class="card" style="padding:8px;">
          <div class="pill-row" style="margin-bottom:6px;">
            <button type="button" class="pill active" data-kfilter="all">All Parties</button>
            <button type="button" class="pill" data-kfilter="due">Pending Udhaar</button>
            <button type="button" class="pill" data-kfilter="doctor">Doctors / Clinics</button>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <input id="khataSearch" type="text" placeholder="Search party or phone..." style="flex:1; min-width:0;" />
            <button type="button" class="btn btn-primary" id="khataAddBtn">+ Add Party</button>
          </div>
        </div>
        <div class="scroll-zone" id="khataListZone"></div>
      </section>

      <!-- 5. MORE -->
      <section id="screen-more" class="screen">
        <div class="pill-row">
          <button type="button" class="pill active" data-msec="bills">Bills (<span id="moreBillsCount">0</span>)</button>
          <button type="button" class="pill" data-msec="purchases">Purchases (<span id="morePurCount">0</span>)</button>
          <button type="button" class="pill" data-msec="expenses">Expenses</button>
          <button type="button" class="pill" data-msec="reports">15 Reports</button>
          <button type="button" class="pill" data-msec="gst">GSTR 1/2/3B</button>
          <button type="button" class="pill" data-msec="settings">Settings</button>
        </div>
        <div class="scroll-zone" id="moreContentZone"></div>
      </section>
    </main>

    <!-- PINNED BOTTOM NAVIGATION -->
    <nav class="bottom-nav">
      <button type="button" class="nav-btn active" data-tab="home"><span class="ico">🏠</span><span>Home</span></button>
      <button type="button" class="nav-btn" data-tab="bill"><span class="ico">🧾</span><span>Bill</span></button>
      <button type="button" class="nav-btn" data-tab="stock"><span class="ico">💊</span><span>Stock</span></button>
      <button type="button" class="nav-btn" data-tab="khata"><span class="ico">📒</span><span>Khata</span></button>
      <button type="button" class="nav-btn" data-tab="more"><span class="ico">☰</span><span>More</span></button>
      <div class="brand-credit"><img src="./omniverse-logo.png" alt="Omniverse Logix" /><span>Created by Omniverse Logix</span></div>
    </nav>
  </div>

  <!-- MODAL: BARCODE SCANNER & MEDICINE INFO -->
  <div id="sheetScanner" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3 id="scannerTitle">Scan Medicine / Cosmetic Barcode</h3><button type="button" class="close-btn" data-close="sheetScanner">&times;</button></div>
      <div class="sheet-body">
        <div class="scanner-box">
          <video id="scannerVideo" playsinline muted></video>
          <div class="scanner-line"></div>
        </div>
        <div class="zoom-bar">
          <span class="badge ok" id="scanZoomBadge">Auto Zoom 1.4x</span>
          <input id="scanZoomSlider" type="range" min="1" max="4" step="0.2" value="1.4" />
          <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" id="scanAutoZoomBtn">Auto</button>
          <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" data-szoom="2">2x</button>
          <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" data-szoom="3">3x</button>
          <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" id="scanTorchBtn">🔦</button>
        </div>
        <div class="muted" id="scannerStatus" style="margin-bottom:8px;">Auto-zoom active for short &amp; tiny medicine barcodes...</div>
        <form id="manualBarcodeForm" style="display:flex; gap:6px; margin-bottom:10px;">
          <input id="manualBarcodeInput" type="text" placeholder="Or type / paste barcode number..." style="flex:1;" />
          <button type="submit" class="btn btn-primary">Lookup</button>
        </form>
        <div id="scanResultBox"></div>
      </div>
    </div>
  </div>

  <!-- MODAL: FAST PURCHASE IMPORT (CSV / TEXT) -->
  <div id="sheetPurchaseImport" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>Fast Purchase Import (CSV / Bill Text)</h3><button type="button" class="close-btn" data-close="sheetPurchaseImport">&times;</button></div>
      <div class="sheet-body">
        <div style="display:flex; gap:8px; margin-bottom:8px;">
          <input id="purImportCsvFile" type="file" accept=".csv,.txt,text/csv" style="padding:5px; font-size:11px; flex:1;" />
          <button type="button" class="btn btn-outline" id="downloadSamplePurCsvBtn">Sample CSV</button>
        </div>
        <div class="form-group">
          <label>Or Paste Distributor Bill Lines (Name, Qty, Cost, Batch, YYYY-MM)</label>
          <textarea id="purImportRawText" placeholder="Dolo 650mg Tablet, 20, 21.50, DL26-10, 2028-06&#10;Pan-D Capsule, 10, 145.00, PD26-04, 2027-11"></textarea>
        </div>
        <button type="button" class="btn btn-outline btn-full" style="height:34px; margin-bottom:8px;" id="parsePurImportBtn">Preview Parsed Items</button>
        <div id="purImportPreviewZone" style="display:grid; gap:5px; max-height:160px; overflow-y:auto; margin-bottom:10px;"></div>
        <button type="button" class="btn btn-primary btn-full" id="applyPurImportBtn">Add Parsed Items to Purchase Bill</button>
      </div>
    </div>
  </div>

  <!-- MODAL: ADD / EDIT DAILY EXPENSE -->
  <div id="sheetExpense" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3 id="expModalTitle">Add Daily Expense</h3><button type="button" class="close-btn" data-close="sheetExpense">&times;</button></div>
      <form class="sheet-body" id="expenseForm">
        <input type="hidden" id="expEditId" />
        <div class="form-row">
          <div class="form-group">
            <label>Category</label>
            <select id="expCat">${EXPENSE_CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
          </div>
          <div class="form-group"><label>Date</label><input id="expDate" type="date" /></div>
        </div>
        <div class="form-group"><label>Title / Description *</label><input id="expTitle" type="text" required placeholder="e.g., Shop Rent / Courier" /></div>
        <div class="form-row">
          <div class="form-group"><label>Amount (₹) *</label><input id="expAmt" type="number" step="0.01" min="0.01" required /></div>
          <div class="form-group"><label>Payment Mode</label><select id="expMode"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK">Bank</option><option value="CARD">Card</option></select></div>
        </div>
        <div class="form-group"><label>Notes</label><input id="expNotes" type="text" placeholder="Optional" /></div>
        <button type="submit" class="btn btn-primary btn-full">Save Expense</button>
      </form>
    </div>
  </div>

  <!-- MODAL: FIRST-RUN SHOP SETUP WIZARD (Same Image Input Interface) -->
  <div id="sheetSetup" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>Shop Setup (One-Time Startup)</h3><button type="button" class="close-btn" data-close="sheetSetup">&times;</button></div>
      <form class="sheet-body" id="setupForm">
        <div class="form-group"><label>Store Name *</label><input id="setShopName" type="text" required placeholder="e.g., Sai Medical & Cosmetics" /></div>
        <div class="form-row">
          <div class="form-group"><label>Phone</label><input id="setPhone" type="tel" placeholder="98XXXXXXXX" /></div>
          <div class="form-group"><label>GSTIN</label><input id="setGstin" type="text" maxlength="15" placeholder="Optional" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Drug License No.</label><input id="setDl" type="text" placeholder="20B / 21B" /></div>
          <div class="form-group"><label>UPI ID</label><input id="setUpi" type="text" placeholder="shop@upi" /></div>
        </div>
        <div class="form-group"><label>Address</label><input id="setAddr" type="text" placeholder="Market Road, City" /></div>
        <div class="form-row" style="margin-bottom:10px;">
          <div class="form-group"><label>Shop Logo</label><input id="setupLogoInput" type="file" accept="image/*" style="padding:5px;font-size:11px;" /></div>
          <div class="form-group"><label>Stamp / Sign</label><input id="setupStampInput" type="file" accept="image/*" style="padding:5px;font-size:11px;" /></div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 2fr; gap:8px;">
          <button type="button" class="btn btn-outline" id="skipSetupBtn">Skip</button>
          <button type="submit" class="btn btn-primary">Save &amp; Start</button>
        </div>
      </form>
    </div>
  </div>

  <!-- MODAL: SHOP PROFILE & BRANDING SETTINGS (Same Image Input Interface) -->
  <div id="sheetShopProfile" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>Shop Details, Bank &amp; Images</h3><button type="button" class="close-btn" data-close="sheetShopProfile">&times;</button></div>
      <form class="sheet-body" id="shopProfileForm">
        <div class="form-group"><label>Store Name *</label><input id="spShopName" type="text" required /></div>
        <div class="form-row">
          <div class="form-group"><label>Phone</label><input id="spPhone" type="tel" /></div>
          <div class="form-group"><label>GSTIN</label><input id="spGstin" type="text" maxlength="15" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Drug License No.</label><input id="spDl" type="text" /></div>
          <div class="form-group"><label>State Code</label><input id="spStateCode" type="text" maxlength="2" placeholder="27" /></div>
        </div>
        <div class="form-group"><label>Address</label><input id="spAddr" type="text" /></div>
        <div class="form-group"><label>UPI ID (for Invoice QR)</label><input id="spUpi" type="text" placeholder="shop@okaxis" /></div>
        <div class="form-group"><label>Bank Details</label><input id="spBank" type="text" placeholder="Bank, A/C No., IFSC" /></div>
        <div class="form-group"><label>Invoice Terms &amp; Conditions</label><textarea id="spTerms"></textarea></div>
        <div class="form-row" style="margin-bottom:10px;">
          <div class="form-group"><label>Shop Logo</label><input id="spLogoInput" type="file" accept="image/*" style="padding:5px;font-size:11px;" /></div>
          <div class="form-group"><label>Stamp / Sign</label><input id="spStampInput" type="file" accept="image/*" style="padding:5px;font-size:11px;" /></div>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Save Shop Profile</button>
      </form>
    </div>
  </div>

  <!-- MODAL: ADD / EDIT PRODUCT -->
  <div id="sheetProduct" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3 id="prodModalTitle">Add Product</h3><button type="button" class="close-btn" data-close="sheetProduct">&times;</button></div>
      <form class="sheet-body" id="productForm">
        <input type="hidden" id="prodEditId" />
        <div class="form-group"><label>Item Name *</label><input id="pName" type="text" required placeholder="Dolo 650 / Cetaphil" /></div>
        <div class="form-row">
          <div class="form-group">
            <label>Category</label>
            <select id="pCat">
              <option value="Tablets & Capsules">Tablets &amp; Capsules</option>
              <option value="Syrups & Drops">Syrups &amp; Drops</option>
              <option value="Cosmetics & Skincare">Cosmetics &amp; Skincare</option>
              <option value="Hair Care">Hair Care</option>
              <option value="Surgicals & Devices">Surgicals &amp; Devices</option>
            </select>
          </div>
          <div class="form-group"><label>Brand / Salt</label><input id="pBrand" type="text" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Barcode / EAN</label><input id="pBarcode" type="text" placeholder="Scan or enter barcode" /></div>
          <div class="form-group"><label>Rack</label><input id="pRack" type="text" placeholder="A-1" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>HSN</label><input id="pHsn" type="text" placeholder="3004" /></div>
          <div class="form-group"><label>GST %</label><select id="pGst"><option value="0">0%</option><option value="5">5%</option><option value="12" selected>12%</option><option value="18">18%</option><option value="28">28%</option></select></div>
          <div class="form-group"><label>Min Alert</label><input id="pMinStock" type="number" min="0" value="5" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>Purchase Unit</label><input id="pPurUnit" type="text" value="Box" /></div>
          <div class="form-group"><label>Sale Unit</label><input id="pSaleUnit" type="text" value="Strip" /></div>
          <div class="form-group"><label>Factor (1 Pur =)</label><input id="pConv" type="number" min="1" value="10" /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Stock (Sale Units)</label><input id="pStock" type="number" min="0" step="0.01" value="0" /></div>
          <div class="form-group"><label>Batch No.</label><input id="pBatch" type="text" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>Purchase ₹</label><input id="pPurPrice" type="number" step="0.01" min="0" value="0" /></div>
          <div class="form-group"><label>MRP ₹</label><input id="pMrp" type="number" step="0.01" min="0" value="0" /></div>
          <div class="form-group"><label>Retail Sale ₹ *</label><input id="pSalePrice" type="number" step="0.01" min="0" required /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>Wholesale ₹</label><input id="pWholesalePrice" type="number" step="0.01" min="0" value="0" /></div>
          <div class="form-group"><label>Clinic / VIP ₹</label><input id="pClinicPrice" type="number" step="0.01" min="0" value="0" /></div>
          <div class="form-group"><label>Expiry Month</label><input id="pExp" type="month" /></div>
        </div>
        <div class="form-row" style="margin-bottom:10px;">
          <label style="display:flex; align-items:center; gap:6px;"><input id="pRx" type="checkbox" style="width:16px;height:16px;" /> Schedule H (Rx)</label>
          <label style="display:flex; align-items:center; gap:6px;"><input id="pSerial" type="checkbox" style="width:16px;height:16px;" /> Track Serial / IMEI</label>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Save Product</button>
      </form>
    </div>
  </div>

  <!-- MODAL: CUSTOM BILL ITEM -->
  <div id="sheetBillItem" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>Add Custom Item to Bill</h3><button type="button" class="close-btn" data-close="sheetBillItem">&times;</button></div>
      <form class="sheet-body" id="billItemForm">
        <div class="form-group"><label>Item Name *</label><input id="biName" type="text" required /></div>
        <div class="form-row-3">
          <div class="form-group"><label>Qty *</label><input id="biQty" type="number" min="1" value="1" required /></div>
          <div class="form-group"><label>Unit</label><input id="biUnit" type="text" value="Strip" /></div>
          <div class="form-group"><label>HSN</label><input id="biHsn" type="text" placeholder="3004" /></div>
        </div>
        <div class="form-row-3">
          <div class="form-group"><label>Rate (₹) *</label><input id="biRate" type="number" step="0.01" min="0" required /></div>
          <div class="form-group"><label>Disc %</label><input id="biDisc" type="number" step="0.5" min="0" max="100" value="0" /></div>
          <div class="form-group"><label>GST %</label><select id="biGst"><option value="0">0%</option><option value="5">5%</option><option value="12" selected>12%</option><option value="18">18%</option><option value="28">28%</option></select></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Batch</label><input id="biBatch" type="text" /></div>
          <div class="form-group"><label>Expiry</label><input id="biExp" type="month" /></div>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Add to Bill</button>
      </form>
    </div>
  </div>

  <!-- MODAL: ADD / EDIT PURCHASE -->
  <div id="sheetPurchase" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3 id="purModalTitle">New Purchase (Stock-In)</h3><button type="button" class="close-btn" data-close="sheetPurchase">&times;</button></div>
      <form class="sheet-body" id="purchaseForm">
        <input type="hidden" id="purEditId" />
        <div style="display:flex; gap:6px; margin-bottom:8px;">
          <input id="purSup" type="text" required placeholder="Supplier / Distributor *" style="flex:1;" />
          <button type="button" class="btn btn-outline" id="openFastPurImportBtn">⚡ Fast CSV/Text</button>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Supplier Invoice Ref</label><input id="purRef" type="text" placeholder="INV-001" /></div>
          <div class="form-group"><label>Date</label><input id="purDate" type="date" /></div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Payment Mode</label>
            <select id="purPayMode"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK">Bank</option><option value="CREDIT">Credit (Due)</option></select>
          </div>
          <div class="form-group"><label>Paid Amount (₹)</label><input id="purPaidAmt" type="number" step="0.01" min="0" value="0" /></div>
        </div>
        <div class="form-group"><label>Notes</label><input id="purNotes" type="text" placeholder="Optional" /></div>

        <div class="card" style="background:var(--surface-soft); margin-bottom:8px;">
          <strong style="font-size:11px;">Add Purchase Line Item</strong>
          <div class="form-row" style="margin-top:6px;">
            <select id="purProdPick"><option value="">-- New / Unlinked --</option></select>
            <input id="purLineName" type="text" placeholder="Item Name" />
          </div>
          <div class="form-row-3" style="margin-top:6px;">
            <select id="purLineUnit"><option value="PURCHASE">Box (Pur Unit)</option><option value="SALE">Strip (Sale Unit)</option></select>
            <input id="purLineQty" type="number" min="1" value="1" placeholder="Qty" />
            <input id="purLineRate" type="number" step="0.01" min="0" placeholder="Cost Rate ₹" />
          </div>
          <div class="form-row-3" style="margin-top:6px;">
            <input id="purLineBatch" type="text" placeholder="Batch" />
            <input id="purLineExp" type="month" />
            <button type="button" class="btn btn-outline" id="addPurLineBtn">+ Add Line</button>
          </div>
          <div id="purLinesPreview" style="display:grid; gap:4px; margin-top:8px;"></div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span class="muted">Purchase Total:</span>
          <strong id="purTotalDisplay" style="font-size:15px; color:var(--primary);">₹0.00</strong>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Save Purchase &amp; Update Stock</button>
      </form>
    </div>
  </div>

  <!-- MODAL: PAY SUPPLIER DUE -->
  <div id="sheetPayDue" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>Pay Supplier Due</h3><button type="button" class="close-btn" data-close="sheetPayDue">&times;</button></div>
      <form class="sheet-body" id="payDueForm">
        <input type="hidden" id="pdPurId" />
        <div class="device-box">
          <div><div class="muted">Pending Supplier Due</div><strong id="pdDueAmt" style="font-size:16px; color:var(--danger);">₹0.00</strong></div>
          <button type="button" class="btn btn-outline" style="height:28px; font-size:11px;" id="pdFullBtn">Full Due</button>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Pay Amount (₹) *</label><input id="pdAmt" type="number" step="0.01" min="0.01" required /></div>
          <div class="form-group"><label>Mode</label><select id="pdMode"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="BANK">Bank</option></select></div>
        </div>
        <div class="form-group"><label>Reference / UTR</label><input id="pdRef" type="text" placeholder="Optional" /></div>
        <button type="submit" class="btn btn-success btn-full">Record Supplier Payment</button>
      </form>
    </div>
  </div>

  <!-- MODAL: ADD / EDIT KHATA PARTY -->
  <div id="sheetCustomer" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3 id="custModalTitle">Add Party</h3><button type="button" class="close-btn" data-close="sheetCustomer">&times;</button></div>
      <form class="sheet-body" id="customerForm">
        <input type="hidden" id="custEditId" />
        <div class="form-group"><label>Name *</label><input id="cName" type="text" required /></div>
        <div class="form-row">
          <div class="form-group"><label>Phone</label><input id="cPhone" type="tel" /></div>
          <div class="form-group"><label>Type</label><select id="cType"><option value="Patient">Patient</option><option value="Doctor / Clinic">Doctor / Clinic</option><option value="Wholesale">Wholesale</option></select></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>GSTIN</label><input id="cGstin" type="text" maxlength="15" /></div>
          <div class="form-group"><label>Dr Commission %</label><input id="cRefPct" type="number" min="0" max="100" step="0.5" value="0" /></div>
        </div>
        <div class="form-group"><label>Address</label><input id="cAddr" type="text" /></div>
        <div class="form-group"><label>Opening / Pending Balance (₹)</label><input id="cBal" type="number" step="0.01" min="0" value="0" /></div>
        <button type="submit" class="btn btn-primary btn-full">Save Party</button>
      </form>
    </div>
  </div>

  <!-- MODAL: KHATA PAYMENT & LEDGER -->
  <div id="sheetKhataPay" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3 id="kpTitle">Khata Ledger</h3><button type="button" class="close-btn" data-close="sheetKhataPay">&times;</button></div>
      <div class="sheet-body">
        <div class="device-box">
          <div><div class="muted">Pending Udhaar</div><strong id="kpDue" style="font-size:17px; color:var(--danger);">₹0.00</strong></div>
          <button type="button" class="btn btn-outline" style="height:28px; font-size:11px;" id="kpFullBtn">Full Due</button>
        </div>
        <form id="khataPayForm">
          <input type="hidden" id="kpCustId" />
          <div class="form-row">
            <div class="form-group"><label>Receive Amount (₹) *</label><input id="kpAmt" type="number" step="0.01" min="0.01" required /></div>
            <div class="form-group"><label>Mode</label><select id="kpMode"><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="CARD">Card</option><option value="BANK">Bank</option></select></div>
          </div>
          <div class="form-group"><label>Note</label><input id="kpNote" type="text" /></div>
          <button type="submit" class="btn btn-success btn-full">Receive Payment</button>
        </form>
        <div style="margin-top:12px;">
          <strong style="font-size:11px; color:var(--muted);">LEDGER HISTORY</strong>
          <div id="kpTxnList" style="display:grid; gap:6px; margin-top:6px; max-height:170px; overflow-y:auto;"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- MODAL: LICENSE UPGRADE -->
  <div id="sheetLicense" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>License Status &amp; Upgrade</h3><button type="button" class="close-btn" data-close="sheetLicense">&times;</button></div>
      <div class="sheet-body">
        <div id="licModalInfo" class="card" style="margin-bottom:10px;"></div>
        <div class="device-box">
          <div><div class="muted" style="font-size:10px;">Device ID</div><strong id="licModalDevCode" style="font-family:Consolas,monospace; font-size:12px;">MC-0000-0000-0000</strong></div>
          <button type="button" class="btn btn-outline" style="height:28px; font-size:11px;" id="copyModalDevIdBtn">Copy</button>
        </div>
        <form id="licUpgradeForm">
          <div class="form-group"><label>Enter New / Upgrade Key (VCK1...)</label><textarea id="licUpgradeInput" required placeholder="VCK1.<payload>.<signature>"></textarea></div>
          <button type="submit" class="btn btn-primary btn-full">Activate Key</button>
        </form>
      </div>
    </div>
  </div>

  <!-- MODAL: IMPORTANT NOTIFICATIONS & REMINDERS -->
  <div id="sheetNotifications" class="sheet-backdrop">
    <div class="sheet">
      <div class="sheet-head"><h3>Important Alerts &amp; Backup Reminders</h3><button type="button" class="close-btn" data-close="sheetNotifications">&times;</button></div>
      <div class="sheet-body">
        <div class="card" style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
            <div>
              <strong style="font-size:12px;">Phone Notification Status</strong>
              <div class="muted" id="notifPermStatusText">Checking permission...</div>
            </div>
            <button type="button" class="btn btn-primary" style="height:28px; font-size:11px;" id="enablePhoneNotifBtn">Allow Alerts</button>
          </div>
          <label style="display:flex; align-items:center; gap:6px; font-size:11px; margin-bottom:6px;">
            <input type="checkbox" id="chkDailyNotifPref" ${state.settings.dailyDriveBackup ? 'checked' : ''} />
            Daily 8:30 PM evening backup &amp; urgent alert reminder
          </label>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-outline" style="flex:1; height:30px; font-size:11px;" id="pushTestNotifBtn">Send Alert to Notification Bar</button>
          </div>
        </div>
        <div id="notifCenterList" style="display:grid; gap:8px;"></div>
      </div>
    </div>
  </div>

  <input id="importJsonInput" type="file" accept=".json,application/json" style="display:none;" />
  `;

  const root = document.getElementById('appRoot')!;
  if (isDemoMode()) {
    root.innerHTML = `
      <div class="demo-stage">
        <div class="demo-sidebar">
          <div style="display:flex; align-items:center; gap:10px;">
            <img src="./app-logo.png" style="width:44px; height:44px; object-fit:contain; background:transparent;" />
            <div>
              <h1>MedCare Billing</h1>
              <div style="font-size:12px; color:#5eead4; font-weight:700;">Created by Omniverse Logix</div>
            </div>
          </div>
          <p>Offline-first Medical &amp; Cosmetics GST Billing, Barcode Scanner, Medicine Catalog Lookup, 15 Medical Reports, Daily Expenses, GSTR-1/2/3B &amp; Direct A4 Invoices.</p>
          <div class="demo-card">
            <strong>Demo Login:</strong> Username <code>admin</code> • Password <code>1234</code>
          </div>
          <a href="./downloads/MedCare-Billing.apk" download class="btn btn-success" style="height:44px; font-size:14px;">⬇️ Download Android APK</a>
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-outline" style="flex:1;" id="demoLoadSampleBtn">Load Sample Data</button>
            <button type="button" class="btn btn-outline" style="flex:1;" id="demoFreshBtn">Start Fresh ₹0</button>
          </div>
        </div>
        <div class="demo-phone-frame">${appShellHtml}</div>
      </div>`;
  } else {
    root.innerHTML = appShellHtml;
  }
}

function wireEvents(): void {
  document.getElementById('demoLoadSampleBtn')?.addEventListener('click', () => {
    state = createSampleDemoData();
    restorePosDraftForType(draftDocType);
    saveState();
    applyTheme(state.settings.theme);
    renderAll();
    toast('Loaded sample data');
  });
  document.getElementById('demoFreshBtn')?.addEventListener('click', () => {
    state = createFreshState();
    restorePosDraftForType(draftDocType);
    saveState();
    applyTheme(state.settings.theme);
    renderAll();
    toast('Started fresh at ₹0');
  });

  // License overlay
  document.getElementById('copyDevIdBtn')?.addEventListener('click', () => {
    copyTextNative(licenseStatus.deviceId);
    toast('Device ID copied: ' + licenseStatus.deviceId);
  });
  document.getElementById('copyModalDevIdBtn')?.addEventListener('click', () => {
    copyTextNative(licenseStatus.deviceId);
    toast('Device ID copied');
  });
  document.getElementById('waDevIdBtn')?.addEventListener('click', () => {
    const msg = `MedCare Billing Activation Request\nDevice ID: ${licenseStatus.deviceId}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
  });
  document.getElementById('licActivateForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const key = (document.getElementById('licKeyInput') as HTMLTextAreaElement).value;
    const res = activateWithKey(key);
    if (res.ok) {
      toast(res.message);
      (document.getElementById('licKeyInput') as HTMLTextAreaElement).value = '';
    } else {
      const box = document.getElementById('licAlertBox')!;
      box.style.display = 'block';
      box.textContent = res.message;
      toast(res.message);
    }
  });
  document.getElementById('licUpgradeForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const key = (document.getElementById('licUpgradeInput') as HTMLTextAreaElement).value;
    const res = activateWithKey(key);
    toast(res.message);
    if (res.ok) {
      (document.getElementById('licUpgradeInput') as HTMLTextAreaElement).value = '';
      openLicenseModal();
      renderMore();
    }
  });

  // Theme & Login
  const toggleTheme = () => {
    applyTheme(state.settings.theme === 'dark' ? 'light' : 'dark');
    saveState();
  };
  document.getElementById('headerNotifBtn')?.addEventListener('click', openNotificationsModal);
  document.getElementById('enablePhoneNotifBtn')?.addEventListener('click', () => {
    void requestNativeNotificationPermission().then((granted) => {
      syncImportantNotificationsAndBadge(granted);
      renderNotificationsModal();
      toast(granted ? 'Phone notifications enabled' : 'Notification permission not granted');
    });
  });
  document.getElementById('chkDailyNotifPref')?.addEventListener('change', (e) => {
    state.settings.dailyDriveBackup = (e.target as HTMLInputElement).checked;
    saveState();
    syncImportantNotificationsAndBadge(false);
    renderHome();
    renderMore();
  });
  document.getElementById('pushTestNotifBtn')?.addEventListener('click', () => {
    void requestNativeNotificationPermission().then((granted) => {
      syncImportantNotificationsAndBadge(true);
      renderNotificationsModal();
      toast(granted ? 'Notification sent to status bar' : 'Enable Notifications in phone settings to receive alerts');
    });
  });
  document.getElementById('headerThemeBtn')?.addEventListener('click', toggleTheme);
  document.getElementById('loginThemeBtn')?.addEventListener('click', toggleTheme);
  document.getElementById('loginForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = (document.getElementById('loginUser') as HTMLInputElement).value;
    const p = (document.getElementById('loginPass') as HTMLInputElement).value;
    const authRes = authenticateUser(state, u, p);
    if (!authRes.ok) {
      toast(authRes.message);
      return;
    }
    loggedIn = true;
    currentSession = authRes.session;
    activeTab = 'home';
    if (currentSession.role !== 'ADMIN') {
      homeListMode = 'bills';
      moreSection = 'bills';
    }
    document.getElementById('loginOverlay')!.style.display = 'none';
    renderAll();
    if (pendingExternalJson) {
      const jsonToImport = pendingExternalJson;
      pendingExternalJson = '';
      processExternalBackupJson(jsonToImport);
    } else if (currentSession.role === 'ADMIN' && !state.setupCompleted) {
      prefillSetupModal();
      openSheet('sheetSetup');
    }
    void requestNativeNotificationPermission().finally(() => {
      syncImportantNotificationsAndBadge(false);
    });
  });

  // Navigation & Close buttons
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) =>
    btn.addEventListener('click', () => switchTab(btn.dataset.tab as typeof activeTab))
  );
  document.querySelectorAll<HTMLElement>('[data-go-tab]').forEach((btn) =>
    btn.addEventListener('click', () => switchTab(btn.dataset.goTab as typeof activeTab))
  );
  document.querySelectorAll<HTMLElement>('[data-close]').forEach((btn) =>
    btn.addEventListener('click', () => closeSheet(btn.dataset.close!))
  );

  // Setup & Profile
  document.getElementById('skipSetupBtn')?.addEventListener('click', () => {
    state.setupCompleted = true;
    saveState();
    closeSheet('sheetSetup');
  });
  document.getElementById('setupLogoInput')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) resizeUploadImage(f, (d) => { state.settings.logo = d; saveState(); renderAll(); toast('Logo loaded'); });
  });
  document.getElementById('setupStampInput')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) resizeUploadImage(f, (d) => { state.settings.stamp = d; saveState(); toast('Stamp loaded'); });
  });
  document.getElementById('setupForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.setupCompleted = true;
    state.settings.shopName = (document.getElementById('setShopName') as HTMLInputElement).value.trim() || state.settings.shopName;
    state.settings.phone = (document.getElementById('setPhone') as HTMLInputElement).value.trim();
    state.settings.gstin = (document.getElementById('setGstin') as HTMLInputElement).value.trim().toUpperCase();
    state.settings.dlNo = (document.getElementById('setDl') as HTMLInputElement).value.trim();
    state.settings.upiId = (document.getElementById('setUpi') as HTMLInputElement).value.trim();
    state.settings.address = (document.getElementById('setAddr') as HTMLInputElement).value.trim();
    saveState();
    closeSheet('sheetSetup');
    renderAll();
    toast('Shop setup saved');
  });

  document.getElementById('spLogoInput')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) resizeUploadImage(f, (d) => { state.settings.logo = d; saveState(); renderAll(); toast('Logo updated'); });
  });
  document.getElementById('spStampInput')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) resizeUploadImage(f, (d) => { state.settings.stamp = d; saveState(); toast('Stamp updated'); });
  });
  document.getElementById('shopProfileForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.settings.shopName = (document.getElementById('spShopName') as HTMLInputElement).value.trim() || state.settings.shopName;
    state.settings.phone = (document.getElementById('spPhone') as HTMLInputElement).value.trim();
    state.settings.gstin = (document.getElementById('spGstin') as HTMLInputElement).value.trim().toUpperCase();
    state.settings.dlNo = (document.getElementById('spDl') as HTMLInputElement).value.trim();
    state.settings.stateCode = (document.getElementById('spStateCode') as HTMLInputElement).value.trim();
    state.settings.address = (document.getElementById('spAddr') as HTMLInputElement).value.trim();
    state.settings.upiId = (document.getElementById('spUpi') as HTMLInputElement).value.trim();
    state.settings.bankDetails = (document.getElementById('spBank') as HTMLInputElement).value.trim();
    state.settings.terms = (document.getElementById('spTerms') as HTMLTextAreaElement).value.trim();
    saveState();
    closeSheet('sheetShopProfile');
    renderAll();
    toast('Shop profile saved');
  });

  // Home shortcuts & clickable KPI/Insight redirects
  document.getElementById('kpiBtnSales')?.addEventListener('click', () => {
    if (!getRoleCapabilities(currentSession.role).canViewReports) {
      moreSection = 'bills';
      switchTab('more');
      return;
    }
    moreSection = 'reports';
    selectedReportId = 'daily_sales';
    switchTab('more');
  });
  document.getElementById('kpiBtnCounts')?.addEventListener('click', () => {
    moreSection = 'bills';
    switchTab('more');
  });
  document.getElementById('kpiBtnKhata')?.addEventListener('click', () => {
    khataFilter = 'due';
    switchTab('khata');
  });
  document.getElementById('kpiBtnAlerts')?.addEventListener('click', () => {
    stockFilter = 'expiring';
    switchTab('stock');
  });
  document.getElementById('insMonthSalesBtn')?.addEventListener('click', () => {
    moreSection = 'bills';
    billMonthFilter = new Date().toISOString().slice(0, 7);
    switchTab('more');
  });
  document.getElementById('insMonthPurBtn')?.addEventListener('click', () => {
    moreSection = 'purchases';
    purchaseFilter = 'due';
    switchTab('more');
  });
  document.getElementById('insMonthExpBtn')?.addEventListener('click', () => {
    moreSection = 'expenses';
    switchTab('more');
  });
  document.getElementById('insStockValBtn')?.addEventListener('click', () => {
    moreSection = 'reports';
    selectedReportId = 'stock_valuation';
    switchTab('more');
  });

  document.getElementById('homeBackupNowBtn')?.addEventListener('click', triggerDailyDriveBackup);
  document.getElementById('homeAddStockBtn')?.addEventListener('click', () => openProductModal());
  document.getElementById('homeAddPurchaseBtn')?.addEventListener('click', () => openPurchaseModal());
  document.getElementById('homeReportsBtn')?.addEventListener('click', () => {
    moreSection = 'reports';
    switchTab('more');
  });
  document.getElementById('homeExpenseBtn')?.addEventListener('click', () => {
    moreSection = 'expenses';
    switchTab('more');
  });
  document.getElementById('homeStaffStockBtn')?.addEventListener('click', () => switchTab('stock'));
  document.getElementById('homeStaffKhataBtn')?.addEventListener('click', () => {
    khataFilter = 'due';
    switchTab('khata');
  });
  document.getElementById('homeViewAllBtn')?.addEventListener('click', () => {
    moreSection = homeListMode;
    switchTab('more');
  });
  document.querySelectorAll<HTMLElement>('[data-homelist]').forEach((btn) =>
    btn.addEventListener('click', () => {
      homeListMode = btn.dataset.homelist as 'bills' | 'purchases';
      document.querySelectorAll('[data-homelist]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderHome();
    })
  );

  // Bill POS + Live Search + Scan + Parallel Independent Draft Tabs
  document.querySelectorAll<HTMLElement>('[data-doctype]').forEach((btn) =>
    btn.addEventListener('click', () => {
      switchPosDocTab(btn.dataset.doctype as DocType);
    })
  );
  document.getElementById('cancelBillEditBtn')?.addEventListener('click', () => {
    clearActivePosDraft();
    toast('Cancelled bill edit');
  });
  ['billCustName', 'billCustPhone', 'billCustGstin'].forEach((id) =>
    document.getElementById(id)?.addEventListener('input', () => {
      snapshotActivePosDraft();
      saveState();
    })
  );
  document.getElementById('toggleBillMetaBtn')?.addEventListener('click', () => {
    const box = document.getElementById('billExtraBox')!;
    const show = box.style.display === 'none';
    box.style.display = show ? 'block' : 'none';
    document.getElementById('toggleBillMetaBtn')!.textContent = show ? 'Hide Options' : '+ Party / Tax';
  });
  document.getElementById('billPartyPick')?.addEventListener('change', (e) => {
    const id = Number((e.target as HTMLSelectElement).value || 0);
    const party = state.customers.find((c) => c.id === id);
    draftCustomerId = party ? party.id : null;
    if (party) {
      (document.getElementById('billCustName') as HTMLInputElement).value = party.name;
      (document.getElementById('billCustPhone') as HTMLInputElement).value = party.phone;
      (document.getElementById('billCustGstin') as HTMLInputElement).value = party.gstin;
    }
    snapshotActivePosDraft();
    saveState();
  });
  document.getElementById('billDoctorPick')?.addEventListener('change', (e) => {
    const id = Number((e.target as HTMLSelectElement).value || 0);
    const dr = state.customers.find((c) => c.id === id);
    draftDoctorId = dr ? dr.id : null;
    draftReferralPct = dr ? dr.defaultReferralPct : 0;
    (document.getElementById('billRefPct') as HTMLInputElement).value = String(draftReferralPct);
    snapshotActivePosDraft();
    saveState();
  });
  document.getElementById('billRefPct')?.addEventListener('input', (e) => {
    draftReferralPct = Number((e.target as HTMLInputElement).value || 0);
    snapshotActivePosDraft();
    saveState();
  });
  document.getElementById('billTaxMode')?.addEventListener('change', (e) => {
    draftTaxMode = (e.target as HTMLSelectElement).value as TaxMode;
    snapshotActivePosDraft();
    saveState();
    updateBillTotalsUi();
  });
  document.getElementById('billPriceMode')?.addEventListener('change', (e) => {
    draftPriceMode = (e.target as HTMLSelectElement).value as PriceMode;
    snapshotActivePosDraft();
    saveState();
    updateBillTotalsUi();
  });
  document.getElementById('billTier')?.addEventListener('change', (e) => {
    draftPricingTier = (e.target as HTMLSelectElement).value as PricingTier;
    state.cart.forEach((c) => {
      if (c.productId != null) {
        const p = state.products.find((x) => x.id === c.productId);
        if (p) c.rate = getTierUnitPrice(p, draftPricingTier, c.selectedUnit);
      }
    });
    snapshotActivePosDraft();
    saveState();
    renderCart();
  });

  const billSearchInp = document.getElementById('billStockSearch') as HTMLInputElement;
  billSearchInp?.addEventListener('input', () => renderBillStockSearchResults());
  billSearchInp?.addEventListener('focus', () => renderBillStockSearchResults());
  document.addEventListener('click', (ev) => {
    const wrap = document.querySelector('#screen-bill .search-wrap');
    if (wrap && !wrap.contains(ev.target as Node)) {
      document.getElementById('billStockResults')?.classList.remove('open');
    }
  });

  document.getElementById('billScanBtn')?.addEventListener('click', () => openScannerModal('bill'));
  document.getElementById('stockScanBtn')?.addEventListener('click', () => openScannerModal('stock'));
  document.getElementById('scanAutoZoomBtn')?.addEventListener('click', () => {
    activeScanner?.setAutoZoom(true);
    toast('Auto Zoom enabled');
  });
  document.querySelectorAll<HTMLElement>('[data-szoom]').forEach((b) =>
    b.addEventListener('click', () => {
      activeScanner?.setZoom(Number(b.dataset.szoom || 2));
    })
  );
  document.getElementById('scanZoomSlider')?.addEventListener('input', (e) => {
    activeScanner?.setZoom(Number((e.target as HTMLInputElement).value || 1.4));
  });
  document.getElementById('scanTorchBtn')?.addEventListener('click', async () => {
    if (!activeScanner) return;
    const on = await activeScanner.toggleTorch();
    document.getElementById('scanTorchBtn')!.textContent = on ? '🔦 ON' : '🔦';
  });
  document.getElementById('manualBarcodeForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = (document.getElementById('manualBarcodeInput') as HTMLInputElement).value.trim();
    if (code) handleScannedOrEnteredBarcode(code);
  });

  document.getElementById('billVoiceBtn')?.addEventListener('click', () => {
    startVoiceSearch((txt) => {
      billSearchInp.value = txt;
      renderBillStockSearchResults();
    }, toast);
  });
  document.getElementById('openCustomBillItemBtn')?.addEventListener('click', () => openCustomBillItemModal(''));
  document.getElementById('billPayMode')?.addEventListener('change', (e) => {
    draftPayMode = (e.target as HTMLSelectElement).value as PayMode;
    (document.getElementById('billPaidInput') as HTMLInputElement).value = draftPayMode === 'CREDIT' ? '0' : '';
    snapshotActivePosDraft();
    saveState();
  });
  document.getElementById('billDiscPct')?.addEventListener('input', () => {
    snapshotActivePosDraft();
    saveState();
    updateBillTotalsUi();
  });
  document.getElementById('billPaidInput')?.addEventListener('input', () => {
    snapshotActivePosDraft();
    saveState();
  });
  document.getElementById('saveDirectPrintBtn')?.addEventListener('click', handleSaveAndDirectPrint);

  document.getElementById('billItemForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.cart.push({
      key: `${Date.now()}-${Math.random()}`,
      productId: null,
      name: (document.getElementById('biName') as HTMLInputElement).value.trim(),
      hsn: (document.getElementById('biHsn') as HTMLInputElement).value.trim(),
      qty: Math.max(1, Number((document.getElementById('biQty') as HTMLInputElement).value || 1)),
      selectedUnit: 'SALE',
      unitLabel: (document.getElementById('biUnit') as HTMLInputElement).value.trim() || 'Strip',
      unitMultiplier: 1,
      rate: Math.max(0, Number((document.getElementById('biRate') as HTMLInputElement).value || 0)),
      gstRate: Number((document.getElementById('biGst') as HTMLSelectElement).value || 0),
      itemDiscPct: Math.max(0, Number((document.getElementById('biDisc') as HTMLInputElement).value || 0)),
      batchNo: (document.getElementById('biBatch') as HTMLInputElement).value.trim(),
      expiryDate: (document.getElementById('biExp') as HTMLInputElement).value,
      serialNo: '',
    });
    saveState();
    closeSheet('sheetBillItem');
    renderCart();
  });

  // Stock
  document.getElementById('stockSearch')?.addEventListener('input', () => {
    onlineCatalogResults = [];
    renderStock();
  });
  document.getElementById('stockVoiceBtn')?.addEventListener('click', () => {
    startVoiceSearch((txt) => {
      (document.getElementById('stockSearch') as HTMLInputElement).value = txt;
      renderStock();
    }, toast);
  });
  document.getElementById('stockAddBtn')?.addEventListener('click', () => openProductModal());
  document.querySelectorAll<HTMLElement>('[data-sfilter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      stockFilter = btn.dataset.sfilter as typeof stockFilter;
      renderStock();
    })
  );
  document.getElementById('productForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editVal = (document.getElementById('prodEditId') as HTMLInputElement).value;
    saveProduct(
      state,
      {
        name: (document.getElementById('pName') as HTMLInputElement).value.trim(),
        brand: (document.getElementById('pBrand') as HTMLInputElement).value.trim(),
        category: (document.getElementById('pCat') as HTMLSelectElement).value as ProductCategory,
        hsn: (document.getElementById('pHsn') as HTMLInputElement).value.trim(),
        gstRate: Number((document.getElementById('pGst') as HTMLSelectElement).value || 0),
        purchaseUnit: (document.getElementById('pPurUnit') as HTMLInputElement).value.trim() || 'Box',
        saleUnit: (document.getElementById('pSaleUnit') as HTMLInputElement).value.trim() || 'Strip',
        conversionFactor: Math.max(1, Number((document.getElementById('pConv') as HTMLInputElement).value || 1)),
        currentStock: Math.max(0, Number((document.getElementById('pStock') as HTMLInputElement).value || 0)),
        minStockAlert: Math.max(0, Number((document.getElementById('pMinStock') as HTMLInputElement).value || 0)),
        purchasePrice: Math.max(0, Number((document.getElementById('pPurPrice') as HTMLInputElement).value || 0)),
        mrp: Math.max(0, Number((document.getElementById('pMrp') as HTMLInputElement).value || 0)),
        salePrice: Math.max(0, Number((document.getElementById('pSalePrice') as HTMLInputElement).value || 0)),
        wholesalePrice: Math.max(0, Number((document.getElementById('pWholesalePrice') as HTMLInputElement).value || 0)),
        clinicPrice: Math.max(0, Number((document.getElementById('pClinicPrice') as HTMLInputElement).value || 0)),
        batchNo: (document.getElementById('pBatch') as HTMLInputElement).value.trim(),
        expiryDate: (document.getElementById('pExp') as HTMLInputElement).value,
        rack: (document.getElementById('pRack') as HTMLInputElement).value.trim(),
        barcode: (document.getElementById('pBarcode') as HTMLInputElement).value.trim(),
        isRx: (document.getElementById('pRx') as HTMLInputElement).checked,
        trackSerial: (document.getElementById('pSerial') as HTMLInputElement).checked,
      },
      editVal ? Number(editVal) : undefined
    );
    saveState();
    closeSheet('sheetProduct');
    renderAll();
    toast('Product saved');
  });

  // Purchases & Fast Import
  document.getElementById('openFastPurImportBtn')?.addEventListener('click', () => {
    (document.getElementById('purImportRawText') as HTMLTextAreaElement).value = '';
    document.getElementById('purImportPreviewZone')!.innerHTML = '';
    openSheet('sheetPurchaseImport');
  });
  document.getElementById('downloadSamplePurCsvBtn')?.addEventListener('click', () => {
    shareOrDownloadFile(generateSamplePurchaseCsv(), 'medcare-purchase-template.csv', 'text/csv', 'Sample Purchase CSV');
    toast('Sample CSV downloaded');
  });
  document.getElementById('purImportCsvFile')?.addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      (document.getElementById('purImportRawText') as HTMLTextAreaElement).value = String(r.result || '');
      previewPurchaseImport();
    };
    r.readAsText(f);
  });
  document.getElementById('parsePurImportBtn')?.addEventListener('click', previewPurchaseImport);
  document.getElementById('applyPurImportBtn')?.addEventListener('click', () => {
    const raw = (document.getElementById('purImportRawText') as HTMLTextAreaElement).value;
    const parsed = parsePurchaseCsvOrText(raw, state.products);
    if (parsed.items.length === 0) {
      toast('No valid items to import');
      return;
    }
    draftPurchaseItems.push(...parsed.items);
    renderDraftPurchaseLines();
    closeSheet('sheetPurchaseImport');
    toast(`Imported ${parsed.items.length} line(s) (${parsed.matchedCount} matched)`);
  });

  document.getElementById('purProdPick')?.addEventListener('change', (e) => {
    const pid = Number((e.target as HTMLSelectElement).value || 0);
    const p = state.products.find((x) => x.id === pid);
    if (!p) return;
    (document.getElementById('purLineName') as HTMLInputElement).value = p.name;
    (document.getElementById('purLineRate') as HTMLInputElement).value = String(
      (document.getElementById('purLineUnit') as HTMLSelectElement).value === 'PURCHASE'
        ? round2(p.purchasePrice * p.conversionFactor)
        : p.purchasePrice
    );
    (document.getElementById('purLineBatch') as HTMLInputElement).value = p.batchNo;
    (document.getElementById('purLineExp') as HTMLInputElement).value = p.expiryDate;
  });
  document.getElementById('addPurLineBtn')?.addEventListener('click', () => {
    const pidVal = (document.getElementById('purProdPick') as HTMLSelectElement).value;
    const pid = pidVal ? Number(pidVal) : null;
    const prod = pid != null ? state.products.find((x) => x.id === pid) : undefined;
    const name = (document.getElementById('purLineName') as HTMLInputElement).value.trim() || prod?.name || '';
    if (!name) { toast('Enter or pick item name'); return; }
    const selUnit = (document.getElementById('purLineUnit') as HTMLSelectElement).value as 'SALE' | 'PURCHASE';
    const qty = Math.max(1, Number((document.getElementById('purLineQty') as HTMLInputElement).value || 1));
    const rate = Math.max(0, Number((document.getElementById('purLineRate') as HTMLInputElement).value || 0));
    const mult = selUnit === 'PURCHASE' ? Math.max(1, prod?.conversionFactor || 1) : 1;
    const unitLabel = selUnit === 'PURCHASE' ? prod?.purchaseUnit || 'Box' : prod?.saleUnit || 'Strip';
    draftPurchaseItems.push({
      productId: pid,
      name,
      qty,
      selectedUnit: selUnit,
      unitLabel,
      unitMultiplier: mult,
      costRate: rate,
      gstRate: prod?.gstRate ?? state.settings.defaultGstRate,
      batchNo: (document.getElementById('purLineBatch') as HTMLInputElement).value.trim(),
      expiryDate: (document.getElementById('purLineExp') as HTMLInputElement).value,
    });
    (document.getElementById('purProdPick') as HTMLSelectElement).value = '';
    (document.getElementById('purLineName') as HTMLInputElement).value = '';
    (document.getElementById('purLineQty') as HTMLInputElement).value = '1';
    (document.getElementById('purLineRate') as HTMLInputElement).value = '';
    renderDraftPurchaseLines();
  });
  document.getElementById('purchaseForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (draftPurchaseItems.length === 0) {
      toast('Add at least 1 purchase line item');
      return;
    }
    const editId = (document.getElementById('purEditId') as HTMLInputElement).value;
    const payload = {
      supplierName: (document.getElementById('purSup') as HTMLInputElement).value.trim(),
      invoiceRef: (document.getElementById('purRef') as HTMLInputElement).value.trim(),
      dateIso: (document.getElementById('purDate') as HTMLInputElement).value,
      payMode: (document.getElementById('purPayMode') as HTMLSelectElement).value as PayMode,
      paidAmount: Number((document.getElementById('purPaidAmt') as HTMLInputElement).value || 0),
      notes: (document.getElementById('purNotes') as HTMLInputElement).value.trim(),
      items: draftPurchaseItems,
    };
    if (editId) editPurchase(state, Number(editId), payload);
    else createPurchase(state, payload);
    saveState();
    closeSheet('sheetPurchase');
    renderAll();
    toast(editId ? 'Purchase updated & stock reconciled' : 'Purchase saved & stock updated');
  });

  // Pay Supplier Due
  document.getElementById('pdFullBtn')?.addEventListener('click', () => {
    const id = Number((document.getElementById('pdPurId') as HTMLInputElement).value);
    const p = state.purchases.find((x) => x.id === id);
    if (p) (document.getElementById('pdAmt') as HTMLInputElement).value = String(p.balanceDue);
  });
  document.getElementById('payDueForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = Number((document.getElementById('pdPurId') as HTMLInputElement).value);
    const amt = Number((document.getElementById('pdAmt') as HTMLInputElement).value || 0);
    const mode = (document.getElementById('pdMode') as HTMLSelectElement).value as 'CASH' | 'UPI' | 'BANK';
    const ref = (document.getElementById('pdRef') as HTMLInputElement).value;
    payPurchaseDue(state, id, amt, mode, ref);
    saveState();
    closeSheet('sheetPayDue');
    renderAll();
    toast('Supplier payment recorded');
  });

  // Expenses (Add & Edit)
  document.getElementById('expenseForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editVal = (document.getElementById('expEditId') as HTMLInputElement).value;
    const payload = {
      dateIso: (document.getElementById('expDate') as HTMLInputElement).value,
      category: (document.getElementById('expCat') as HTMLSelectElement).value as ExpenseCategory,
      title: (document.getElementById('expTitle') as HTMLInputElement).value,
      amount: Number((document.getElementById('expAmt') as HTMLInputElement).value || 0),
      payMode: (document.getElementById('expMode') as HTMLSelectElement).value as Exclude<PayMode, 'CREDIT'>,
      notes: (document.getElementById('expNotes') as HTMLInputElement).value,
    };
    if (editVal) {
      editExpense(state, Number(editVal), payload);
    } else {
      addExpense(state, payload);
    }
    saveState();
    closeSheet('sheetExpense');
    renderAll();
    toast(editVal ? 'Expense updated' : 'Expense recorded');
  });

  // Khata
  document.getElementById('khataSearch')?.addEventListener('input', () => renderKhata());
  document.getElementById('khataAddBtn')?.addEventListener('click', () => openCustomerModal());
  document.querySelectorAll<HTMLElement>('[data-kfilter]').forEach((btn) =>
    btn.addEventListener('click', () => {
      khataFilter = btn.dataset.kfilter as typeof khataFilter;
      renderKhata();
    })
  );
  document.getElementById('customerForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editVal = (document.getElementById('custEditId') as HTMLInputElement).value;
    saveCustomerParty(
      state,
      {
        name: (document.getElementById('cName') as HTMLInputElement).value,
        phone: (document.getElementById('cPhone') as HTMLInputElement).value,
        type: (document.getElementById('cType') as HTMLSelectElement).value as 'Patient' | 'Doctor / Clinic' | 'Wholesale',
        gstin: (document.getElementById('cGstin') as HTMLInputElement).value,
        defaultReferralPct: Number((document.getElementById('cRefPct') as HTMLInputElement).value || 0),
        address: (document.getElementById('cAddr') as HTMLInputElement).value,
        balance: Number((document.getElementById('cBal') as HTMLInputElement).value || 0),
      },
      editVal ? Number(editVal) : undefined
    );
    saveState();
    closeSheet('sheetCustomer');
    renderAll();
    toast('Party saved');
  });
  document.getElementById('kpFullBtn')?.addEventListener('click', () => {
    const id = Number((document.getElementById('kpCustId') as HTMLInputElement).value);
    const c = state.customers.find((x) => x.id === id);
    if (c) (document.getElementById('kpAmt') as HTMLInputElement).value = String(c.balance);
  });
  document.getElementById('khataPayForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = Number((document.getElementById('kpCustId') as HTMLInputElement).value);
    const amt = Number((document.getElementById('kpAmt') as HTMLInputElement).value || 0);
    const mode = (document.getElementById('kpMode') as HTMLSelectElement).value as 'CASH' | 'UPI' | 'CARD' | 'BANK';
    const note = (document.getElementById('kpNote') as HTMLInputElement).value;
    recordKhataPayment(state, id, amt, mode, note);
    saveState();
    closeSheet('sheetKhataPay');
    renderAll();
    toast('Khata payment recorded');
  });

  // More tabs
  document.querySelectorAll<HTMLElement>('[data-msec]').forEach((btn) =>
    btn.addEventListener('click', () => {
      moreSection = btn.dataset.msec as typeof moreSection;
      renderMore();
    })
  );

  // Import JSON backup
  document.getElementById('importJsonInput')?.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const handleText = (txt: string) => restoreBackupFromJsonString(txt, false);
    if (typeof f.text === 'function') {
      f.text()
        .then(handleText)
        .catch(() => {
          const r = new FileReader();
          r.onload = () => handleText(String(r.result || ''));
          r.readAsText(f);
        });
    } else {
      const r = new FileReader();
      r.onload = () => handleText(String(r.result || ''));
      r.readAsText(f);
    }
    input.value = '';
  });

  window.__onAndroidExternalJson = () => checkExternalAndroidJson();

  window.handleAndroidBack = () => {
    const openModals = Array.from(document.querySelectorAll('.sheet-backdrop.open'));
    if (openModals.length > 0) {
      const top = openModals[openModals.length - 1];
      if (top.id === 'sheetScanner') stopActiveScanner();
      top.classList.remove('open');
      return true;
    }
    if (loggedIn && activeTab !== 'home') {
      switchTab('home');
      return true;
    }
    return false;
  };
}

function previewPurchaseImport(): void {
  const raw = (document.getElementById('purImportRawText') as HTMLTextAreaElement).value;
  const parsed = parsePurchaseCsvOrText(raw, state.products);
  const box = document.getElementById('purImportPreviewZone')!;
  if (parsed.items.length === 0) {
    box.innerHTML = `<div class="muted">${esc(parsed.warnings[0] || 'No items found.')}</div>`;
    return;
  }
  box.innerHTML =
    `<div class="muted">Parsed <strong>${parsed.items.length}</strong> items (${parsed.matchedCount} matched in stock, ${parsed.newCount} new)</div>` +
    parsed.items
      .slice(0, 25)
      .map(
        (it) => `<div style="display:flex; justify-content:space-between; font-size:11px; padding:4px 7px; border:1px solid var(--border); border-radius:7px;">
          <span><strong>${esc(it.name)}</strong> ${it.productId ? '<span class="badge ok">Linked</span>' : '<span class="badge warn">New</span>'}</span>
          <span>${it.qty} ${esc(it.unitLabel)} × ${fmt(it.costRate)}</span>
        </div>`
      )
      .join('');
}

async function openScannerModal(target: 'bill' | 'stock'): Promise<void> {
  scanTargetContext = target;
  document.getElementById('scannerTitle')!.textContent =
    target === 'bill' ? 'Scan Medicine for Customer Bill' : 'Scan Medicine / Cosmetic for Stock';
  document.getElementById('scannerStatus')!.textContent = 'Starting camera...';
  document.getElementById('scanResultBox')!.innerHTML = '';
  (document.getElementById('manualBarcodeInput') as HTMLInputElement).value = '';
  openSheet('sheetScanner');

  const videoEl = document.getElementById('scannerVideo') as HTMLVideoElement;
  stopActiveScanner();
  activeScanner = await startBarcodeScanner(videoEl, {
    onDetected: (code) => handleScannedOrEnteredBarcode(code),
    onError: (errMsg) => {
      document.getElementById('scannerStatus')!.textContent = errMsg;
    },
    onZoomChange: (zoom, isAuto, torchOn) => {
      const badge = document.getElementById('scanZoomBadge');
      const slider = document.getElementById('scanZoomSlider') as HTMLInputElement | null;
      const torchBtn = document.getElementById('scanTorchBtn');
      if (badge) badge.textContent = `${isAuto ? 'Auto Zoom' : 'Zoom'} ${zoom}x`;
      if (slider) slider.value = String(zoom);
      if (torchBtn) torchBtn.textContent = torchOn ? '🔦 ON' : '🔦';
    },
  });
  if (activeScanner) {
    const caps = activeScanner.getCapabilitiesInfo();
    const slider = document.getElementById('scanZoomSlider') as HTMLInputElement | null;
    if (slider) {
      slider.min = String(caps.minZoom);
      slider.max = String(caps.maxZoom);
    }
    document.getElementById('scannerStatus')!.textContent = 'Auto-zoom scanning — hold steady over barcode';
  }
}

async function handleScannedOrEnteredBarcode(code: string): Promise<void> {
  const clean = code.trim();
  (document.getElementById('manualBarcodeInput') as HTMLInputElement).value = clean;
  document.getElementById('scannerStatus')!.textContent = `Scanned: ${clean}`;

  const localMatch = state.products.find(
    (p) => (p.barcode && p.barcode === clean) || p.batchNo.toLowerCase() === clean.toLowerCase()
  );

  const box = document.getElementById('scanResultBox')!;
  if (localMatch) {
    scannedCatalogMatch = null;
    box.innerHTML = `
      <div class="card" style="border-color:var(--accent);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <strong>${esc(localMatch.name)}</strong> <span class="badge ok">In Your Stock</span>
            <div class="muted">${esc(localMatch.brand)} • HSN ${esc(localMatch.hsn || '-')} • GST ${localMatch.gstRate}%</div>
            <div class="muted">Stock: <strong>${localMatch.currentStock} ${esc(localMatch.saleUnit)}</strong> • Rate: <strong>${fmt(localMatch.salePrice)}</strong></div>
          </div>
        </div>
        <div class="form-row" style="margin-top:8px;">
          <button type="button" class="btn btn-success" id="scanAddBillBtn">+ Add to Bill</button>
          <button type="button" class="btn btn-outline" id="scanEditStockBtn">Edit Stock</button>
        </div>
      </div>`;
    document.getElementById('scanAddBillBtn')?.addEventListener('click', () => {
      quickAddStockToCart(localMatch.id);
      closeSheet('sheetScanner');
      switchTab('bill');
      toast(`Added ${localMatch.name} to bill`);
    });
    document.getElementById('scanEditStockBtn')?.addEventListener('click', () => {
      closeSheet('sheetScanner');
      openProductModal(localMatch.id);
    });
    if (scanTargetContext === 'bill') {
      quickAddStockToCart(localMatch.id);
      toast(`Added ${localMatch.name} to cart`);
    }
    return;
  }

  // Check Offline Catalog + Online APIs
  box.innerHTML = '<div class="muted">Looking up medicine / cosmetic info...</div>';
  const offlineHits = searchOfflineCatalog(clean);
  let hit: CatalogItem | undefined = offlineHits[0];
  if (!hit) {
    const apiHits = await lookupCatalogOnline(clean);
    hit = apiHits[0];
  }

  if (hit) {
    scannedCatalogMatch = hit;
    box.innerHTML = `
      <div class="card" style="border-color:var(--primary);">
        <strong>${esc(hit.name)}</strong> <span class="badge">${esc(hit.source)}</span>
        <div class="muted">${esc(hit.brand)} • ${esc(hit.category)} • HSN ${esc(hit.hsn)} • GST ${hit.gstRate}%</div>
        ${hit.mrp > 0 ? `<div class="muted">Est. MRP: ${fmt(hit.mrp)}</div>` : ''}
        <div class="form-row" style="margin-top:8px;">
          <button type="button" class="btn btn-primary" id="scanAddToStockBtn">+ Add to Stock</button>
          <button type="button" class="btn btn-success" id="scanQuickBillBtn">+ Add to Bill</button>
        </div>
      </div>`;
  } else {
    scannedCatalogMatch = {
      name: '',
      brand: '',
      category: 'Tablets & Capsules',
      hsn: '3004',
      gstRate: 12,
      purchaseUnit: 'Box',
      saleUnit: 'Strip',
      conversionFactor: 10,
      mrp: 0,
      salePrice: 0,
      barcode: clean,
      isRx: false,
      source: 'OFFLINE_CATALOG',
    };
    box.innerHTML = `
      <div class="card">
        <strong>Barcode: ${esc(clean)}</strong>
        <div class="muted" style="margin:4px 0 8px;">Not in local stock or online catalog yet.</div>
        <button type="button" class="btn btn-primary btn-full" id="scanAddToStockBtn">+ Create New Product with Barcode</button>
      </div>`;
  }

  document.getElementById('scanAddToStockBtn')?.addEventListener('click', () => {
    const item = scannedCatalogMatch!;
    closeSheet('sheetScanner');
    openProductModalFromCatalog({ ...item, barcode: item.barcode || clean });
  });
  document.getElementById('scanQuickBillBtn')?.addEventListener('click', () => {
    const item = scannedCatalogMatch!;
    closeSheet('sheetScanner');
    openCustomBillItemModal(item.name);
    (document.getElementById('biRate') as HTMLInputElement).value = String(item.salePrice || '');
    (document.getElementById('biHsn') as HTMLInputElement).value = item.hsn;
    (document.getElementById('biGst') as HTMLSelectElement).value = String(item.gstRate);
    (document.getElementById('biUnit') as HTMLInputElement).value = item.saleUnit;
  });
}

function openProductModalFromCatalog(item: CatalogItem): void {
  openProductModal();
  (document.getElementById('pName') as HTMLInputElement).value = item.name;
  (document.getElementById('pBrand') as HTMLInputElement).value = item.brand;
  (document.getElementById('pCat') as HTMLSelectElement).value = item.category;
  (document.getElementById('pHsn') as HTMLInputElement).value = item.hsn;
  (document.getElementById('pGst') as HTMLSelectElement).value = String(item.gstRate);
  (document.getElementById('pPurUnit') as HTMLInputElement).value = item.purchaseUnit;
  (document.getElementById('pSaleUnit') as HTMLInputElement).value = item.saleUnit;
  (document.getElementById('pConv') as HTMLInputElement).value = String(item.conversionFactor);
  (document.getElementById('pMrp') as HTMLInputElement).value = String(item.mrp || 0);
  (document.getElementById('pSalePrice') as HTMLInputElement).value = String(item.salePrice || '');
  (document.getElementById('pBarcode') as HTMLInputElement).value = item.barcode || '';
  (document.getElementById('pRx') as HTMLInputElement).checked = item.isRx;
}

function renderBillStockSearchResults(): void {
  const inp = document.getElementById('billStockSearch') as HTMLInputElement;
  const box = document.getElementById('billStockResults')!;
  const q = inp.value.trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);

  const matches = state.products
    .filter((p) => {
      if (tokens.length === 0) return true;
      const hay = `${p.name} ${p.brand} ${p.batchNo} ${p.rack} ${p.hsn} ${p.barcode || ''}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    })
    .slice(0, 12);

  if (matches.length === 0 && !q) {
    box.classList.remove('open');
    return;
  }

  box.innerHTML =
    matches.length === 0
      ? `<div class="search-hit"><span class="muted">No stock match for "${esc(inp.value)}"</span><button type="button" class="btn btn-primary" style="height:26px; font-size:10px;" id="bsAddCustomBtn">+ Custom</button></div>`
      : matches
          .map((p) => {
            const stColor = p.currentStock <= 0 ? 'var(--danger)' : p.currentStock <= p.minStockAlert ? 'var(--warn)' : 'var(--accent)';
            return `<div class="search-hit" data-pick-pid="${p.id}">
              <div style="min-width:0;">
                <strong style="font-size:12px;">${esc(p.name)}</strong> ${p.isRx ? '<span class="badge rx">Rx</span>' : ''}
                <div class="muted" style="font-size:10px;">${esc(p.brand || p.category)}${p.batchNo ? ' • B:' + esc(p.batchNo) : ''}${p.expiryDate ? ' • Exp:' + esc(p.expiryDate) : ''}</div>
              </div>
              <div style="text-align:right; flex-shrink:0;">
                <strong style="font-size:12px; color:var(--primary);">${fmt(getTierUnitPrice(p, draftPricingTier, 'SALE'))}</strong>
                <div style="font-size:10px; font-weight:700; color:${stColor};">Stock: ${p.currentStock} ${esc(p.saleUnit)}</div>
              </div>
            </div>`;
          })
          .join('');

  box.classList.add('open');
  box.querySelectorAll<HTMLElement>('[data-pick-pid]').forEach((el) =>
    el.addEventListener('click', () => {
      quickAddStockToCart(Number(el.dataset.pickPid));
      inp.value = '';
      box.classList.remove('open');
    })
  );
  document.getElementById('bsAddCustomBtn')?.addEventListener('click', () => {
    box.classList.remove('open');
    openCustomBillItemModal(inp.value.trim());
  });
}

function prefillSetupModal(): void {
  (document.getElementById('setShopName') as HTMLInputElement).value = state.settings.shopName;
  (document.getElementById('setPhone') as HTMLInputElement).value = state.settings.phone;
  (document.getElementById('setGstin') as HTMLInputElement).value = state.settings.gstin;
  (document.getElementById('setDl') as HTMLInputElement).value = state.settings.dlNo;
  (document.getElementById('setUpi') as HTMLInputElement).value = state.settings.upiId;
  (document.getElementById('setAddr') as HTMLInputElement).value = state.settings.address;
}

function openShopProfileModal(): void {
  (document.getElementById('spShopName') as HTMLInputElement).value = state.settings.shopName;
  (document.getElementById('spPhone') as HTMLInputElement).value = state.settings.phone;
  (document.getElementById('spGstin') as HTMLInputElement).value = state.settings.gstin;
  (document.getElementById('spDl') as HTMLInputElement).value = state.settings.dlNo;
  (document.getElementById('spStateCode') as HTMLInputElement).value = state.settings.stateCode;
  (document.getElementById('spAddr') as HTMLInputElement).value = state.settings.address;
  (document.getElementById('spUpi') as HTMLInputElement).value = state.settings.upiId;
  (document.getElementById('spBank') as HTMLInputElement).value = state.settings.bankDetails;
  (document.getElementById('spTerms') as HTMLTextAreaElement).value = state.settings.terms;
  openSheet('sheetShopProfile');
}

function switchTab(tab: typeof activeTab): void {
  activeTab = tab;
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  document.getElementById(`screen-${tab}`)?.classList.add('active');
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  renderAll();
}

function openProductModal(id?: number): void {
  (document.getElementById('prodEditId') as HTMLInputElement).value = id != null ? String(id) : '';
  document.getElementById('prodModalTitle')!.textContent = id != null ? 'Edit Product' : 'Add Product';
  const p = id != null ? state.products.find((x) => x.id === id) : undefined;
  if (p) {
    (document.getElementById('pName') as HTMLInputElement).value = p.name;
    (document.getElementById('pBrand') as HTMLInputElement).value = p.brand;
    (document.getElementById('pCat') as HTMLSelectElement).value = p.category;
    (document.getElementById('pHsn') as HTMLInputElement).value = p.hsn;
    (document.getElementById('pGst') as HTMLSelectElement).value = String(p.gstRate);
    (document.getElementById('pRack') as HTMLInputElement).value = p.rack;
    (document.getElementById('pBarcode') as HTMLInputElement).value = p.barcode || '';
    (document.getElementById('pPurUnit') as HTMLInputElement).value = p.purchaseUnit;
    (document.getElementById('pSaleUnit') as HTMLInputElement).value = p.saleUnit;
    (document.getElementById('pConv') as HTMLInputElement).value = String(p.conversionFactor);
    (document.getElementById('pStock') as HTMLInputElement).value = String(p.currentStock);
    (document.getElementById('pMinStock') as HTMLInputElement).value = String(p.minStockAlert);
    (document.getElementById('pPurPrice') as HTMLInputElement).value = String(p.purchasePrice);
    (document.getElementById('pMrp') as HTMLInputElement).value = String(p.mrp);
    (document.getElementById('pSalePrice') as HTMLInputElement).value = String(p.salePrice);
    (document.getElementById('pWholesalePrice') as HTMLInputElement).value = String(p.wholesalePrice);
    (document.getElementById('pClinicPrice') as HTMLInputElement).value = String(p.clinicPrice);
    (document.getElementById('pBatch') as HTMLInputElement).value = p.batchNo;
    (document.getElementById('pExp') as HTMLInputElement).value = p.expiryDate;
    (document.getElementById('pRx') as HTMLInputElement).checked = p.isRx;
    (document.getElementById('pSerial') as HTMLInputElement).checked = p.trackSerial;
  } else {
    (document.getElementById('productForm') as HTMLFormElement).reset();
    (document.getElementById('pGst') as HTMLSelectElement).value = String(state.settings.defaultGstRate);
    (document.getElementById('pPurUnit') as HTMLInputElement).value = 'Box';
    (document.getElementById('pSaleUnit') as HTMLInputElement).value = 'Strip';
    (document.getElementById('pConv') as HTMLInputElement).value = '10';
    (document.getElementById('pStock') as HTMLInputElement).value = '0';
    (document.getElementById('pMinStock') as HTMLInputElement).value = '5';
  }
  openSheet('sheetProduct');
}

function openCustomBillItemModal(prefillName: string): void {
  (document.getElementById('billItemForm') as HTMLFormElement).reset();
  (document.getElementById('biName') as HTMLInputElement).value = prefillName;
  (document.getElementById('biQty') as HTMLInputElement).value = '1';
  (document.getElementById('biUnit') as HTMLInputElement).value = 'Strip';
  (document.getElementById('biGst') as HTMLSelectElement).value = String(state.settings.defaultGstRate);
  (document.getElementById('biDisc') as HTMLInputElement).value = '0';
  openSheet('sheetBillItem');
}

function quickAddStockToCart(pid: number): void {
  const p = state.products.find((x) => x.id === pid);
  if (!p) return;
  const ex = state.cart.find((c) => c.productId === p.id && c.selectedUnit === 'SALE');
  if (ex) {
    if (isSaleDocType(draftDocType) && (ex.qty + 1) * ex.unitMultiplier > p.currentStock) {
      toast(`Only ${p.currentStock} ${p.saleUnit} in stock`);
    }
    ex.qty += 1;
  } else {
    if (isSaleDocType(draftDocType) && p.currentStock <= 0) {
      toast(`${p.name} has 0 stock`);
    }
    state.cart.push({
      key: `${Date.now()}-${Math.random()}`,
      productId: p.id,
      name: p.name,
      hsn: p.hsn,
      qty: 1,
      selectedUnit: 'SALE',
      unitLabel: p.saleUnit,
      unitMultiplier: 1,
      rate: getTierUnitPrice(p, draftPricingTier, 'SALE'),
      gstRate: p.gstRate,
      itemDiscPct: 0,
      batchNo: p.batchNo,
      expiryDate: p.expiryDate,
      serialNo: '',
    });
  }
  saveState();
  renderCart();
}

function updateBillTotalsUi(): void {
  const discPct = Number((document.getElementById('billDiscPct') as HTMLInputElement)?.value || 0);
  const { summary } = calculateBillSummary(
    state.cart,
    discPct,
    draftTaxMode,
    draftPriceMode,
    state.settings.isComposition
  );
  const taxText = state.settings.isComposition
    ? 'Composition (0% GST)'
    : draftTaxMode === 'INTER'
      ? `IGST ${fmt(summary.igst)}`
      : `CGST+SGST ${fmt(summary.totalGst)}`;
  document.getElementById('billGstText')!.textContent = taxText;
  document.getElementById('billGrandTotal')!.textContent = fmt(summary.grandTotal);
}

async function handleSaveAndDirectPrint(): Promise<void> {
  if (state.cart.length === 0) {
    toast('Add at least 1 item to bill');
    return;
  }
  const discPct = Number((document.getElementById('billDiscPct') as HTMLInputElement).value || 0);
  const paidRaw = (document.getElementById('billPaidInput') as HTMLInputElement).value;
  const dr = draftDoctorId != null ? state.customers.find((c) => c.id === draftDoctorId) : undefined;
  const docInput = {
    docType: draftDocType,
    items: state.cart,
    billDiscPct: discPct,
    taxMode: draftTaxMode,
    priceMode: draftPriceMode,
    isComposition: state.settings.isComposition,
    pricingTier: draftPricingTier,
    payMode: draftPayMode,
    paidAmount: paidRaw !== '' ? Number(paidRaw) : undefined,
    customerId: draftCustomerId,
    customerName: (document.getElementById('billCustName') as HTMLInputElement).value,
    customerPhone: (document.getElementById('billCustPhone') as HTMLInputElement).value,
    customerGstin: (document.getElementById('billCustGstin') as HTMLInputElement).value,
    customerAddress: '',
    doctorId: draftDoctorId,
    doctorName: dr?.name || '',
    referralPct: draftReferralPct,
  };

  const wasEdit = editingBillId != null;
  const bill = wasEdit
    ? editBill(state, editingBillId!, docInput)
    : createDocument(state, docInput);

  clearActivePosDraft();
  saveState();
  renderAll();
  toast(wasEdit ? `Updated ${bill.docNo}` : `Saved ${bill.docNo}`);
  await triggerDirectPrint(bill);
}

function openPurchaseModal(editId?: number): void {
  (document.getElementById('purchaseForm') as HTMLFormElement).reset();
  (document.getElementById('purEditId') as HTMLInputElement).value = editId != null ? String(editId) : '';
  document.getElementById('purModalTitle')!.textContent = editId != null ? 'Edit Purchase Bill' : 'New Purchase (Stock-In)';
  const sel = document.getElementById('purProdPick') as HTMLSelectElement;
  sel.innerHTML =
    '<option value="">-- New / Unlinked --</option>' +
    state.products.map((p) => `<option value="${p.id}">${esc(p.name)} (${p.currentStock} ${esc(p.saleUnit)})</option>`).join('');

  if (editId != null) {
    const p = state.purchases.find((x) => x.id === editId);
    if (p) {
      (document.getElementById('purSup') as HTMLInputElement).value = p.supplierName;
      (document.getElementById('purRef') as HTMLInputElement).value = p.invoiceRef;
      (document.getElementById('purDate') as HTMLInputElement).value = p.dateIso;
      (document.getElementById('purPayMode') as HTMLSelectElement).value = p.payMode;
      (document.getElementById('purPaidAmt') as HTMLInputElement).value = String(p.paidAmount);
      (document.getElementById('purNotes') as HTMLInputElement).value = p.notes;
      draftPurchaseItems = p.items.map((it) => ({
        productId: it.productId,
        name: it.name,
        qty: it.qty,
        selectedUnit: it.selectedUnit,
        unitLabel: it.unitLabel,
        unitMultiplier: it.unitMultiplier,
        costRate: it.costRate,
        gstRate: it.gstRate,
        batchNo: it.batchNo,
        expiryDate: it.expiryDate,
      }));
    }
  } else {
    (document.getElementById('purDate') as HTMLInputElement).value = new Date().toISOString().slice(0, 10);
    draftPurchaseItems = [];
  }
  renderDraftPurchaseLines();
  openSheet('sheetPurchase');
}

function renderDraftPurchaseLines(): void {
  const box = document.getElementById('purLinesPreview')!;
  let total = 0;
  box.innerHTML = draftPurchaseItems
    .map((it, idx) => {
      const amt = round2(it.qty * it.costRate);
      total += amt;
      return `<div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; background:var(--surface); padding:4px 7px; border-radius:6px; border:1px solid var(--border);">
        <span><strong>${esc(it.name)}</strong> (${it.qty} ${esc(it.unitLabel)} × ${fmt(it.costRate)})</span>
        <span><strong>${fmt(amt)}</strong> <button type="button" data-rm-purline="${idx}" style="border:none;background:none;color:var(--danger);font-weight:800;cursor:pointer;">&times;</button></span>
      </div>`;
    })
    .join('');
  document.getElementById('purTotalDisplay')!.textContent = fmt(total);
  box.querySelectorAll<HTMLElement>('[data-rm-purline]').forEach((b) =>
    b.addEventListener('click', () => {
      draftPurchaseItems.splice(Number(b.dataset.rmPurline), 1);
      renderDraftPurchaseLines();
    })
  );
}

function openPayDueModal(purId: number): void {
  const p = state.purchases.find((x) => x.id === purId);
  if (!p) return;
  (document.getElementById('pdPurId') as HTMLInputElement).value = String(p.id);
  document.getElementById('pdDueAmt')!.textContent = fmt(p.balanceDue);
  (document.getElementById('pdAmt') as HTMLInputElement).value = String(p.balanceDue);
  (document.getElementById('pdAmt') as HTMLInputElement).max = String(p.balanceDue);
  (document.getElementById('pdRef') as HTMLInputElement).value = '';
  openSheet('sheetPayDue');
}

function openExpenseModal(editId?: number): void {
  (document.getElementById('expenseForm') as HTMLFormElement).reset();
  (document.getElementById('expEditId') as HTMLInputElement).value = editId != null ? String(editId) : '';
  document.getElementById('expModalTitle')!.textContent = editId != null ? 'Edit Daily Expense' : 'Add Daily Expense';
  const exp = editId != null ? state.expenses.find((x) => x.id === editId) : undefined;
  if (exp) {
    (document.getElementById('expDate') as HTMLInputElement).value = exp.dateIso;
    (document.getElementById('expCat') as HTMLSelectElement).value = exp.category;
    (document.getElementById('expTitle') as HTMLInputElement).value = exp.title;
    (document.getElementById('expAmt') as HTMLInputElement).value = String(exp.amount);
    (document.getElementById('expMode') as HTMLSelectElement).value = exp.payMode;
    (document.getElementById('expNotes') as HTMLInputElement).value = exp.notes;
  } else {
    (document.getElementById('expDate') as HTMLInputElement).value = new Date().toISOString().slice(0, 10);
  }
  openSheet('sheetExpense');
}

function openCustomerModal(editId?: number): void {
  (document.getElementById('customerForm') as HTMLFormElement).reset();
  (document.getElementById('custEditId') as HTMLInputElement).value = editId != null ? String(editId) : '';
  document.getElementById('custModalTitle')!.textContent = editId != null ? 'Edit Party' : 'Add Party';
  const c = editId != null ? state.customers.find((x) => x.id === editId) : undefined;
  if (c) {
    (document.getElementById('cName') as HTMLInputElement).value = c.name;
    (document.getElementById('cPhone') as HTMLInputElement).value = c.phone;
    (document.getElementById('cType') as HTMLSelectElement).value = c.type;
    (document.getElementById('cGstin') as HTMLInputElement).value = c.gstin;
    (document.getElementById('cRefPct') as HTMLInputElement).value = String(c.defaultReferralPct);
    (document.getElementById('cAddr') as HTMLInputElement).value = c.address;
    (document.getElementById('cBal') as HTMLInputElement).value = String(c.balance);
  }
  openSheet('sheetCustomer');
}

function openKhataPayModal(id: number): void {
  const c = state.customers.find((x) => x.id === id);
  if (!c) return;
  (document.getElementById('kpCustId') as HTMLInputElement).value = String(c.id);
  document.getElementById('kpTitle')!.textContent = `${c.name} — Khata`;
  document.getElementById('kpDue')!.textContent = fmt(c.balance);
  (document.getElementById('kpAmt') as HTMLInputElement).value = c.balance > 0 ? String(c.balance) : '';
  (document.getElementById('kpNote') as HTMLInputElement).value = '';
  document.getElementById('kpTxnList')!.innerHTML =
    c.txns.length === 0
      ? '<div class="muted">No ledger history yet.</div>'
      : c.txns
          .slice(0, 20)
          .map(
            (t) => `<div style="display:flex; justify-content:space-between; font-size:11px; padding:6px 8px; border-radius:8px; background:var(--surface-soft); border:1px solid var(--border);">
              <div><strong>${esc(t.type)}</strong> (${esc(t.mode)})<div class="muted">${esc(t.dateDisplay)} • ${esc(t.note)}</div></div>
              <strong style="color:${t.type === 'PAYMENT' || t.type === 'RETURN' ? 'var(--accent)' : 'var(--danger)'}">${t.type === 'PAYMENT' || t.type === 'RETURN' ? '-' : '+'}${fmt(t.amount)}</strong>
            </div>`
          )
          .join('');
  openSheet('sheetKhataPay');
}

function openLicenseModal(): void {
  refreshLicense();
  const info = document.getElementById('licModalInfo')!;
  if (!licenseStatus.required) {
    info.innerHTML = '<strong>Status:</strong> <span class="badge ok">Web Demo Mode (Unlocked)</span>';
  } else if (licenseStatus.active && licenseStatus.payload) {
    const p = licenseStatus.payload;
    info.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong>Status: Active</strong><span class="badge ok">${esc(p.plan === 'LIFETIME' ? 'Lifetime' : p.plan === 'ANNUAL' ? '1 Year' : (p.days || '') + ' Days')}</span>
      </div>
      <div class="muted" style="margin-top:4px;">Shop: ${esc(p.shopName || '-')}</div>
      <div class="muted">Expires: ${p.expiresAt ? new Date(p.expiresAt).toLocaleDateString('en-IN') : 'Never (Lifetime)'} ${licenseStatus.daysLeft != null ? `(${licenseStatus.daysLeft} days left)` : ''}</div>`;
  } else {
    info.innerHTML = '<strong>Status:</strong> <span class="badge bad">Inactive</span>';
  }
  openSheet('sheetLicense');
}

function exportBackupJson(targetPkg: '' | 'com.whatsapp' | 'com.google.android.apps.docs' = ''): void {
  const todayIso = new Date().toISOString().slice(0, 10);
  state.settings.lastBackupDate = todayIso;
  saveState();
  const json = JSON.stringify(state, null, 2);
  const fileName = `medcare-backup-${todayIso}.json`;
  if (!targetPkg && saveBackupToDownloads(json, fileName, 'application/json')) {
    renderHome();
    renderMore();
    syncImportantNotificationsAndBadge(false);
    toast(`Saved backup to Downloads/MedCare/${fileName}`);
    return;
  }
  const usedNative = shareOrDownloadJson(json, fileName, 'MedCare Billing Backup', targetPkg);
  renderHome();
  renderMore();
  syncImportantNotificationsAndBadge(false);
  if (!usedNative && !targetPkg) toast('Exported JSON backup');
}

function triggerDailyDriveBackup(): void {
  state.settings.lastBackupDate = new Date().toISOString().slice(0, 10);
  saveState();
  exportBackupJson('com.google.android.apps.docs');
  toast('Backup ready for Google Drive (' + state.settings.lastBackupDate + ')');
}

function filterNotificationsForRole(summary: ReturnType<typeof buildImportantNotifications>) {
  if (currentSession.role === 'ADMIN') return summary;
  const items = summary.items.filter(
    (i) => i.id !== 'license_expiry' && i.id !== 'backup_due' && i.id !== 'supplier_due'
  );
  const urgentCount = items.filter((i) => i.severity !== 'info').length;
  return {
    ...summary,
    items,
    totalCount: items.length,
    urgentCount,
    backupDue: false,
  };
}

function handleNotificationAction(action: NotificationAction): void {
  const caps = getRoleCapabilities(currentSession.role);
  closeSheet('sheetNotifications');
  if (action === 'license') {
    if (!caps.isAdmin) { toast('Admin access required'); return; }
    openLicenseModal();
  } else if (action === 'backup') {
    if (!caps.isAdmin) { toast('Admin access required'); return; }
    exportBackupJson('');
  } else if (action === 'stock_expiring') {
    stockFilter = 'expiring';
    switchTab('stock');
  } else if (action === 'stock_low') {
    stockFilter = 'low';
    switchTab('stock');
  } else if (action === 'purchases_due') {
    if (!caps.canManagePurchases) { toast('Admin access required'); return; }
    moreSection = 'purchases';
    purchaseFilter = 'due';
    switchTab('more');
  } else if (action === 'khata_due') {
    khataFilter = 'due';
    switchTab('khata');
  }
}

function renderNotificationsModal(): void {
  const summary = filterNotificationsForRole(buildImportantNotifications(state, licenseStatus));
  const allowed = hasNativeNotificationPermission();
  const statusEl = document.getElementById('notifPermStatusText');
  const allowBtn = document.getElementById('enablePhoneNotifBtn') as HTMLButtonElement | null;
  const chk = document.getElementById('chkDailyNotifPref') as HTMLInputElement | null;
  if (statusEl) {
    statusEl.textContent = allowed
      ? 'Allowed • Important alerts & 8:30 PM backup reminders active'
      : 'Not granted yet • Tap Allow Alerts for phone notifications';
  }
  if (allowBtn) {
    allowBtn.style.display = allowed ? 'none' : 'inline-flex';
  }
  if (chk) {
    chk.checked = state.settings.dailyDriveBackup;
    chk.disabled = currentSession.role !== 'ADMIN';
  }

  const list = document.getElementById('notifCenterList');
  if (!list) return;
  if (summary.items.length === 0) {
    list.innerHTML =
      '<div class="empty-box"><div style="font-size:20px;">✅</div><strong style="font-size:12px;">All Clear!</strong><div class="muted">No urgent stock, expiry, or alert items right now.</div></div>';
    return;
  }
  list.innerHTML = summary.items
    .map(
      (n) => `<div class="notif-card ${n.severity}">
        <div style="min-width:0;">
          <div style="font-size:12px; font-weight:700;">${n.icon} ${esc(n.title)}</div>
          <div class="muted" style="margin-top:2px;">${esc(n.detail)}</div>
        </div>
        <button type="button" class="btn ${n.severity === 'critical' ? 'btn-danger' : 'btn-primary'}" style="height:28px; font-size:10px; padding:0 9px; flex-shrink:0;" data-notif-act="${n.action}">${esc(n.actionLabel)}</button>
      </div>`
    )
    .join('');
  list.querySelectorAll<HTMLElement>('[data-notif-act]').forEach((btn) =>
    btn.addEventListener('click', () => handleNotificationAction(btn.dataset.notifAct as NotificationAction))
  );
}

function openNotificationsModal(): void {
  renderNotificationsModal();
  openSheet('sheetNotifications');
}

function syncImportantNotificationsAndBadge(forceNotifyNow = false): void {
  const fullSummary = buildImportantNotifications(state, licenseStatus);
  const summary = filterNotificationsForRole(fullSummary);
  const badge = document.getElementById('headerNotifBadge');
  if (badge) {
    const count = summary.urgentCount > 0 ? summary.urgentCount : summary.totalCount;
    badge.style.display = count > 0 ? 'inline-flex' : 'none';
    badge.textContent = count > 9 ? '9+' : String(count);
  }
  const barText = document.getElementById('dailyBackupBarText');
  if (barText) {
    const backupItem = fullSummary.items.find((i) => i.id === 'backup_due');
    if (backupItem) barText.textContent = backupItem.title;
  }
  if ((loggedIn && currentSession.role === 'ADMIN') || forceNotifyNow) {
    syncNativeImportantAlerts(
      fullSummary.pushTitle,
      fullSummary.pushBody,
      fullSummary.fingerprint,
      fullSummary.backupDue,
      state.settings.lastBackupDate,
      state.settings.dailyDriveBackup,
      forceNotifyNow
    );
  }
}

function renderHome(): void {
  const caps = getRoleCapabilities(currentSession.role);
  const todayIso = new Date().toISOString().slice(0, 10);
  const curMonth = todayIso.slice(0, 7);
  const bar = document.getElementById('dailyBackupBar')!;
  const hasData = state.bills.length > 0 || state.products.length > 0 || state.purchases.length > 0;
  const backupDue =
    caps.isAdmin &&
    ((!state.settings.lastBackupDate && hasData) ||
      (state.settings.dailyDriveBackup && state.settings.lastBackupDate !== todayIso));
  bar.style.display = backupDue ? 'flex' : 'none';

  const insStrip = document.getElementById('homeInsightStrip');
  if (insStrip) insStrip.style.display = caps.isAdmin ? 'grid' : 'none';

  const setVis = (id: string, show: boolean) => {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? '' : 'none';
  };
  setVis('homeAddStockBtn', caps.isAdmin);
  setVis('homeAddPurchaseBtn', caps.isAdmin);
  setVis('homeReportsBtn', caps.isAdmin);
  setVis('homeExpenseBtn', caps.isAdmin);
  setVis('homeStaffStockBtn', !caps.isAdmin);
  setVis('homeStaffKhataBtn', !caps.isAdmin);

  const purPill = document.querySelector<HTMLElement>('[data-homelist="purchases"]');
  if (purPill) purPill.style.display = caps.isAdmin ? '' : 'none';
  if (!caps.isAdmin && homeListMode !== 'bills') {
    homeListMode = 'bills';
  }
  document.querySelectorAll<HTMLElement>('[data-homelist]').forEach((b) =>
    b.classList.toggle('active', b.dataset.homelist === homeListMode)
  );

  const todaySales = state.bills
    .filter((b) => b.dateIso === todayIso && isSaleDocType(b.docType))
    .reduce((s, b) => s + b.summary.grandTotal, 0);
  const returnsToday = state.bills
    .filter((b) => b.dateIso === todayIso && b.docType === 'CREDIT_NOTE')
    .reduce((s, b) => s + b.summary.grandTotal, 0);
  const alerts = state.products.filter(
    (p) => p.currentStock <= p.minStockAlert || getExpiryStatus(p.expiryDate) !== 'OK'
  ).length;

  const monthSales =
    state.bills
      .filter((b) => b.dateIso.startsWith(curMonth) && isSaleDocType(b.docType))
      .reduce((s, b) => s + b.summary.grandTotal, 0) -
    state.bills
      .filter((b) => b.dateIso.startsWith(curMonth) && b.docType === 'CREDIT_NOTE')
      .reduce((s, b) => s + b.summary.grandTotal, 0);
  const supplierDue = state.purchases.reduce((s, p) => s + p.balanceDue, 0);
  const monthExp = state.expenses
    .filter((e) => e.dateIso.startsWith(curMonth))
    .reduce((s, e) => s + e.amount, 0);
  const stockSaleWorth = state.products.reduce((s, p) => s + p.currentStock * p.salePrice, 0);

  document.getElementById('kpiSales')!.textContent = fmt(todaySales - returnsToday);
  const kpiBtnCounts = document.getElementById('kpiBtnCounts');
  if (kpiBtnCounts) {
    kpiBtnCounts.querySelector('.kpi-label')!.textContent = caps.isAdmin ? 'Bills / Pur' : 'Total Bills';
    kpiBtnCounts.querySelector('.kpi-val')!.textContent = caps.isAdmin
      ? `${state.bills.length} / ${state.purchases.length}`
      : String(state.bills.length);
  }
  const kpiBtnSales = document.getElementById('kpiBtnSales');
  if (kpiBtnSales) {
    kpiBtnSales.querySelector('.kpi-sub')!.textContent = caps.isAdmin ? 'Report ↗' : 'Bills ↗';
  }
  document.getElementById('kpiKhata')!.textContent = fmt(state.customers.reduce((s, c) => s + c.balance, 0));
  document.getElementById('kpiAlerts')!.textContent = String(alerts);
  document.getElementById('insMonthSales')!.textContent = fmt(monthSales);
  document.getElementById('insSupplierDue')!.textContent = fmt(supplierDue);
  document.getElementById('insMonthExp')!.textContent = fmt(monthExp);
  document.getElementById('insStockVal')!.textContent = fmt(stockSaleWorth);
  document.getElementById('homeExpirySub')!.textContent = alerts > 0 ? `${alerts} alert(s)` : 'All Reports';

  const zone = document.getElementById('homeRecentZone')!;
  if (homeListMode === 'bills') {
    zone.innerHTML =
      state.bills.length === 0
        ? '<div class="empty-box"><div class="muted">No bills yet. Tap <strong>+ New Bill</strong> above.</div></div>'
        : state.bills
            .slice(0, 8)
            .map(
              (b) => `<div class="row-card">
                <div class="row-top">
                  <div style="min-width:0;"><strong>${esc(b.docNo)} • ${esc(b.customerName)}</strong><div class="muted">${esc(b.docType)} • ${esc(b.payMode)} • ${esc(b.dateDisplay)}</div></div>
                  <div style="display:flex; gap:4px; align-items:center; flex-shrink:0;">
                    <strong>${fmt(b.summary.grandTotal)}</strong>
                    <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" data-print-bill="${b.id}">A4</button>
                    ${caps.isAdmin ? `<button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" data-home-bedit="${b.id}">Edit</button>` : ''}
                    ${caps.isAdmin ? `<button type="button" class="btn btn-danger" style="height:26px; font-size:10px; padding:0 7px;" data-home-bdel="${b.id}">Del</button>` : ''}
                  </div>
                </div>
              </div>`
            )
            .join('');
    zone.querySelectorAll<HTMLElement>('[data-print-bill]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const b = state.bills.find((x) => x.id === Number(btn.dataset.printBill));
        if (b) triggerDirectPrint(b);
      })
    );
    zone.querySelectorAll<HTMLElement>('[data-home-bedit]').forEach((btn) =>
      btn.addEventListener('click', () => openBillForEdit(Number(btn.dataset.homeBedit)))
    );
    zone.querySelectorAll<HTMLElement>('[data-home-bdel]').forEach((btn) =>
      btn.addEventListener('click', () => confirmAndDeleteBill(Number(btn.dataset.homeBdel)))
    );
  } else {
    zone.innerHTML =
      state.purchases.length === 0
        ? '<div class="empty-box"><div class="muted">No purchase bills yet.</div></div>'
        : state.purchases
            .slice(0, 8)
            .map(
              (p) => `<div class="row-card">
                <div class="row-top">
                  <div>
                    <strong>${esc(p.supplierName)}</strong>
                    <span class="badge ${p.status === 'PAID' ? 'ok' : 'bad'}">${p.status === 'PAID' ? 'PAID' : 'DUE ' + fmt(p.balanceDue)}</span>
                    <div class="muted">${esc(p.invoiceRef || 'No Ref')} • ${esc(p.dateDisplay)} • Total ${fmt(p.totalAmount)}</div>
                  </div>
                  <div style="display:flex; gap:4px;">
                    ${p.balanceDue > 0 ? `<button type="button" class="btn btn-success" style="height:26px; font-size:10px; padding:0 7px;" data-pay-pur="${p.id}">Pay</button>` : ''}
                    <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" data-edit-pur="${p.id}">Edit</button>
                    <button type="button" class="btn btn-danger" style="height:26px; font-size:10px; padding:0 7px;" data-del-pur="${p.id}">Del</button>
                  </div>
                </div>
              </div>`
            )
            .join('');
    zone.querySelectorAll<HTMLElement>('[data-pay-pur]').forEach((b) =>
      b.addEventListener('click', () => openPayDueModal(Number(b.dataset.payPur)))
    );
    zone.querySelectorAll<HTMLElement>('[data-edit-pur]').forEach((b) =>
      b.addEventListener('click', () => openPurchaseModal(Number(b.dataset.editPur)))
    );
    zone.querySelectorAll<HTMLElement>('[data-del-pur]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!confirm('Delete purchase and revert stock?')) return;
        deletePurchase(state, Number(b.dataset.delPur));
        saveState();
        renderAll();
      })
    );
  }
}

function createEmptyPosDraft(): PosDraft {
  return {
    items: [],
    billDiscPct: 0,
    taxMode: state.settings.defaultTaxMode,
    priceMode: state.settings.defaultPriceMode,
    pricingTier: state.settings.defaultPricingTier,
    payMode: 'CASH',
    paidAmountStr: '',
    customerId: null,
    customerName: '',
    customerPhone: '',
    customerGstin: '',
    doctorId: null,
    referralPct: 0,
    editingBillId: null,
  };
}

function snapshotActivePosDraft(): void {
  if (!state.posDrafts) state.posDrafts = {};
  const nameEl = document.getElementById('billCustName') as HTMLInputElement | null;
  if (!nameEl) return;
  state.posDrafts[draftDocType] = {
    items: state.cart.map((c) => ({ ...c })),
    billDiscPct: Number((document.getElementById('billDiscPct') as HTMLInputElement)?.value || 0),
    taxMode: draftTaxMode,
    priceMode: draftPriceMode,
    pricingTier: draftPricingTier,
    payMode: draftPayMode,
    paidAmountStr: (document.getElementById('billPaidInput') as HTMLInputElement)?.value || '',
    customerId: draftCustomerId,
    customerName: nameEl.value,
    customerPhone: (document.getElementById('billCustPhone') as HTMLInputElement)?.value || '',
    customerGstin: (document.getElementById('billCustGstin') as HTMLInputElement)?.value || '',
    doctorId: draftDoctorId,
    referralPct: draftReferralPct,
    editingBillId,
  };
}

function restorePosDraftForType(docType: DocType): void {
  const saved = state.posDrafts?.[docType];
  const d = saved ? saved : createEmptyPosDraft();
  state.cart = Array.isArray(d.items) ? d.items.map((c) => ({ ...c })) : [];
  draftTaxMode = d.taxMode || state.settings.defaultTaxMode;
  draftPriceMode = d.priceMode || state.settings.defaultPriceMode;
  draftPricingTier = d.pricingTier || state.settings.defaultPricingTier;
  draftPayMode = d.payMode || 'CASH';
  draftCustomerId = d.customerId ?? null;
  draftDoctorId = d.doctorId ?? null;
  draftReferralPct = Number(d.referralPct || 0);
  editingBillId = d.editingBillId ?? null;

  const setVal = (id: string, val: string) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.value = val;
  };
  setVal('billCustName', d.customerName || '');
  setVal('billCustPhone', d.customerPhone || '');
  setVal('billCustGstin', d.customerGstin || '');
  setVal('billDiscPct', String(d.billDiscPct ?? 0));
  setVal('billPaidInput', d.paidAmountStr ?? '');
  setVal('billTaxMode', draftTaxMode);
  setVal('billPriceMode', draftPriceMode);
  setVal('billTier', draftPricingTier);
  setVal('billPayMode', draftPayMode);
  setVal('billPartyPick', draftCustomerId != null ? String(draftCustomerId) : '');
  setVal('billDoctorPick', draftDoctorId != null ? String(draftDoctorId) : '');
  setVal('billRefPct', draftReferralPct ? String(draftReferralPct) : '');
}

function clearActivePosDraft(): void {
  if (!state.posDrafts) state.posDrafts = {};
  state.posDrafts[draftDocType] = createEmptyPosDraft();
  restorePosDraftForType(draftDocType);
  saveState();
  renderCart();
}

function switchPosDocTab(newType: DocType): void {
  if (newType !== draftDocType) {
    snapshotActivePosDraft();
    draftDocType = newType;
    restorePosDraftForType(newType);
    saveState();
  }
  renderCart();
}

function updatePosTabBadges(): void {
  const labels: Record<DocType, string> = {
    TAX_INVOICE: 'Invoice',
    COUNTER_SALE: 'Counter Sale',
    ESTIMATE: 'Estimate',
    CREDIT_NOTE: 'Return',
  };
  document.querySelectorAll<HTMLElement>('[data-doctype]').forEach((b) => {
    const dt = b.dataset.doctype as DocType;
    b.classList.toggle('active', dt === draftDocType);
    const cnt = dt === draftDocType ? state.cart.length : (state.posDrafts?.[dt]?.items?.length || 0);
    b.textContent = cnt > 0 ? `${labels[dt]} (${cnt})` : labels[dt];
  });

  const banner = document.getElementById('billEditBanner');
  const bannerTxt = document.getElementById('billEditBannerText');
  const saveBtn = document.getElementById('saveDirectPrintBtn');
  if (editingBillId != null) {
    const b = state.bills.find((x) => x.id === editingBillId);
    if (banner && bannerTxt) {
      banner.style.display = 'flex';
      bannerTxt.textContent = `Editing ${b?.docNo || 'Bill'} — save to update stock & totals`;
    }
    if (saveBtn) saveBtn.textContent = 'Update Bill & Direct A4 Print';
  } else {
    if (banner) banner.style.display = 'none';
    if (saveBtn) saveBtn.textContent = 'Save & Direct A4 Print';
  }
}

function openBillForEdit(billId: number): void {
  const bill = state.bills.find((b) => b.id === billId);
  if (!bill) return;
  snapshotActivePosDraft();
  if (!state.posDrafts) state.posDrafts = {};
  state.posDrafts[bill.docType] = {
    items: bill.items.map((it) => ({
      key: `${Date.now()}-${Math.random()}`,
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
    })),
    billDiscPct: bill.summary.billDiscPct,
    taxMode: bill.taxMode,
    priceMode: bill.priceMode,
    pricingTier: bill.pricingTier,
    payMode: bill.payMode,
    paidAmountStr: String(bill.paidAmount),
    customerId: bill.customerId,
    customerName: bill.customerName,
    customerPhone: bill.customerPhone,
    customerGstin: bill.customerGstin,
    doctorId: bill.doctorId,
    referralPct: bill.referralPct,
    editingBillId: bill.id,
  };
  draftDocType = bill.docType;
  restorePosDraftForType(bill.docType);
  saveState();
  switchTab('bill');
  toast(`Loaded ${bill.docNo} for editing`);
}

function confirmAndDeleteBill(billId: number): void {
  const b = state.bills.find((x) => x.id === billId);
  if (!b) return;
  if (!confirm(`Delete ${b.docNo} (${fmt(b.summary.grandTotal)}) and revert stock / Khata balances?`)) return;
  deleteBill(state, billId);
  if (editingBillId === billId) {
    clearActivePosDraft();
  }
  saveState();
  renderAll();
  toast(`Deleted ${b.docNo}`);
}

function renderCart(): void {
  const partyPick = document.getElementById('billPartyPick') as HTMLSelectElement;
  partyPick.innerHTML =
    '<option value="">-- Select Khata Party --</option>' +
    state.customers.filter((c) => c.type !== 'Doctor / Clinic').map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  if (draftCustomerId != null) partyPick.value = String(draftCustomerId);

  const docPick = document.getElementById('billDoctorPick') as HTMLSelectElement;
  docPick.innerHTML =
    '<option value="">-- Ref Doctor (Comm) --</option>' +
    state.customers.filter((c) => c.type === 'Doctor / Clinic').map((c) => `<option value="${c.id}">${esc(c.name)} (${c.defaultReferralPct}%)</option>`).join('');
  if (draftDoctorId != null) docPick.value = String(draftDoctorId);

  const zone = document.getElementById('cartListZone')!;
  if (state.cart.length === 0) {
    zone.innerHTML = '<div class="empty-box"><div class="muted">Cart is empty. Search stock, scan barcode 📷, or tap <strong>+ Item</strong>.</div></div>';
  } else {
    zone.innerHTML = state.cart
      .map((c) => {
        const prod = c.productId != null ? state.products.find((p) => p.id === c.productId) : undefined;
        const canDual = prod && prod.conversionFactor > 1;
        return `<div class="row-card">
          <div class="row-top">
            <div>
              <strong style="font-size:13px;">${esc(c.name)}</strong>
              <div class="muted">${fmt(c.rate)} / ${esc(c.unitLabel)} • GST ${c.gstRate}%${c.batchNo ? ` • B:${esc(c.batchNo)}` : ''}${c.expiryDate ? ` • Exp:${esc(c.expiryDate)}` : ''}${prod ? ` • Stock:${prod.currentStock}` : ''}</div>
            </div>
            <strong style="color:var(--primary)">${fmt(round2(c.qty * c.rate * (1 - c.itemDiscPct / 100)))}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <div class="stepper">
              <button type="button" data-cart-dec="${esc(c.key)}">-</button>
              <span>${c.qty}</span>
              <button type="button" data-cart-inc="${esc(c.key)}">+</button>
            </div>
            ${canDual ? `<button type="button" class="btn btn-outline" style="height:26px; font-size:10px;" data-cart-uom="${esc(c.key)}">${c.selectedUnit === 'SALE' ? prod.saleUnit : prod.purchaseUnit + ' (×' + prod.conversionFactor + ')'}</button>` : ''}
            <input type="number" min="0" max="100" step="0.5" value="${c.itemDiscPct}" data-cart-disc="${esc(c.key)}" style="width:58px; height:26px; font-size:11px; padding:2px 6px;" title="Item Disc%" />
            <button type="button" class="btn btn-danger" style="height:26px; font-size:10px;" data-cart-rm="${esc(c.key)}">Del</button>
          </div>
          ${(state.settings.enableSerialTracking || prod?.trackSerial) ? `<input type="text" placeholder="Serial / IMEI No." value="${esc(c.serialNo)}" data-cart-serial="${esc(c.key)}" style="height:28px; font-size:11px;" />` : ''}
        </div>`;
      })
      .join('');

    const mutateCart = (key: string, fn: (item: CartItem) => void) => {
      const idx = state.cart.findIndex((c) => c.key === key);
      if (idx === -1) return;
      fn(state.cart[idx]);
      state.cart = state.cart.filter((c) => c.qty > 0);
      snapshotActivePosDraft();
      saveState();
      renderCart();
    };
    zone.querySelectorAll<HTMLElement>('[data-cart-dec]').forEach((b) =>
      b.addEventListener('click', () => mutateCart(b.dataset.cartDec!, (it) => { it.qty -= 1; }))
    );
    zone.querySelectorAll<HTMLElement>('[data-cart-inc]').forEach((b) =>
      b.addEventListener('click', () => mutateCart(b.dataset.cartInc!, (it) => { it.qty += 1; }))
    );
    zone.querySelectorAll<HTMLElement>('[data-cart-rm]').forEach((b) =>
      b.addEventListener('click', () => mutateCart(b.dataset.cartRm!, (it) => { it.qty = 0; }))
    );
    zone.querySelectorAll<HTMLElement>('[data-cart-uom]').forEach((b) =>
      b.addEventListener('click', () =>
        mutateCart(b.dataset.cartUom!, (it) => {
          const prod = state.products.find((p) => p.id === it.productId);
          if (!prod) return;
          it.selectedUnit = it.selectedUnit === 'SALE' ? 'PURCHASE' : 'SALE';
          it.unitLabel = it.selectedUnit === 'PURCHASE' ? prod.purchaseUnit : prod.saleUnit;
          it.unitMultiplier = it.selectedUnit === 'PURCHASE' ? prod.conversionFactor : 1;
          it.rate = getTierUnitPrice(prod, draftPricingTier, it.selectedUnit);
        })
      )
    );
    zone.querySelectorAll<HTMLInputElement>('[data-cart-disc]').forEach((inp) =>
      inp.addEventListener('change', () =>
        mutateCart(inp.dataset.cartDisc!, (it) => {
          it.itemDiscPct = Math.min(100, Math.max(0, Number(inp.value || 0)));
        })
      )
    );
    zone.querySelectorAll<HTMLInputElement>('[data-cart-serial]').forEach((inp) =>
      inp.addEventListener('change', () => {
        const it = state.cart.find((c) => c.key === inp.dataset.cartSerial);
        if (it) {
          it.serialNo = inp.value.trim();
          saveState();
        }
      })
    );
  }
  snapshotActivePosDraft();
  updatePosTabBadges();
  updateBillTotalsUi();
}

function renderStock(): void {
  const caps = getRoleCapabilities(currentSession.role);
  const addStockBtn = document.getElementById('stockAddBtn');
  if (addStockBtn) addStockBtn.style.display = caps.canEditStock ? '' : 'none';

  document.querySelectorAll<HTMLElement>('[data-sfilter]').forEach((b) =>
    b.classList.toggle('active', b.dataset.sfilter === stockFilter)
  );
  const qRaw = (document.getElementById('stockSearch') as HTMLInputElement).value.trim();
  const q = qRaw.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);

  const list = state.products.filter((p) => {
    if (stockFilter === 'medicine' && !p.category.includes('Tablet') && !p.category.includes('Syrup')) return false;
    if (stockFilter === 'cosmetic' && !p.category.includes('Cosmetic') && !p.category.includes('Hair')) return false;
    if (stockFilter === 'low' && p.currentStock > p.minStockAlert) return false;
    if (stockFilter === 'expiring' && getExpiryStatus(p.expiryDate) === 'OK') return false;
    if (tokens.length === 0) return true;
    const hay = `${p.name} ${p.brand} ${p.batchNo} ${p.rack} ${p.hsn} ${p.barcode || ''}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });

  const zone = document.getElementById('stockListZone')!;
  let html = '';

  if (list.length === 0 && !qRaw) {
    html += '<div class="empty-box"><div class="muted">No products yet. Tap <strong>+ Add</strong> or search catalog above.</div></div>';
  } else {
    html += list
      .map((p) => {
        const expSt = getExpiryStatus(p.expiryDate);
        const expBadge =
          expSt === 'EXPIRED'
            ? '<span class="badge bad">Expired</span>'
            : expSt === 'NEAR_EXPIRY'
              ? '<span class="badge warn">Near Exp</span>'
              : '';
        const lowBadge = p.currentStock <= p.minStockAlert ? '<span class="badge warn">Low</span>' : '';
        const conv = Math.max(1, p.conversionFactor || 1);
        const purEq = round2(p.currentStock / conv);
        const purUnitRate = round2(p.purchasePrice * conv);
        return `<div class="row-card">
          <div class="row-top">
            <div>
              <strong style="font-size:13px;">${esc(p.name)}</strong> ${p.isRx ? '<span class="badge rx">Rx</span>' : ''} ${expBadge} ${lowBadge}
              <div class="muted">${esc(p.category)}${caps.canViewCostPrices ? ` • <strong>Pur Unit:</strong> ${esc(p.purchaseUnit)} (${fmt(purUnitRate)})` : ` • <strong>Pack:</strong> ${esc(p.purchaseUnit)}`} • <strong>Sale Unit:</strong> ${esc(p.saleUnit)} (${fmt(p.salePrice)})</div>
              <div class="muted">1 ${esc(p.purchaseUnit)} = ${conv} ${esc(p.saleUnit)}${p.rack ? ' • Rack:' + esc(p.rack) : ''}${p.batchNo ? ' • B:' + esc(p.batchNo) : ''}${p.expiryDate ? ' • Exp:' + esc(p.expiryDate) : ''}</div>
            </div>
            <div style="text-align:right; flex-shrink:0;">
              <strong style="color:var(--primary)">${fmt(p.salePrice)}</strong>
              <div class="muted"><strong>${p.currentStock}</strong> ${esc(p.saleUnit)}</div>
              ${conv > 1 ? `<div class="muted" style="font-size:10px;">(${purEq} ${esc(p.purchaseUnit)})</div>` : ''}
            </div>
          </div>
          ${
            caps.canEditStock
              ? `<div style="display:flex; gap:6px; justify-content:flex-end;">
                  <button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-stock-adj="${p.id}:-1">-1</button>
                  <button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-stock-adj="${p.id}:1">+1</button>
                  <button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-stock-edit="${p.id}">Edit</button>
                  <button type="button" class="btn btn-danger" style="height:28px;font-size:11px;" data-stock-del="${p.id}">Del</button>
                </div>`
              : ''
          }
        </div>`;
      })
      .join('');
  }

  // Offline Catalog + Online API Quick-Add suggestions when searching (Admin Only)
  if (qRaw.length >= 2 && caps.canEditStock) {
    const existingNames = new Set(state.products.map((p) => p.name.toLowerCase()));
    const offlineMatches = searchOfflineCatalog(qRaw).filter((c) => !existingNames.has(c.name.toLowerCase()));
    const mergedCatalog = [...offlineMatches, ...onlineCatalogResults.filter((c) => !existingNames.has(c.name.toLowerCase()))].slice(0, 10);

    html += `
      <div class="card" style="border-color:var(--primary); background:var(--surface-soft);">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
          <strong style="font-size:11px; color:var(--primary);">QUICK-ADD FROM MEDICINE / COSMETIC CATALOG</strong>
          <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 8px;" id="searchOnlineCatalogBtn">${onlineCatalogLoading ? 'Searching...' : '🌐 Search Online API'}</button>
        </div>
        ${
          mergedCatalog.length === 0
            ? '<div class="muted">No offline catalog match. Tap <strong>Search Online API</strong> to check OpenFDA / OpenBeautyFacts.</div>'
            : mergedCatalog
                .map(
                  (c, idx) => `<div class="search-hit" style="background:var(--surface); border-radius:8px; margin-bottom:4px; border:1px solid var(--border);" data-cat-add="${idx}">
                    <div>
                      <strong style="font-size:12px;">${esc(c.name)}</strong> <span class="badge">${esc(c.source)}</span>
                      <div class="muted" style="font-size:10px;">${esc(c.brand)} • HSN ${esc(c.hsn)} • GST ${c.gstRate}%</div>
                    </div>
                    <button type="button" class="btn btn-primary" style="height:26px; font-size:10px; padding:0 9px;">+ Stock</button>
                  </div>`
                )
                .join('')
        }
      </div>`;

    zone.innerHTML = html;
    zone.querySelectorAll<HTMLElement>('[data-cat-add]').forEach((el) =>
      el.addEventListener('click', () => {
        const c = mergedCatalog[Number(el.dataset.catAdd)];
        if (c) openProductModalFromCatalog(c);
      })
    );
    document.getElementById('searchOnlineCatalogBtn')?.addEventListener('click', async () => {
      if (onlineCatalogLoading) return;
      onlineCatalogLoading = true;
      lastCatalogSearchTerm = qRaw;
      renderStock();
      onlineCatalogResults = await lookupCatalogOnline(lastCatalogSearchTerm);
      onlineCatalogLoading = false;
      renderStock();
      if (onlineCatalogResults.length === 0) toast('No online API matches found');
    });
  } else {
    zone.innerHTML = html;
  }

  zone.querySelectorAll<HTMLElement>('[data-stock-adj]').forEach((b) =>
    b.addEventListener('click', () => {
      const [idStr, dStr] = b.dataset.stockAdj!.split(':');
      const p = state.products.find((x) => x.id === Number(idStr));
      if (p) {
        p.currentStock = Math.max(0, p.currentStock + Number(dStr));
        saveState();
        renderAll();
      }
    })
  );
  zone.querySelectorAll<HTMLElement>('[data-stock-edit]').forEach((b) =>
    b.addEventListener('click', () => openProductModal(Number(b.dataset.stockEdit)))
  );
  zone.querySelectorAll<HTMLElement>('[data-stock-del]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!confirm('Delete this product?')) return;
      deleteProduct(state, Number(b.dataset.stockDel));
      saveState();
      renderAll();
    })
  );
}

function renderKhata(): void {
  const caps = getRoleCapabilities(currentSession.role);
  const khataAddBtn = document.getElementById('khataAddBtn');
  if (khataAddBtn) khataAddBtn.style.display = caps.isAdmin ? '' : 'none';

  document.querySelectorAll<HTMLElement>('[data-kfilter]').forEach((b) =>
    b.classList.toggle('active', b.dataset.kfilter === khataFilter)
  );
  document.getElementById('khataTotalDue')!.textContent = fmt(state.customers.reduce((s, c) => s + c.balance, 0));
  document.getElementById('khataTotalComm')!.textContent = fmt(state.customers.reduce((s, c) => s + c.commissionEarned, 0));

  const q = (document.getElementById('khataSearch') as HTMLInputElement).value.trim().toLowerCase();
  const list = state.customers.filter((c) => {
    if (khataFilter === 'due' && c.balance <= 0) return false;
    if (khataFilter === 'doctor' && c.type !== 'Doctor / Clinic') return false;
    return !q || c.name.toLowerCase().includes(q) || c.phone.includes(q);
  });

  const zone = document.getElementById('khataListZone')!;
  if (list.length === 0) {
    zone.innerHTML = '<div class="empty-box"><div class="muted">No Khata parties found.</div></div>';
    return;
  }
  zone.innerHTML = list
    .map(
      (c) => `<div class="row-card">
        <div class="row-top">
          <div>
            <strong style="font-size:13px;">${esc(c.name)}</strong>
            <div class="muted">${esc(c.type)} • ${esc(c.phone || 'No phone')}${c.type === 'Doctor / Clinic' ? ` • Comm: ${fmt(c.commissionEarned)}` : ''}</div>
          </div>
          <strong style="color:${c.balance > 0 ? 'var(--danger)' : 'var(--accent)'}">${fmt(c.balance)}</strong>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:6px;">
          <button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-k-pay="${c.id}">${c.balance > 0 ? 'Receive / Ledger' : 'Ledger'}</button>
          ${caps.isAdmin ? `<button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-k-edit="${c.id}">Edit</button>` : ''}
          ${caps.canDeleteKhata ? `<button type="button" class="btn btn-danger" style="height:28px;font-size:11px;" data-k-del="${c.id}">Del</button>` : ''}
        </div>
      </div>`
    )
    .join('');

  zone.querySelectorAll<HTMLElement>('[data-k-pay]').forEach((b) =>
    b.addEventListener('click', () => openKhataPayModal(Number(b.dataset.kPay)))
  );
  zone.querySelectorAll<HTMLElement>('[data-k-edit]').forEach((b) =>
    b.addEventListener('click', () => openCustomerModal(Number(b.dataset.kEdit)))
  );
  zone.querySelectorAll<HTMLElement>('[data-k-del]').forEach((b) =>
    b.addEventListener('click', () => {
      const party = state.customers.find((x) => x.id === Number(b.dataset.kDel));
      const msg = party && party.balance > 0 ? `Party "${party.name}" still has ${fmt(party.balance)} due. Delete anyway?` : 'Delete this party?';
      if (!confirm(msg)) return;
      deleteCustomerParty(state, Number(b.dataset.kDel));
      saveState();
      renderAll();
    })
  );
}

function renderMore(): void {
  const caps = getRoleCapabilities(currentSession.role);
  if (!caps.isAdmin && moreSection !== 'bills' && moreSection !== 'settings') {
    moreSection = 'bills';
  }
  document.getElementById('moreBillsCount')!.textContent = String(state.bills.length);
  document.getElementById('morePurCount')!.textContent = String(state.purchases.length);
  document.querySelectorAll<HTMLElement>('[data-msec]').forEach((b) => {
    const sec = b.dataset.msec!;
    const allowed = caps.isAdmin || sec === 'bills' || sec === 'settings';
    b.style.display = allowed ? '' : 'none';
    if (sec === 'settings') b.textContent = caps.isAdmin ? 'Settings' : 'Account';
    b.classList.toggle('active', sec === moreSection);
  });
  const zone = document.getElementById('moreContentZone')!;

  if (moreSection === 'bills') {
    const q = billHistoryQuery.trim().toLowerCase();
    const filtered = state.bills.filter((b) => {
      if (billHistoryFilter !== 'ALL' && b.docType !== billHistoryFilter) return false;
      if (billMonthFilter && !b.dateIso.startsWith(billMonthFilter)) return false;
      return !q || b.docNo.toLowerCase().includes(q) || b.customerName.toLowerCase().includes(q) || b.customerPhone.includes(q);
    });
    const mInv = filtered.filter((b) => isSaleDocType(b.docType));
    const mRet = filtered.filter((b) => b.docType === 'CREDIT_NOTE');
    const mNetSales = round2(mInv.reduce((s, b) => s + b.summary.grandTotal, 0) - mRet.reduce((s, b) => s + b.summary.grandTotal, 0));
    const mGst = round2(mInv.reduce((s, b) => s + b.summary.totalGst, 0) - mRet.reduce((s, b) => s + b.summary.totalGst, 0));

    zone.innerHTML = `
      <div class="card" style="padding:8px;">
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:6px;">
          <input id="billMonthInput" type="month" value="${esc(billMonthFilter)}" style="flex:1;" />
          <button type="button" class="btn btn-outline" style="height:36px;" id="billAllMonthBtn">${billMonthFilter ? 'All Months' : 'Showing All'}</button>
        </div>
        <input id="billHistSearchInput" type="text" value="${esc(billHistoryQuery)}" placeholder="Search bill no, party or phone..." style="margin-bottom:6px;" />
        <div class="pill-row">
          <button type="button" class="pill ${billHistoryFilter === 'ALL' ? 'active' : ''}" data-bf="ALL">All</button>
          <button type="button" class="pill ${billHistoryFilter === 'TAX_INVOICE' ? 'active' : ''}" data-bf="TAX_INVOICE">Invoices</button>
          <button type="button" class="pill ${billHistoryFilter === 'COUNTER_SALE' ? 'active' : ''}" data-bf="COUNTER_SALE">Counter Sale</button>
          <button type="button" class="pill ${billHistoryFilter === 'ESTIMATE' ? 'active' : ''}" data-bf="ESTIMATE">Estimates</button>
          <button type="button" class="pill ${billHistoryFilter === 'CREDIT_NOTE' ? 'active' : ''}" data-bf="CREDIT_NOTE">Returns</button>
        </div>
      </div>
      <div class="kpi-grid-2">
        <div class="kpi-box"><div class="kpi-label">Filtered Net (${filtered.length})</div><div class="kpi-val">${fmt(mNetSales)}</div></div>
        <div class="kpi-box"><div class="kpi-label">Filtered GST</div><div class="kpi-val">${fmt(mGst)}</div></div>
      </div>
      ${
        filtered.length === 0
          ? '<div class="empty-box"><div class="muted">No bills in this month/filter.</div></div>'
          : filtered
              .map(
                (b) => `<div class="row-card">
                  <div class="row-top">
                    <div>
                      <strong>${esc(b.docNo)} • ${esc(b.customerName)}</strong>
                      <div class="muted">${esc(b.docType === 'COUNTER_SALE' ? 'COUNTER SALE' : b.docType)} • ${esc(b.payMode)} • ${esc(b.dateDisplay)}</div>
                    </div>
                    <strong style="color:var(--primary)">${fmt(b.summary.grandTotal)}</strong>
                  </div>
                  <div style="display:flex; gap:6px; justify-content:flex-end; flex-wrap:wrap;">
                    <button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-b-print="${b.id}">Print A4</button>
                    ${b.docType === 'ESTIMATE' && !b.convertedToInvoiceId ? `<button type="button" class="btn btn-primary" style="height:28px;font-size:11px;" data-b-conv="${b.id}">Convert → Invoice</button>` : ''}
                    ${isSaleDocType(b.docType) ? `<button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-b-ret="${b.id}">Return</button>` : ''}
                    ${caps.isAdmin ? `<button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-b-edit="${b.id}">Edit</button>` : ''}
                    ${caps.isAdmin ? `<button type="button" class="btn btn-danger" style="height:28px;font-size:11px;" data-b-del="${b.id}">Del</button>` : ''}
                  </div>
                </div>`
              )
              .join('')
      }`;

    document.getElementById('billMonthInput')?.addEventListener('change', (e) => {
      billMonthFilter = (e.target as HTMLInputElement).value;
      renderMore();
    });
    document.getElementById('billAllMonthBtn')?.addEventListener('click', () => {
      billMonthFilter = '';
      renderMore();
    });
    document.getElementById('billHistSearchInput')?.addEventListener('input', (e) => {
      billHistoryQuery = (e.target as HTMLInputElement).value;
      renderMore();
    });
    zone.querySelectorAll<HTMLElement>('[data-bf]').forEach((b) =>
      b.addEventListener('click', () => {
        billHistoryFilter = b.dataset.bf as typeof billHistoryFilter;
        renderMore();
      })
    );
    zone.querySelectorAll<HTMLElement>('[data-b-print]').forEach((b) =>
      b.addEventListener('click', () => {
        const bill = state.bills.find((x) => x.id === Number(b.dataset.bPrint));
        if (bill) triggerDirectPrint(bill);
      })
    );
    zone.querySelectorAll<HTMLElement>('[data-b-conv]').forEach((b) =>
      b.addEventListener('click', () => {
        const inv = convertEstimateToInvoice(state, Number(b.dataset.bConv));
        saveState();
        renderAll();
        toast(`Converted to ${inv.docNo}`);
      })
    );
    zone.querySelectorAll<HTMLElement>('[data-b-edit]').forEach((b) =>
      b.addEventListener('click', () => openBillForEdit(Number(b.dataset.bEdit)))
    );
    zone.querySelectorAll<HTMLElement>('[data-b-del]').forEach((b) =>
      b.addEventListener('click', () => confirmAndDeleteBill(Number(b.dataset.bDel)))
    );
    zone.querySelectorAll<HTMLElement>('[data-b-ret]').forEach((b) =>
      b.addEventListener('click', () => {
        const src = state.bills.find((x) => x.id === Number(b.dataset.bRet));
        if (!src) return;
        snapshotActivePosDraft();
        if (!state.posDrafts) state.posDrafts = {};
        state.posDrafts.CREDIT_NOTE = {
          items: src.items.map((it) => ({
            key: `${Date.now()}-${Math.random()}`,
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
          })),
          billDiscPct: src.summary.billDiscPct,
          taxMode: src.taxMode,
          priceMode: src.priceMode,
          pricingTier: src.pricingTier,
          payMode: 'CASH',
          paidAmountStr: '',
          customerId: src.customerId,
          customerName: src.customerName,
          customerPhone: src.customerPhone,
          customerGstin: src.customerGstin,
          doctorId: null,
          referralPct: 0,
          editingBillId: null,
        };
        draftDocType = 'CREDIT_NOTE';
        restorePosDraftForType('CREDIT_NOTE');
        saveState();
        switchTab('bill');
        toast('Loaded items into Return tab');
      })
    );
  } else if (moreSection === 'purchases') {
    const purList = state.purchases.filter((p) => purchaseFilter === 'all' || p.balanceDue > 0);
    zone.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
        <div class="pill-row">
          <button type="button" class="pill ${purchaseFilter === 'all' ? 'active' : ''}" data-pf="all">All</button>
          <button type="button" class="pill ${purchaseFilter === 'due' ? 'active' : ''}" data-pf="due">Supplier Due</button>
        </div>
        <button type="button" class="btn btn-primary" style="height:30px; font-size:11px;" id="moreAddPurBtn">+ Purchase</button>
      </div>
      ${
        purList.length === 0
          ? '<div class="empty-box"><div class="muted">No purchases found.</div></div>'
          : purList
              .map(
                (p) => `<div class="row-card">
                  <div class="row-top">
                    <div>
                      <strong>${esc(p.supplierName)}</strong>
                      <span class="badge ${p.status === 'PAID' ? 'ok' : 'bad'}">${p.status === 'PAID' ? 'PAID' : 'DUE ' + fmt(p.balanceDue)}</span>
                      <div class="muted">${esc(p.invoiceRef || 'No Ref')} • ${esc(p.dateDisplay)} • ${p.items.length} item(s)</div>
                    </div>
                    <strong>${fmt(p.totalAmount)}</strong>
                  </div>
                  <div style="display:flex; gap:6px; justify-content:flex-end;">
                    ${p.balanceDue > 0 ? `<button type="button" class="btn btn-success" style="height:28px;font-size:11px;" data-mp-pay="${p.id}">Pay Due</button>` : ''}
                    <button type="button" class="btn btn-outline" style="height:28px;font-size:11px;" data-mp-edit="${p.id}">Edit</button>
                    <button type="button" class="btn btn-danger" style="height:28px;font-size:11px;" data-mp-del="${p.id}">Del</button>
                  </div>
                </div>`
              )
              .join('')
      }`;

    document.getElementById('moreAddPurBtn')?.addEventListener('click', () => openPurchaseModal());
    zone.querySelectorAll<HTMLElement>('[data-pf]').forEach((b) =>
      b.addEventListener('click', () => {
        purchaseFilter = b.dataset.pf as 'all' | 'due';
        renderMore();
      })
    );
    zone.querySelectorAll<HTMLElement>('[data-mp-pay]').forEach((b) =>
      b.addEventListener('click', () => openPayDueModal(Number(b.dataset.mpPay)))
    );
    zone.querySelectorAll<HTMLElement>('[data-mp-edit]').forEach((b) =>
      b.addEventListener('click', () => openPurchaseModal(Number(b.dataset.mpEdit)))
    );
    zone.querySelectorAll<HTMLElement>('[data-mp-del]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!confirm('Delete purchase and revert stock?')) return;
        deletePurchase(state, Number(b.dataset.mpDel));
        saveState();
        renderAll();
      })
    );
  } else if (moreSection === 'expenses') {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayTotal = state.expenses.filter((e) => e.dateIso === todayIso).reduce((s, e) => s + e.amount, 0);
    const allTotal = state.expenses.reduce((s, e) => s + e.amount, 0);
    zone.innerHTML = `
      <div class="kpi-grid-2">
        <div class="kpi-box"><div class="kpi-label">Today Expenses</div><div class="kpi-val" style="color:var(--danger)">${fmt(todayTotal)}</div></div>
        <div class="kpi-box"><div class="kpi-label">Total Expenses</div><div class="kpi-val">${fmt(allTotal)}</div></div>
      </div>
      <button type="button" class="btn btn-primary btn-full" id="addExpenseBtn">+ Add Daily Expense</button>
      ${
        state.expenses.length === 0
          ? '<div class="empty-box"><div class="muted">No expenses logged yet.</div></div>'
          : state.expenses
              .map(
                (e) => `<div class="row-card">
                  <div class="row-top">
                    <div>
                      <strong>${esc(e.title)}</strong> <span class="badge">${esc(e.category)}</span>
                      <div class="muted">${esc(e.dateDisplay)} • ${esc(e.payMode)}${e.notes ? ' • ' + esc(e.notes) : ''}</div>
                    </div>
                    <div style="display:flex; gap:5px; align-items:center;">
                      <strong style="color:var(--danger)">${fmt(e.amount)}</strong>
                      <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 7px;" data-exp-edit="${e.id}">Edit</button>
                      <button type="button" class="btn btn-danger" style="height:26px; font-size:10px; padding:0 7px;" data-exp-del="${e.id}">Del</button>
                    </div>
                  </div>
                </div>`
              )
              .join('')
      }`;

    document.getElementById('addExpenseBtn')?.addEventListener('click', () => openExpenseModal());
    zone.querySelectorAll<HTMLElement>('[data-exp-edit]').forEach((b) =>
      b.addEventListener('click', () => openExpenseModal(Number(b.dataset.expEdit)))
    );
    zone.querySelectorAll<HTMLElement>('[data-exp-del]').forEach((b) =>
      b.addEventListener('click', () => {
        if (!confirm('Delete this expense entry?')) return;
        deleteExpense(state, Number(b.dataset.expDel));
        saveState();
        renderAll();
      })
    );
  } else if (moreSection === 'reports') {
    const rep = buildReport(state, selectedReportId, reportMonthFilter);
    zone.innerHTML = `
      <div class="card">
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:6px;">
          <input id="reportMonthInput" type="month" value="${esc(reportMonthFilter)}" style="flex:1;" />
          <button type="button" class="btn btn-outline" id="reportAllMonthBtn">${reportMonthFilter ? 'All Months' : 'Showing All'}</button>
        </div>
        <label for="reportPicker">Select Medical Store Report (15 Reports)</label>
        <div style="display:flex; gap:6px; margin-top:4px;">
          <select id="reportPicker" style="flex:1;">
            ${REPORT_CATALOG.map((r) => `<option value="${r.id}" ${r.id === selectedReportId ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-outline" id="exportRepCsvBtn">CSV</button>
          <button type="button" class="btn btn-primary" id="printRepA4Btn">A4</button>
        </div>
        <div class="muted" style="margin-top:4px;">${esc(REPORT_CATALOG.find((r) => r.id === selectedReportId)?.desc || '')}</div>
      </div>
      ${
        rep.kpis.length > 0
          ? `<div class="kpi-grid-2">${rep.kpis.map((k) => `<div class="kpi-box"><div class="kpi-label">${esc(k.label)}</div><div class="kpi-val">${esc(k.value)}</div></div>`).join('')}</div>`
          : ''
      }
      <div class="card" style="overflow-x:auto;">
        <strong style="font-size:12px;">${esc(rep.title)}</strong>
        ${
          rep.rows.length === 0
            ? '<div class="muted" style="margin-top:8px;">No records for this period/report yet.</div>'
            : `<table class="gst-table">
                <thead><tr>${rep.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
                <tbody>${rep.rows.slice(0, 60).map((r) => `<tr>${r.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
              </table>`
        }
      </div>`;

    document.getElementById('reportMonthInput')?.addEventListener('change', (e) => {
      reportMonthFilter = (e.target as HTMLInputElement).value;
      renderMore();
    });
    document.getElementById('reportAllMonthBtn')?.addEventListener('click', () => {
      reportMonthFilter = '';
      renderMore();
    });
    document.getElementById('reportPicker')?.addEventListener('change', (e) => {
      selectedReportId = (e.target as HTMLSelectElement).value as ReportId;
      renderMore();
    });
    document.getElementById('exportRepCsvBtn')?.addEventListener('click', () => {
      shareOrDownloadFile(rep.csvContent, `medcare-${selectedReportId}.csv`, 'text/csv', rep.title);
      toast('Report CSV exported');
    });
    document.getElementById('printRepA4Btn')?.addEventListener('click', () => {
      const html = `<!doctype html><html><head><meta charset="UTF-8"><style>@page{size:A4;margin:12mm;}body{font-family:Arial,sans-serif;font-size:11px;}table{width:100%;border-collapse:collapse;margin-top:10px;}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left;}th{background:#f1f5f9;}</style></head><body><h2>${esc(state.settings.shopName)} — ${esc(rep.title)}</h2><div>Generated: ${new Date().toLocaleString('en-IN')}</div><table><thead><tr>${rep.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rep.rows.map((r) => `<tr>${r.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
      directPrintA4(html, `Report-${selectedReportId}`);
    });
  } else if (moreSection === 'gst') {
    const inv = state.bills.filter((b) => isSaleDocType(b.docType));
    const cn = state.bills.filter((b) => b.docType === 'CREDIT_NOTE');
    const netTaxable = round2(inv.reduce((s, b) => s + b.summary.taxableAmount, 0) - cn.reduce((s, b) => s + b.summary.taxableAmount, 0));
    const netCgst = round2(inv.reduce((s, b) => s + b.summary.cgst, 0) - cn.reduce((s, b) => s + b.summary.cgst, 0));
    const netSgst = round2(inv.reduce((s, b) => s + b.summary.sgst, 0) - cn.reduce((s, b) => s + b.summary.sgst, 0));
    const netIgst = round2(inv.reduce((s, b) => s + b.summary.igst, 0) - cn.reduce((s, b) => s + b.summary.igst, 0));

    zone.innerHTML = `
      <div class="card">
        <div class="form-row" style="align-items:end;">
          <div class="form-group" style="margin-bottom:0;">
            <label>Return Period (Blank = All)</label>
            <input id="gstrMonthInput" type="month" value="${esc(gstrMonthFilter)}" />
          </div>
          <button type="button" class="btn btn-outline" id="gstrAllPeriodBtn">All Months</button>
        </div>
      </div>
      <div class="kpi-grid-2">
        <div class="kpi-box"><div class="kpi-label">Net Taxable</div><div class="kpi-val">${fmt(netTaxable)}</div></div>
        <div class="kpi-box"><div class="kpi-label">CGST / SGST</div><div class="kpi-val">${fmt(netCgst)} / ${fmt(netSgst)}</div></div>
      </div>
      <div class="card">
        <strong style="font-size:12px;">Download GSTR-1 (Outward Sales)</strong>
        <div class="muted" style="margin:2px 0 6px;">B2B, B2CS &amp; Credit Notes (CDNR)</div>
        <div class="form-row">
          <button type="button" class="btn btn-primary" id="dlGstr1Json">GSTR-1 JSON</button>
          <button type="button" class="btn btn-outline" id="dlGstr1Csv">GSTR-1 CSV</button>
        </div>
      </div>
      <div class="card">
        <strong style="font-size:12px;">Download GSTR-2 (Purchase ITC)</strong>
        <div class="muted" style="margin:2px 0 6px;">Inward distributor supplies &amp; Input Tax Credit</div>
        <div class="form-row">
          <button type="button" class="btn btn-primary" id="dlGstr2Json">GSTR-2 JSON</button>
          <button type="button" class="btn btn-outline" id="dlGstr2Csv">GSTR-2 CSV</button>
        </div>
      </div>
      <div class="card">
        <strong style="font-size:12px;">Download GSTR-3B (Net Payable Summary)</strong>
        <div class="muted" style="margin:2px 0 6px;">Output Tax (${fmt(netCgst + netSgst + netIgst)}) minus Purchase ITC</div>
        <div class="form-row">
          <button type="button" class="btn btn-success" id="dlGstr3bJson">GSTR-3B JSON</button>
          <button type="button" class="btn btn-outline" id="dlGstr3bCsv">GSTR-3B CSV</button>
        </div>
      </div>`;

    document.getElementById('gstrMonthInput')?.addEventListener('change', (e) => {
      gstrMonthFilter = (e.target as HTMLInputElement).value;
    });
    document.getElementById('gstrAllPeriodBtn')?.addEventListener('click', () => {
      gstrMonthFilter = '';
      renderMore();
    });
    const periodSuffix = () => gstrMonthFilter || 'ALL';
    document.getElementById('dlGstr1Json')?.addEventListener('click', () => {
      const p = generateGstr1Package(state, gstrMonthFilter);
      shareOrDownloadFile(p.json, `GSTR1-${periodSuffix()}.json`, 'application/json', 'GSTR-1 JSON');
      toast('GSTR-1 JSON exported');
    });
    document.getElementById('dlGstr1Csv')?.addEventListener('click', () => {
      const p = generateGstr1Package(state, gstrMonthFilter);
      shareOrDownloadFile(p.csv, `GSTR1-${periodSuffix()}.csv`, 'text/csv', 'GSTR-1 CSV');
      toast('GSTR-1 CSV exported');
    });
    document.getElementById('dlGstr2Json')?.addEventListener('click', () => {
      const p = generateGstr2Package(state, gstrMonthFilter);
      shareOrDownloadFile(p.json, `GSTR2-${periodSuffix()}.json`, 'application/json', 'GSTR-2 JSON');
      toast('GSTR-2 JSON exported');
    });
    document.getElementById('dlGstr2Csv')?.addEventListener('click', () => {
      const p = generateGstr2Package(state, gstrMonthFilter);
      shareOrDownloadFile(p.csv, `GSTR2-${periodSuffix()}.csv`, 'text/csv', 'GSTR-2 CSV');
      toast('GSTR-2 CSV exported');
    });
    document.getElementById('dlGstr3bJson')?.addEventListener('click', () => {
      const p = generateGstr3BPackage(state, gstrMonthFilter);
      shareOrDownloadFile(p.json, `GSTR3B-${periodSuffix()}.json`, 'application/json', 'GSTR-3B JSON');
      toast('GSTR-3B JSON exported');
    });
    document.getElementById('dlGstr3bCsv')?.addEventListener('click', () => {
      const p = generateGstr3BPackage(state, gstrMonthFilter);
      shareOrDownloadFile(p.csv, `GSTR3B-${periodSuffix()}.csv`, 'text/csv', 'GSTR-3B CSV');
      toast('GSTR-3B CSV exported');
    });
  } else {
    if (!caps.isAdmin) {
      zone.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong style="font-size:13px;">${esc(currentSession.displayName)}</strong>
              <div class="muted">@${esc(currentSession.username)}</div>
            </div>
            <span class="badge warn">Limited Staff</span>
          </div>
          <div class="muted" style="margin:8px 0; line-height:1.5;">
            <strong>Allowed:</strong> POS Billing, Direct A4 Print, Barcode Scan, Stock &amp; Price View, Receive Customer Khata Payments.<br/>
            <strong>Admin Only:</strong> Purchases, Expenses, Reports, GSTR 1/2/3B, Add/Edit/Del Stock, Staff Users &amp; Backups.
          </div>
          <button type="button" class="btn btn-danger btn-full" id="logoutAppBtn">Logout (${esc(currentSession.username)})</button>
        </div>
        <div class="card" style="display:flex; align-items:center; gap:10px;">
          <img src="./omniverse-logo.png" alt="Omniverse Logix" style="width:32px; height:32px; object-fit:contain;" />
          <div>
            <strong style="font-size:12px;">Created by Omniverse Logix</strong>
            <div class="muted">Offline-First Medical &amp; Cosmetics GST Billing</div>
          </div>
        </div>`;
      document.getElementById('logoutAppBtn')?.addEventListener('click', () => {
        loggedIn = false;
        (document.getElementById('loginPass') as HTMLInputElement).value = '';
        renderLoginUserChips();
        document.getElementById('loginOverlay')!.style.display = 'flex';
      });
      return;
    }

    const staffListHtml =
      (state.staffUsers || []).length === 0
        ? '<div class="muted" style="padding:4px 0;">No limited staff users yet. Add one below.</div>'
        : state.staffUsers
            .map(
              (u) => `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; border:1px solid var(--border); border-radius:8px; margin-bottom:5px; gap:6px;">
                <div style="min-width:0;">
                  <strong style="font-size:12px;">${esc(u.displayName)}</strong>
                  <span class="badge warn" style="margin-left:4px;">Limited</span>
                  <div class="muted" style="font-size:10px;">Username: <strong>${esc(u.username)}</strong> • Added: ${esc(u.createdAt || '-')}</div>
                </div>
                <div style="display:flex; gap:5px; flex-shrink:0;">
                  <button type="button" class="btn btn-outline" style="height:26px; font-size:10px; padding:0 8px;" data-edit-staff="${u.id}">Edit</button>
                  <button type="button" class="btn btn-danger" style="height:26px; font-size:10px; padding:0 8px;" data-del-staff="${u.id}">Delete</button>
                </div>
              </div>`
            )
            .join('');

    zone.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="font-size:12px;">App License</strong>
          <span class="badge ok">${!licenseStatus.required ? 'Web Demo' : licenseStatus.payload?.plan || 'Active'}</span>
        </div>
        <div class="muted" style="margin:4px 0 8px;">Device ID: <strong>${esc(licenseStatus.deviceId)}</strong></div>
        <button type="button" class="btn btn-outline btn-full" style="height:34px;" id="openLicSettingsBtn">View / Upgrade License Key</button>
      </div>

      <div class="card">
        <strong style="font-size:12px;">Shop Details, Logo, Stamp &amp; Billing Defaults</strong>
        <div class="form-row" style="margin-top:8px;">
          <button type="button" class="btn btn-primary" id="openShopProfileBtn">Shop / Logo / UPI</button>
          <button type="button" class="btn btn-outline" id="toggleCompBtn">${state.settings.isComposition ? 'Composition: ON' : 'Regular GST'}</button>
        </div>
        <div class="form-row" style="margin-top:6px;">
          <label style="display:flex; align-items:center; gap:6px;"><input type="checkbox" id="chkSerialTrack" ${state.settings.enableSerialTracking ? 'checked' : ''} /> Serial / IMEI</label>
          <label style="display:flex; align-items:center; gap:6px;"><input type="checkbox" id="chkKhataOn" ${state.settings.enableKhata ? 'checked' : ''} /> Enable Khata</label>
        </div>
      </div>

      <form class="card" id="changePassForm">
        <strong style="font-size:12px;">Admin Security (Username &amp; Password)</strong>
        <div class="form-row-3" style="margin-top:6px;">
          <input id="secOldPass" type="password" required placeholder="Old Pass" />
          <input id="secNewUser" type="text" required value="${esc(state.auth.username)}" placeholder="Username" />
          <input id="secNewPass" type="password" required placeholder="New Pass" />
        </div>
        <div style="display:flex; gap:6px; margin-top:6px;">
          <button type="submit" class="btn btn-primary" style="flex:1;">Update Admin Login</button>
          <button type="button" class="btn btn-danger" id="logoutAppBtn">Logout</button>
        </div>
      </form>

      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <strong style="font-size:12px;">Staff Users (Limited Access)</strong>
          <span class="badge ok">${(state.staffUsers || []).length} user(s)</span>
        </div>
        <div class="muted" style="margin-bottom:8px;">Staff can bill, print A4, check stock &amp; collect Khata. Purchases, Expenses, Reports, GSTR, Stock Edit &amp; Settings are hidden.</div>
        <div id="staffUsersList">${staffListHtml}</div>
        <form id="addStaffForm" style="margin-top:6px; border-top:1px solid var(--border); padding-top:8px;">
          <input id="staffEditId" type="hidden" />
          <div class="form-row-3">
            <input id="staffDispName" type="text" placeholder="Name (e.g. Rahul)" />
            <input id="staffUserName" type="text" required placeholder="Username" />
            <input id="staffPass" type="password" placeholder="Password (4+)" />
          </div>
          <div style="display:flex; gap:6px; margin-top:6px;">
            <button type="submit" class="btn btn-primary" style="flex:1;" id="staffSubmitBtn">+ Add Limited Staff User</button>
            <button type="button" class="btn btn-outline" style="display:none;" id="staffCancelEditBtn">Cancel</button>
          </div>
        </form>
      </div>

      <div class="card">
        <strong style="font-size:12px;">Backup, WhatsApp, Google Drive &amp; Demo</strong>
        <label style="display:flex; align-items:center; gap:6px; margin:6px 0;">
          <input type="checkbox" id="chkDailyDrive" ${state.settings.dailyDriveBackup ? 'checked' : ''} /> Daily Google Drive auto-reminder ${state.settings.lastBackupDate ? '(' + esc(state.settings.lastBackupDate) + ')' : ''}
        </label>
        <div class="form-row">
          <button type="button" class="btn btn-blue" id="btnDriveNow">Save to Drive Now</button>
          <button type="button" class="btn btn-success" id="btnWhatsAppBackup">Send to WhatsApp</button>
          <button type="button" class="btn btn-outline" id="btnExportJson">Export .JSON</button>
          <button type="button" class="btn btn-outline" id="btnImportJson">Import .JSON</button>
        </div>
        <div class="form-row" style="margin-top:6px;">
          <button type="button" class="btn btn-outline" id="btnLoadDemo">Load Demo Data</button>
          <button type="button" class="btn btn-danger" id="btnFactoryReset">Start Fresh (₹0)</button>
        </div>
      </div>

      <div class="card" style="display:flex; align-items:center; gap:10px;">
        <img src="./omniverse-logo.png" alt="Omniverse Logix" style="width:32px; height:32px; object-fit:contain;" />
        <div>
          <strong style="font-size:12px;">Created by Omniverse Logix</strong>
          <div class="muted">Offline-First Medical &amp; Cosmetics GST Billing</div>
        </div>
      </div>`;

    document.getElementById('openLicSettingsBtn')?.addEventListener('click', openLicenseModal);
    document.getElementById('openShopProfileBtn')?.addEventListener('click', openShopProfileModal);
    document.getElementById('toggleCompBtn')?.addEventListener('click', () => {
      state.settings.isComposition = !state.settings.isComposition;
      saveState();
      renderAll();
    });
    document.getElementById('chkSerialTrack')?.addEventListener('change', (e) => {
      state.settings.enableSerialTracking = (e.target as HTMLInputElement).checked;
      saveState();
      renderCart();
    });
    document.getElementById('chkKhataOn')?.addEventListener('change', (e) => {
      state.settings.enableKhata = (e.target as HTMLInputElement).checked;
      saveState();
    });
    document.getElementById('changePassForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const oldP = (document.getElementById('secOldPass') as HTMLInputElement).value;
      const newU = (document.getElementById('secNewUser') as HTMLInputElement).value;
      const newP = (document.getElementById('secNewPass') as HTMLInputElement).value;
      const res = changeCredentials(state, oldP, newU, newP);
      toast(res.message);
      if (res.ok) {
        currentSession.username = state.auth.username;
        saveState();
        renderLoginUserChips();
        renderMore();
      }
    });
    document.getElementById('addStaffForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const editVal = (document.getElementById('staffEditId') as HTMLInputElement).value;
      const displayName = (document.getElementById('staffDispName') as HTMLInputElement).value;
      const username = (document.getElementById('staffUserName') as HTMLInputElement).value;
      const password = (document.getElementById('staffPass') as HTMLInputElement).value;
      const res = editVal
        ? updateStaffUser(state, Number(editVal), { displayName, username, password })
        : addStaffUser(state, { displayName, username, password });
      toast(res.message);
      if (res.ok) {
        saveState();
        renderLoginUserChips();
        renderMore();
      }
    });
    document.getElementById('staffCancelEditBtn')?.addEventListener('click', () => {
      (document.getElementById('staffEditId') as HTMLInputElement).value = '';
      (document.getElementById('staffDispName') as HTMLInputElement).value = '';
      (document.getElementById('staffUserName') as HTMLInputElement).value = '';
      (document.getElementById('staffPass') as HTMLInputElement).value = '';
      (document.getElementById('staffPass') as HTMLInputElement).placeholder = 'Password (4+)';
      document.getElementById('staffSubmitBtn')!.textContent = '+ Add Limited Staff User';
      document.getElementById('staffCancelEditBtn')!.style.display = 'none';
    });
    zone.querySelectorAll<HTMLElement>('[data-edit-staff]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const u = state.staffUsers.find((x) => x.id === Number(btn.dataset.editStaff));
        if (!u) return;
        (document.getElementById('staffEditId') as HTMLInputElement).value = String(u.id);
        (document.getElementById('staffDispName') as HTMLInputElement).value = u.displayName;
        (document.getElementById('staffUserName') as HTMLInputElement).value = u.username;
        const pEl = document.getElementById('staffPass') as HTMLInputElement;
        pEl.value = '';
        pEl.placeholder = 'New Pass (optional)';
        document.getElementById('staffSubmitBtn')!.textContent = 'Update Staff User';
        document.getElementById('staffCancelEditBtn')!.style.display = 'inline-flex';
      })
    );
    zone.querySelectorAll<HTMLElement>('[data-del-staff]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const uid = Number(btn.dataset.delStaff);
        if (!confirm('Delete this staff login?')) return;
        const res = deleteStaffUser(state, uid);
        toast(res.message);
        if (res.ok) {
          saveState();
          renderLoginUserChips();
          renderMore();
        }
      })
    );
    document.getElementById('logoutAppBtn')?.addEventListener('click', () => {
      loggedIn = false;
      (document.getElementById('loginPass') as HTMLInputElement).value = '';
      renderLoginUserChips();
      document.getElementById('loginOverlay')!.style.display = 'flex';
    });
    document.getElementById('chkDailyDrive')?.addEventListener('change', (e) => {
      state.settings.dailyDriveBackup = (e.target as HTMLInputElement).checked;
      saveState();
      renderHome();
      syncImportantNotificationsAndBadge(false);
    });
    document.getElementById('btnDriveNow')?.addEventListener('click', triggerDailyDriveBackup);
    document.getElementById('btnWhatsAppBackup')?.addEventListener('click', () => exportBackupJson('com.whatsapp'));
    document.getElementById('btnExportJson')?.addEventListener('click', () => exportBackupJson(''));
    document.getElementById('btnImportJson')?.addEventListener('click', () => {
      if (pickNativeBackupJson()) return;
      document.getElementById('importJsonInput')?.click();
    });
    document.getElementById('btnLoadDemo')?.addEventListener('click', () => {
      state = createSampleDemoData();
      saveState();
      applyTheme(state.settings.theme);
      renderAll();
      toast('Sample demo data loaded');
    });
    document.getElementById('btnFactoryReset')?.addEventListener('click', () => {
      if (!confirm('Reset all bills, stock, purchases, expenses, and Khata to ₹0?')) return;
      state = createFreshState();
      state.setupCompleted = true;
      saveState();
      applyTheme(state.settings.theme);
      renderAll();
      toast('Factory reset complete');
    });
  }
}

function renderLoginUserChips(): void {
  const chipsEl = document.getElementById('loginUserChips');
  const userInp = document.getElementById('loginUser') as HTMLInputElement | null;
  const passInp = document.getElementById('loginPass') as HTMLInputElement | null;
  const hintEl = document.getElementById('loginHintText');
  if (!chipsEl || !userInp) return;

  const accounts = [
    { username: state.auth.username, label: `Admin (${state.auth.username})` },
    ...(state.staffUsers || []).map((u) => ({
      username: u.username,
      label: `👤 ${u.displayName || u.username} (Staff)`,
    })),
  ];
  const curVal = userInp.value.trim().toLowerCase() || state.auth.username.toLowerCase();
  chipsEl.innerHTML = accounts
    .map(
      (a) =>
        `<button type="button" class="pill ${a.username.toLowerCase() === curVal ? 'active' : ''}" data-pick-login="${esc(a.username)}">${esc(a.label)}</button>`
    )
    .join('');
  chipsEl.querySelectorAll<HTMLElement>('[data-pick-login]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const uname = btn.dataset.pickLogin || '';
      userInp.value = uname;
      chipsEl.querySelectorAll('[data-pick-login]').forEach((b) => b.classList.toggle('active', b === btn));
      if (passInp) {
        passInp.value = '';
        passInp.focus();
      }
    })
  );
  if (hintEl) {
    const hasDefStaff = (state.staffUsers || []).some((u) => u.username === 'staff' && u.password === '1234');
    const hasDefAdmin = state.auth.username === 'admin' && state.auth.password === '1234';
    if (hasDefAdmin && hasDefStaff) {
      hintEl.innerHTML = 'Admin: <strong>admin</strong> / <strong>1234</strong> • Staff (Limited): <strong>staff</strong> / <strong>1234</strong>';
    } else {
      hintEl.textContent = 'Select an account chip above or enter your username & password';
    }
  }
}

function renderAll(): void {
  const name = state.settings.shopName || 'MedCare Medical & Cosmetics';
  document.getElementById('headerShopName')!.textContent = name;
  document.getElementById('loginShopTitle')!.textContent = name;
  const baseSub = state.settings.dlNo
    ? `DL: ${state.settings.dlNo}`
    : state.settings.gstin
      ? `GSTIN: ${state.settings.gstin}`
      : 'Offline GST & Stock Billing';
  document.getElementById('headerShopSub')!.textContent =
    loggedIn && currentSession.role === 'STAFF'
      ? `Staff (${currentSession.username}) • Limited Access`
      : baseSub;

  if (state.settings.logo) {
    (document.getElementById('headerLogoImg') as HTMLImageElement).src = state.settings.logo;
    (document.getElementById('loginLogoImg') as HTMLImageElement).src = state.settings.logo;
  }

  renderLoginUserChips();
  renderHome();
  renderCart();
  renderStock();
  renderKhata();
  renderMore();
  syncImportantNotificationsAndBadge(false);
}

void initSafeAreaAndBars();
loadState();
mountShell();
wireEvents();
restorePosDraftForType(draftDocType);
applyTheme(state.settings.theme);
refreshLicense();
renderAll();
checkExternalAndroidJson();

function restoreBackupFromJsonString(rawJson: string, askConfirm: boolean): void {
  const res = parseMedCareBackupJson(rawJson);
  if (!res.ok) {
    toast(res.error);
    return;
  }
  const restored = res.state;
  if (
    askConfirm &&
    !confirm(
      `Restore MedCare Backup?\n(${restored.products.length} products, ${restored.bills.length} bills, ${restored.customers.length} Khata parties)`
    )
  ) {
    return;
  }
  state = restored;
  saveState();
  applyTheme(state.settings.theme);
  renderAll();
  toast('Backup restored from JSON file!');
}

function processExternalBackupJson(rawJson: string): void {
  if (!rawJson.trim()) return;
  if (licenseStatus.required && !licenseStatus.active) {
    pendingExternalJson = rawJson;
    toast('Activate license first, then login to restore JSON');
    return;
  }
  if (!loggedIn) {
    pendingExternalJson = rawJson;
    toast('Login to restore the opened JSON backup');
    return;
  }
  if (currentSession.role !== 'ADMIN') {
    toast('Only Admin can restore backup files');
    return;
  }
  restoreBackupFromJsonString(rawJson, true);
}

function checkExternalAndroidJson(): void {
  const incoming = consumeExternalImportJson();
  if (incoming) processExternalBackupJson(incoming);
}
