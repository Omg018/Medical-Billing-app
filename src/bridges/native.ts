import { Capacitor } from '@capacitor/core';
import { SafeArea, SystemBarsStyle } from '@capacitor-community/safe-area';

interface AndroidDeviceBridgeApi {
  getDeviceId(): string;
}

interface AndroidPrintBridgeApi {
  printPage(htmlContent: string, jobTitle: string): void;
}

interface AndroidVoiceBridgeApi {
  startVoiceSearch(callbackFnName: string): void;
}

interface AndroidShareBridgeApi {
  saveToDownloads?(content: string, fileName: string, mimeType: string): boolean;
  shareBackup(jsonContent: string, fileName: string, messageText: string, targetPkg: string): void;
  copyText(text: string): void;
}

interface AndroidCameraBridgeApi {
  ensureCameraPermission(): boolean;
}

interface AndroidImportBridgeApi {
  consumePendingImportJson(): string;
  pickBackupJsonFile?(): void;
}

interface AndroidNotificationBridgeApi {
  hasNotificationPermission(): boolean;
  ensureNotificationPermission(): boolean;
  syncImportantAlerts(
    pushTitle: string,
    pushBody: string,
    fingerprint: string,
    backupDue: boolean,
    lastBackupDate: string,
    dailyReminderEnabled: boolean,
    forceNotifyNow: boolean
  ): void;
}

declare global {
  interface Window {
    AndroidDeviceBridge?: AndroidDeviceBridgeApi;
    AndroidPrintBridge?: AndroidPrintBridgeApi;
    AndroidVoiceBridge?: AndroidVoiceBridgeApi;
    AndroidShareBridge?: AndroidShareBridgeApi;
    AndroidCameraBridge?: AndroidCameraBridgeApi;
    AndroidImportBridge?: AndroidImportBridgeApi;
    AndroidNotificationBridge?: AndroidNotificationBridgeApi;
    __onAndroidVoiceResult?: (transcript: string) => void;
    __onAndroidCameraPermission?: (granted: boolean) => void;
    __onAndroidNotifPermission?: (granted: boolean) => void;
    __onAndroidExternalJson?: () => void;
    handleAndroidBack?: () => boolean;
  }
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function initSafeAreaAndBars(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await SafeArea.setSystemBarsStyle({ style: SystemBarsStyle.Dark });
  } catch {
    // ignore if unavailable
  }
}

export function isDemoMode(): boolean {
  return String(import.meta.env.VITE_DEMO_MODE) === 'true' && !isNativeAndroid();
}

export function isActivationRequired(): boolean {
  return isNativeAndroid();
}

export function getDeviceId(): string {
  if (window.AndroidDeviceBridge?.getDeviceId) {
    try {
      const id = window.AndroidDeviceBridge.getDeviceId();
      if (id) return id;
    } catch {
      // fall through
    }
  }
  const key = 'medcare_web_device_id';
  let existing = localStorage.getItem(key);
  if (!existing) {
    const rand = () => Math.floor(1000 + Math.random() * 9000).toString(16).toUpperCase().padStart(4, '0');
    existing = `MC-${rand()}-${rand()}-${rand()}`;
    localStorage.setItem(key, existing);
  }
  return existing;
}

export function requestCameraPermission(): Promise<boolean> {
  if (!window.AndroidCameraBridge?.ensureCameraPermission) {
    return Promise.resolve(true);
  }
  const already = window.AndroidCameraBridge.ensureCameraPermission();
  if (already) return Promise.resolve(true);
  return new Promise((resolve) => {
    window.__onAndroidCameraPermission = (granted: boolean) => resolve(granted);
    setTimeout(() => resolve(true), 12000);
  });
}

export function consumeExternalImportJson(): string {
  if (!window.AndroidImportBridge?.consumePendingImportJson) return '';
  try {
    return window.AndroidImportBridge.consumePendingImportJson() || '';
  } catch {
    return '';
  }
}

export function pickNativeBackupJson(): boolean {
  if (!window.AndroidImportBridge?.pickBackupJsonFile) return false;
  try {
    window.AndroidImportBridge.pickBackupJsonFile();
    return true;
  } catch {
    return false;
  }
}

