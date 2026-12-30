'use client';

import React, { useMemo, useRef } from 'react';
import { isBlackKey, midiToNoteName } from '@/engine';
import {
  HandTrack,
  KEYBOARD_RANGES,
  KeyboardLayoutMode,
  NoteNotationMode,
  VisualThemeMode,
} from '@/types/music';

export interface KeyGeometry {
  midiNote: number;
  isBlack: boolean;
  /** Index of this white key (0..totalWhite-1), or left-adjacent white key index for black keys */
  whiteIndex: number;
  /** Normalized horizontal left position in 0..1 */
  xLeftRatio: number;
  /** Normalized horizontal width in 0..1 */
  widthRatio: number;
  /** Normalized horizontal center in 0..1 */
  xCenterRatio: number;
}

export interface KeyboardGeometryMap {
  layout: KeyboardLayoutMode;
  minMidi: number;
  maxMidi: number;
  totalWhiteKeys: number;
  keys: KeyGeometry[];
  whiteKeys: KeyGeometry[];
  blackKeys: KeyGeometry[];
  byMidi: Map<number, KeyGeometry>;
}

const GEOMETRY_CACHE = new Map<KeyboardLayoutMode, KeyboardGeometryMap>();

/**
 * Realistic piano black-key center offset relative to the white-key seam,
 * expressed as a fraction of one white key width.
 * Shared 1:1 between WaterfallHighway (Canvas) and Keyboard61 (DOM) so every
 * falling note lands pixel-for-pixel dead-center on its key.
 */
const BLACK_KEY_SEAM_OFFSET: Record<number, number> = {
  1: -0.08, // C#
  3: 0.08,  // D#
  6: -0.10, // F#
  8: 0.0,   // G#
  10: 0.10, // A#
};

const BLACK_KEY_WIDTH_FACTOR = 0.62;

export function getKeyboardGeometry(layout: KeyboardLayoutMode = '61-key'): KeyboardGeometryMap {
  const cached = GEOMETRY_CACHE.get(layout);
  if (cached) return cached;

  const { minMidi, maxMidi } = KEYBOARD_RANGES[layout];

  let totalWhiteKeys = 0;
  for (let midi = minMidi; midi <= maxMidi; midi++) {
    if (!isBlackKey(midi)) {
      totalWhiteKeys++;
    }
  }

  const whiteWidth = 1 / totalWhiteKeys;
  const blackWidth = whiteWidth * BLACK_KEY_WIDTH_FACTOR;

  const keys: KeyGeometry[] = [];
  const whiteKeys: KeyGeometry[] = [];
  const blackKeys: KeyGeometry[] = [];
  const byMidi = new Map<number, KeyGeometry>();

  let currentWhiteIdx = 0;

  for (let midi = minMidi; midi <= maxMidi; midi++) {
    const black = isBlackKey(midi);
    if (!black) {
      const xLeftRatio = currentWhiteIdx * whiteWidth;
      const geom: KeyGeometry = {
        midiNote: midi,
        isBlack: false,
        whiteIndex: currentWhiteIdx,
        xLeftRatio,
        widthRatio: whiteWidth,
        xCenterRatio: xLeftRatio + whiteWidth / 2,
      };
      keys.push(geom);
      whiteKeys.push(geom);
      byMidi.set(midi, geom);
      currentWhiteIdx++;
    } else {
      const leftWhiteIndex = Math.max(0, currentWhiteIdx - 1);
      const seamX = currentWhiteIdx * whiteWidth;
      const pitchClass = ((midi % 12) + 12) % 12;
      const offset = (BLACK_KEY_SEAM_OFFSET[pitchClass] ?? 0) * whiteWidth;
      const xCenterRatio = Math.min(1 - blackWidth / 2, Math.max(blackWidth / 2, seamX + offset));
      const xLeftRatio = xCenterRatio - blackWidth / 2;
      const geom: KeyGeometry = {
        midiNote: midi,
        isBlack: true,
        whiteIndex: leftWhiteIndex,
        xLeftRatio,
        widthRatio: blackWidth,
        xCenterRatio,
      };
      keys.push(geom);
      blackKeys.push(geom);
      byMidi.set(midi, geom);
    }
  }

  const result: KeyboardGeometryMap = {
    layout,
    minMidi,
    maxMidi,
    totalWhiteKeys,
    keys,
    whiteKeys,
    blackKeys,
    byMidi,
  };

  GEOMETRY_CACHE.set(layout, result);
  return result;
}

