import { BrowserMultiFormatReader } from '@zxing/browser';
import { requestCameraPermission } from './bridges/native';

export interface ScannerSession {
  stop(): void;
}

export async function startBarcodeScanner(
  videoEl: HTMLVideoElement,
  onDetected: (code: string) => void,
  onError: (msg: string) => void
): Promise<ScannerSession> {
  const granted = await requestCameraPermission();
  if (!granted) {
    onError('Camera permission denied. Enter barcode manually below.');
    return { stop: () => {} };
  }

  let stopped = false;
  let controls: { stop: () => void } | null = null;
  let stream: MediaStream | null = null;

  const stopAll = () => {
    stopped = true;
    try {
      controls?.stop();
    } catch {
      // ignore
    }
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
  };

  try {
    const reader = new BrowserMultiFormatReader();
    controls = await reader.decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' } } },
      videoEl,
      (result) => {
        if (stopped) return;
        if (result) {
          const text = result.getText().trim();
          if (text) {
            stopAll();
            onDetected(text);
          }
        }
      }
    );
    stream = videoEl.srcObject as MediaStream | null;
  } catch (err) {
    onError(
      err instanceof Error
        ? `Camera unavailable (${err.message}). Type or paste barcode below.`
        : 'Camera unavailable. Type or paste barcode below.'
    );
  }

  return { stop: stopAll };
}

