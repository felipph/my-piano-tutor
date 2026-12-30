'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import {
  Award,
  Film,
  Flame,
  Library,
  Repeat,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import {
  DifficultyLevel,
  GameScoreState,
  MeasurePerformance,
  PerformanceRank,
  SongDocument,
  VisualThemeMode,
} from '@/types/music';
import { FireworksSystem, type FireworkPalette } from './fireworks-fx';
import { LoopRange } from './WaterfallHighway';

export interface SavedPersonalBest {
  score: number;
  rank: PerformanceRank;
  accuracyPercent: number;
  maxStreak: number;
}

function getRankVisuals(rank: PerformanceRank) {
  switch (rank) {
    case 'S+':
      return {
        gradient: 'from-amber-200 via-yellow-300 to-cyan-300',
        glow: 'shadow-[0_0_48px_rgba(251,191,36,0.6)] border-amber-300/80',
        headline: 'PERFORMANCE LENDÁRIA!',
        subline: 'Domínio absoluto no palco — digno de um concerto!',
      };
    case 'S':
      return {
        gradient: 'from-amber-300 via-yellow-400 to-orange-300',
        glow: 'shadow-[0_0_38px_rgba(251,191,36,0.45)] border-amber-400/70',
        headline: 'ESPETACULAR! VOCÊ ARRASOU!',
        subline: 'Ritmo afiado e controle incrível nas teclas!',
      };
    case 'A':
      return {
        gradient: 'from-emerald-300 via-cyan-300 to-teal-300',
        glow: 'shadow-[0_0_34px_rgba(16,185,129,0.4)] border-emerald-400/70',
        headline: 'EXCELENTE TOCADA!',
        subline: 'Você está muito perto do Rank S — continue nesse ritmo!',
      };
    case 'B':
      return {
        gradient: 'from-cyan-300 via-sky-300 to-indigo-300',
        glow: 'shadow-[0_0_30px_rgba(34,211,238,0.35)] border-cyan-400/60',
        headline: 'MUITO BOM! EVOLUINDO RÁPIDO!',
        subline: 'Experimente treinar os trechos em âmbar no mapa abaixo.',
      };
    default:
      return {
        gradient: 'from-violet-300 via-indigo-300 to-cyan-300',
        glow: 'shadow-[0_0_28px_rgba(139,92,246,0.35)] border-violet-400/60',
        headline: 'ÓTIMO AQUECIMENTO!',
        subline: 'Cada tentativa fortalece sua memória muscular — escolha um trecho para treinar!',
      };
  }
}

export interface ResultsModalProps {
  open: boolean;
  song: SongDocument | null;
  level: DifficultyLevel;
  themeMode?: VisualThemeMode;
  scoreState: GameScoreState;
  personalBest: SavedPersonalBest | null;
  isNewBest: boolean;
  hasReplay?: boolean;
  onWatchReplay?: () => void;
  onReplay: () => void;
  onPracticeLoop: (range: LoopRange) => void;
  onOpenSongDrawer: () => void;
  onClose: () => void;
}

const VICTORY_PALETTES: FireworkPalette[] = [
  'rainbow',
  'gold-overdrive',
  'emerald-cyan',
  'violet-gold',
];

