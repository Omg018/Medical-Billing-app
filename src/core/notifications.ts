import type { AppState, LicenseStatus } from '../types';
import { getExpiryStatus } from './inventory';

export type NotificationSeverity = 'critical' | 'warn' | 'info';

export type NotificationAction =
  | 'license'
  | 'backup'
  | 'stock_expiring'
  | 'stock_low'
  | 'purchases_due'
  | 'khata_due';

export interface ImportantNotification {
  id: string;
  severity: NotificationSeverity;
  icon: string;
  title: string;
  detail: string;
  actionLabel: string;
  action: NotificationAction;
}

export interface NotificationSummary {
  items: ImportantNotification[];
  totalCount: number;
  urgentCount: number;
  backupDue: boolean;
  pushTitle: string;
  pushBody: string;
  fingerprint: string;
}

function money(n: number): string {
  return '₹' + Number(n || 0).toFixed(0);
}

/**
 * Builds prioritized important alerts for the shopkeeper:
 * license expiry, daily backup reminder, expired/near-expiry stock,
 * low/out-of-stock items, supplier dues, and customer Khata dues.
 */
export function buildImportantNotifications(
  state: AppState,
  licenseStatus: LicenseStatus,
  now: Date = new Date()
): NotificationSummary {
  const todayIso = now.toISOString().slice(0, 10);
  const items: ImportantNotification[] = [];

  if (
    licenseStatus.required &&
    licenseStatus.active &&
    typeof licenseStatus.daysLeft === 'number' &&
    licenseStatus.daysLeft <= 5
  ) {
    items.push({
      id: 'license_expiry',
      severity: licenseStatus.daysLeft <= 1 ? 'critical' : 'warn',
      icon: '🔑',
      title:
        licenseStatus.daysLeft <= 0
          ? 'App License Expires Today'
          : `License Expires in ${licenseStatus.daysLeft} Day(s)`,
      detail: 'Request a renewal key via WhatsApp before billing gets locked.',
      actionLabel: 'Renew Key',
      action: 'license',
    });
  }

  const hasShopData = state.bills.length > 0 || state.products.length > 0 || state.purchases.length > 0;
  const neverBackedUp = !state.settings.lastBackupDate && hasShopData;
  const dailyDue = Boolean(state.settings.dailyDriveBackup && state.settings.lastBackupDate !== todayIso);
  const backupDue = neverBackedUp || dailyDue;

  if (backupDue) {
    items.push({
      id: 'backup_due',
      severity: neverBackedUp ? 'critical' : 'warn',
      icon: '☁️',
      title: neverBackedUp ? 'First Backup Pending — Save Data Safely' : 'Daily Backup Due Today',
      detail: state.settings.lastBackupDate
        ? `Last backup: ${state.settings.lastBackupDate}. Save .json to Downloads or Drive.`
        : 'Save a .json backup now so bills, stock & Khata are protected.',
      actionLabel: 'Backup Now',
      action: 'backup',
    });
  }

  const expired = state.products.filter(
    (p) => p.currentStock > 0 && getExpiryStatus(p.expiryDate, now) === 'EXPIRED'
  );
  if (expired.length > 0) {
    const names = expired
      .slice(0, 2)
      .map((p) => p.name)
      .join(', ');
    items.push({
      id: 'expired_stock',
      severity: 'critical',
      icon: '🚨',
      title: `${expired.length} Expired Batch(es) in Stock`,
      detail: `${names}${expired.length > 2 ? ` +${expired.length - 2} more` : ''} — stop billing & quarantine.`,
      actionLabel: 'Check Expiry',
      action: 'stock_expiring',
    });
  }

  const nearExpiry = state.products.filter(
    (p) => p.currentStock > 0 && getExpiryStatus(p.expiryDate, now) === 'NEAR_EXPIRY'
  );
  if (nearExpiry.length > 0) {
    const names = nearExpiry
      .slice(0, 2)
      .map((p) => `${p.name} (${p.expiryDate})`)
      .join(', ');
    items.push({
      id: 'expiring_stock',
      severity: 'warn',
      icon: '⏰',
      title: `${nearExpiry.length} Item(s) Expiring Within 90 Days`,
      detail: `${names}${nearExpiry.length > 2 ? ` +${nearExpiry.length - 2} more` : ''}.`,
      actionLabel: 'View Stock',
      action: 'stock_expiring',
    });
  }

  const lowStock = state.products.filter((p) => p.currentStock <= p.minStockAlert);
  if (lowStock.length > 0) {
    const outCount = lowStock.filter((p) => p.currentStock <= 0).length;
    const names = lowStock
      .slice(0, 2)
      .map((p) => `${p.name} (${p.currentStock})`)
      .join(', ');
    items.push({
      id: 'low_stock',
      severity: outCount > 0 ? 'critical' : 'warn',
      icon: '📦',
      title: `${lowStock.length} Low Stock Item(s)${outCount > 0 ? ` (${outCount} Out)` : ''}`,
      detail: `${names}${lowStock.length > 2 ? ` +${lowStock.length - 2} more` : ''} — reorder needed.`,
      actionLabel: 'Restock',
      action: 'stock_low',
    });
  }

  const duePurchases = state.purchases.filter((p) => p.balanceDue > 0);
  if (duePurchases.length > 0) {
    const totalSupDue = duePurchases.reduce((s, p) => s + p.balanceDue, 0);
    items.push({
      id: 'supplier_due',
      severity: 'warn',
      icon: '🚚',
      title: `${duePurchases.length} Supplier Bill Due (${money(totalSupDue)})`,
      detail: duePurchases
        .slice(0, 2)
        .map((p) => `${p.supplierName} ${money(p.balanceDue)}`)
        .join(', '),
      actionLabel: 'Pay Due',
      action: 'purchases_due',
    });
  }

  if (state.settings.enableKhata) {
    const dueKhata = state.customers.filter((c) => c.balance > 0);
    if (dueKhata.length > 0) {
      const totalKhata = dueKhata.reduce((s, c) => s + c.balance, 0);
      items.push({
        id: 'khata_due',
        severity: 'info',
        icon: '📒',
        title: `${dueKhata.length} Customer Khata Due (${money(totalKhata)})`,
        detail: dueKhata
          .slice(0, 2)
          .map((c) => `${c.name} ${money(c.balance)}`)
          .join(', '),
        actionLabel: 'Open Khata',
        action: 'khata_due',
      });
    }
  }

  const sevRank: Record<NotificationSeverity, number> = { critical: 0, warn: 1, info: 2 };
  items.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  const urgentItems = items.filter((i) => i.severity !== 'info');
  const pushParts: string[] = [];
  if (backupDue) pushParts.push('Backup due today');
  if (expired.length > 0) pushParts.push(`${expired.length} expired`);
  if (nearExpiry.length > 0) pushParts.push(`${nearExpiry.length} expiring soon`);
  if (lowStock.length > 0) pushParts.push(`${lowStock.length} low stock`);
  if (duePurchases.length > 0) pushParts.push(`${duePurchases.length} supplier due`);
  if (licenseStatus.required && licenseStatus.active && typeof licenseStatus.daysLeft === 'number' && licenseStatus.daysLeft <= 5) {
    pushParts.push(`License ${licenseStatus.daysLeft}d left`);
  }

  const pushTitle =
    urgentItems.length > 0
      ? `MedCare Alert (${urgentItems.length})`
      : items.length > 0
        ? `MedCare Notice (${items.length})`
        : 'MedCare All Good';
  const pushBody =
    pushParts.length > 0
      ? pushParts.join(' • ')
      : items.length > 0
        ? items[0].title
        : 'No urgent alerts right now.';

  const fingerprint = `${todayIso}|${urgentItems.map((i) => `${i.id}:${i.title}`).join('|')}`;

  return {
    items,
    totalCount: items.length,
    urgentCount: urgentItems.length,
    backupDue,
    pushTitle,
    pushBody,
    fingerprint,
  };
}
