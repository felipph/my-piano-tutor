'use client';

import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Compass,
  Flame,
  Gauge,
  GitFork,
  LayoutPanelTop,
  Minus,
  Music,
  Plus,
  Repeat,
  Rocket,
  SlidersHorizontal,
  Sparkles,
  Usb,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AudioGuideMode,
  DifficultyLevel,
  MidiDeviceInfo,
  NoteNotationMode,
  PracticePlayMode,
  ReadingAidMode,
  VisualThemeMode,
} from '@/types/music';
import { StageViewMode } from './GuitarHeroHud';
import { LoopRange } from './WaterfallHighway';

export interface TouchSettingsModalProps {
  open: boolean;
  totalMeasures: number;
  currentSongTitle?: string;
  level: DifficultyLevel;
  playbackRate: number;
  practiceMode: PracticePlayMode;
  audioGuideMode: AudioGuideMode;
  viewMode: StageViewMode;
  readingAidMode: ReadingAidMode;
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  loopRange: LoopRange | null;
  isMidiSupported: boolean;
  isMidiConnected: boolean;
  midiDevices: MidiDeviceInfo[];
  onChangeLevel: (lvl: DifficultyLevel) => void;
  onChangePlaybackRate: (rate: number) => void;
  onChangePracticeMode: (mode: PracticePlayMode) => void;
  onChangeAudioGuideMode: (mode: AudioGuideMode) => void;
  onChangeViewMode: (mode: StageViewMode) => void;
  onChangeReadingAidMode: (mode: ReadingAidMode) => void;
  onToggleNotation: () => void;
  onToggleTheme: () => void;
  onToggleMidi: () => void;
  onApplyLoop: (range: LoopRange) => void;
  onClearLoop: () => void;
  onForkCurrentSong?: () => void;
  onClose: () => void;
}

const LEVEL_CARDS: Array<{
  level: DifficultyLevel;
  title: string;
  desc: string;
}> = [
  { level: 1, title: 'Nível 1', desc: 'Melodia (com base)' },
  { level: 2, title: 'Nível 2', desc: 'Mão Direita Completa' },
  { level: 3, title: 'Nível 3', desc: 'Duas Mãos (Base)' },
  { level: 4, title: 'Nível 4', desc: 'Mestre (Original)' },
];

