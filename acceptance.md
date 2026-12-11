# MedCare Medical & Cosmetics Billing — Acceptance Criteria

Critical test cases and pass criteria for the offline-first Android APK and Netlify Web Demo.

## 1. POS Billing, Dual-UOM & Exact GST Math
- **TC-01 (Inclusive & Exclusive GST):** Line items calculate exact taxable value, `CGST + SGST` (intra-state) or `IGST` (inter-state), composition mode (`0` GST), item discount %, bill discount %, and rounded grand total.
  - *Pass:* Inclusive `500` @ `18%` yields taxable `423.73`, GST `76.27`, total `500`; Exclusive `500` @ `18%` yields taxable `500`, GST `90`, total `590`.
- **TC-02 (Dual-UOM Stock Deduction):** Selling in Sale Unit (`unitMultiplier = 1`) vs Purchase Unit (`unitMultiplier = conversionFactor`, e.g., Box of 10 Strips) deducts `qty * conversionFactor` base units from `currentStock` on `TAX_INVOICE`.
  - *Pass:* Stock `50` Strips minus `2` Boxes (`conversionFactor = 10`) leaves `30` Strips.
- **TC-03 (Document Types):**
  - `ESTIMATE`: Does NOT alter product stock, sales KPIs, or Khata balance; can be converted into a `TAX_INVOICE`.
  - `CREDIT_NOTE` (Return): Restocks `qty * unitMultiplier` back into inventory and adjusts customer Khata balance if on credit.
  - *Pass:* Stock and Khata remain unchanged on `ESTIMATE` and accurately reverse on `CREDIT_NOTE`.

## 2. Stock, Purchases & Khata Ledger
- **TC-04 (Stock Add / Edit / Expiry / Low Stock):** Adding, editing, and deleting products persists accurately; expiry indicator dynamically flags expired and near-expiry (`<= 90 days`) batches.
  - *Pass:* Expired/near-expiry/low-stock filters match expected items.
- **TC-05 (Purchase Stock-In, Edit & Pay Due):**
  - Creating a purchase increments product stock by `qty * unitMultiplier`, updates batch/expiry/purchasePrice, and sets `balanceDue = totalAmount - paidAmount`.
  - Editing a purchase cleanly reverts the prior purchase's stock delta before applying updated values.
  - Paying supplier due updates `paidAmount`, `balanceDue`, and status (`PAID` / `DUE`).
  - Deleting a purchase safely deducts `qty * unitMultiplier` from stock.
  - *Pass:* No stock drift across add -> edit -> pay -> delete lifecycle.
- **TC-06 (Khata & Doctor Commission):** Credit bills increase party Khata balance; receiving Khata payment reduces balance and appends a ledger entry; selecting a Doctor/Clinic calculates configured referral commission %.
  - *Pass:* Balances and commission totals match exact ledger entries.

## 3. Direct A4 Print, Backup, Auth & Licensing
- **TC-07 (Direct A4 Print — No Preview Modal):** Clicking Print triggers direct A4 print (`AndroidPrintBridge.printPage()` on APK or `window.print()` on web) with zero thermal/A5 options and no preview dialog.
  - *Pass:* Printable A4 DOM includes shop details, logo, stamp, itemized HSN/Batch/Exp/GST table, amount in words, and dynamic UPI QR code.
- **TC-08 (Backup Export & Import):** Exporting `.json` and importing it back restores 100% of products, bills, purchases, Khata parties, and settings.
  - *Pass:* Deep equality of restored store data.
- **TC-09 (Login & Password Change):** Default `admin` / `1234` login gates app access; changing username/password requires exact old password validation; Logout locks session cleanly.
  - *Pass:* Wrong old password is rejected; new password persists across reload.
- **TC-10 (Offline Ed25519 License Gate & Anti-Clock-Rollback):**
  - Keys signed by `private-keys/ed25519-keypair.json` (`VCK1.<payload>.<sig>`) verify with the embedded Ed25519 public key for `DAYS`, `ANNUAL` (365 days), and `LIFETIME` plans matching the device's `MC-XXXX-XXXX-XXXX` ID (or universal `"*"` if specified).
  - Tampered payloads, wrong-device keys, expired keys, and clock rollback (`now + tolerance < maxSeenTimestamp`) are rejected.
  - *Pass:* All valid/invalid license scenarios pass unit tests.

## 4. Safe Area, Search, Barcode Scan, Catalog, Expenses, 15 Reports & GSTR-1/2/3B
- **TC-11 (Edge-to-Edge & Rotation):** App header stays below status bar and bottom nav/modals stay above system navigation bar on Android 15 (Motorola G85), Redmi Note 10S, and landscape rotation.
- **TC-12 (Catalog, Barcode Scan & Live Billing Search):** Searching in Billing filters stock by name/salt/batch/rack/barcode showing live stock count; Stock search queries built-in catalog + online APIs; Camera scanner adds/looks up medicines in Stock & Billing.
- **TC-13 (Fast Purchase Import, Daily Expenses, 15 Reports & GSTR-1/2/3B):** CSV/Text import parses lines into purchase items; Daily Expenses track cash outflow; all 15 medical reports generate tables/CSV/A4; GSTR-1, GSTR-2, and GSTR-3B export valid JSON & CSV.
  - *Pass:* Automated unit tests and Capacitor APK build succeed with 0 errors.

