import type { HandSample, Landmark3 } from './landmarks';
import { createSyntheticHand, type SyntheticHand, type SyntheticMode } from './syntheticHand';
import { apiBaseUrl } from '../lib/config';

export type TrackerSource = 'camera' | 'synthetic';

export interface FrameMeta {
  source: TrackerSource;
  fps: number;
  inferMs: number;
}

export type FrameCallback = (sample: HandSample | null, meta: FrameMeta) => void;

export interface HandTrackerOptions {
  video?: HTMLVideoElement;
  preferSynthetic?: boolean;
  /** Preview canvas used for mouse-driven synthetic targeting. */
  previewCanvas?: HTMLCanvasElement;
}

export interface HandTracker {
  start(): Promise<void>;
  stop(): void;
  onFrame(cb: FrameCallback): void;
  setSyntheticMode(mode: SyntheticMode): void;
  getSource(): TrackerSource;
  /** Force synthetic (e.g. user toggled Synthetic mode). */
  useSynthetic(): void;
}

const ASSET_BASE = `${apiBaseUrl()}/mediapipe/0.10.35`;
const MODEL_URL = `${ASSET_BASE}/hand_landmarker.task`;
const WASM_URL = `${ASSET_BASE}/wasm`;

const MIN_HAND_DETECTION = 0.6;
const MIN_HAND_PRESENCE = 0.6;
const MIN_TRACKING = 0.5;

type HandLandmarkerLike = {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number,
  ) => {
    landmarks: Array<Array<{ x: number; y: number; z?: number }>>;
    handednesses?: Array<Array<{ categoryName?: string; score?: number }>>;
  };
  close?: () => void;
};

async function probeModel(): Promise<boolean> {
  try {
    const res = await fetch(MODEL_URL, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

async function createLandmarker(
  // MediaPipe package types are strict; keep the adapter loose at the boundary.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  FilesetResolver: { forVisionTasks: (path: string) => Promise<any> },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HandLandmarker: { createFromOptions: (fileset: any, opts: any) => Promise<any> },
  wasmPath: string,
  delegate: 'GPU' | 'CPU',
): Promise<HandLandmarkerLike> {
  const vision = await FilesetResolver.forVisionTasks(wasmPath);
  return (await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: MODEL_URL,
      delegate,
    },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: MIN_HAND_DETECTION,
    minHandPresenceConfidence: MIN_HAND_PRESENCE,
    minTrackingConfidence: MIN_TRACKING,
  })) as HandLandmarkerLike;
}

function figure8(tMs: number): { x: number; y: number } {
  const t = tMs / 1000;
  return {
    x: 0.5 + 0.28 * Math.sin(t * 0.7),
    y: 0.5 + 0.18 * Math.sin(t * 1.4),
  };
}

/**
 * MediaPipe HandLandmarker wrapper. Synthetic input is explicitly selected by dev tools.
 * Mirrors the preview video only; landmarks are un-mirrored (x' = 1 − x).
 */
