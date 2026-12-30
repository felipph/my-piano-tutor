'use client';

import React, { useEffect, useRef } from 'react';
import { Compass, Film, X } from 'lucide-react';
import { isLedgerLineMidi, midiToNoteName } from '@/engine';
import {
  GameScoreState,
  HitFeedbackEvent,
  HitJudgment,
  KeyboardLayoutMode,
  NoteNotationMode,
  PracticePlayMode,
  ReadingAidMode,
  SongDocument,
  VisualThemeMode,
} from '@/types/music';
import { FireworksSystem, type FireworkPalette } from './fireworks-fx';
import { getKeyboardGeometry } from './Keyboard61';

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  isFlame: boolean;
}

interface ColumnFlare {
  x: number;
  width: number;
  color: string;
  life: number;
  maxLife: number;
  intensity: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface StrikeRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ShockwaveArc {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LoopRange {
  startMeasure: number;
  endMeasure: number;
}

export interface WaterfallHighwayProps {
  song: SongDocument | null;
  layout?: KeyboardLayoutMode;
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  readingAidMode?: ReadingAidMode;
  practiceMode?: PracticePlayMode;
  waitingMidis?: Set<number>;
  isReplaying?: boolean;
  onStopReplay?: () => void;
  playbackRate: number;
  isPlaying: boolean;
  countInBeat: number | null;
  loopRange: LoopRange | null;
  /** High-frequency refs so Canvas runs at silky 60fps without React re-renders */
  currentTimeMsRef: React.RefObject<number>;
  activeMidisRef: React.RefObject<Set<number>>;
  scoreStateRef: React.RefObject<GameScoreState>;
  feedbackQueueRef: React.RefObject<HitFeedbackEvent[]>;
  evaluatedJudgmentsRef: React.RefObject<Map<string, HitJudgment>>;
  milestoneBanner: string | null;
}

function getRailPalette(multiplier: 1 | 2 | 3 | 4 | 6 | 8, isOverdrive: boolean) {
  if (isOverdrive) {
    return {
      primary: '#fbbf24',
      secondary: '#22d3ee',
      glow: 'rgba(251, 191, 36, 0.72)',
      stageTint: 'rgba(251, 191, 36, 0.14)',
      stageTint2: 'rgba(34, 211, 238, 0.12)',
    };
  }
  switch (multiplier) {
    case 4:
    case 6:
    case 8:
      return {
        primary: '#fbbf24',
        secondary: '#f59e0b',
        glow: 'rgba(251, 191, 36, 0.55)',
        stageTint: 'rgba(251, 191, 36, 0.10)',
        stageTint2: 'rgba(245, 158, 11, 0.06)',
      };
    case 3:
      return {
        primary: '#a78bfa',
        secondary: '#e879f9',
        glow: 'rgba(167, 139, 250, 0.52)',
        stageTint: 'rgba(139, 92, 246, 0.10)',
        stageTint2: 'rgba(232, 121, 249, 0.05)',
      };
    case 2:
      return {
        primary: '#22d3ee',
        secondary: '#34d399',
        glow: 'rgba(34, 211, 238, 0.48)',
        stageTint: 'rgba(34, 211, 238, 0.09)',
        stageTint2: 'rgba(16, 185, 129, 0.05)',
      };
    default:
      return {
        primary: '#10b981',
        secondary: '#38bdf8',
        glow: 'rgba(16, 185, 129, 0.32)',
        stageTint: 'rgba(16, 185, 129, 0.06)',
        stageTint2: 'rgba(34, 211, 238, 0.04)',
      };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export const WaterfallHighway: React.FC<WaterfallHighwayProps> = ({
  song,
  layout = '61-key',
  notationMode,
  themeMode,
  readingAidMode = 'all',
  practiceMode = 'performance',
  waitingMidis,
  isReplaying = false,
  onStopReplay,
  playbackRate,
  isPlaying,
  countInBeat,
  loopRange,
  currentTimeMsRef,
  activeMidisRef,
  scoreStateRef,
  feedbackQueueRef,
  evaluatedJudgmentsRef,
  milestoneBanner,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const starNoteIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const next = new Set<string>();
    if (song) {
      for (const n of song.playableNotes) {
        if (n.isStarPhrase) next.add(n.id);
      }
    }
    starNoteIdsRef.current = next;
  }, [song]);

  // Keep latest reactive props in a ref so the rAF loop stays single-instance & 60fps
  const propsRef = useRef({
    song,
    layout,
    notationMode,
    themeMode,
    readingAidMode,
    practiceMode,
    waitingMidis,
    playbackRate,
    isPlaying,
    loopRange,
  });
  propsRef.current = {
    song,
    layout,
    notationMode,
    themeMode,
    readingAidMode,
    practiceMode,
    waitingMidis,
    playbackRate,
    isPlaying,
    loopRange,
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let width = container.clientWidth || 800;
    let height = container.clientHeight || 360;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(container);

    const particles: SparkParticle[] = [];
    const flares: ColumnFlare[] = [];
    const callouts: FloatingCallout[] = [];
    const rings: StrikeRing[] = [];
    const shockwaves: ShockwaveArc[] = [];
    const fireworks = new FireworksSystem(420);
    const MAX_PARTICLES = 280;

    let rafId = 0;
    let lastFrameTs = performance.now();
    let sustainSparkTimer = 0;
    let wasOverdrive = false;
    let overdriveFireworkTimer = 0;

    const spawnHitEffects = (event: HitFeedbackEvent, strikeY: number) => {
      // Zero punitive feedback on MISS!
      if (event.judgment === 'MISS') return;

      const { themeMode: mode, layout: lay } = propsRef.current;
      const geom = getKeyboardGeometry(lay).byMidi.get(event.midiNote);
      if (!geom) return;

      const cx = geom.xCenterRatio * width;
      const colW = geom.widthRatio * width;

      const isOverdrive = event.isOverdriveHit;
      const isExpressive = Boolean(event.expressiveBonus);
      const baseColor =
        isOverdrive || isExpressive
          ? '#fbbf24'
          : event.hand === 'left'
            ? '#c084fc'
            : '#22d3ee';
      const secondaryColor = isOverdrive
        ? '#22d3ee'
        : isExpressive
          ? '#fef08a'
          : event.hand === 'left'
            ? '#fbbf24'
            : '#34d399';

      // In Zen mode: subtle calm glow only, zero particles or floating text
      if (mode === 'zen') {
        flares.push({
          x: geom.xLeftRatio * width,
          width: colW,
          color: baseColor,
          life: 0.24,
          maxLife: 0.24,
          intensity: event.judgment === 'PERFECT' ? 0.45 : 0.28,
        });
        return;
      }

      // Arcade mode: Guitar Hero hit flames, sparks, shockwaves, fireworks, strike ring, and callout!
      const isPerfect = event.judgment === 'PERFECT';
      const isGood = event.judgment === 'GOOD';
      const isStarPhrase = starNoteIdsRef.current.has(event.noteId);
      const fwPalette: FireworkPalette =
        isOverdrive || isExpressive || isStarPhrase
          ? 'gold-overdrive'
          : event.hand === 'left'
            ? 'violet-gold'
            : 'emerald-cyan';

      // Mini starburst above struck key on PERFECT (streak >= 5), Star Phrase, or Expressive MIDI hit
      if ((isPerfect && event.streakAfter >= 5) || isStarPhrase || isExpressive) {
        const burstY = Math.max(48, strikeY - 58 - Math.random() * 65);
        fireworks.burstAt(cx, burstY, fwPalette, 18);
      }

      // Full 2-to-4 rocket Firework Salvo on every 10-note Streak Milestone!
      if (event.streakAfter > 0 && event.streakAfter % 10 === 0) {
        fireworks.launchSalvo(event.streakAfter >= 30 ? 4 : 2, width, height, 'rainbow');
      }

      flares.push({
        x: geom.xLeftRatio * width,
        width: colW,
        color: isOverdrive || isExpressive ? '#fbbf24' : baseColor,
        life: isPerfect || isExpressive ? 0.48 : 0.3,
        maxLife: isPerfect || isExpressive ? 0.48 : 0.3,
        intensity: isPerfect || isExpressive ? 1.0 : isGood ? 0.65 : 0.35,
      });

      if (isPerfect || isGood || isExpressive) {
        rings.push({
          x: cx,
          y: strikeY - 2,
          radius: colW * 0.35,
          maxRadius:
            isPerfect || isExpressive
              ? Math.max(colW * 2.5, 42)
              : Math.max(colW * 1.7, 26),
          color: isOverdrive || isExpressive ? '#fde047' : baseColor,
          life: isPerfect || isExpressive ? 0.4 : 0.28,
          maxLife: isPerfect || isExpressive ? 0.4 : 0.28,
        });
      }

      // Bright upward shockwave arc on PERFECT, Star Phrase, or Expressive hits
      if (isPerfect || isStarPhrase || isExpressive) {
        shockwaves.push({
          x: cx,
          y: strikeY - 2,
          radius: Math.max(10, colW * 0.45),
          maxRadius: Math.max(54, colW * 3.1),
          color: isOverdrive || isExpressive || isStarPhrase ? '#fde047' : baseColor,
          life: 0.38,
          maxLife: 0.38,
        });
      }

      const particleCount = isExpressive
        ? 26
        : isPerfect
          ? isOverdrive
            ? 26
            : 20
          : isGood
            ? 12
            : 4;

      for (let i = 0; i < particleCount; i++) {
        if (particles.length >= MAX_PARTICLES) {
          particles.shift();
        }
        const isFlame = i < Math.ceil(particleCount * 0.5);
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * (isFlame ? 0.58 : 1.55);
        const speed = isFlame
          ? 105 + Math.random() * 170
          : 120 + Math.random() * 240;

        particles.push({
          x: cx + (Math.random() - 0.5) * colW * 0.8,
          y: strikeY - 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (isPerfect || isExpressive ? 48 : 12),
          size: isFlame ? 5.2 + Math.random() * 5.2 : 2 + Math.random() * 2.8,
          life: (isFlame ? 0.42 : 0.56) + Math.random() * 0.22,
          maxLife: isFlame ? 0.6 : 0.76,
          color:
            i % 3 === 0
              ? '#ffffff'
              : i % 2 === 0
                ? baseColor
                : secondaryColor,
          isFlame,
        });
      }

      if (isExpressive) {
        callouts.push({
          x: Math.min(width - 56, Math.max(56, cx)),
          y: strikeY - 28,
          text: 'EXPRESSIVO! ✨',
          color: '#fde047',
          life: 0.78,
          maxLife: 0.78,
          scale: 1.12,
        });
      } else if (isPerfect || isGood) {
        callouts.push({
          x: Math.min(width - 42, Math.max(42, cx)),
          y: strikeY - 24,
          text: isOverdrive && isPerfect ? 'OVERDRIVE!' : isPerfect ? 'PERFECT!' : 'GOOD!',
          color: isOverdrive ? '#fde047' : isPerfect ? '#67e8f9' : '#6ee7b7',
          life: 0.62,
          maxLife: 0.62,
          scale: isPerfect ? 1.05 : 0.92,
        });
      }
    };

    const renderFrame = (frameTs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (frameTs - lastFrameTs) / 1000));
      lastFrameTs = frameTs;

      const {
        song: currentSong,
        layout: currentLayout,
        notationMode: currentNotation,
        themeMode: currentTheme,
        readingAidMode: currentReadingAid,
        waitingMidis: currentWaitingMidis,
        loopRange: currentLoop,
      } = propsRef.current;

      const isArcade = currentTheme === 'arcade';
      const nowMs = currentTimeMsRef.current ?? 0;
      const activeMidis = activeMidisRef.current;
      const scoreState = scoreStateRef.current;
      const evaluatedMap = evaluatedJudgmentsRef.current;

      const geomMap = getKeyboardGeometry(currentLayout);
      const strikeY = height - 4;
      const lookaheadMs = 2600;
      const pxPerMs = (strikeY - 12) / lookaheadMs;

      // Consume queued hit feedback events
      const queue = feedbackQueueRef.current;
      if (queue && queue.length > 0) {
        while (queue.length > 0) {
          const ev = queue.shift();
          if (ev) spawnHitEffects(ev, strikeY);
        }
      }

      const multiplier = scoreState?.effectiveMultiplier ?? 1;
      const isOverdrive = Boolean(scoreState?.isOverdriveActive);
      const palette = getRailPalette(multiplier, isOverdrive);

      // Update FireworksSystem in Arcade mode; clear immediately in Zen mode
      if (!isArcade) {
        fireworks.clear();
        wasOverdrive = false;
        overdriveFireworkTimer = 0;
      } else {
        if (isOverdrive && !wasOverdrive) {
          fireworks.launchSalvo(5, width, height, 'gold-overdrive');
          overdriveFireworkTimer = 0;
        }
        if (isOverdrive) {
          overdriveFireworkTimer += dt;
          if (overdriveFireworkTimer >= 1.4) {
            overdriveFireworkTimer = 0;
            fireworks.launchSalvo(1, width, height, 'gold-overdrive');
          }
        }
        wasOverdrive = isOverdrive;
        fireworks.update(dt);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Obsidian Stage Background + subtle reactive multiplier spotlight
      ctx.fillStyle = '#060913';
      ctx.fillRect(0, 0, width, height);

      const stageGrad = ctx.createRadialGradient(
        width * 0.5,
        strikeY,
        12,
        width * 0.5,
        strikeY,
        Math.max(width * 0.65, height * 0.95),
      );
      stageGrad.addColorStop(0, isArcade ? palette.stageTint : 'rgba(16, 185, 129, 0.05)');
      stageGrad.addColorStop(0.5, isArcade ? palette.stageTint2 : 'rgba(15, 23, 42, 0.03)');
      stageGrad.addColorStop(1, 'rgba(6, 9, 19, 0)');
      ctx.fillStyle = stageGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Vertical Key Columns & Octave Guides (1:1 aligned with Keyboard61)
      for (const bk of geomMap.blackKeys) {
        ctx.fillStyle = 'rgba(2, 6, 18, 0.45)';
        ctx.fillRect(bk.xLeftRatio * width, 0, bk.widthRatio * width, strikeY);
      }

      for (const wk of geomMap.whiteKeys) {
        const x = wk.xLeftRatio * width;
        const isC = wk.midiNote % 12 === 0;
        const isMiddleC = wk.midiNote === 60;

        if (isC) {
          ctx.strokeStyle = isMiddleC
            ? 'rgba(34, 211, 238, 0.24)'
            : 'rgba(148, 163, 184, 0.13)';
          ctx.lineWidth = isMiddleC ? 1.25 : 1;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, strikeY);
          ctx.stroke();

          ctx.fillStyle = isMiddleC ? 'rgba(34, 211, 238, 0.55)' : 'rgba(148, 163, 184, 0.34)';
          ctx.font = '600 9px var(--font-space-grotesk), system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(midiToNoteName(wk.midiNote, currentNotation, true), x + 3, 13);
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.04)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, strikeY);
          ctx.stroke();
        }
      }

      // 2.5 Explorer Mode Waiting Key Beacons (serene cyan guide column pulsing at strike line)
      if (currentWaitingMidis && currentWaitingMidis.size > 0) {
        const pulse = 0.22 + 0.14 * Math.sin(frameTs * 0.006);
        currentWaitingMidis.forEach((midi) => {
          const k = geomMap.byMidi.get(midi);
          if (!k) return;
          const x = k.xLeftRatio * width;
          const w = k.widthRatio * width;
          const waitGrad = ctx.createLinearGradient(0, strikeY, 0, strikeY - height * 0.55);
          waitGrad.addColorStop(0, `rgba(34, 211, 238, ${(pulse + 0.18).toFixed(2)})`);
          waitGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = waitGrad;
          ctx.fillRect(x, strikeY - height * 0.55, w, height * 0.55);
        });
      }

      // 3. Active Key Column Light Beams (from pressed/mic/midi-detected keys)
      if (activeMidis && activeMidis.size > 0) {
        activeMidis.forEach((midi) => {
          const k = geomMap.byMidi.get(midi);
          if (!k) return;
          const x = k.xLeftRatio * width;
          const w = k.widthRatio * width;
          const beamGrad = ctx.createLinearGradient(0, strikeY, 0, strikeY - height * 0.42);
          beamGrad.addColorStop(
            0,
            isOverdrive
              ? 'rgba(251, 191, 36, 0.34)'
              : isArcade
                ? 'rgba(34, 211, 238, 0.28)'
                : 'rgba(16, 185, 129, 0.18)',
          );
          beamGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = beamGrad;
          ctx.fillRect(x, strikeY - height * 0.42, w, height * 0.42);
        });
      }

      // 4. Horizontal Measure Grid Lines & Loop Boundaries
      if (currentSong) {
        for (const m of currentSong.measures) {
          const y = strikeY - (m.startTimeMs - nowMs) * pxPerMs;
          if (y < -20 || y > strikeY + 20) continue;

          const isLoopEdge =
            currentLoop !== null &&
            (m.number === currentLoop.startMeasure || m.number === currentLoop.endMeasure + 1);

          ctx.strokeStyle = isLoopEdge
            ? 'rgba(34, 211, 238, 0.7)'
            : 'rgba(148, 163, 184, 0.14)';
          ctx.lineWidth = isLoopEdge ? 1.8 : 1;
          ctx.beginPath();
          ctx.moveTo(8, y);
          ctx.lineTo(width - 8, y);
          ctx.stroke();

          ctx.fillStyle = isLoopEdge ? 'rgba(34, 211, 238, 0.9)' : 'rgba(148, 163, 184, 0.42)';
          ctx.font = '600 9px var(--font-jetbrains-mono), monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`M${m.number}`, 10, y - 3);
        }

        // 5. Subtle Ghost Backing Notes
        for (const note of currentSong.backingNotes) {
          const noteEnd = note.startTimeMs + note.durationMs;
          if (noteEnd < nowMs - 250 || note.startTimeMs > nowMs + lookaheadMs + 200) continue;
          const k = geomMap.byMidi.get(note.midiNote);
          if (!k) continue;

          const yBottom = strikeY - (note.startTimeMs - nowMs) * pxPerMs;
          const yTop = strikeY - (noteEnd - nowMs) * pxPerMs;
          const clampedBottom = Math.min(strikeY, yBottom);
          const clampedTop = Math.max(-16, yTop);
          const barH = clampedBottom - clampedTop;
          if (barH <= 1) continue;

          const pad = Math.max(1.5, k.widthRatio * width * 0.12);
          const x = k.xLeftRatio * width + pad;
          const w = Math.max(3, k.widthRatio * width - pad * 2);

          drawRoundedRect(ctx, x, clampedTop, w, barH, 4);
          ctx.fillStyle = 'rgba(129, 140, 248, 0.16)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(129, 140, 248, 0.28)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // 6. Playable Falling Notes
        sustainSparkTimer += dt;
        const shouldEmitSustain = isArcade && sustainSparkTimer >= 0.055;
        if (shouldEmitSustain) sustainSparkTimer = 0;

        for (const note of currentSong.playableNotes) {
          const noteEnd = note.startTimeMs + note.durationMs;
          if (noteEnd < nowMs - 300 || note.startTimeMs > nowMs + lookaheadMs + 150) continue;
          const k = geomMap.byMidi.get(note.midiNote);
          if (!k) continue;

          const yBottom = strikeY - (note.startTimeMs - nowMs) * pxPerMs;
          const yTop = strikeY - (noteEnd - nowMs) * pxPerMs;
          const clampedBottom = Math.min(strikeY, yBottom);
          const clampedTop = Math.max(-24, yTop);
          const barH = Math.max(6, clampedBottom - clampedTop);
          if (clampedBottom < 0 || clampedTop > strikeY) continue;

          const judgment = evaluatedMap?.get(note.id);
          const isMissed = judgment === 'MISS';
          const isHit = judgment === 'PERFECT' || judgment === 'GOOD' || judgment === 'OK';
          const isSustainingAtStrike =
            isHit && note.startTimeMs <= nowMs && noteEnd >= nowMs;
          const isWaitingHere =
            Boolean(currentWaitingMidis?.has(note.midiNote)) &&
            !isHit &&
            !isMissed &&
            Math.abs(note.startTimeMs - nowMs) <= 120;

          if (isSustainingAtStrike && shouldEmitSustain && particles.length < MAX_PARTICLES) {
            const cx = k.xCenterRatio * width;
            const colW = k.widthRatio * width;
            particles.push({
              x: cx + (Math.random() - 0.5) * colW * 0.65,
              y: strikeY - 3,
              vx: (Math.random() - 0.5) * 70,
              vy: -95 - Math.random() * 110,
              size: 2.2 + Math.random() * 2.5,
              life: 0.32,
              maxLife: 0.32,
              color: isOverdrive
                ? '#fde047'
                : note.hand === 'left'
                  ? '#e879f9'
                  : '#67e8f9',
              isFlame: true,
            });
          }

          const pad = k.isBlack ? 1 : 1.5;
          const x = k.xLeftRatio * width + pad;
          const w = Math.max(4, k.widthRatio * width - pad * 2);
          const radius = Math.min(6, w * 0.32, barH * 0.35);

          ctx.save();
          drawRoundedRect(ctx, x, clampedTop, w, barH, radius);

          if (isMissed) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
            ctx.lineWidth = 1;
            ctx.stroke();
          } else {
            const grad = ctx.createLinearGradient(x, clampedTop, x, clampedBottom);
            if (isOverdrive && isArcade) {
              if (note.hand === 'right') {
                grad.addColorStop(0, '#fde047');
                grad.addColorStop(0.55, '#38bdf8');
                grad.addColorStop(1, '#fbbf24');
              } else {
                grad.addColorStop(0, '#fbbf24');
                grad.addColorStop(0.6, '#c084fc');
                grad.addColorStop(1, '#f59e0b');
              }
            } else if (note.hand === 'right') {
              if (k.isBlack) {
                grad.addColorStop(0, '#0891b2');
                grad.addColorStop(1, '#059669');
              } else {
                grad.addColorStop(0, '#22d3ee');
                grad.addColorStop(1, '#10b981');
              }
            } else {
              if (k.isBlack) {
                grad.addColorStop(0, '#7c3aed');
                grad.addColorStop(1, '#d97706');
              } else {
                grad.addColorStop(0, '#a78bfa');
                grad.addColorStop(1, '#f59e0b');
              }
            }

            if ((isArcade && (note.isStarPhrase || isSustainingAtStrike)) || isWaitingHere) {
              ctx.shadowColor = isWaitingHere
                ? 'rgba(34, 211, 238, 0.95)'
                : note.isStarPhrase
                  ? 'rgba(251, 191, 36, 0.85)'
                  : isOverdrive
                    ? 'rgba(251, 191, 36, 0.75)'
                    : note.hand === 'right'
                      ? 'rgba(34, 211, 238, 0.65)'
                      : 'rgba(167, 139, 250, 0.65)';
              ctx.shadowBlur = isWaitingHere ? 16 : note.isStarPhrase ? 12 : 10;
            }

            ctx.fillStyle = grad;
            ctx.fill();
            ctx.shadowBlur = 0;

            if (barH > 10 && w > 6) {
              drawRoundedRect(ctx, x + 1.5, clampedTop + 1.5, w - 3, Math.min(6, barH * 0.25), 3);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
              ctx.fill();
            }

            if (isWaitingHere) {
              drawRoundedRect(ctx, x, clampedTop, w, barH, radius);
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 2.4;
              ctx.stroke();
            } else if (note.isStarPhrase) {
              const pulse = 0.7 + 0.3 * Math.sin(frameTs * 0.009);
              drawRoundedRect(ctx, x, clampedTop, w, barH, radius);
              ctx.strokeStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
              ctx.lineWidth = 2;
              ctx.stroke();

              if (barH >= 18 && w >= 12) {
                drawFourPointStar(ctx, x + w / 2, clampedTop + Math.min(11, barH * 0.35), 4.8, 2);
                ctx.fillStyle = '#fef08a';
                ctx.fill();
              }
            } else {
              drawRoundedRect(ctx, x, clampedTop, w, barH, radius);
              ctx.strokeStyle = isSustainingAtStrike
                ? 'rgba(255, 255, 255, 0.9)'
                : k.isBlack
                  ? 'rgba(255, 255, 255, 0.35)'
                  : 'rgba(255, 255, 255, 0.22)';
              ctx.lineWidth = isSustainingAtStrike ? 1.8 : 1;
              ctx.stroke();
            }

            // Gradual Sight-Reading Aid (Phase 3): 'all' | 'ledger-only' | 'off'
            const showLabel =
              currentReadingAid === 'all' ||
              (currentReadingAid === 'ledger-only' &&
                isLedgerLineMidi(note.midiNote, note.hand));

            if (showLabel && barH >= 20 && w >= 13) {
              const label = midiToNoteName(note.midiNote, currentNotation, false);
              ctx.fillStyle =
                currentReadingAid === 'ledger-only' ? '#02131d' : '#04111c';
              ctx.font = `700 ${w >= 20 ? 10 : 8.5}px var(--font-space-grotesk), system-ui, sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'bottom';
              ctx.fillText(label, x + w / 2, clampedBottom - 3);
            }
          }
          ctx.restore();
        }
      }

      // 7. Column Flares on Hits
      for (let i = flares.length - 1; i >= 0; i--) {
        const fl = flares[i];
        fl.life -= dt;
        if (fl.life <= 0) {
          flares.splice(i, 1);
          continue;
        }
        const alpha = (fl.life / fl.maxLife) * fl.intensity;
        const flareH = height * (isArcade ? 0.55 : 0.25);
        const fGrad = ctx.createLinearGradient(0, strikeY, 0, strikeY - flareH);
        fGrad.addColorStop(0, fl.color);
        fGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillStyle = fGrad;
        ctx.fillRect(fl.x - 2, strikeY - flareH, fl.width + 4, flareH);
        ctx.restore();
      }

      // 8. Strike Line Horizon
      const lineGrad = ctx.createLinearGradient(0, 0, width, 0);
      lineGrad.addColorStop(0, palette.primary);
      lineGrad.addColorStop(0.5, palette.secondary);
      lineGrad.addColorStop(1, palette.primary);
      ctx.save();
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = isOverdrive && isArcade ? 3 : 2;
      if (isArcade) {
        ctx.shadowColor = palette.glow;
        ctx.shadowBlur = isOverdrive ? 14 : 8;
      }
      ctx.beginPath();
      ctx.moveTo(0, strikeY);
      ctx.lineTo(width, strikeY);
      ctx.stroke();
      ctx.restore();

      // 9. Strike Rings & Upward Shockwave Arcs (Arcade)
      if (isArcade) {
        for (let i = rings.length - 1; i >= 0; i--) {
          const rg = rings[i];
          rg.life -= dt;
          if (rg.life <= 0) {
            rings.splice(i, 1);
            continue;
          }
          const progress = 1 - rg.life / rg.maxLife;
          const r = rg.radius + (rg.maxRadius - rg.radius) * progress;
          ctx.save();
          ctx.globalAlpha = (1 - progress) * 0.8;
          ctx.strokeStyle = rg.color;
          ctx.lineWidth = 2.2 * (1 - progress * 0.6);
          ctx.beginPath();
          ctx.ellipse(rg.x, rg.y, r, r * 0.36, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life -= dt;
          if (sw.life <= 0) {
            shockwaves.splice(i, 1);
            continue;
          }
          const progress = 1 - sw.life / sw.maxLife;
          const r = sw.radius + (sw.maxRadius - sw.radius) * progress;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (1 - progress) * 0.72;
          ctx.strokeStyle = sw.color;
          ctx.lineWidth = 2.8 * (1 - progress * 0.65);
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, r, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 10. Twin-Layer Hit Flames & Spark Particles (Arcade)
      if (isArcade && particles.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life -= dt;
          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += (p.isFlame ? -55 : 280) * dt;
          p.vx *= 0.96;

          const ratio = Math.max(0, p.life / p.maxLife);
          ctx.globalAlpha = ratio * (p.isFlame ? 0.88 : 0.95);

          if (p.isFlame) {
            const rad = p.size * (0.55 + ratio * 0.9);
            const g = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, rad * 2.1);
            g.addColorStop(0, '#ffffff');
            g.addColorStop(0.32, p.color);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, rad * 1.5, rad * 2.3, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * ratio, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 10.5 Fireworks Concert FX Layer (Arcade only — behind floating callouts!)
      if (isArcade) {
        fireworks.draw(ctx);
      }

      // 11. Floating Hit Callouts ("PERFECT!", "GOOD!", "EXPRESSIVO! ✨")
      if (isArcade && callouts.length > 0) {
        for (let i = callouts.length - 1; i >= 0; i--) {
          const c = callouts[i];
          c.life -= dt;
          if (c.life <= 0) {
            callouts.splice(i, 1);
            continue;
          }
          c.y -= 42 * dt;
          const progress = 1 - c.life / c.maxLife;
          const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, (1 - progress) / 0.8);

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = `800 ${Math.round(12 * c.scale)}px var(--font-space-grotesk), system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(0,0,0,0.85)';
          ctx.shadowBlur = 6;
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, c.x, c.y);
          ctx.restore();
        }
      }

      // 12. Guitar Hero Side Highway Rails (1x -> 2x -> 3x -> 4x -> OVERDRIVE 8x)
      const railW = isArcade ? (isOverdrive ? 6 : multiplier >= 3 ? 5 : 4) : 2;
      const railGrad = ctx.createLinearGradient(0, 0, 0, strikeY);
      railGrad.addColorStop(0, palette.secondary);
      railGrad.addColorStop(0.5, palette.primary);
      railGrad.addColorStop(1, palette.secondary);

      ctx.save();
      if (isArcade) {
        ctx.shadowColor = palette.glow;
        ctx.shadowBlur = isOverdrive ? 18 : multiplier >= 2 ? 12 : 6;
      }
      ctx.fillStyle = railGrad;
      ctx.fillRect(0, 0, railW, strikeY);
      ctx.fillRect(width - railW, 0, railW, strikeY);

      if (isArcade && isOverdrive) {
        const phase = (frameTs * 0.22) % Math.max(120, height);
        const pulseH = 75;
        for (const offset of [0, height * 0.5]) {
          const py = strikeY - ((phase + offset) % (height + pulseH));
          const pGrad = ctx.createLinearGradient(0, py, 0, py + pulseH);
          pGrad.addColorStop(0, 'rgba(255,255,255,0)');
          pGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
          pGrad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = pGrad;
          ctx.fillRect(0, py, railW + 2, pulseH);
          ctx.fillRect(width - railW - 2, py, railW + 2, pulseH);
        }
      }
      ctx.restore();

      ctx.restore();

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [currentTimeMsRef, activeMidisRef, scoreStateRef, feedbackQueueRef, evaluatedJudgmentsRef]);

  const isWaiting = practiceMode === 'explorer' && Boolean(waitingMidis && waitingMidis.size > 0);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#060913] no-select"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Concert Replay Mode Banner (Phase 4) */}
      {isReplaying && (
        <div className="absolute top-3 right-3 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-r from-violet-600/90 via-indigo-600/90 to-cyan-600/90 border border-cyan-300/60 shadow-[0_0_24px_rgba(34,211,238,0.45)] backdrop-blur-md">
          <Film className="w-3.5 h-3.5 text-amber-200 animate-pulse" />
          <span className="font-display font-extrabold text-[11px] sm:text-xs tracking-wider uppercase text-white">
            🎬 REPLAY DO CONCERTO
          </span>
          {onStopReplay && (
            <button
              type="button"
              onClick={onStopReplay}
              className="ml-1 flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/60 hover:bg-slate-950/85 text-cyan-100 text-[10px] font-display font-bold transition cursor-pointer"
            >
              <X className="w-3 h-3" />
              Encerrar Replay
            </button>
          )}
        </div>
      )}

      {/* Explorer Wait Mode Calm Prompt (Phase 3) */}
      {isWaiting && !isReplaying && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#091529]/90 border border-cyan-400/60 text-cyan-100 shadow-[0_0_22px_rgba(34,211,238,0.3)] backdrop-blur-md">
          <Compass className="w-3.5 h-3.5 text-cyan-300 animate-pulse" />
          <span className="font-display font-semibold text-xs">
            Explorador: Toque as teclas iluminadas
          </span>
        </div>
      )}

