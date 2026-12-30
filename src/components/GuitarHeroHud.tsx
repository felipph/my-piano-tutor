'use client';

import React, { useRef } from 'react';
import {
  Flame,
  Library,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  DifficultyLevel,
  GameScoreState,
  NoteNotationMode,
  VisualThemeMode,
} from '@/types/music';
import { LoopRange } from './WaterfallHighway';

export type StageViewMode = 'hybrid' | 'waterfall' | 'sheet';

export interface GuitarHeroHudProps {
  songTitle: string;
  songSubtitle?: string;
  scoreState: GameScoreState;
  isPlaying: boolean;
  countInBeat: number | null;
  level: DifficultyLevel;
  playbackRate: number;
  viewMode: StageViewMode;
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  isMicConnected: boolean;
  isMicConnecting: boolean;
  micLevel: number; // 0..1
  micError: string | null;
  isSynthMuted: boolean;
  loopRange: LoopRange | null;
  compact?: boolean;
  onOpenSongDrawer: () => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onActivateOverdrive: () => void;
  onToggleMic: () => void;
  onToggleSynthMute: () => void;
  onChangeLevel: (lvl: DifficultyLevel) => void;
  onChangePlaybackRate: (rate: number) => void;
  onChangeViewMode: (mode: StageViewMode) => void;
  onToggleNotation: () => void;
  onToggleTheme: () => void;
  onUploadMusicXml: (file: File) => void;
  onClearLoop: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 0.9, 1.0, 1.1] as const;

const LEVEL_TOOLTIPS: Record<DifficultyLevel, string> = {
  1: 'Nível 1: Melodia (com acompanhamento)',
  2: 'Nível 2: Mão Direita Completa',
  3: 'Nível 3: Duas Mãos (Essencial)',
  4: 'Nível 4: Mestre (Original)',
};

