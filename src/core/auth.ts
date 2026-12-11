import type { AppState } from '../types';

export function verifyLogin(state: AppState, username: string, password: string): boolean {
  return (
    username.trim().toLowerCase() === state.auth.username.toLowerCase() &&
    password === state.auth.password
  );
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
  state.auth.username = cleanUser;
  state.auth.password = newPassword;
  return { ok: true, message: 'Credentials updated successfully' };
}

