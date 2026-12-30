'use client';

import React, { useEffect, useState } from 'react';
import { RotateCw, Smartphone } from 'lucide-react';

const DISMISS_SESSION_KEY = 'mpt_landscape_guard_dismissed';

export interface LandscapeGuardProps {
  children: React.ReactNode;
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ children }) => {
  const [isNarrowPortrait, setIsNarrowPortrait] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISS_SESSION_KEY) === '1') {
        setDismissed(true);
      }
    } catch {
      // Ignore storage access errors
    }

    const checkOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 700;
      setIsNarrowPortrait(portrait);
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // Ignore sessionStorage failures
    }
  };

  return (
    <>
      {children}
      {isNarrowPortrait && !dismissed && (
        <div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-between bg-[#060913]/96 backdrop-blur-xl px-6 py-10 text-center select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Aviso de orientação horizontal"
        >
          <div className="h-4" />

          <div className="w-full max-w-sm flex flex-col items-center gap-5">
            {/* Animated Rotating Phone / Tablet Icon */}
            <div className="relative w-24 h-24 rounded-3xl bg-gradient-to-br from-cyan-500/20 via-emerald-500/15 to-violet-500/20 border border-cyan-400/50 shadow-[0_0_40px_rgba(34,211,238,0.25)] flex items-center justify-center">
              <Smartphone className="w-11 h-11 text-cyan-200 animate-pulse -rotate-90 transition-transform duration-700" />
              <span className="absolute -top-2.5 -right-2.5 w-9 h-9 rounded-full bg-[#091226] border border-emerald-400/60 flex items-center justify-center shadow-lg">
                <RotateCw className="w-4 h-4 text-emerald-300 animate-spin" style={{ animationDuration: '3.2s' }} />
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="font-display font-extrabold text-2xl text-white tracking-tight">
                Gire o aparelho para a horizontal
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                O Palco e o Estúdio foram feitos para usar na horizontal, apoiado no teclado{' '}
                <strong className="text-cyan-200">Revas KB-330</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white font-display text-sm font-semibold transition cursor-pointer"
          >
            Continuar na vertical mesmo assim
          </button>
        </div>
      )}
    </>
  );
};

export default LandscapeGuard;