export const TouchSettingsModal: React.FC<TouchSettingsModalProps> = ({
  open,
  totalMeasures,
  currentSongTitle,
  level,
  playbackRate,
  practiceMode,
  audioGuideMode,
  viewMode,
  readingAidMode,
  notationMode,
  themeMode,
  loopRange,
  isMidiSupported,
  isMidiConnected,
  midiDevices,
  onChangeLevel,
  onChangePlaybackRate,
  onChangePracticeMode,
  onChangeAudioGuideMode,
  onChangeViewMode,
  onChangeReadingAidMode,
  onToggleNotation,
  onToggleTheme,
  onToggleMidi,
  onApplyLoop,
  onClearLoop,
  onForkCurrentSong,
  onClose,
}) => {
  const maxMeasure = Math.max(1, totalMeasures);
  const [draftStart, setDraftStart] = useState<number>(loopRange?.startMeasure ?? 1);
  const [draftEnd, setDraftEnd] = useState<number>(
    loopRange?.endMeasure ?? Math.min(4, maxMeasure),
  );
  const [lastNormalPct, setLastNormalPct] = useState<number>(100);

  const isBoostActive = playbackRate >= 1.15;
  const currentPct = Math.round(playbackRate * 100);
  const sliderPct = isBoostActive ? 100 : Math.min(100, Math.max(50, currentPct));
  const fillPercent = ((sliderPct - 50) / 50) * 100;

  useEffect(() => {
    if (playbackRate <= 1.01) {
      setLastNormalPct(Math.min(100, Math.max(50, Math.round(playbackRate * 100))));
    }
  }, [playbackRate]);

  useEffect(() => {
    if (!open) return;
    setDraftStart(loopRange ? Math.min(loopRange.startMeasure, maxMeasure) : 1);
    setDraftEnd(
      loopRange ? Math.min(loopRange.endMeasure, maxMeasure) : Math.min(4, maxMeasure),
    );
  }, [open, loopRange, maxMeasure]);

  if (!open) return null;

  const stepStart = (delta: number) => {
    const next = Math.max(1, Math.min(maxMeasure, draftStart + delta));
    setDraftStart(next);
    if (next > draftEnd) setDraftEnd(next);
  };

  const stepEnd = (delta: number) => {
    const next = Math.max(draftStart, Math.min(maxMeasure, draftEnd + delta));
    setDraftEnd(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030611]/86 backdrop-blur-md p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes de Prática e Estúdio"
    >
      <div className="relative w-full max-w-3xl rounded-2xl bg-gradient-to-b from-[#0d162e] to-[#070b17] border border-cyan-500/30 shadow-[0_24px_90px_rgba(0,0,0,0.9)] overflow-hidden my-auto flex flex-col max-h-[94dvh]">
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-400 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-800 bg-[#080e1f] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
              <SlidersHorizontal className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base sm:text-lg text-white">
                Ajustes do Palco
              </h2>
              <p className="text-xs text-slate-400">
                Botões grandes feitos para toque rápido no tablet e celular
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            aria-label="Fechar ajustes"
          >
            <X className="w-5 h-5" />
            <span className="hidden sm:inline">Fechar</span>
          </button>
        </div>

        {/* Scrollable Finger-First Controls Grid */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-5">
          {/* 1. Difficulty Level (4 Big Touch Cards) */}
          <section className="space-y-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Music className="w-4 h-4" />
              Nível da Música
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {LEVEL_CARDS.map((card) => {
                const active = level === card.level;
                return (
                  <button
                    key={card.level}
                    type="button"
                    onClick={() => onChangeLevel(card.level)}
                    className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-center ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_18px_rgba(34,211,238,0.22)]'
                        : 'bg-slate-900/80 hover:bg-slate-800/80 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="font-display font-extrabold text-sm">{card.title}</span>
                    <span className="text-xs text-slate-300/85">{card.desc}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Smooth 50%-100% Touch Speed Slider + 🚀 120% BOOST + Practice Mode */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Speed Touch Slider + 120% Boost */}
            <section className="lg:col-span-7 rounded-2xl bg-[#080f22] border border-slate-800 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4" />
                  Velocidade (Andamento)
                </h3>

                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono-num text-lg font-extrabold px-2.5 py-0.5 rounded-lg border ${
                      isBoostActive
                        ? 'bg-amber-400/20 border-amber-300/70 text-amber-200'
                        : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                    }`}
                  >
                    {isBoostActive ? '🚀 120%' : `${currentPct}%`}
                  </span>

                  <button
                    type="button"
                    onClick={() => onChangePlaybackRate(1.0)}
                    disabled={Math.abs(playbackRate - 1.0) < 0.01}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-800/90 hover:bg-slate-700 disabled:opacity-45 border border-slate-700 text-xs font-display font-bold text-slate-100 transition cursor-pointer disabled:cursor-default"
                  >
                    100% Normal
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {/* 48px Touch Slider Zone */}
                <div className="flex-1 space-y-0.5">
                  <div className="relative h-12 flex items-center">
                    {/* Track Background + Active Neon Fill */}
                    <div className="pointer-events-none absolute left-0 right-0 h-3 rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-100 ${
                          isBoostActive
                            ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400'
                            : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                        }`}
                        style={{ width: `${fillPercent}%` }}
                      />
                    </div>

                    <input
                      type="range"
                      min={50}
                      max={100}
                      step={5}
                      value={sliderPct}
                      aria-label="Velocidade da música em porcentagem"
                      onChange={(e) => {
                        const pct = Number(e.target.value);
                        setLastNormalPct(pct);
                        onChangePlaybackRate(pct / 100);
                      }}
                      className="touch-speed-slider relative z-10"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 px-1">
                    <span>50%</span>
                    <span>75%</span>
                    <span>100%</span>
                  </div>
                </div>

                {/* Prominent Glowing 🚀 120% BOOST Toggle Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (isBoostActive) {
                      onChangePlaybackRate(lastNormalPct / 100);
                    } else {
                      onChangePlaybackRate(1.2);
                    }
                  }}
                  className={`min-h-[52px] px-4 rounded-xl border font-display text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0 ${
                    isBoostActive
                      ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 border-amber-200 text-slate-950 animate-overdrive-pulse shadow-[0_0_24px_rgba(251,191,36,0.7)]'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/55 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.2)]'
                  }`}
                >
                  <Rocket className="w-4 h-4 shrink-0" />
                  <span>🚀 120% BOOST</span>
                </button>
              </div>
            </section>

            {/* Practice Play Mode */}
            <section className="lg:col-span-5 rounded-2xl bg-[#080f22] border border-slate-800 p-3.5 space-y-2.5 flex flex-col justify-center">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Compass className="w-4 h-4" />
                Modo de Prática
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onChangePracticeMode('performance')}
                  className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                    practiceMode === 'performance'
                      ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                      : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                  }`}
                >
                  <Flame className="w-5 h-5 text-amber-400 shrink-0" />
                  <div className="leading-tight">
                    <div className="font-display font-bold text-sm">Fluxo</div>
                    <div className="text-[11px] opacity-80">Ritmo contínuo</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangePracticeMode('explorer')}
                  className={`min-h-[54px] px-3 py-2 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                    practiceMode === 'explorer'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                  }`}
                >
                  <Compass className="w-5 h-5 text-cyan-300 shrink-0" />
                  <div className="leading-tight">
                    <div className="font-display font-bold text-sm">Explorador</div>
                    <div className="text-[11px] opacity-80">Espera a nota</div>
                  </div>
                </button>
              </div>
            </section>
          </div>

          {/* 3. Internal Piano Audio Guide Mode + Stage View */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Som do Piano Interno */}
            <section className="space-y-2">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Volume2 className="w-4 h-4" />
                Som do Piano Interno
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'guide-and-backing', label: 'Guia + Base', icon: '🔊' },
                    { id: 'backing-only', label: 'Só Base', icon: '🎹' },
                    { id: 'muted', label: 'Mudo', icon: '🔇' },
                  ] as Array<{ id: AudioGuideMode; label: string; icon: string }>
                ).map((opt) => {
                  const active = audioGuideMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeAudioGuideMode(opt.id)}
                      className={`min-h-[52px] px-2.5 py-2 rounded-xl border font-display text-xs sm:text-sm font-bold transition cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                      }`}
                    >
                      <span className="text-base leading-none">{opt.icon}</span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Stage View */}
            <section className="space-y-2">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                <LayoutPanelTop className="w-4 h-4" />
                Visão do Palco
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'hybrid', label: 'Híbrido' },
                    { id: 'waterfall', label: 'Só Waterfall' },
                    { id: 'sheet', label: 'Só Partitura' },
                  ] as Array<{ id: StageViewMode; label: string }>
                ).map((opt) => {
                  const active = viewMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeViewMode(opt.id)}
                      className={`min-h-[52px] px-2.5 py-2 rounded-xl border font-display text-xs sm:text-sm font-bold transition cursor-pointer ${
                        active
                          ? 'bg-violet-500/25 border-violet-400 text-violet-100'
                          : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 4. Big Finger Stepper Loop A–B (NO tiny number inputs!) */}
          <section className="rounded-2xl bg-[#080f22] border border-slate-800 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Repeat className="w-4 h-4" />
                Loop de Treino (Compassos A–B)
              </h3>
              <span className="text-xs font-mono-num text-slate-400">
                Total: {maxMeasure} compassos
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Compasso Inicial */}
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/90 border border-slate-800 p-2">
                <button
                  type="button"
                  onClick={() => stepStart(-1)}
                  className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Diminuir compasso inicial"
                >
                  <Minus className="w-5 h-5" />
                </button>
                <div className="text-center">
                  <div className="text-[11px] text-slate-400 font-display">Início</div>
                  <div className="font-mono-num font-extrabold text-base text-cyan-200">
                    M{draftStart}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => stepStart(1)}
                  className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Aumentar compasso inicial"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>

              {/* Compasso Final */}
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/90 border border-slate-800 p-2">
                <button
                  type="button"
                  onClick={() => stepEnd(-1)}
                  className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Diminuir compasso final"
                >
                  <Minus className="w-5 h-5" />
                </button>
                <div className="text-center">
                  <div className="text-[11px] text-slate-400 font-display">Fim</div>
                  <div className="font-mono-num font-extrabold text-base text-cyan-200">
                    M{draftEnd}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => stepEnd(1)}
                  className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Aumentar compasso final"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onApplyLoop({ startMeasure: draftStart, endMeasure: draftEnd });
                  onClose();
                }}
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-display font-extrabold text-sm transition cursor-pointer"
              >
                Ativar Loop (M{draftStart}–M{draftEnd})
              </button>
              {loopRange && (
                <button
                  type="button"
                  onClick={() => {
                    onClearLoop();
                    onClose();
                  }}
                  className="min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-display font-bold text-sm transition cursor-pointer"
                >
                  Limpar Loop
                </button>
              )}
            </div>
          </section>

          {/* 5. Gradual Reading Aids */}
          <section className="space-y-2">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
              <BookOpen className="w-4 h-4" />
              Dicas de Leitura nas Notas
            </h3>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'ledger-only', label: 'Linhas Suplementares' },
                  { id: 'all', label: 'Todas as Notas' },
                  { id: 'off', label: 'Leitura Pura (Off)' },
                ] as Array<{ id: ReadingAidMode; label: string }>
              ).map((opt) => {
                const active = readingAidMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeReadingAidMode(opt.id)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border font-display text-xs sm:text-sm font-bold transition cursor-pointer ${
                      active
                        ? 'bg-violet-500/22 border-violet-400 text-violet-100'
                        : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 6. Notation, Sensory Visual Theme & USB/BLE MIDI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={onToggleNotation}
              className="min-h-[54px] px-3.5 py-2.5 rounded-xl bg-slate-900/85 hover:bg-slate-800 border border-slate-700/80 text-left transition cursor-pointer flex flex-col justify-center"
            >
              <span className="text-[11px] text-slate-400 font-display uppercase tracking-wider">
                Notação Musical
              </span>
              <span className="font-display font-extrabold text-sm text-white mt-0.5">
                {notationMode === 'cde' ? 'C - D - E  ⇄  Dó-Ré-Mi' : 'Dó - Ré - Mi  ⇄  C-D-E'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                themeMode === 'arcade'
                  ? 'bg-amber-500/15 border-amber-400/50 text-amber-100'
                  : 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
              }`}
            >
              <div>
                <div className="text-[11px] opacity-80 font-display uppercase tracking-wider">
                  Estilo Visual
                </div>
                <div className="font-display font-extrabold text-sm mt-0.5">
                  {themeMode === 'arcade' ? '🔥 Arcade (Chamas)' : '✨ Zen (Limpo)'}
                </div>
              </div>
              {themeMode === 'arcade' ? (
                <Flame className="w-5 h-5 text-amber-400 shrink-0" />
              ) : (
                <Sparkles className="w-5 h-5 text-emerald-300 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleMidi}
              className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                isMidiConnected
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                  : isMidiSupported
                    ? 'bg-slate-900/85 hover:bg-slate-800 border-slate-700/80 text-slate-200'
                    : 'bg-slate-900/60 border-slate-800 text-slate-400'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[11px] opacity-80 font-display uppercase tracking-wider">
                  🎹 USB / BLE MIDI
                </div>
                <div className="font-display font-extrabold text-sm truncate mt-0.5">
                  {isMidiConnected
                    ? midiDevices[0]?.name || 'MIDI Conectado'
                    : isMidiSupported
                      ? 'Conectar Revas KB-330'
                      : 'Indisponível aqui'}
                </div>
              </div>
              <Usb
                className={`w-5 h-5 shrink-0 ${
                  isMidiConnected ? 'text-cyan-300' : 'text-slate-400'
                }`}
              />
            </button>
          </div>

          {/* 7. Fork / Edit Copy of Current Song into Composition Studio */}
          {onForkCurrentSong && (
            <section className="pt-1">
              <button
                type="button"
                onClick={onForkCurrentSong}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-gradient-to-r from-violet-500/20 via-fuchsia-500/15 to-cyan-500/20 hover:from-violet-500/30 hover:to-cyan-500/30 border border-violet-400/55 text-violet-100 font-display text-sm sm:text-base font-extrabold transition cursor-pointer flex items-center justify-center gap-2.5 shadow-[0_0_20px_rgba(139,92,246,0.16)]"
              >
                <GitFork className="w-5 h-5 text-violet-300 shrink-0" />
                <span className="truncate">
                  🍴 Fazer Fork / Editar Cópia no Estúdio
                  {currentSongTitle ? ` (${currentSongTitle})` : ''}
                </span>
              </button>
            </section>
          )}
        </div>

        {/* Footer Confirm Button */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-800 bg-[#080e1f] shrink-0 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950 font-display font-extrabold text-sm transition cursor-pointer flex items-center gap-2"
          >
            {audioGuideMode === 'muted' ? (
              <VolumeX className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
            <span>Voltar para o Palco</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default TouchSettingsModal;