      {/* Milestone Callout Banner (Guitar Hero Streak / Overdrive / Full Combo) */}
      {milestoneBanner && !isWaiting && (
        <div
          key={milestoneBanner}
          className={`pointer-events-none absolute top-3 left-1/2 z-20 animate-milestone-pop px-4 py-1.5 rounded-full border backdrop-blur-md font-display font-bold tracking-wider uppercase text-xs sm:text-sm shadow-2xl ${
            themeMode === 'arcade'
              ? 'bg-gradient-to-r from-amber-500/25 via-cyan-500/25 to-violet-500/25 border-amber-300/60 text-amber-100 shadow-[0_0_24px_rgba(251,191,36,0.45)]'
              : 'bg-slate-900/80 border-emerald-400/40 text-emerald-200'
          }`}
        >
          {milestoneBanner}
        </div>
      )}

      {/* 4-Beat Count-In Overlay */}
      {countInBeat !== null && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#060913]/30 backdrop-blur-[1px]">
          <div className="flex flex-col items-center gap-2">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-cyan-300/80 bg-[#0b1328]/85 shadow-[0_0_32px_rgba(34,211,238,0.5)] flex items-center justify-center">
              <span className="font-display font-extrabold text-4xl sm:text-5xl text-cyan-200">
                {countInBeat}
              </span>
            </div>
            <span className="font-display text-xs uppercase tracking-[0.22em] text-cyan-200/90 bg-[#060913]/75 px-3 py-0.5 rounded-full border border-cyan-400/30">
              {isReplaying ? 'Iniciando Replay...' : 'Prepare-se...'}
            </span>
          </div>
        </div>
      )}

      {/* Empty state if song is still loading */}
      {!song && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-700/60 text-slate-300 text-sm">
            Carregando partitura...
          </div>
        </div>
      )}
    </div>
  );
};

export default WaterfallHighway;
