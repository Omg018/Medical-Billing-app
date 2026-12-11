import type { AppState, StaffUser, UserRole } from '../types';

export interface AuthSession {
  role: UserRole;
  username: string;
  displayName: string;
  userId: number | null;
}

export interface RoleCapabilities {
  isAdmin: boolean;
  canManagePurchases: boolean;
  canManageExpenses: boolean;
  canViewReports: boolean;
  canExportGstr: boolean;
  canEditStock: boolean;
  canDeleteKhata: boolean;
  canEditSettings: boolean;
  canManageUsers: boolean;
  canViewCostPrices: boolean;
}

export function getRoleCapabilities(role: UserRole): RoleCapabilities {
  const isAdmin = role === 'ADMIN';
  return {
    isAdmin,
    canManagePurchases: isAdmin,
    canManageExpenses: isAdmin,
    canViewReports: isAdmin,
    canExportGstr: isAdmin,
    canEditStock: isAdmin,
    canDeleteKhata: isAdmin,
    canEditSettings: isAdmin,
    canManageUsers: isAdmin,
    canViewCostPrices: isAdmin,
  };
}

export function authenticateUser(
  state: AppState,
  username: string,
  password: string
): { ok: true; session: AuthSession } | { ok: false; message: string } {
  const cleanUser = username.trim().toLowerCase();
  if (cleanUser === state.auth.username.trim().toLowerCase() && password === state.auth.password) {
    return {
      ok: true,
      session: {
        role: 'ADMIN',
        username: state.auth.username,
        displayName: 'Owner (Admin)',
        userId: null,
      },
    };
  }

  const staff = (state.staffUsers || []).find(
    (u) => u.username.trim().toLowerCase() === cleanUser && u.password === password
  );
  if (staff) {
    return {
      ok: true,
      session: {
        role: 'STAFF',
        username: staff.username,
        displayName: staff.displayName || staff.username,
        userId: staff.id,
      },
    };
  }

  return { ok: false, message: 'Invalid username or password' };
}

export function verifyLogin(state: AppState, username: string, password: string): boolean {
  return authenticateUser(state, username, password).ok;
}

export function changeCredentials(
  state: AppState,
  oldPassword: string,
  newUsername: string,
  newPassword: string
): { ok: boolean; message: string } {
  if (oldPassword !== state.auth.password) {
    return { ok: false, message: 'Old password is incorrect' };
  }
  const cleanUser = newUsername.trim();
  if (cleanUser.length < 2) {
    return { ok: false, message: 'Username must be at least 2 characters' };
  }
  if (newPassword.length < 4) {
    return { ok: false, message: 'New password must be at least 4 characters' };
  }
  const collidesWithStaff = (state.staffUsers || []).some(
    (u) => u.username.trim().toLowerCase() === cleanUser.toLowerCase()
  );
  if (collidesWithStaff) {
    return { ok: false, message: 'Username already used by a staff account' };
  }
  state.auth.username = cleanUser;
  state.auth.password = newPassword;
  return { ok: true, message: 'Credentials updated successfully' };
}

export function addStaffUser(
  state: AppState,
  input: { username: string; password: string; displayName?: string }
): { ok: boolean; message: string; user?: StaffUser } {
  const cleanUser = (input.username || '').trim();
  const displayName = (input.displayName || '').trim() || cleanUser;
  const pass = input.password || '';

  if (cleanUser.length < 2) {
    return { ok: false, message: 'Staff username must be at least 2 characters' };
  }
  if (/\s/.test(cleanUser)) {
    return { ok: false, message: 'Username cannot contain spaces' };
  }
  if (pass.length < 4) {
    return { ok: false, message: 'Staff password must be at least 4 characters' };
  }
  const lower = cleanUser.toLowerCase();
  if (lower === state.auth.username.trim().toLowerCase()) {
    return { ok: false, message: 'Username matches Admin username' };
  }
  const existing = (state.staffUsers || []).some((u) => u.username.trim().toLowerCase() === lower);
  if (existing) {
    return { ok: false, message: `User "${cleanUser}" already exists` };
  }

  if (!Array.isArray(state.staffUsers)) {
    state.staffUsers = [];
  }
  const nextStaffId =
    state.staffUsers.reduce((m, u) => Math.max(m, Number(u.id) || 0), 0) + 1;
  const user: StaffUser = {
    id: nextStaffId,
    username: cleanUser,
    password: pass,
    displayName,
    role: 'STAFF',
    createdAt: new Date().toLocaleDateString('en-IN'),
  };
  state.staffUsers.push(user);
  return { ok: true, message: `Added limited user "${cleanUser}"`, user };
}

export function deleteStaffUser(state: AppState, userId: number): { ok: boolean; message: string } {
  if (!Array.isArray(state.staffUsers)) {
    return { ok: false, message: 'User not found' };
  }
  const idx = state.staffUsers.findIndex((u) => u.id === userId);
  if (idx === -1) {
    return { ok: false, message: 'User not found' };
  }
  const [removed] = state.staffUsers.splice(idx, 1);
  return { ok: true, message: `Deleted user "${removed.username}"` };
}

export function updateStaffUser(
  state: AppState,
  userId: number,
  input: { displayName?: string; username: string; password?: string }
): { ok: boolean; message: string; user?: StaffUser } {
  if (!Array.isArray(state.staffUsers)) {
    return { ok: false, message: 'User not found' };
  }
  const user = state.staffUsers.find((u) => u.id === userId);
  if (!user) return { ok: false, message: 'User not found' };

  const cleanUser = (input.username || '').trim();
  if (cleanUser.length < 2 || /\s/.test(cleanUser)) {
    return { ok: false, message: 'Valid username (2+ chars, no spaces) required' };
  }
  const lower = cleanUser.toLowerCase();
  if (lower === state.auth.username.trim().toLowerCase()) {
    return { ok: false, message: 'Username matches Admin username' };
  }
  if (state.staffUsers.some((u) => u.id !== userId && u.username.trim().toLowerCase() === lower)) {
    return { ok: false, message: `Username "${cleanUser}" already exists` };
  }
  if (input.password && input.password.length > 0 && input.password.length < 4) {
    return { ok: false, message: 'Password must be at least 4 characters' };
  }

  user.username = cleanUser;
  user.displayName = (input.displayName || '').trim() || cleanUser;
  if (input.password && input.password.length >= 4) {
    user.password = input.password;
  }
  return { ok: true, message: `Updated user "${user.username}"`, user };
}
