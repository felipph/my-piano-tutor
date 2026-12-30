'use client';

import { useEffect, useState } from 'react';

function wakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export function useWakeLock(active: boolean): { isSupported: boolean; isLocked: boolean } {
  const [isSupported, setIsSupported] = useState(false);
  const [isLocked, setIsLocked] = useState(false);

  useEffect(() => {
    const supported = wakeLockSupported();
    setIsSupported(supported);

    if (!supported) {
      setIsLocked(false);
      return;
    }

    let cancelled = false;
    let requesting = false;
    let retryWhenIdle = false;
    let sentinel: WakeLockSentinel | null = null;

    const releaseSentinel = async () => {
      const current = sentinel;
      sentinel = null;
      if (!current) {
        if (!cancelled) setIsLocked(false);
        return;
      }
      try {
        await current.release();
      } catch {
        // Unsupported or already-released locks must not throw into React.
      }
      if (!cancelled) setIsLocked(false);
    };

    const requestLock = async () => {
      if (!active || cancelled || requesting || sentinel) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      requesting = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled || !active) {
          try {
            await next.release();
          } catch {
            // Ignore release failures during teardown.
          }
          return;
        }
        sentinel = next;
        setIsLocked(true);
        next.addEventListener('release', () => {
          if (sentinel === next) sentinel = null;
          if (!cancelled) setIsLocked(false);
        });
      } catch {
        if (!cancelled) setIsLocked(false);
      } finally {
        requesting = false;
        if (retryWhenIdle) {
          retryWhenIdle = false;
          void requestLock();
        }
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && active) {
        if (requesting) {
          retryWhenIdle = true;
          return;
        }
        void requestLock();
      }
    };

    if (active) {
      void requestLock();
      document.addEventListener('visibilitychange', onVisibilityChange);
    } else {
      void releaseSentinel();
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void releaseSentinel();
    };
  }, [active]);

  return { isSupported, isLocked };
}