export const ResultsModal: React.FC<ResultsModalProps> = ({
  open,
  song,
  level,
  themeMode = 'arcade',
  scoreState,
  personalBest,
  isNewBest,
  hasReplay = false,
  onWatchReplay,
  onReplay,
  onPracticeLoop,
  onOpenSongDrawer,
  onClose,
}) => {
  const fireworksCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const shouldCelebrateFireworks =
    open &&
    Boolean(song) &&
    themeMode === 'arcade' &&
    (scoreState.rank === 'S+' ||
      scoreState.rank === 'S' ||
      scoreState.rank === 'A' ||
      scoreState.accuracyPercent >= 75);

  useEffect(() => {
    if (!shouldCelebrateFireworks) return;
    const canvas = fireworksCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth || 1024;
    let height = window.innerHeight || 640;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    resize();
    window.addEventListener('resize', resize);

    const fireworks = new FireworksSystem(420);
    const initialCount = scoreState.rank === 'S+' ? 6 : scoreState.rank === 'S' ? 5 : 4;
    const initialPalette: FireworkPalette =
      scoreState.rank === 'S+' || scoreState.rank === 'S' ? 'gold-overdrive' : 'rainbow';
    fireworks.launchSalvo(initialCount, width, height, initialPalette);

    let rafId = 0;
    let lastTs = performance.now();
    let salvoTimer = 0;
    let paletteIdx = 0;

    const tick = (nowTs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowTs - lastTs) / 1000));
      lastTs = nowTs;
      salvoTimer += dt;

      if (salvoTimer >= 1.2) {
        salvoTimer = 0;
        const palette = VICTORY_PALETTES[paletteIdx % VICTORY_PALETTES.length];
        paletteIdx++;
        fireworks.launchSalvo(scoreState.rank === 'S+' ? 3 : 2, width, height, palette);
      }

      fireworks.update(dt);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);
      fireworks.draw(ctx);
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      fireworks.clear();
    };
  }, [shouldCelebrateFireworks, scoreState.rank]);
  const { measureRows, toughestLoop } = useMemo(() => {
    if (!song) {
      return { measureRows: [] as MeasurePerformance[], toughestLoop: null as LoopRange | null };
    }

    const rows: MeasurePerformance[] = song.measures.map((m) => {
      const stat = scoreState.measureStats[m.number];
      if (stat) return stat;
      return {
        measureNumber: m.number,
        totalNotes: 0,
        hitNotes: 0,
        perfectNotes: 0,
        accuracyRatio: 1,
      };
    });

    const totalMeasures = rows.length;
    if (totalMeasures === 0) {
      return { measureRows: rows, toughestLoop: null };
    }

    const windowSize = Math.min(4, totalMeasures);
    let worstStart = 1;
    let worstScore = Infinity;

    for (let i = 0; i <= totalMeasures - windowSize; i++) {
      let notesSum = 0;
      let hitSum = 0;
      for (let j = i; j < i + windowSize; j++) {
        notesSum += rows[j].totalNotes;
        hitSum += rows[j].hitNotes;
      }
      if (notesSum === 0) continue;
      const ratio = hitSum / notesSum;
      if (ratio < worstScore) {
        worstScore = ratio;
        worstStart = rows[i].measureNumber;
      }
    }

    const toughest: LoopRange = {
      startMeasure: worstStart,
      endMeasure: Math.min(totalMeasures, worstStart + windowSize - 1),
    };

    return { measureRows: rows, toughestLoop: toughest };
  }, [song, scoreState.measureStats]);

  if (!open || !song) return null;

  const rankVis = getRankVisuals(scoreState.rank);
  const totalMeasures = song.measures.length;
  const expressiveHits = scoreState.expressiveHits ?? 0;

  const handleClickMeasure = (measureNumber: number) => {
    const windowSize = Math.min(4, totalMeasures);
    const startMeasure = Math.max(1, Math.min(measureNumber, totalMeasures - windowSize + 1));
    const endMeasure = Math.min(totalMeasures, startMeasure + windowSize - 1);
    onPracticeLoop({ startMeasure, endMeasure });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040710]/85 backdrop-blur-md p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Resultado da Performance"
    >
      {/* Victory Fireworks Canvas behind modal card in Arcade mode */}
      {shouldCelebrateFireworks && (
        <canvas
          ref={fireworksCanvasRef}
          className="pointer-events-none fixed inset-0 z-0 w-full h-full"
          aria-hidden="true"
        />
      )}

      <div className="relative z-10 w-full max-w-3xl rounded-2xl bg-gradient-to-b from-[#0d152b]/95 to-[#070b17]/95 border border-slate-700/80 shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden my-auto">
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-400" />

        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
          aria-label="Fechar"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 max-h-[90dvh] overflow-y-auto studio-scroll">
          {/* Header + Rank Emblem */}
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            <div
              className={`animate-rank-burst relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-2 bg-[#080e1f] flex flex-col items-center justify-center shrink-0 ${rankVis.glow}`}
            >
              <span className="text-[10px] font-display uppercase tracking-[0.2em] text-slate-400">
                Rank
              </span>
              <span
                className={`font-display font-black text-5xl sm:text-6xl leading-none bg-gradient-to-br ${rankVis.gradient} bg-clip-text text-transparent`}
              >
                {scoreState.rank}
              </span>
            </div>

            <div className="flex-1 text-center sm:text-left space-y-1.5">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-slate-800/90 border border-slate-700 text-[11px] font-display font-semibold text-cyan-200">
                  Nível {level}
                </span>
                {isNewBest && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-[11px] font-display font-bold animate-pulse">
                    <Sparkles className="w-3 h-3" />
                    NOVO RECORDE PESSOAL!
                  </span>
                )}
                {expressiveHits > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-300/50 text-violet-100 text-[11px] font-display font-semibold">
                    ✨ {expressiveHits} Expressivas MIDI
                  </span>
                )}
              </div>

              <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
                {rankVis.headline}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300">
                <span className="font-semibold text-cyan-200">{song.title}</span> — {rankVis.subline}
              </p>
            </div>
          </div>

          {/* Core Stats Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-display uppercase tracking-wider">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                Pontuação
              </div>
              <div className="mt-1 font-mono-num text-xl sm:text-2xl font-extrabold text-white">
                {scoreState.score.toLocaleString('pt-BR')}
              </div>
              {personalBest && (
                <div className="text-[10px] text-slate-400 font-mono-num mt-0.5">
                  Recorde: {personalBest.score.toLocaleString('pt-BR')} ({personalBest.rank})
                </div>
              )}
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-display uppercase tracking-wider">
                <Award className="w-3.5 h-3.5 text-emerald-400" />
                Precisão
              </div>
              <div className="mt-1 font-mono-num text-xl sm:text-2xl font-extrabold text-emerald-300">
                {Math.round(scoreState.accuracyPercent)}%
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {scoreState.counts.PERFECT + scoreState.counts.GOOD + scoreState.counts.OK}/
                {Math.max(1, scoreState.totalPlayableNotes)} notas
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-display uppercase tracking-wider">
                <Flame className="w-3.5 h-3.5 text-cyan-400" />
                Maior Combo
              </div>
              <div className="mt-1 font-mono-num text-xl sm:text-2xl font-extrabold text-cyan-300">
                {scoreState.maxStreak}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">notas seguidas</div>
            </div>

            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5 flex flex-col justify-center gap-1 text-[11px] font-mono-num">
              <div className="flex items-center justify-between">
                <span className="text-cyan-300 font-semibold">PERFECT</span>
                <span className="text-slate-100 font-bold">{scoreState.counts.PERFECT}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-emerald-300 font-semibold">GOOD</span>
                <span className="text-slate-100 font-bold">{scoreState.counts.GOOD}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-amber-300 font-semibold">OK</span>
                <span className="text-slate-100 font-bold">{scoreState.counts.OK}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 font-semibold">PASSOU</span>
                <span className="text-slate-400 font-bold">{scoreState.counts.MISS}</span>
              </div>
            </div>
          </div>

          {/* Mapa Térmico dos Compassos */}
          <div className="rounded-xl bg-[#090f20] border border-slate-800 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-xs sm:text-sm text-slate-100">
                  Mapa Térmico dos Compassos
                </h3>
                <p className="text-[11px] text-slate-400">
                  Toque em qualquer compasso para treinar aquele trecho em loop A–B.
                </p>
              </div>
              <div className="flex items-center gap-2.5 text-[10px] text-slate-300">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
                  ≥90%
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400" />
                  ≥75%
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
                  Treinar
                </span>
              </div>
            </div>

            <div className="grid grid-cols-8 sm:grid-cols-12 md:grid-cols-16 gap-1.5">
              {measureRows.map((m) => {
                const pct = Math.round(m.accuracyRatio * 100);
                const isEmpty = m.totalNotes === 0;
                const colorCls = isEmpty
                  ? 'bg-slate-800/70 border-slate-700/60 text-slate-500'
                  : m.accuracyRatio >= 0.9
                    ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100 hover:bg-emerald-500/40'
                    : m.accuracyRatio >= 0.75
                      ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100 hover:bg-cyan-500/40'
                      : 'bg-amber-500/25 border-amber-400/65 text-amber-100 hover:bg-amber-500/40';

                return (
                  <button
                    key={m.measureNumber}
                    type="button"
                    onClick={() => handleClickMeasure(m.measureNumber)}
                    title={
                      isEmpty
                        ? `Compasso ${m.measureNumber} (pausa)`
                        : `Compasso ${m.measureNumber}: ${pct}% (${m.hitNotes}/${m.totalNotes}) — Clique para treinar em loop`
                    }
                    className={`group flex flex-col items-center justify-center py-1.5 rounded-lg border transition cursor-pointer ${colorCls}`}
                  >
                    <span className="font-mono-num text-[10px] font-bold leading-none">
                      {m.measureNumber}
                    </span>
                    <span className="font-mono-num text-[8px] opacity-80 mt-0.5">
                      {isEmpty ? '—' : `${pct}%`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {hasReplay && onWatchReplay && (
                <button
                  type="button"
                  onClick={onWatchReplay}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-cyan-300 hover:from-amber-300 hover:to-cyan-200 text-slate-950 font-display font-extrabold text-xs sm:text-sm shadow-[0_0_24px_rgba(251,191,36,0.38)] transition cursor-pointer"
                >
                  <Film className="w-4 h-4" />
                  <span>▶ Assistir Meu Replay</span>
                </button>
              )}

              {toughestLoop && (
                <button
                  type="button"
                  onClick={() => onPracticeLoop(toughestLoop)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-display font-extrabold text-xs sm:text-sm shadow-lg transition cursor-pointer"
                >
                  <Repeat className="w-4 h-4" />
                  <span>
                    Treinar Trecho (M{toughestLoop.startMeasure}–M{toughestLoop.endMeasure})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onReplay}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display font-bold text-xs sm:text-sm transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-cyan-300" />
                <span>Tocar Novamente</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenSongDrawer}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 font-display font-semibold text-xs sm:text-sm transition cursor-pointer"
            >
              <Library className="w-4 h-4 text-violet-400" />
              <span>Trocar Música</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResultsModal;