export const GuitarHeroHud: React.FC<GuitarHeroHudProps> = ({
  songTitle,
  scoreState,
  isPlaying,
  countInBeat,
  level,
  playbackRate,
  viewMode,
  notationMode,
  themeMode,
  isMicConnected,
  isMicConnecting,
  micLevel,
  micError,
  isSynthMuted,
  loopRange,
  compact = false,
  onOpenSongDrawer,
  onTogglePlay,
  onRestart,
  onActivateOverdrive,
  onToggleMic,
  onToggleSynthMute,
  onChangeLevel,
  onChangePlaybackRate,
  onChangeViewMode,
  onToggleNotation,
  onToggleTheme,
  onUploadMusicXml,
  onClearLoop,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const mult = scoreState.effectiveMultiplier;
  const isOverdrive = scoreState.isOverdriveActive;
  const canActivateOverdrive = !isOverdrive && scoreState.overdriveCharge >= 50;
  const overdriveBarPercent = isOverdrive
    ? Math.min(100, Math.max(0, (scoreState.overdriveRemainingMs / 8000) * 100))
    : Math.min(100, Math.max(0, scoreState.overdriveCharge));

  // SVG circular progress ring toward next streak tier (10 notes per tier up to 4x)
  const tierProgress =
    scoreState.baseMultiplier >= 4 ? 1 : (scoreState.streak % 10) / 10;
  const ringRadius = 15;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - tierProgress);

  const multColor = isOverdrive
    ? { stroke: '#fbbf24', text: 'text-amber-300', ringBg: 'bg-amber-500/15 border-amber-300/60' }
    : mult >= 4
      ? { stroke: '#fbbf24', text: 'text-amber-300', ringBg: 'bg-amber-500/10 border-amber-400/40' }
      : mult === 3
        ? { stroke: '#a78bfa', text: 'text-violet-300', ringBg: 'bg-violet-500/10 border-violet-400/40' }
        : mult === 2
          ? { stroke: '#22d3ee', text: 'text-cyan-300', ringBg: 'bg-cyan-500/10 border-cyan-400/40' }
          : { stroke: '#10b981', text: 'text-emerald-300', ringBg: 'bg-slate-800/80 border-slate-700/80' };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadMusicXml(file);
    }
    e.target.value = '';
  };

  return (
    <header
      className={`w-full shrink-0 z-30 border-b backdrop-blur-md transition-colors duration-300 no-select ${
        isOverdrive && themeMode === 'arcade'
          ? 'bg-[#0a1024]/95 border-amber-400/50 shadow-[0_4px_24px_rgba(251,191,36,0.18)]'
          : 'bg-[#080d1c]/95 border-slate-800/90'
      }`}
    >
      {/* Hidden MusicXML Upload Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".musicxml,.xml"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Importar arquivo MusicXML"
      />

      {/* ROW 1: Transport, Song Picker, Guitar Hero Score/Multiplier/Overdrive, Mic */}
      <div
        className={`flex items-center justify-between gap-2 px-2 sm:px-3 ${
          compact ? 'py-1' : 'py-1.5'
        }`}
      >
        {/* Left: Song Picker + Play/Pause/Restart + Audio */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onOpenSongDrawer}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/85 hover:bg-slate-700/85 border border-slate-700/80 text-slate-100 transition cursor-pointer max-w-[140px] sm:max-w-[205px]"
            title="Trocar Música"
          >
            <Library className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate font-display text-xs font-semibold">
              {songTitle || 'Escolher Música'}
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-display text-xs font-bold transition cursor-pointer shadow-md ${
              isPlaying
                ? 'bg-amber-400/90 hover:bg-amber-300 text-slate-950'
                : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950'
            }`}
            title={isPlaying ? 'Pausar (Espaço)' : 'Tocar (Espaço)'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span className="hidden md:inline">{isPlaying ? 'Pausar' : 'Tocar'}</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/70 text-slate-200 transition cursor-pointer"
            title="Reiniciar do começo"
            aria-label="Reiniciar"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleSynthMute}
            className={`p-1.5 rounded-lg border transition cursor-pointer ${
              isSynthMuted
                ? 'bg-slate-900/80 border-slate-700/60 text-slate-500'
                : 'bg-slate-800/80 border-slate-700/70 text-cyan-300 hover:bg-slate-700/80'
            }`}
            title={isSynthMuted ? 'Ativar áudio de acompanhamento' : 'Silenciar acompanhamento'}
            aria-label="Áudio de acompanhamento"
          >
            {isSynthMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {/* Count-In Indicator Pill */}
          {countInBeat !== null && (
            <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/50">
              {[1, 2, 3, 4].map((b) => (
                <span
                  key={b}
                  className={`w-2 h-2 rounded-full transition-all ${
                    b <= countInBeat
                      ? 'bg-cyan-300 scale-110 shadow-[0_0_8px_rgba(34,211,238,0.9)]'
                      : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Center: Guitar Hero Multiplier Ring + Streak + Score + Overdrive Bar */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Multiplier Ring */}
          <div
            className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-full border flex items-center justify-center shrink-0 transition-all ${
              multColor.ringBg
            } ${isOverdrive && themeMode === 'arcade' ? 'animate-overdrive-pulse' : ''}`}
            title={`Multiplicador ${mult}x`}
          >
            <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
              <circle
                cx="18"
                cy="18"
                r={ringRadius}
                fill="none"
                stroke="rgba(148,163,184,0.16)"
                strokeWidth="3"
              />
              <circle
                cx="18"
                cy="18"
                r={ringRadius}
                fill="none"
                stroke={multColor.stroke}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-[stroke-dashoffset] duration-150"
              />
            </svg>
            <span
              className={`absolute font-display font-extrabold text-xs sm:text-sm ${multColor.text}`}
            >
              {mult}x
            </span>
          </div>

          {/* Streak & Score Readout */}
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <div className="flex flex-col leading-tight">
              <span className="text-[9px] uppercase tracking-wider text-slate-400 font-display">
                Combo
              </span>
              <div className="flex items-center gap-0.5 font-mono-num text-xs sm:text-sm font-bold text-slate-100">
                {scoreState.streak >= 10 && themeMode === 'arcade' && (
                  <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400/70" />
                )}
                <span>{scoreState.streak}</span>
              </div>
            </div>

            <div className="flex flex-col leading-tight">
              <span className="text-[9px] uppercase tracking-wider text-slate-400 font-display">
                Pontos
              </span>
              <span className="font-mono-num text-xs sm:text-sm font-bold text-cyan-200">
                {scoreState.score.toLocaleString('pt-BR')}
              </span>
            </div>
          </div>

          {/* Star Power / Overdrive Bar + Trigger Button */}
          <div className="flex items-center gap-1.5">
            {canActivateOverdrive ? (
              <button
                type="button"
                onClick={onActivateOverdrive}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-cyan-300 text-slate-950 font-display font-extrabold text-[11px] uppercase tracking-wide cursor-pointer animate-overdrive-pulse transition hover:scale-105"
                title="Ativar OVERDRIVE (dobra o multiplicador até 8x!)"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>OVERDRIVE!</span>
              </button>
            ) : (
              <div
                className="hidden sm:flex flex-col gap-0.5 w-20 md:w-24"
                title={`Energia Star Power: ${Math.round(scoreState.overdriveCharge)}%`}
              >
                <div className="flex items-center justify-between text-[9px] font-display uppercase tracking-wider">
                  <span className={isOverdrive ? 'text-amber-300 font-bold' : 'text-slate-400'}>
                    {isOverdrive ? '8x ATIVO!' : 'Overdrive'}
                  </span>
                  <span className="font-mono-num text-slate-300">
                    {isOverdrive
                      ? `${(scoreState.overdriveRemainingMs / 1000).toFixed(1)}s`
                      : `${Math.round(scoreState.overdriveCharge)}%`}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isOverdrive
                        ? 'bg-gradient-to-r from-amber-300 via-cyan-300 to-amber-300 overdrive-shimmer-bg'
                        : scoreState.overdriveCharge >= 50
                          ? 'bg-gradient-to-r from-amber-400 to-cyan-400'
                          : 'bg-gradient-to-r from-cyan-500 to-violet-400'
                    }`}
                    style={{ width: `${overdriveBarPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Mic Toggle + Live Audio Pulse Meter */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMic}
            disabled={isMicConnecting}
            title={micError || (isMicConnected ? 'Desativar microfone' : 'Ativar microfone para ouvir o Revas KB-330')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-display text-xs font-semibold transition cursor-pointer ${
              isMicConnected
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                : 'bg-slate-800/85 hover:bg-slate-700/85 border-slate-700/80 text-slate-200'
            }`}
          >
            {isMicConnected ? (
              <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <MicOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {isMicConnecting ? 'Conectando...' : isMicConnected ? 'Mic Ativo' : 'Ativar Mic'}
            </span>
            {/* Live 4-bar audio level meter */}
            {isMicConnected && (
              <span className="flex items-end gap-[2px] h-3 ml-0.5" aria-hidden="true">
                {[0.15, 0.35, 0.6, 0.85].map((thresh, idx) => {
                  const lit = micLevel >= thresh;
                  return (
                    <span
                      key={idx}
                      style={{ height: `${35 + idx * 20}%` }}
                      className={`w-[2.5px] rounded-full transition-colors duration-75 ${
                        lit ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-slate-700'
                      }`}
                    />
                  );
                })}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ROW 2: Level, Speed, View Mode, Notation, Arcade/Zen, Upload XML, Active Loop */}
      <div
        className={`flex items-center justify-between gap-2 px-2 sm:px-3 border-t border-slate-800/70 bg-[#060a16]/75 overflow-x-auto studio-scroll ${
          compact ? 'py-1' : 'py-1.5'
        }`}
      >
        <div className="flex items-center gap-2 shrink-0">
          {/* Difficulty Level 1 | 2 | 3 | 4 */}
          <div className="flex items-center gap-1 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5">
            <span className="text-[10px] font-display text-slate-400 px-1.5 hidden md:inline">
              Nível
            </span>
            {([1, 2, 3, 4] as DifficultyLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChangeLevel(lvl)}
                title={LEVEL_TOOLTIPS[lvl]}
                className={`px-2 py-0.5 rounded-md font-display text-[11px] font-bold transition cursor-pointer ${
                  level === lvl
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          {/* Speed Selector */}
          <div className="flex items-center gap-0.5 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5">
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onChangePlaybackRate(rate)}
                className={`px-1.5 py-0.5 rounded-md font-mono-num text-[10px] font-semibold transition cursor-pointer ${
                  Math.abs(playbackRate - rate) < 0.01
                    ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {Math.round(rate * 100)}%
              </button>
            ))}
          </div>

          {/* View Mode: Híbrido | Waterfall | Partitura */}
          <div className="flex items-center gap-0.5 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5">
            {(
              [
                { id: 'hybrid', label: 'Híbrido' },
                { id: 'waterfall', label: 'Waterfall' },
                { id: 'sheet', label: 'Partitura' },
              ] as { id: StageViewMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeViewMode(opt.id)}
                className={`px-2 py-0.5 rounded-md font-display text-[11px] font-semibold transition cursor-pointer ${
                  viewMode === opt.id
                    ? 'bg-violet-500/25 text-violet-200 border border-violet-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls: Active Loop Badge, Notation, Arcade/Zen, Upload XML */}
        <div className="flex items-center gap-1.5 shrink-0">
          {loopRange && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/60 text-cyan-100 text-[11px] font-display font-semibold">
              <Repeat className="w-3 h-3 text-cyan-300" />
              <span>
                Compassos {loopRange.startMeasure}–{loopRange.endMeasure}
              </span>
              <button
                type="button"
                onClick={onClearLoop}
                className="ml-0.5 p-0.5 rounded-full hover:bg-cyan-400/25 cursor-pointer"
                title="Sair do Loop"
                aria-label="Sair do Loop"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Notation C-D-E ⇄ Dó-Ré-Mi */}
          <button
            type="button"
            onClick={onToggleNotation}
            className="px-2 py-0.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 font-display text-[11px] font-semibold transition cursor-pointer"
            title="Alternar notação musical entre C-D-E e Dó-Ré-Mi"
          >
            {notationMode === 'cde' ? 'C-D-E' : 'Dó-Ré-Mi'}
          </button>

          {/* Arcade 🔥 ⇄ Zen ✨ */}
          <button
            type="button"
            onClick={onToggleTheme}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border font-display text-[11px] font-semibold transition cursor-pointer ${
              themeMode === 'arcade'
                ? 'bg-amber-500/15 border-amber-400/45 text-amber-200 hover:bg-amber-500/25'
                : 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/25'
            }`}
            title="Alternar conforto sensorial: Arcade (chamas/partículas) vs Zen (estúdio limpo)"
          >
            {themeMode === 'arcade' ? (
              <>
                <Flame className="w-3 h-3 text-amber-400" />
                <span>Arcade</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3 h-3 text-emerald-300" />
                <span>Zen</span>
              </>
            )}
          </button>

          {/* Local MusicXML Upload */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 font-display text-[11px] font-semibold transition cursor-pointer"
            title="Importar partitura local (.musicxml ou .xml)"
          >
            <Upload className="w-3 h-3 text-cyan-400" />
            <span className="hidden lg:inline">Importar XML</span>
          </button>
        </div>
      </div>

      {/* Non-blocking Mic Error Banner if permission was declined */}
      {micError && (
        <div className="px-3 py-1 bg-amber-500/15 border-t border-amber-400/30 text-amber-200 text-[11px] flex items-center justify-between">
          <span>{micError}</span>
          <span className="text-amber-300/80 hidden sm:inline">
            Você também pode tocar clicando direto nas teclas ou usando o teclado do PC!
          </span>
        </div>
      )}
    </header>
  );
};

export default GuitarHeroHud;
