# MedCare Medical & Cosmetics GST Billing App

**Created by Omniverse Logix**

An **offline-first Medical & Cosmetics POS, GST Billing, Stock & Khata App** built with **Vite + TypeScript + Capacitor 7**, targeting both:
1. **Android Mobile APK** (`com.medcare.billing`, release-signed `v2.0` in [`release/MedCare-Billing.apk`](release/MedCare-Billing.apk) & [`public/downloads/MedCare-Billing.apk`](public/downloads/MedCare-Billing.apk)) with native Java bridges (`AndroidDeviceBridge`, `AndroidPrintBridge`, `AndroidVoiceBridge`, `AndroidShareBridge`, `AndroidCameraBridge`, `AndroidImportBridge`, `AndroidNotificationBridge`, and `DailyReminderReceiver`).
2. **Netlify Web Demo App** (`VITE_DEMO_MODE=true` rendered inside an interactive desktop mobile phone frame + direct APK download link, zero backend server required).

---

## Key Features

### 1. Multi-User Login & Role-Based Access
- **Admin (`admin` / `1234` default):** Full access to POS billing, stock add/edit/delete, purchase cost prices, supplier purchases, daily expenses, all 15 medical reports, GSTR-1/2/3B, backup export/import, shop profile, security credentials, offline licensing, and Staff User management.
- **Limited Staff (`staff` / `1234` default):**
  - Quick account chips directly on the Login screen (`Admin` + any Staff users created by Admin).
  - **Allowed:** Counter POS billing, barcode scanning, direct A4 printing, searching/viewing stock & sale rates/expiry, viewing/printing Bills History, and receiving Khata customer payments.
  - **Restricted (Hidden & Blocked):** Purchase cost prices, adding/editing/deleting products, Purchases, Daily Expenses, 15 Reports, GSTR-1/2/3B, Financial KPI insight strip, Shop/Security/Staff Settings, and Backup Export/Import.
- **Admin User Controls (`More → Settings → Staff Users`):** View all limited users, add new Staff logins (display name, username, password), or delete existing Staff logins at any time.
- **Admin Password Security:** Update Admin username/password after validating the old password, plus 1-tap Logout.

### 2. Responsive Fit-Page Mobile UI (`100dvh`)
- Fixed non-overlapping flex shell with Safe-Area inset handling (`@capacitor-community/safe-area` + Android `EdgeToEdge`) compatible with Android 7–15 displays, notches/cutouts, and portrait/landscape rotation.
- Top bar with Shop Logo, Shop Name, DL/GSTIN (or Staff Limited subtitle), **Notification Bell (`🔔`) with live alert count badge**, and **Light / Dark theme toggle** persisted locally.
- Pinned 5-tab bottom navigation: **Home**, **Bill**, **Stock**, **Khata**, **More**.
- One-time Startup Shop Setup modal (`setupCompleted === false`) plus Settings tools to **Load Demo Data** or **Start Fresh (₹0)**.

### 3. Home Dashboard & Clickable Insights
- **Daily Backup Reminder Bar:** Appears when backup hasn't been taken today (or first backup is pending for active shop data), with 1-tap backup action.
- **Interactive KPI Cards:** Today Sales, Bills / Purchases count, Pending Khata Due, and Low/Expiring Stock Alerts — tapping any card redirects directly to the matching module.
- **Admin Monthly Insight Strip:** Monthly Sales, Supplier Due, Monthly Expenses, and Stock Sale Worth (each clickable to open the filtered section).
- **Quick Actions:** 1-tap shortcuts to **+ New Bill**, **+ Add Stock**, **+ Purchase**, **15 Reports**, and **Expenses** (or **Check Stock** & **Collect Khata** for Staff).
- **Recent Activity Card:** Switch between Recent Bills (with 1-tap **Print A4**) and Recent Purchases (showing `PAID` / `DUE` badges and 1-tap **`Pay`** & **`Edit`** buttons).

