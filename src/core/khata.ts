import type { AppState, CustomerParty, PayMode } from '../types';
import { round2 } from './billing';

export function saveCustomerParty(
  state: AppState,
  data: Omit<CustomerParty, 'id' | 'txns' | 'commissionEarned'>,
  editId?: number,
  now: Date = new Date()
): CustomerParty {
  if (editId != null) {
    const existing = state.customers.find((c) => c.id === editId);
    if (!existing) throw new Error('Party not found');
    existing.name = data.name.trim();
    existing.phone = data.phone.trim();
    existing.type = data.type;
    existing.gstin = data.gstin.trim().toUpperCase();
    existing.address = data.address.trim();
    existing.defaultReferralPct = Math.max(0, Math.min(100, Number(data.defaultReferralPct || 0)));
    existing.balance = Math.max(0, Number(data.balance || 0));
    return existing;
  }

  const openingBal = round2(Math.max(0, Number(data.balance || 0)));
  const party: CustomerParty = {
    id: state.nextId++,
    name: data.name.trim(),
    phone: data.phone.trim(),
    type: data.type,
    gstin: data.gstin.trim().toUpperCase(),
    address: data.address.trim(),
    balance: openingBal,
    commissionEarned: 0,
    defaultReferralPct: Math.max(0, Math.min(100, Number(data.defaultReferralPct || 0))),
    txns:
      openingBal > 0
        ? [
            {
              dateDisplay: now.toLocaleDateString('en-IN'),
              type: 'OPENING',
              amount: openingBal,
              mode: 'KHATA',
              note: 'Opening Balance',
            },
          ]
        : [],
  };
  state.customers.unshift(party);
  return party;
}

export function recordKhataPayment(
  state: AppState,
  partyId: number,
  amount: number,
  mode: Exclude<PayMode, 'CREDIT'>,
  note: string,
  now: Date = new Date()
): CustomerParty {
  const party = state.customers.find((c) => c.id === partyId);
  if (!party) throw new Error('Party not found');
  const pay = round2(Math.max(0, Number(amount || 0)));
  if (pay <= 0) throw new Error('Payment amount must be greater than zero');

  party.balance = round2(Math.max(0, party.balance - pay));
  party.txns.unshift({
    dateDisplay: now.toLocaleDateString('en-IN'),
    type: 'PAYMENT',
    amount: pay,
    mode,
    note: note.trim() || 'Payment Received',
  });
  return party;
}

export function deleteCustomerParty(state: AppState, partyId: number): void {
  state.customers = state.customers.filter((c) => c.id !== partyId);
}

