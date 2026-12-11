import { BrowserMultiFormatReader } from '@zxing/browser';
import { requestCameraPermission } from './bridges/native';

export interface ScannerSession {
  stop(): void;
  setZoom(factor: number): void;
  setAutoZoom(enabled: boolean): void;
  toggleTorch(): Promise<boolean>;
  getCapabilitiesInfo(): { minZoom: number; maxZoom: number; hasTorch: boolean; hasHwZoom: boolean };
}

interface ExtendedCapabilities extends MediaTrackCapabilities {
  zoom?: { min: number; max: number; step?: number };
  torch?: boolean;
  focusMode?: string[];
}

export interface ScannerOptions {
  onDetected: (code: string) => void;
  onError: (msg: string) => void;
  onZoomChange?: (zoom: number, isAuto: boolean, torchOn: boolean) => void;
}

export async function startBarcodeScanner(
  videoEl: HTMLVideoElement,
  options: ScannerOptions
): Promise<ScannerSession> {
  const granted = await requestCameraPermission();
  if (!granted) {
    options.onError('Camera permission denied. Enter barcode manually below.');
    return {
      stop: () => {},
      setZoom: () => {},
      setAutoZoom: () => {},
      toggleTorch: async () => false,
      getCapabilitiesInfo: () => ({ minZoom: 1, maxZoom: 4, hasTorch: false, hasHwZoom: false }),
    };
  }

  let stopped = false;
  let controls: { stop: () => void } | null = null;
  let stream: MediaStream | null = null;
  let track: MediaStreamTrack | null = null;
  let autoZoomEnabled = true;
  let currentZoom = 1.4;
  let torchOn = false;
  let minZoom = 1;
  let maxZoom = 4;
  let hasHwZoom = false;
  let hasTorch = false;
  let autoZoomTimer: number | null = null;
  let roiTimer: number | null = null;

  const reader = new BrowserMultiFormatReader();
  const roiCanvas = document.createElement('canvas');
  roiCanvas.width = 640;
  roiCanvas.height = 480;
  const roiCtx = roiCanvas.getContext('2d');

  const notifyZoom = () => {
    options.onZoomChange?.(Number(currentZoom.toFixed(1)), autoZoomEnabled, torchOn);
  };

  const applyZoomFactor = async (factor: number) => {
    currentZoom = Math.min(maxZoom, Math.max(minZoom, factor));
    if (track && hasHwZoom) {
      try {
        await track.applyConstraints({
          advanced: [{ zoom: currentZoom } as unknown as MediaTrackConstraintSet],
        });
        videoEl.style.transform = '';
      } catch {
        videoEl.style.transform = `scale(${Math.min(2.5, currentZoom)})`;
      }
    } else {
      // Visual preview zoom on devices without hardware zoom capability
      videoEl.style.transform = currentZoom > 1.05 ? `scale(${Math.min(2.5, currentZoom)})` : '';
    }
    notifyZoom();
  };

  const stopAll = () => {
    stopped = true;
    if (autoZoomTimer != null) clearInterval(autoZoomTimer);
    if (roiTimer != null) clearInterval(roiTimer);
    autoZoomTimer = null;
    roiTimer = null;
    videoEl.style.transform = '';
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

  const handleFound = (raw: string) => {
    if (stopped) return;
    const text = raw.trim();
    if (!text) return;
    stopAll();
    options.onDetected(text);
  };

  try {
    controls = await reader.decodeFromConstraints(
      {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      },
      videoEl,
      (result) => {
        if (result) handleFound(result.getText());
      }
    );

    stream = videoEl.srcObject as MediaStream | null;
    track = stream?.getVideoTracks?.()[0] || null;

    if (track && typeof track.getCapabilities === 'function') {
      const caps = track.getCapabilities() as ExtendedCapabilities;
      if (caps.zoom && caps.zoom.max > caps.zoom.min) {
        hasHwZoom = true;
        minZoom = caps.zoom.min;
        maxZoom = Math.min(4.5, caps.zoom.max);
      }
      hasTorch = Boolean(caps.torch);
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        try {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
          });
        } catch {
          // ignore
        }
      }
    }

    // Start slightly zoomed for short medicine barcodes, then cycle auto-zoom levels until captured
    const zoomSteps = [1.4, 2.0, 2.6, 3.2, 1.0].map((z) => Math.min(maxZoom, Math.max(minZoom, z)));
    let stepIdx = 0;
    await applyZoomFactor(zoomSteps[0]);

    autoZoomTimer = window.setInterval(() => {
      if (stopped || !autoZoomEnabled) return;
      stepIdx = (stepIdx + 1) % zoomSteps.length;
      void applyZoomFactor(zoomSteps[stepIdx]);
    }, 1250);

    // Secondary center-ROI zoomed canvas decoder for short/small barcodes
    roiTimer = window.setInterval(() => {
      if (stopped || !roiCtx || videoEl.readyState < 2 || !videoEl.videoWidth) return;
      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      const cropScale = currentZoom >= 2.0 ? 0.45 : 0.62;
      const sw = Math.round(vw * cropScale);
      const sh = Math.round(vh * cropScale);
      const sx = Math.round((vw - sw) / 2);
      const sy = Math.round((vh - sh) / 2);
      try {
        roiCtx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, roiCanvas.width, roiCanvas.height);
        const res = reader.decodeFromCanvas(roiCanvas);
        if (res) handleFound(res.getText());
      } catch {
        // NotFoundException on empty frame is expected
      }
    }, 280);
  } catch (err) {
    options.onError(
      err instanceof Error
        ? `Camera unavailable (${err.message}). Type or paste barcode below.`
        : 'Camera unavailable. Type or paste barcode below.'
    );
  }

  return {
    stop: stopAll,
    setZoom: (factor: number) => {
      autoZoomEnabled = false;
      void applyZoomFactor(factor);
    },
    setAutoZoom: (enabled: boolean) => {
      autoZoomEnabled = enabled;
      notifyZoom();
    },
    toggleTorch: async () => {
      if (!track || !hasTorch) return false;
      torchOn = !torchOn;
      try {
        await track.applyConstraints({
          advanced: [{ torch: torchOn } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        torchOn = false;
      }
      notifyZoom();
      return torchOn;
    },
    getCapabilitiesInfo: () => ({ minZoom, maxZoom, hasTorch, hasHwZoom }),
  };
}