export function saveBackupToDownloads(
  content: string,
  fileName: string,
  mimeType = 'application/json'
): boolean {
  if (!window.AndroidShareBridge?.saveToDownloads) return false;
  try {
    return Boolean(window.AndroidShareBridge.saveToDownloads(content, fileName, mimeType));
  } catch {
    return false;
  }
}

export function hasNativeNotificationPermission(): boolean {
  if (window.AndroidNotificationBridge?.hasNotificationPermission) {
    return window.AndroidNotificationBridge.hasNotificationPermission();
  }
  if (typeof Notification !== 'undefined') {
    return Notification.permission === 'granted';
  }
  return false;
}

export function requestNativeNotificationPermission(): Promise<boolean> {
  if (window.AndroidNotificationBridge?.ensureNotificationPermission) {
    const already = window.AndroidNotificationBridge.ensureNotificationPermission();
    if (already) return Promise.resolve(true);
    return new Promise((resolve) => {
      window.__onAndroidNotifPermission = (granted: boolean) => resolve(granted);
      setTimeout(() => resolve(hasNativeNotificationPermission()), 12000);
    });
  }
  if (typeof Notification !== 'undefined' && Notification.requestPermission) {
    return Notification.requestPermission().then((res) => res === 'granted');
  }
  return Promise.resolve(false);
}

export function syncNativeImportantAlerts(
  pushTitle: string,
  pushBody: string,
  fingerprint: string,
  backupDue: boolean,
  lastBackupDate: string,
  dailyReminderEnabled: boolean,
  forceNotifyNow = false
): void {
  if (window.AndroidNotificationBridge?.syncImportantAlerts) {
    try {
      window.AndroidNotificationBridge.syncImportantAlerts(
        pushTitle,
        pushBody,
        fingerprint,
        backupDue,
        lastBackupDate,
        dailyReminderEnabled,
        forceNotifyNow
      );
    } catch {
      // ignore
    }
    return;
  }
  if (forceNotifyNow && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(pushTitle, { body: pushBody });
  }
}

export function directPrintA4(printableHtml: string, jobTitle: string): void {
  if (window.AndroidPrintBridge?.printPage) {
    window.AndroidPrintBridge.printPage(printableHtml, jobTitle);
    return;
  }
  const root = document.getElementById('a4PrintRoot');
  if (root) {
    root.innerHTML = printableHtml;
  }
  setTimeout(() => window.print(), 60);
}

export function startVoiceSearch(onText: (text: string) => void, onError: (msg: string) => void): void {
  if (window.AndroidVoiceBridge?.startVoiceSearch) {
    window.__onAndroidVoiceResult = (transcript: string) => {
      if (transcript && transcript.trim()) onText(transcript.trim());
    };
    window.AndroidVoiceBridge.startVoiceSearch('__onAndroidVoiceResult');
    return;
  }

  const SR =
    (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec })
      .SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;

  if (!SR) {
    onError('Voice search works on Android APK or Chrome/Edge HTTPS');
    return;
  }
  try {
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript;
      if (txt) onText(txt.trim());
    };
    rec.onerror = () => onError('Voice recognition cancelled or unavailable');
    rec.start();
  } catch {
    onError('Voice recognition unavailable');
  }
}

interface SpeechRec {
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  start(): void;
}

export function shareOrDownloadFile(
  content: string,
  fileName: string,
  mimeType: string,
  messageText: string,
  targetPkg: '' | 'com.whatsapp' | 'com.google.android.apps.docs' = ''
): boolean {
  if (window.AndroidShareBridge?.shareBackup) {
    window.AndroidShareBridge.shareBackup(content, fileName, messageText, targetPkg);
    return true;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  if (targetPkg === 'com.whatsapp') {
    window.open('https://wa.me/?text=' + encodeURIComponent(messageText + ' (Attach downloaded ' + fileName + ')'), '_blank');
  }
  return false;
}

export function shareOrDownloadJson(
  jsonContent: string,
  fileName: string,
  messageText: string,
  targetPkg: '' | 'com.whatsapp' | 'com.google.android.apps.docs' = ''
): boolean {
  return shareOrDownloadFile(jsonContent, fileName, 'application/json', messageText, targetPkg);
}

export function copyTextNative(text: string): void {
  if (window.AndroidShareBridge?.copyText) {
    window.AndroidShareBridge.copyText(text);
    return;
  }
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
}