### 4. Important Notifications Center & Android Status-Bar Alerts
- Prioritized notification engine (`src/core/notifications.ts`) sorted by severity (`Critical`, `Warning`, `Info`):
  - **License Expiring Soon / Today** (`<= 5 days` remaining)
  - **First Backup Pending / Daily Backup Due Today**
  - **Expired Stock Batches** & **Expiring Soon (`<= 90 days`)**
  - **Low Stock / Out-of-Stock Items**
  - **Supplier Purchase Dues** & **Customer Khata Dues**
- **Android System Notifications (`DailyReminderReceiver`):**
  - Requests `POST_NOTIFICATIONS` on Android 13+.
  - Posts urgent status-bar alerts when alert state changes (non-spammy fingerprint deduplication) and schedules an **8:30 PM daily evening backup reminder** via `AlarmManager` (persists across reboots via `RECEIVE_BOOT_COMPLETED`).
  - Header **`🔔`** opens the Important Alerts sheet with 1-tap redirect actions (`Backup Now`, `Check Expiry`, `Restock`, `Pay Due`, `Open Khata`, `Renew Key`).

### 5. POS Billing (Medicines, Cosmetics & Surgical Devices)
- **Live Stock Search & Dual-UOM Support:** Instant search by name, brand/salt, HSN, batch, rack, or barcode showing live stock count; buy in **Purchase Unit** (e.g., Box of 10 Strips) and sell by **Sale Unit** or **Purchase Unit** (`conversionFactor`), deducting `qty * unitMultiplier` base units cleanly.
- **Document Types:**
  - `TAX_INVOICE`: Deducts stock, updates sales KPIs, posts unpaid credit balance to Customer Khata.
  - `ESTIMATE`: Quotation only (zero stock/Khata/sales impact; convertible to `TAX_INVOICE`).
  - `CREDIT_NOTE` (Return): Restocks returned `qty * unitMultiplier` back into inventory and adjusts Khata balance.
- **GST & Pricing:** Intra-state (`CGST + SGST`), Inter-state (`IGST`), **Inclusive vs. Exclusive GST**, **Composition GST** (`0%`), per-item discount %, bill-wide discount %, and tiered pricing (`Retail`, `Wholesale`, `Clinic / VIP`).
- **Batch, Expiry, Serial & Doctor Commission:** Tracks Batch No., Expiry (`YYYY-MM`), toggleable Serial/IMEI numbers, and optional Referring Doctor/Clinic commission %.
- **Voice Search (`🎙️`) & Camera Barcode Scanner (`📷`):**
  - Native Android `RecognizerIntent` (`en-IN`) via `AndroidVoiceBridge` (Web Speech API fallback on browsers).
  - Live camera scanner powered by `@zxing/browser` with **auto-zoom**, manual zoom slider (`1x–4x`), torch toggle, and instant medicine/cosmetic match to either **POS Billing** or **Stock**.

### 6. Direct A4 Print & PDF (Zero Thermal / Zero Print Preview)
- Clicking Print triggers **direct A4 output** immediately (`AndroidPrintBridge.printPage()` with `PrintAttributes.MediaSize.ISO_A4` on APK; `window.print()` with `@media print` CSS on desktop/web).
- Invoice includes uploaded Shop Logo & Authorized Signatory Stamp, Shop Name/Phone/DL/GSTIN, Patient/Customer & Doctor details, itemized HSN/Batch/Expiry/Qty/Rate/Disc/GST table, Amount in Words, Bank details, Invoice Terms, and dynamically generated **UPI Payment QR Code** (`qrcode`).

### 7. Stock, Medicine Catalog API & Purchase Management
- **Stock & Expiry Tracking:** Filter by **All / Medicines / Cosmetics / Expiring (`<= 90d` & Expired) / Low Stock**, showing both Purchase Unit (`Box` cost rate) and Sale Unit (`Strip` rate) plus conversion factor (`1 Box = 10 Strip`).
- **Built-in Catalog + Online API Lookup:** Search built-in curated pharmacy/cosmetic catalog offline or query **OpenFDA** & **OpenBeautyFacts** online when adding items.
- **Distributor Purchases:** Create purchase bills incrementing stock (`qty * unitMultiplier`), updating batch/expiry/purchase rate; **Edit Purchase** (safely reverts old stock delta before applying updates); **Pay Supplier Due** (partial/full Cash/UPI/Bank payments); **Delete Purchase** (reverts stock safely).
- **Fast CSV / Text Purchase Import:** Paste distributor CSV/text lines (`Item, Qty, Cost, Batch, Expiry, GST%, Unit`) to preview matched/new items and bulk stock-in immediately.