export interface Keyboard61Props {
  layout?: KeyboardLayoutMode;
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  /** Currently pressed or microphone-detected MIDI notes */
  activeMidis: Set<number>;
  /** Upcoming expected target MIDI notes mapped to their hand track */
  upcomingTargets: Map<number, HandTrack>;
  /** Recently hit MIDI notes for brief celebration glow */
  recentHitMidis?: Map<number, HandTrack>;
  /** Multiplier/overdrive state for top horizon accent bar */
  effectiveMultiplier?: 1 | 2 | 3 | 4 | 6 | 8;
  isOverdriveActive?: boolean;
  compact?: boolean;
  onKeyDown: (midiNote: number) => void;
  onKeyUp: (midiNote: number) => void;
}

export const Keyboard61: React.FC<Keyboard61Props> = ({
  layout = '61-key',
  notationMode,
  themeMode,
  activeMidis,
  upcomingTargets,
  recentHitMidis,
  effectiveMultiplier = 1,
  isOverdriveActive = false,
  compact = false,
  onKeyDown,
  onKeyUp,
}) => {
  const geometry = useMemo(() => getKeyboardGeometry(layout), [layout]);
  const activePointersRef = useRef<Map<number, number>>(new Map());

  const handlePointerDown = (midiNote: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without capture support
    }
    const prevMidi = activePointersRef.current.get(e.pointerId);
    if (prevMidi !== undefined && prevMidi !== midiNote) {
      onKeyUp(prevMidi);
    }
    activePointersRef.current.set(e.pointerId, midiNote);
    onKeyDown(midiNote);
  };

  const handlePointerRelease = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const midi = activePointersRef.current.get(e.pointerId);
    if (midi !== undefined) {
      activePointersRef.current.delete(e.pointerId);
      onKeyUp(midi);
    }
  };

  const railColorClass = isOverdriveActive
    ? 'bg-gradient-to-r from-amber-300 via-cyan-300 to-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.9)]'
    : effectiveMultiplier >= 4
      ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.65)]'
      : effectiveMultiplier === 3
        ? 'bg-gradient-to-r from-violet-500 via-fuchsia-400 to-violet-500 shadow-[0_0_10px_rgba(167,139,250,0.6)]'
        : effectiveMultiplier === 2
          ? 'bg-gradient-to-r from-cyan-400 via-emerald-300 to-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.55)]'
          : 'bg-gradient-to-r from-emerald-500/70 via-cyan-400/75 to-emerald-500/70';

  const isArcade = themeMode === 'arcade';

  return (
    <div
      className="relative w-full h-full select-none no-select bg-[#050811] flex flex-col overflow-hidden"
      aria-label={`Teclado interativo de ${layout === '61-key' ? '61' : '88'} teclas Revas KB-330`}
    >
      {/* Horizon Rail / Felt Strip directly beneath Waterfall Strike Line */}
      <div className={`w-full h-[3px] shrink-0 transition-all duration-300 ${railColorClass}`} />

      {/* 1:1 Aligned Keybed */}
      <div className="relative flex-1 w-full overflow-hidden">
        {/* White Keys Layer */}
        {geometry.whiteKeys.map((key) => {
          const isActive = activeMidis.has(key.midiNote);
          const targetHand = upcomingTargets.get(key.midiNote);
          const hitHand = recentHitMidis?.get(key.midiNote);
          const isC = key.midiNote % 12 === 0;
          const isMiddleC = key.midiNote === 60;
          const label = midiToNoteName(key.midiNote, notationMode, isC);

          const activeBg = isOverdriveActive
            ? 'bg-gradient-to-b from-amber-200 via-amber-300 to-cyan-300 border-amber-200'
            : targetHand === 'left' || hitHand === 'left'
              ? 'bg-gradient-to-b from-violet-200 via-violet-400 to-amber-300 border-violet-300'
              : 'bg-gradient-to-b from-emerald-200 via-cyan-300 to-emerald-400 border-cyan-200';

          const targetHalo =
            targetHand === 'left'
              ? 'bg-gradient-to-b from-[#e8e3ff] via-[#f2ecff] to-[#fde9c8] border-violet-400/70'
              : targetHand === 'right'
                ? 'bg-gradient-to-b from-[#d8fff2] via-[#e6fbff] to-[#c7f9ea] border-cyan-400/75'
                : 'bg-gradient-to-b from-[#f8fafc] via-[#f1f5f9] to-[#dce4ef] border-slate-700/80';

          return (
            <button
              key={key.midiNote}
              type="button"
              tabIndex={-1}
              aria-label={midiToNoteName(key.midiNote, notationMode, true)}
              onPointerDown={handlePointerDown(key.midiNote)}
              onPointerUp={handlePointerRelease}
              onPointerCancel={handlePointerRelease}
              style={{
                left: `${key.xLeftRatio * 100}%`,
                width: `${key.widthRatio * 100}%`,
              }}
              className={`absolute top-0 bottom-0 rounded-b-[4px] border-x border-b transition-[background,transform,box-shadow] duration-75 flex flex-col justify-end items-center pb-1 cursor-pointer focus:outline-none ${
                isActive ? activeBg : targetHalo
              } ${
                isActive
                  ? isArcade
                    ? 'translate-y-[2px] shadow-[inset_0_4px_14px_rgba(34,211,238,0.65),0_-4px_18px_rgba(34,211,238,0.6)] z-10'
                    : 'translate-y-[1.5px] shadow-[inset_0_3px_10px_rgba(16,185,129,0.45)] z-10'
                  : 'shadow-[inset_0_-3px_5px_rgba(15,23,42,0.18)]'
              }`}
            >
              {/* Flame Base Glow in Arcade mode when active or freshly hit */}
              {isArcade && (isActive || hitHand) && (
                <span
                  className={`pointer-events-none absolute top-0 left-0 right-0 h-3.5 opacity-90 blur-[3px] ${
                    isOverdriveActive
                      ? 'bg-amber-300'
                      : (targetHand ?? hitHand) === 'left'
                        ? 'bg-violet-400'
                        : 'bg-cyan-300'
                  }`}
                />
              )}

              {/* Upcoming Target Cue Dot */}
              {targetHand && !isActive && (
                <span
                  className={`pointer-events-none mb-1 rounded-full ${
                    compact ? 'w-1.5 h-1.5' : 'w-2 h-2'
                  } ${
                    targetHand === 'left'
                      ? 'bg-violet-500 shadow-[0_0_8px_rgba(139,92,246,0.9)]'
                      : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)]'
                  }`}
                />
              )}

              {/* Key Label */}
              <span
                className={`pointer-events-none leading-none font-display tracking-tighter ${
                  isMiddleC
                    ? 'px-0.5 py-[1px] rounded bg-cyan-600 text-white font-bold'
                    : isC
                      ? 'text-slate-900 font-bold'
                      : isActive || targetHand
                        ? 'text-slate-900 font-semibold'
                        : 'text-slate-500/85 font-medium'
                } ${
                  compact
                    ? isC || isActive || targetHand
                      ? 'text-[8px]'
                      : 'text-[7px] hidden sm:inline'
                    : layout === '88-key'
                      ? isC || isActive || targetHand
                        ? 'text-[8px]'
                        : 'hidden md:inline text-[7px]'
                      : 'text-[9px] sm:text-[10px]'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}

        {/* Black Keys Layer */}
        {geometry.blackKeys.map((key) => {
          const isActive = activeMidis.has(key.midiNote);
          const targetHand = upcomingTargets.get(key.midiNote);
          const hitHand = recentHitMidis?.get(key.midiNote);
          const label = midiToNoteName(key.midiNote, notationMode, false);

          const activeBg = isOverdriveActive
            ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-cyan-400 border-amber-200'
            : targetHand === 'left' || hitHand === 'left'
              ? 'bg-gradient-to-b from-violet-400 via-violet-500 to-amber-400 border-violet-300'
              : 'bg-gradient-to-b from-cyan-300 via-emerald-400 to-teal-500 border-cyan-200';

          const idleBg =
            targetHand === 'left'
              ? 'bg-gradient-to-b from-[#2e1a54] via-[#1c1338] to-[#3c2068] border-violet-400/90'
              : targetHand === 'right'
                ? 'bg-gradient-to-b from-[#0d3c47] via-[#0a2733] to-[#124e59] border-cyan-400/90'
                : 'bg-gradient-to-b from-[#1e2639] via-[#0f1524] to-[#080c16] border-[#2c3752]';

          return (
            <button
              key={key.midiNote}
              type="button"
              tabIndex={-1}
              aria-label={midiToNoteName(key.midiNote, notationMode, true)}
              onPointerDown={handlePointerDown(key.midiNote)}
              onPointerUp={handlePointerRelease}
              onPointerCancel={handlePointerRelease}
              style={{
                left: `${key.xLeftRatio * 100}%`,
                width: `${key.widthRatio * 100}%`,
                height: '62%',
              }}
              className={`absolute top-0 z-20 rounded-b-[4px] border-x border-b transition-[background,transform,box-shadow] duration-75 flex flex-col justify-end items-center pb-1 cursor-pointer focus:outline-none ${
                isActive ? activeBg : idleBg
              } ${
                isActive
                  ? isArcade
                    ? 'translate-y-[2px] shadow-[0_0_16px_rgba(34,211,238,0.8)]'
                    : 'translate-y-[1.5px] shadow-[0_0_10px_rgba(16,185,129,0.5)]'
                  : 'shadow-[0_4px_7px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.12)]'
              }`}
            >
              {/* Show compact label on black keys when active or upcoming */}
              {(isActive || targetHand) && (
                <span
                  className={`pointer-events-none leading-none font-display font-bold tracking-tighter ${
                    isActive ? 'text-slate-950' : 'text-cyan-100'
                  } ${compact ? 'text-[7px]' : 'text-[8px]'}`}
                >
                  {label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default Keyboard61;
