import type { AppState, Expense, ExpenseCategory, PayMode } from '../types';
import { round2 } from './billing';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Shop Rent',
  'Electricity & Wi-Fi',
  'Staff Salary',
  'Delivery / Freight',
  'Tea & Petty Cash',
  'Packaging & Bags',
  'Maintenance',
  'Other',
];

export interface ExpenseInput {
  dateIso?: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  payMode: Exclude<PayMode, 'CREDIT'>;
  notes: string;
}

export function addExpense(state: AppState, input: ExpenseInput, now: Date = new Date()): Expense {
  const amt = round2(Math.max(0, Number(input.amount || 0)));
  if (amt <= 0) throw new Error('Expense amount must be greater than zero');
  const dateIso = input.dateIso || now.toISOString().slice(0, 10);
  const dateDisplay = new Date(dateIso + 'T00:00:00').toLocaleDateString('en-IN');
  const exp: Expense = {
    id: state.nextId++,
    dateIso,
    dateDisplay,
    category: input.category,
    title: input.title.trim() || input.category,
    amount: amt,
    payMode: input.payMode,
    notes: input.notes.trim(),
  };
  state.expenses.unshift(exp);
  return exp;
}

export function editExpense(state: AppState, expenseId: number, input: ExpenseInput): Expense {
  const idx = state.expenses.findIndex((e) => e.id === expenseId);
  if (idx === -1) throw new Error('Expense not found');
  const amt = round2(Math.max(0, Number(input.amount || 0)));
  if (amt <= 0) throw new Error('Expense amount must be greater than zero');
  const old = state.expenses[idx];
  const dateIso = input.dateIso || old.dateIso;
  const dateDisplay = new Date(dateIso + 'T00:00:00').toLocaleDateString('en-IN');
  const updated: Expense = {
    id: old.id,
    dateIso,
    dateDisplay,
    category: input.category,
    title: input.title.trim() || input.category,
    amount: amt,
    payMode: input.payMode,
    notes: input.notes.trim(),
  };
  state.expenses[idx] = updated;
  return updated;
}

export function deleteExpense(state: AppState, expenseId: number): void {
  state.expenses = state.expenses.filter((e) => e.id !== expenseId);
}