### 8. Customer Khata, Doctor Commissions & Daily Expenses
- Manage **Patients**, **Wholesale**, and **Doctor / Clinic** accounts with Opening Balance, Udhaar balance, and Referral Commission tracking.
- 1-tap **Receive Payment / Ledger** modal updating dues & transaction history.
- **Daily Expenses Tracker:** Log operational expenses (`Shop Rent`, `Electricity & Wi-Fi`, `Staff Salary`, `Delivery / Freight`, `Tea & Petty Cash`, `Packaging & Bags`, `Maintenance`, `Other`) factored into Net Cashflow reports.

### 9. 15 Medical Store Reports & GSTR-1 / 2 / 3B Downloads
All 15 reports include **Monthly (`YYYY-MM`) / All Months** filtering, KPI summary cards, CSV export, and A4 Print:
1. Daily Sales Summary
2. Item-Wise Sales
3. Category Sales & Stock
4. Profit & Margin Report
5. Stock Valuation (Purchase Cost vs Sale MRP)
6. Shortbook / Low Stock
7. Near-Expiry & Expired Batches
8. Schedule H (Rx) Compliance Register
9. Purchase Register
10. Supplier Outstanding Dues
11. Customer Khata (Udhaar Aging)
12. Doctor Referral Commissions
13. Payment Mode Collection (Cash/UPI/Card/Bank/Khata)
14. Expenses & Net Cashflow
15. HSN-Wise GST Summary

**GST Return Exports (JSON & CSV, Monthly / All Months):**
- **GSTR-1:** Outward Supplies (`B2B`, `B2CS`, `CDNR` Credit Notes)
- **GSTR-2:** Inward Supplies & Input Tax Credit (ITC)
- **GSTR-3B:** Net Tax Payable Summary (Output Tax minus Purchase ITC)

### 10. Backup Export, Native Android Import & "Open With MedCare Billing"
- **Direct Save to Downloads:** Exporting `.json` on Android 10+ writes directly to `Downloads/MedCare/medcare-backup-YYYY-MM-DD.json` via `MediaStore.Downloads`.
- **Native Document Picker & Intent Handling:** Importing `.json` uses Android `ACTION_OPEN_DOCUMENT` (`AndroidImportBridge`), and tapping any `.json` file in WhatsApp or File Manager offers **"Open with MedCare Billing"** (`ACTION_VIEW` / `ACTION_SEND`).
- **WhatsApp & Google Drive Share:** 1-tap share of backup `.json` to WhatsApp (`com.whatsapp`) or Google Drive.
- **Resilient Parser (`src/core/backup.ts`):** Strips UTF-8 BOM, supports wrapped backup objects and legacy prototype exports, and cleanly identifies non-backup files (such as GSTR or KeyGen JSONs).

### 11. Offline Ed25519 Activation Gate & Private KeyGen Tool
- **Hardware-Bound Activation (APK Only):** `AndroidDeviceBridge.getDeviceId()` hashes `Settings.Secure.ANDROID_ID` into a unique `MC-XXXX-XXXX-XXXX` ID (consistent across Release APK uninstall/reinstall on the same device).
- **Ed25519 Signature Verification (`tweetnacl`):** App embeds **only the public key** (`LICENSE_PUBLIC_KEY_B64URL`) and validates `VCK1.<payloadB64Url>.<ed25519SigB64Url>` tokens for **Days** (custom duration), **1 Year (365 Days)**, or **Lifetime**, with an anti-clock-rollback guard (`maxSeenTimestamp`).
- **Private Key Generator (`private-keys/keygen.html` — strictly gitignored):** Mobile-friendly 100% offline HTML generator holding the Ed25519 signing key with local issued-key history, Clipboard Copy, and 1-tap WhatsApp delivery.
- **Netlify Demo Build:** Unlocked by default (`VITE_DEMO_MODE=true`) for client evaluation.

