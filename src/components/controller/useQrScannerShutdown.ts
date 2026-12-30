import { useCallback, type MutableRefObject } from "react";
import type { Html5Qrcode } from "html5-qrcode";

interface UseQrScannerShutdownParams {
  scannerRef: MutableRefObject<Html5Qrcode | null>;
  videoTrackRef: MutableRefObject<MediaStreamTrack | null>;
  activeStreamRef: MutableRefObject<MediaStream | null>;
  readerContainerRef: MutableRefObject<HTMLDivElement | null>;
  isStoppedRef: MutableRefObject<boolean>;
}

export function useQrScannerShutdown({
  scannerRef,
  videoTrackRef,
  activeStreamRef,
  readerContainerRef,
  isStoppedRef,
}: UseQrScannerShutdownParams) {
  const stopMediaTracks = useCallback(() => {
    try {
      const track = videoTrackRef.current;
      if (track && typeof track.stop === "function") {
        track.stop();
      }
    } catch {}
    videoTrackRef.current = null;

    try {
      const stream = activeStreamRef.current;
      if (stream && typeof stream.getTracks === "function") {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
        });
      }
    } catch {}
    activeStreamRef.current = null;

    try {
      const videos = readerContainerRef.current?.querySelectorAll("video");
      videos?.forEach((video) => {
        const srcStream = video.srcObject as MediaStream | null;
        if (srcStream && typeof srcStream.getTracks === "function") {
          srcStream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
        }
        try {
          video.pause();
          video.srcObject = null;
        } catch {}
      });
    } catch {}
  }, [activeStreamRef, readerContainerRef, videoTrackRef]);

  const stopScannerInstance = useCallback(
    (instance: Html5Qrcode | null) => {
      stopMediaTracks();
      if (!instance) return;
      try {
        const stopPromise = instance.isScanning ? instance.stop() : Promise.resolve();
        void Promise.resolve(stopPromise)
          .catch(() => {})
          .finally(() => {
            if (isStoppedRef.current || scannerRef.current === instance) {
              stopMediaTracks();
            }
            try {
              instance.clear();
            } catch {}
          });
      } catch {
        try {
          instance.clear();
        } catch {}
      }
    },
    [isStoppedRef, scannerRef, stopMediaTracks]
  );

  return { stopMediaTracks, stopScannerInstance };
}
