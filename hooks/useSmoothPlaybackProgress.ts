import { useCallback, useEffect, useRef } from 'react';

export interface PlaybackSnapshot {
  currentTime: number;
  duration: number;
  paused: boolean;
  playbackRate?: number;
  readyState?: number;
}

interface SmoothProgressOptions {
  getPlaybackSnapshot: () => PlaybackSnapshot;
  isPlaying: boolean;
  trackId?: string;
  fallbackProgress: number;
  duration: number;
  active?: boolean;
  variantKey?: string | boolean;
}

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const clamp01 = (v: number) => clamp(v, 0, 1);

/**
 * Glass-smooth 60/120Hz progress engine using a monotonic wall clock (`performance.now()`)
 * gently phase-locked to HTMLAudioElement.currentTime.
 *
 * Why this eliminates twitching completely:
 * - Browsers quantize `audio.currentTime` in stepped bursts (20–100ms). Chasing it directly
 *   every frame makes the bar surge and brake constantly.
 * - Here, playback advances at an exact uniform velocity (`dt * playbackRate`) with an
 *   imperceptible deadband (±80ms) and max ±4% phase-lock correction, so motion is silky
 *   and continuous even when audio timestamps step.
 * - Manual clicks & drags smoothly ease-out (`translate3d` only on GPU compositor layers).
 * - Zero `clip-path` repaints, zero `scaleX` distortion, zero per-frame React re-renders.
 */
