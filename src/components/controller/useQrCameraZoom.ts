import React, { useCallback, useMemo, useRef, useState } from "react";
import { hapticSelection } from "../../utils/haptics";

export interface ZoomCapabilities {
  min: number;
  max: number;
  step: number;
}

export type ExtendedTrackConstraintSet = MediaTrackConstraintSet & {
  zoom?: number;
  focusMode?: string;
};

const ZOOM_PRESETS = [1, 2, 3] as const;
const PINCH_ZOOM_THROTTLE_MS = 50;

export function getNearestZoomPreset(presets: number[], zoomValue: number): number | null {
  if (presets.length === 0) return null;
  let nearest = presets[0];
  let minDiff = Math.abs(zoomValue - nearest);
  for (let i = 1; i < presets.length; i++) {
    const diff = Math.abs(zoomValue - presets[i]);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = presets[i];
    }
  }
  return nearest;
}

export function clampPinchZoom(
  startZoom: number,
  startDistance: number,
  currentDistance: number,
  capabilities: ZoomCapabilities
): number {
  if (!(startDistance > 0) || !(currentDistance > 0)) {
    return Math.min(capabilities.max, Math.max(capabilities.min, startZoom));
  }
  const scaled = startZoom * (currentDistance / startDistance);
  return Math.min(capabilities.max, Math.max(capabilities.min, scaled));
}

export function getAvailableZoomPresets(capabilities: ZoomCapabilities | null): number[] {
  if (!capabilities || !(capabilities.max > capabilities.min)) return [];
  const levels = ZOOM_PRESETS.filter((z) => z >= capabilities.min && z <= capabilities.max);
  if (levels.length === 0) {
    return [Number(capabilities.min.toFixed(1)), Number(capabilities.max.toFixed(1))];
  }
  if (levels.length === 1 && capabilities.max > levels[0]) {
    levels.push(Number(capabilities.max.toFixed(1)) as 1 | 2 | 3);
  }
  return Array.from(new Set(levels));
}