---

## Project Structure

```text
├── android/                  # Capacitor Android project & Gradle release config
│   └── app/src/main/java/com/medcare/billing/
│       ├── MainActivity.java           # Print, Voice, Camera, Share, Import & Notification bridges
│       └── DailyReminderReceiver.java  # Daily 8:30 PM backup & alert receiver
├── private-keys/             # Strictly gitignored (Ed25519 keypair, keygen.html, .jks keystore)
├── public/
│   ├── app-logo.png
│   ├── omniverse-logo.png
│   └── downloads/            # Packaged release APK for web demo download
├── release/                  # Release-signed MedCare-Billing.apk
├── src/
│   ├── bridges/native.ts     # Web <-> Android bridge & Capacitor Safe Area setup
│   ├── core/
│   │   ├── auth.ts           # Admin & Staff login, role capabilities, user CRUD
│   │   ├── backup.ts         # Backup JSON normalization & validation
│   │   ├── billing.ts        # Dual-UOM, GST, Estimate/Invoice/Credit Note math
│   │   ├── catalog.ts        # Offline catalog + OpenFDA / OpenBeautyFacts lookup
│   │   ├── demoData.ts       # Fresh state & realistic sample demo data
│   │   ├── expenses.ts       # Daily expenses manager
│   │   ├── gstr.ts           # GSTR-1, GSTR-2, GSTR-3B JSON/CSV exporters
│   │   ├── inventory.ts      # Stock CRUD, expiry status, Purchases add/edit/pay/delete
│   │   ├── khata.ts          # Party ledger, Udhaar payments & Doctor commissions
│   │   ├── license.ts        # Offline Ed25519 VCK1 verification & clock-tamper guard
│   │   ├── notifications.ts  # Important alerts & backup reminder engine
│   │   ├── purchaseImport.ts # CSV/text bulk purchase parser
│   │   └── reports.ts        # 15 medical store reports generator
│   ├── main.ts               # App shell, navigation & DOM controllers
│   ├── print.ts              # Direct A4 invoice HTML + UPI QR generator
│   ├── scanner.ts            # ZXing camera barcode scanner with auto-zoom & torch
│   ├── styles.css            # Safe-area responsive light/dark theme CSS
│   └── types.ts              # Shared TypeScript interfaces
├── tests/app.test.ts         # Automated node --test suite via tsx
├── acceptance.md             # Critical acceptance test criteria
├── capacitor.config.ts
├── netlify.toml
└── package.json
```

---

## Development, Testing & Build Commands

### Prerequisites
- **Node.js 20+**
- **JDK 21** & **Android SDK** (for APK builds)

### Install & Run Locally
```bash
npm install
npm run dev
```

### Typecheck & Automated Unit Tests
```bash
npx tsc --noEmit
npx tsx --test tests/*.test.ts
```

### Build Netlify Demo Web Bundle (`dist/`)
```bash
npm run build:demo
```

### Build Release-Signed Android APK
Remove any older `.apk` from `public/downloads/` before bundling so the APK does not bundle an old copy inside assets:
```powershell
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"

Remove-Item -Force -ErrorAction SilentlyContinue "public\downloads\*.apk"
npm run build
npx cap sync android

Push-Location android
.\gradlew.bat :app:assembleRelease --no-daemon
Pop-Location

Copy-Item -Force "android\app\build\outputs\apk\release\app-release.apk" "release\MedCare-Billing.apk"
Copy-Item -Force "android\app\build\outputs\apk\release\app-release.apk" "public\downloads\MedCare-Billing.apk"
npm run build:demo
```

---

## Security & Keys Policy
- All private signing files (`private-keys/`, `*.jks`, `*.keystore`, and `android/keystore.properties`) are strictly listed in [`.gitignore`](.gitignore) and must **never** be committed to Git.
- Only the Ed25519 public verification key is shipped inside client application code ([`src/core/license.ts`](src/core/license.ts)).