export function createHandTracker(opts: HandTrackerOptions = {}): HandTracker {
  let running = false;
  let source: TrackerSource = opts.preferSynthetic ? 'synthetic' : 'camera';
  let landmarker: HandLandmarkerLike | null = null;
  let stream: MediaStream | null = null;
  let raf = 0;
  let cb: FrameCallback | null = null;
  let inferBusy = false;
  let lastFpsAt = performance.now();
  let frames = 0;
  let fps = 0;
  let syntheticMode: SyntheticMode = 'point';
  const synth: SyntheticHand = createSyntheticHand({ mode: 'point' });
  let mouseTarget: { x: number; y: number } | null = null;
  let videoEl = opts.video ?? null;
  let previewCanvas = opts.previewCanvas ?? null;
  let startedAt = 0;
  let onMouseMove: ((e: Event) => void) | null = null;
  /** Bumped in stop()/useSynthetic() so in-flight start() aborts cleanly. */
  let generation = 0;

  const emit = (sample: HandSample | null, inferMs: number) => {
    frames += 1;
    const now = performance.now();
    if (now - lastFpsAt >= 1000) {
      fps = frames;
      frames = 0;
      lastFpsAt = now;
    }
    cb?.(sample, { source, fps, inferMs });
  };

  const attachMouse = () => {
    const target = previewCanvas ?? videoEl;
    if (!target || onMouseMove) return;
    onMouseMove = (e: Event) => {
      const me = e as MouseEvent;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      mouseTarget = {
        x: (me.clientX - rect.left) / rect.width,
        y: (me.clientY - rect.top) / rect.height,
      };
    };
    target.addEventListener('mousemove', onMouseMove);
  };

  const detachMouse = () => {
    const target = previewCanvas ?? videoEl;
    if (target && onMouseMove) {
      target.removeEventListener('mousemove', onMouseMove);
    }
    onMouseMove = null;
  };

  const releaseCamera = () => {
    if (stream) {
      for (const t of stream.getTracks()) t.stop();
      stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    landmarker?.close?.();
    landmarker = null;
  };

  const tickSynthetic = () => {
    if (!running || source !== 'synthetic') return;
    const tMs = performance.now() - startedAt;
    if (mouseTarget) {
      synth.setTarget(mouseTarget.x, mouseTarget.y);
    } else {
      const p = figure8(tMs);
      synth.setTarget(p.x, p.y);
    }
    synth.setMode(syntheticMode);
    const sample =
      syntheticMode === 'none'
        ? null
        : synth.sample(tMs);
    emit(sample, 0);
    raf = requestAnimationFrame(tickSynthetic);
  };

  const tickCamera = () => {
    if (!running || source !== 'camera' || !videoEl || !landmarker) return;
    raf = requestAnimationFrame(tickCamera);

    if (inferBusy) return;
    if (videoEl.readyState < 2) {
      emit(null, 0);
      return;
    }

    inferBusy = true;
    const t0 = performance.now();
    try {
      const result = landmarker.detectForVideo(videoEl, performance.now());
      const inferMs = performance.now() - t0;
      const lmSet = result.landmarks?.[0];
      if (!lmSet || lmSet.length < 21) {
        emit(null, inferMs);
      } else {
        // Un-mirror landmarks: preview CSS mirrors video; pipeline wants camera space.
        const landmarks: Landmark3[] = lmSet.slice(0, 21).map((lm) => ({
          x: 1 - lm.x,
          y: lm.y,
          z: lm.z,
        }));
        const handed = result.handednesses?.[0]?.[0];
        const leftHand = (handed?.categoryName ?? '').toLowerCase() === 'left';
        const confidence = handed?.score ?? 0.9;
        emit(
          {
            landmarks,
            leftHand,
            confidence,
            tMs: performance.now() - startedAt,
          },
          inferMs,
        );
      }
    } catch {
      emit(null, performance.now() - t0);
    } finally {
      inferBusy = false;
    }
  };

  const startSynthetic = () => {
    source = 'synthetic';
    attachMouse();
    startedAt = performance.now();
    lastFpsAt = startedAt;
    frames = 0;
    tickSynthetic();
  };

  /** Tear down a late async start result when generation has moved on. */
  const abandonLateStart = (late?: {
    stream?: MediaStream | null;
    landmarker?: HandLandmarkerLike | null;
  }) => {
    if (late?.stream) {
      for (const t of late.stream.getTracks()) t.stop();
    }
    late?.landmarker?.close?.();
  };

  return {
    async start() {
      if (running) return;
      running = true;
      const gen = generation;
      startedAt = performance.now();

      if (opts.preferSynthetic) {
        startSynthetic();
        return;
      }

      const modelOk = await probeModel();
      if (gen !== generation) return;
      if (!modelOk) {
        running = false;
        throw new Error('Hand tracking files could not be loaded. Check your connection and retry.');
      }

      try {
        const vision = await import('@mediapipe/tasks-vision');
        if (gen !== generation) return;
        const { FilesetResolver, HandLandmarker } = vision;

        let created: HandLandmarkerLike | null = null;
        const wasmCandidates = [WASM_URL];
        outer: for (const wasm of wasmCandidates) {
          for (const delegate of ['GPU', 'CPU'] as const) {
            try {
              created = await createLandmarker(
                FilesetResolver,
                HandLandmarker,
                wasm,
                delegate,
              );
              if (gen !== generation) {
                abandonLateStart({ landmarker: created });
                return;
              }
              break outer;
            } catch {
              created = null;
            }
          }
        }

        if (gen !== generation) {
          abandonLateStart({ landmarker: created });
          return;
        }
        if (!created) {
          throw new Error('Hand tracking could not start. Check your connection and retry.');
        }
        landmarker = created;

        if (!videoEl) {
          videoEl = document.createElement('video');
          videoEl.playsInline = true;
          videoEl.muted = true;
          videoEl.autoplay = true;
        }

        const media = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (gen !== generation) {
          abandonLateStart({ stream: media, landmarker: created });
          return;
        }

        stream = media;
        videoEl.srcObject = stream;
        await videoEl.play();
        if (gen !== generation) {
          abandonLateStart({ stream, landmarker });
          stream = null;
          landmarker = null;
          if (videoEl) videoEl.srcObject = null;
          return;
        }
        source = 'camera';
        tickCamera();
      } catch (error) {
        if (gen !== generation) {
          abandonLateStart({ stream, landmarker });
          stream = null;
          landmarker = null;
          return;
        }
        releaseCamera();
        running = false;
        if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) {
          throw new Error('Camera access was denied. Allow camera access in your browser settings, then retry.');
        }
        if (error instanceof DOMException && error.name === 'NotFoundError') {
          throw new Error('No camera was found. Connect a camera and retry.');
        }
        throw error instanceof Error ? error : new Error('Camera or hand tracking failed. Retry after checking your camera.');
      }
    },

    stop() {
      generation += 1;
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
      detachMouse();
      releaseCamera();
      inferBusy = false;
    },

    onFrame(next: FrameCallback) {
      cb = next;
    },

    setSyntheticMode(mode: SyntheticMode) {
      syntheticMode = mode;
      synth.setMode(mode);
    },

    getSource() {
      return source;
    },

    useSynthetic() {
      generation += 1;
      if (!running) {
        source = 'synthetic';
        return;
      }
      cancelAnimationFrame(raf);
      releaseCamera();
      startSynthetic();
    },
  };
}