export function useQrCameraZoom(videoTrackRef: React.MutableRefObject<MediaStreamTrack | null>) {
  const [zoomCapabilities, setZoomCapabilities] = useState<ZoomCapabilities | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const zoomValueRef = useRef<number>(1);
  const pinchStateRef = useRef<{ startDistance: number; startZoom: number } | null>(null);
  const lastZoomApplyTimeRef = useRef<number>(0);
  const pendingZoomRafRef = useRef<number | null>(null);
  const pendingZoomValueRef = useRef<number | null>(null);

  const zoomPresets = useMemo(() => getAvailableZoomPresets(zoomCapabilities), [zoomCapabilities]);
  const nearestZoomPreset = useMemo(
    () => getNearestZoomPreset(zoomPresets, zoomValue),
    [zoomPresets, zoomValue]
  );

  const commitTrackZoom = useCallback(
    (clampedZoom: number) => {
      const track = videoTrackRef.current;
      if (!track || typeof track.applyConstraints !== "function") return;
      lastZoomApplyTimeRef.current = Date.now();
      try {
        const constraints: MediaTrackConstraints = {
          advanced: [{ zoom: clampedZoom } as ExtendedTrackConstraintSet],
        };
        void track.applyConstraints(constraints).catch(() => {});
      } catch {}
    },
    [videoTrackRef]
  );

  const cancelPendingZoomRaf = useCallback(() => {
    if (pendingZoomRafRef.current !== null) {
      cancelAnimationFrame(pendingZoomRafRef.current);
      pendingZoomRafRef.current = null;
    }
  }, []);

  const resetZoomGestures = useCallback(() => {
    cancelPendingZoomRaf();
    pendingZoomValueRef.current = null;
    pinchStateRef.current = null;
  }, [cancelPendingZoomRaf]);

  const resetZoomCapabilities = useCallback(() => {
    setZoomCapabilities(null);
  }, []);

  const initZoomFromTrack = useCallback(
    (track: MediaStreamTrack, zoomCaps?: { min: number; max: number; step?: number }) => {
      if (
        !zoomCaps ||
        typeof zoomCaps.min !== "number" ||
        typeof zoomCaps.max !== "number" ||
        !(zoomCaps.max > zoomCaps.min)
      ) {
        return;
      }
      const step = typeof zoomCaps.step === "number" && zoomCaps.step > 0 ? zoomCaps.step : 0.1;
      setZoomCapabilities({ min: zoomCaps.min, max: zoomCaps.max, step });
      const settings = (typeof track.getSettings === "function"
        ? track.getSettings()
        : {}) as MediaTrackSettings & { zoom?: number };
      const currentZoom =
        typeof settings.zoom === "number"
          ? settings.zoom
          : Math.max(zoomCaps.min, Math.min(zoomCaps.max, 1));
      zoomValueRef.current = currentZoom;
      setZoomValue(currentZoom);
    },
    []
  );

  const flushPendingZoom = useCallback(() => {
    cancelPendingZoomRaf();
    const pending = pendingZoomValueRef.current;
    if (pending !== null) {
      pendingZoomValueRef.current = null;
      commitTrackZoom(pending);
    }
  }, [cancelPendingZoomRaf, commitTrackZoom]);

  const scheduleTrackZoom = useCallback(
    (clampedZoom: number) => {
      const elapsed = Date.now() - lastZoomApplyTimeRef.current;
      if (elapsed >= PINCH_ZOOM_THROTTLE_MS) {
        cancelPendingZoomRaf();
        pendingZoomValueRef.current = null;
        commitTrackZoom(clampedZoom);
        return;
      }

      pendingZoomValueRef.current = clampedZoom;
      if (pendingZoomRafRef.current === null) {
        const tick = () => {
          pendingZoomRafRef.current = null;
          const pending = pendingZoomValueRef.current;
          if (pending === null) return;
          if (Date.now() - lastZoomApplyTimeRef.current >= PINCH_ZOOM_THROTTLE_MS) {
            pendingZoomValueRef.current = null;
            commitTrackZoom(pending);
          } else {
            pendingZoomRafRef.current = requestAnimationFrame(tick);
          }
        };
        pendingZoomRafRef.current = requestAnimationFrame(tick);
      }
    },
    [cancelPendingZoomRaf, commitTrackZoom]
  );

  const applyCameraZoom = useCallback(
    (nextZoom: number) => {
      const caps = zoomCapabilities;
      if (!videoTrackRef.current || !caps) return;
      const clamped = Math.min(caps.max, Math.max(caps.min, nextZoom));
      cancelPendingZoomRaf();
      pendingZoomValueRef.current = null;
      zoomValueRef.current = clamped;
      setZoomValue(clamped);
      hapticSelection();
      commitTrackZoom(clamped);
    },
    [videoTrackRef, zoomCapabilities, cancelPendingZoomRaf, commitTrackZoom]
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!zoomCapabilities || e.touches.length !== 2) return;
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const distance = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      if (distance > 0) {
        pinchStateRef.current = {
          startDistance: distance,
          startZoom: zoomValueRef.current,
        };
      }
    },
    [zoomCapabilities]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const pinch = pinchStateRef.current;
      if (!pinch || !zoomCapabilities || e.touches.length !== 2) return;
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const currentDistance = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      if (!(currentDistance > 0)) return;
      const clamped = clampPinchZoom(pinch.startZoom, pinch.startDistance, currentDistance, zoomCapabilities);
      zoomValueRef.current = clamped;
      setZoomValue(clamped);
      scheduleTrackZoom(clamped);
    },
    [zoomCapabilities, scheduleTrackZoom]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length < 2 && pinchStateRef.current) {
        pinchStateRef.current = null;
        flushPendingZoom();
      }
    },
    [flushPendingZoom]
  );

  const handleTouchCancel = useCallback(() => {
    resetZoomGestures();
  }, [resetZoomGestures]);

  return {
    zoomValue,
    zoomPresets,
    nearestZoomPreset,
    applyCameraZoom,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    cancelPendingZoomRaf,
    resetZoomGestures,
    resetZoomCapabilities,
    initZoomFromTrack,
  };
}