export const useSmoothPlaybackProgress = ({
  getPlaybackSnapshot,
  isPlaying,
  trackId,
  fallbackProgress,
  duration,
  active = true,
  variantKey,
}: SmoothProgressOptions) => {
  const fillScaleRef = useRef<HTMLDivElement | null>(null);
  const secondaryFillScaleRef = useRef<HTMLDivElement | null>(null);
  const fillMaskRef = useRef<HTMLDivElement | null>(null);
  const fillCounterRef = useRef<HTMLDivElement | null>(null);
  const thumbTrackRef = useRef<HTMLDivElement | null>(null);

  const displayTimeRef = useRef<number>(fallbackProgress > 0 ? fallbackProgress : 0);
  const lastAudioTimeRef = useRef<number>(fallbackProgress > 0 ? fallbackProgress : 0);
  const lastAudioAdvanceAtRef = useRef<number>(performance.now());
  const pendingSeekRef = useRef<{ time: number; expiresAt: number } | null>(null);
  const easingToTargetRef = useRef<number | null>(null);
  const isSeekingRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const lastTrackIdRef = useRef<string | undefined>(trackId);
  const wasActiveRef = useRef(false);

  const durationRef = useRef<number>(duration);
  durationRef.current = duration;
  const fallbackProgressRef = useRef<number>(fallbackProgress);
  fallbackProgressRef.current = fallbackProgress;
  const getSnapshotRef = useRef(getPlaybackSnapshot);
  getSnapshotRef.current = getPlaybackSnapshot;

  const getEffectiveDuration = useCallback((snapDur?: number) => {
    if (snapDur && Number.isFinite(snapDur) && snapDur > 0) return snapDur;
    if (Number.isFinite(durationRef.current) && durationRef.current > 0) return durationRef.current;
    return 0;
  }, []);

  const applyRatioToDom = useCallback((ratio: number) => {
    const r = clamp01(ratio);
    const pct = r * 100;
    const shiftOut = pct - 100; // -100% (empty) -> 0% (full)
    const shiftIn = 100 - pct;  // +100% (empty) -> 0% (full)

    if (fillScaleRef.current) {
      fillScaleRef.current.style.transform = `translate3d(${shiftOut}%, 0, 0)`;
    }
    if (secondaryFillScaleRef.current) {
      secondaryFillScaleRef.current.style.transform = `translate3d(${shiftOut}%, 0, 0)`;
    }
    if (fillMaskRef.current) {
      fillMaskRef.current.style.transform = `translate3d(${shiftOut}%, 0, 0)`;
    }
    if (fillCounterRef.current) {
      // Counter-translate keeps diagonal candy-cane stripes stationary & crisp with pure GPU translate3d
      fillCounterRef.current.style.transform = `translate3d(${shiftIn}%, 0, 0)`;
    }
    if (thumbTrackRef.current) {
      thumbTrackRef.current.style.transform = `translate3d(${pct}%, 0, 0)`;
    }
  }, []);

  const applyTimeToDom = useCallback(
    (time: number, snapDur?: number) => {
      const dur = getEffectiveDuration(snapDur);
      applyRatioToDom(dur > 0 ? time / dur : 0);
    },
    [applyRatioToDom, getEffectiveDuration]
  );

  const startLoopRef = useRef<() => void>(() => {});

  const startLoop = useCallback(() => {
    if (rafIdRef.current !== null) return;
    const startNow = performance.now();
    lastFrameRef.current = startNow;
    lastAudioAdvanceAtRef.current = startNow;

    const tick = (now: number) => {
      const rawDt = (now - lastFrameRef.current) / 1000;
      const dt = clamp(rawDt, 0.001, 0.05);
      lastFrameRef.current = now;

      const snap = getSnapshotRef.current();
      const dur = getEffectiveDuration(snap.duration);
      const audioTime = Number.isFinite(snap.currentTime) ? snap.currentTime : fallbackProgressRef.current;
      const playbackRate = snap.playbackRate && snap.playbackRate > 0 ? snap.playbackRate : 1;

      // Track whenever the real audio clock actually moves (detects buffering / background stalls)
      if (Math.abs(audioTime - lastAudioTimeRef.current) > 0.0005) {
        lastAudioTimeRef.current = audioTime;
        lastAudioAdvanceAtRef.current = now;
      }

      const pending = pendingSeekRef.current;
      if (pending && now >= pending.expiresAt) {
        pendingSeekRef.current = null;
      }

      let keepRunning = false;

      if (pendingSeekRef.current || isSeekingRef.current) {
        // Active click / drag seek: buttery exponential ease-out to the chosen timestamp
        const target = pendingSeekRef.current ? pendingSeekRef.current.time : audioTime;
        const diff = target - displayTimeRef.current;
        const k = 1 - Math.exp(-16 * dt);
        if (Math.abs(diff) < 0.002) {
          displayTimeRef.current = target;
        } else {
          displayTimeRef.current += diff * k;
        }
        // Keep audio stall timer fresh while seeking
        lastAudioAdvanceAtRef.current = now;
        lastAudioTimeRef.current = target;
        easingToTargetRef.current = null;
        keepRunning = true;
      } else if (snap.paused) {
        // Paused: smoothly settle to exact audio position (e.g. after a paused seek), then sleep (0% CPU)
        const diff = audioTime - displayTimeRef.current;
        if (Math.abs(diff) > 0.01) {
          const k = 1 - Math.exp(-15 * dt);
          displayTimeRef.current += diff * k;
          keepRunning = true;
        } else {
          displayTimeRef.current = audioTime;
          easingToTargetRef.current = null;
          keepRunning = false;
        }
      } else {
        // Playing: monotonic wall clock with deadband + ultra-gentle ±4% phase lock
        const drift = audioTime - displayTimeRef.current;
        const absDrift = Math.abs(drift);
        const timeSinceAudioMoved = now - lastAudioAdvanceAtRef.current;
        const isStalled =
          (snap.readyState !== undefined && snap.readyState < 3 && timeSinceAudioMoved > 320) ||
          timeSinceAudioMoved > 650;

        if (absDrift >= 0.45) {
          // Large discontinuity (external seek / tab resume / loop): ease smoothly instead of teleporting
          easingToTargetRef.current = audioTime;
        }

        if (easingToTargetRef.current !== null) {
          // Target continues to follow live audio during ease-out
          const target = audioTime;
          const diff = target - displayTimeRef.current;
          const k = 1 - Math.exp(-14 * dt);
          if (Math.abs(diff) < 0.015) {
            displayTimeRef.current = target;
            easingToTargetRef.current = null;
          } else {
            displayTimeRef.current += diff * k;
          }
        } else if (!isStalled) {
          // Deadband ignores audio buffer quantization jitter completely (±80ms)
          let rateCorrection = 0;
          if (absDrift > 0.08) {
            const excess = drift - Math.sign(drift) * 0.08;
            rateCorrection = clamp(excess * 0.28, -0.04, 0.04);
          }
          displayTimeRef.current += dt * (playbackRate + rateCorrection);
        }

        if (dur > 0) {
          displayTimeRef.current = clamp(displayTimeRef.current, 0, dur);
        } else {
          displayTimeRef.current = Math.max(0, displayTimeRef.current);
        }

        keepRunning = true;
      }

      applyTimeToDom(displayTimeRef.current, snap.duration);

      if (keepRunning) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [applyTimeToDom, getEffectiveDuration]);

  startLoopRef.current = startLoop;

  // Reset cleanly on track change so bar never sweeps backwards across the whole track
  useEffect(() => {
    if (lastTrackIdRef.current !== trackId) {
      lastTrackIdRef.current = trackId;
      pendingSeekRef.current = null;
      easingToTargetRef.current = null;
      const snap = getSnapshotRef.current();
      const startTime = Number.isFinite(snap.currentTime) ? snap.currentTime : 0;
      displayTimeRef.current = startTime;
      lastAudioTimeRef.current = startTime;
      lastAudioAdvanceAtRef.current = performance.now();
      applyTimeToDom(startTime, snap.duration);
      if (active) startLoopRef.current();
    }
  }, [trackId, active, applyTimeToDom]);

  // Start/sync rAF loop when active state, playback state, duration, or visual variant changes
  useEffect(() => {
    if (!active) {
      wasActiveRef.current = false;
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      return;
    }

    const snap = getSnapshotRef.current();
    if (!wasActiveRef.current && pendingSeekRef.current === null && !isSeekingRef.current) {
      const initialTime = Number.isFinite(snap.currentTime) ? snap.currentTime : fallbackProgressRef.current;
      displayTimeRef.current = initialTime;
      lastAudioTimeRef.current = initialTime;
      lastAudioAdvanceAtRef.current = performance.now();
    }
    wasActiveRef.current = true;

    // Immediately paint onto newly mounted refs (e.g. toggling New Year theme or opening fullscreen)
    applyTimeToDom(displayTimeRef.current, snap.duration);
    startLoop();

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [active, isPlaying, duration, variantKey, applyTimeToDom, startLoop]);

  // Wake the loop on fallback progress changes (e.g. paused external seek) without canceling an active loop
  useEffect(() => {
    if (!active) return;
    if (rafIdRef.current === null) {
      startLoop();
    }
  }, [fallbackProgress, active, startLoop]);

  const setSeeking = useCallback((seeking: boolean) => {
    isSeekingRef.current = seeking;
    if (seeking) {
      startLoopRef.current();
    }
  }, []);

  const notifySeekTarget = useCallback((time: number) => {
    const dur = getEffectiveDuration(getSnapshotRef.current().duration);
    const clampedTime = dur > 0 ? clamp(time, 0, dur) : Math.max(0, time);
    pendingSeekRef.current = {
      time: clampedTime,
      expiresAt: performance.now() + 340,
    };
    easingToTargetRef.current = null;
    startLoopRef.current();
  }, [getEffectiveDuration]);

  return {
    fillScaleRef,
    secondaryFillScaleRef,
    fillMaskRef,
    fillCounterRef,
    thumbTrackRef,
    setSeeking,
    notifySeekTarget,
  };
};
