import nacl from 'tweetnacl';
import type { LicensePayload, LicenseStatus, StoredLicenseRecord } from '../types';

// Public Ed25519 verifying key ONLY (private signing key lives strictly in private-keys/)
export const LICENSE_PUBLIC_KEY_B64URL = 'yErdhpR6joTQZaUAND6eJbmDLJ8RuVf6Z17ttgU3i1E';

export const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

export function b64UrlToUint8(b64Url: string): Uint8Array {
  const b64 = b64Url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64Url.length + 3) % 4);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function uint8ToB64Url(bytes: Uint8Array): string {
  let b64: string;
  if (typeof Buffer !== 'undefined') {
    b64 = Buffer.from(bytes).toString('base64');
  } else {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    b64 = btoa(bin);
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function utf8Encode(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

export interface KeyVerifyResult {
  valid: boolean;
  error?: string;
  payload?: LicensePayload;
}

export function verifyActivationKey(
  rawKey: string,
  currentDeviceId: string,
  nowMs: number = Date.now(),
  publicKeyB64Url: string = LICENSE_PUBLIC_KEY_B64URL
): KeyVerifyResult {
  const trimmed = (rawKey || '').trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'VCK1') {
    return { valid: false, error: 'Invalid key format. Expected VCK1.<payload>.<signature>' };
  }

  try {
    const payloadBytes = b64UrlToUint8(parts[1]);
    const sigBytes = b64UrlToUint8(parts[2]);
    const pubBytes = b64UrlToUint8(publicKeyB64Url);

    if (pubBytes.length !== 32 || sigBytes.length !== 64) {
      return { valid: false, error: 'Malformed key or signature length.' };
    }

    const ok = nacl.sign.detached.verify(payloadBytes, sigBytes, pubBytes);
    if (!ok) {
      return { valid: false, error: 'Invalid Ed25519 signature. Key forged or corrupted.' };
    }

    const payload = JSON.parse(utf8Decode(payloadBytes)) as LicensePayload;
    if (!payload || payload.v !== 1 || !payload.machineId || !payload.plan) {
      return { valid: false, error: 'Invalid license payload.' };
    }

    if (payload.machineId !== '*' && payload.machineId.toUpperCase() !== currentDeviceId.toUpperCase()) {
      return {
        valid: false,
        error: `This key is locked to Device ID ${payload.machineId}, not ${currentDeviceId}.`,
      };
    }

    if (payload.plan !== 'LIFETIME') {
      if (typeof payload.expiresAt !== 'number' || !Number.isFinite(payload.expiresAt)) {
        return { valid: false, error: 'License missing expiration date.' };
      }
      if (nowMs > payload.expiresAt) {
        return {
          valid: false,
          error: `License expired on ${new Date(payload.expiresAt).toLocaleDateString('en-IN')}.`,
        };
      }
    }

    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Unable to decode activation key.' };
  }
}

export function evaluateStoredLicense(
  record: StoredLicenseRecord | null,
  currentDeviceId: string,
  activationRequired: boolean,
  maxSeenTimestamp: number,
  nowMs: number = Date.now(),
  publicKeyB64Url: string = LICENSE_PUBLIC_KEY_B64URL
): { status: LicenseStatus; nextMaxSeen: number } {
  if (!activationRequired) {
    return {
      status: {
        required: false,
        active: true,
        deviceId: currentDeviceId,
        daysLeft: null,
      },
      nextMaxSeen: Math.max(maxSeenTimestamp, nowMs),
    };
  }

  if (nowMs + CLOCK_TOLERANCE_MS < maxSeenTimestamp) {
    return {
      status: {
        required: true,
        active: false,
        deviceId: currentDeviceId,
        reason: 'CLOCK_TAMPERED',
        clockTampered: true,
      },
      nextMaxSeen: maxSeenTimestamp,
    };
  }

  const nextMaxSeen = Math.max(maxSeenTimestamp, nowMs);

  if (!record || !record.key) {
    return {
      status: {
        required: true,
        active: false,
        deviceId: currentDeviceId,
        reason: 'NOT_ACTIVATED',
      },
      nextMaxSeen,
    };
  }

  const res = verifyActivationKey(record.key, currentDeviceId, nowMs, publicKeyB64Url);
  if (!res.valid || !res.payload) {
    const isExp = (res.error || '').toLowerCase().includes('expired');
    return {
      status: {
        required: true,
        active: false,
        deviceId: currentDeviceId,
        reason: isExp ? 'EXPIRED' : 'INVALID',
        payload: record.payload,
      },
      nextMaxSeen,
    };
  }

  const daysLeft =
    res.payload.plan === 'LIFETIME' || res.payload.expiresAt == null
      ? null
      : Math.max(0, Math.ceil((res.payload.expiresAt - nowMs) / 86_400_000));

  return {
    status: {
      required: true,
      active: true,
      deviceId: currentDeviceId,
      payload: res.payload,
      daysLeft,
    },
    nextMaxSeen,
  };
}

