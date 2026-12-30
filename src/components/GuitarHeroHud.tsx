'use client';

import React from 'react';
import {
  Flame,
  Home,
  KeyRound,
  Library,
  Mic,
  MicOff,
  Music4,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  DifficultyLevel,
  GameScoreState,
  PlayerProfile,
  PracticePlayMode,
  VisualThemeMode,
} from '@/types/music';
import { AVATAR_CATALOG } from './MelodyPortalModal';
import { LoopRange } from './WaterfallHighway';

export type StageViewMode = 'hybrid' | 'waterfall' | 'sheet';

export interface GuitarHeroHudProps {
  songTitle: string;
  activeProfile: PlayerProfile | null;
  scoreState: GameScoreState;
  isPlaying: boolean;
  isReplaying?: boolean;
  level: DifficultyLevel;
  playbackRate: number;
  themeMode: VisualThemeMode;
  practiceMode: PracticePlayMode;
  isMicConnected: boolean;
  isMicConnecting: boolean;
  micLevel: number; // 0..1
  micError: string | null;
  isMidiConnected: boolean;
  midiError: string | null;
  loopRange: LoopRange | null;
  onOpenPortal: () => void;
  onGoHome: () => void;
  onOpenStudio: () => void;
  onOpenSongDrawer: () => void;
  onOpenSettings: () => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onActivateOverdrive: () => void;
  onToggleMic: () => void;
  onToggleTheme: () => void;
  onChangeLevel: (lvl: DifficultyLevel) => void;
}

export const GuitarHeroHud: React.FC<GuitarHeroHudProps> = ({
  songTitle,
  activeProfile,
  scoreState,
  isPlaying,
  isReplaying = false,
  level,
  playbackRate,
  themeMode,
  practiceMode,
  isMicConnected,
  isMicConnecting,
  micLevel,
  micError,
  isMidiConnected,
  midiError,
  loopRange,
  onOpenPortal,
  onGoHome,
  onOpenStudio,
  onOpenSongDrawer,
  onOpenSettings,
  onTogglePlay,
  onRestart,
  onActivateOverdrive,
  onToggleMic,
  onToggleTheme,
  onChangeLevel,
}) => {
  const mult = scoreState.effectiveMultiplier;
  const isOverdrive = scoreState.isOverdriveActive;
  const canActivateOverdrive = !isOverdrive && scoreState.overdriveCharge >= 50;
  const overdriveBarPercent = isOverdrive
    ? Math.min(100, Math.max(0, (scoreState.overdriveRemainingMs / 8000) * 100))
    : Math.min(100, Math.max(0, scoreState.overdriveCharge));

  const tierProgress =
    scoreState.baseMultiplier >= 4 ? 1 : (scoreState.streak % 10) / 10;
  const ringRadius = 17;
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

  const activeAvatar = activeProfile
    ? AVATAR_CATALOG[activeProfile.avatarId] ?? AVATAR_CATALOG['ocarina-hero']
    : null;

  const hasActiveSpecialSettings =
    Boolean(loopRange) || practiceMode === 'explorer' || isMidiConnected;
  const isCustomSpeed = Math.abs(playbackRate - 1.0) >= 0.01;
  const isBoostSpeed = playbackRate >= 1.15;
  const speedBadgePct = Math.round(playbackRate * 100);

  return (
    <header
      className={`relative w-full shrink-0 z-30 border-b backdrop-blur-md transition-colors duration-300 no-select ${
        isOverdrive && themeMode === 'arcade'
          ? 'bg-[#0a1024]/95 border-amber-400/50 shadow-[0_4px_24px_rgba(251,191,36,0.18)]'
          : 'bg-[#080d1c]/95 border-slate-800/90'
      }`}
    >
      {/* SINGLE SPACIOUS FINGER-FIRST TOP BAR (min-h-[58px], all buttons >= 44px, zero overflow!) */}
      <div className="min-h-[58px] px-2 sm:px-3 py-1.5 flex items-center justify-between gap-1.5 sm:gap-2.5 overflow-hidden">
        {/* LEFT: Home + Studio + Profile Portal + Song Search + Play/Pause + Restart */}
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink">
          <button
            type="button"
            onClick={onGoHome}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/85 text-slate-100 transition cursor-pointer flex items-center justify-center shrink-0"
            title="Voltar ao Início (Home Hub)"
            aria-label="Início"
          >
            <Home className="w-[18px] h-[18px] text-cyan-300" />
          </button>

          <button
            type="button"
            onClick={onOpenStudio}
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-violet-500/18 hover:bg-violet-500/28 border border-violet-400/55 text-violet-100 font-display text-sm font-bold transition cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
            title="Abrir Estúdio de Composição"
            aria-label="Estúdio de Composição"
          >
            <Music4 className="w-[18px] h-[18px] text-violet-300 shrink-0" />
            <span className="hidden xl:inline">Compor</span>
          </button>

          <button
            type="button"
            onClick={onOpenPortal}
            className={`hidden sm:flex min-h-[44px] min-w-[44px] px-2.5 rounded-xl border font-display text-sm font-bold transition cursor-pointer items-center justify-center gap-1.5 shrink-0 ${
              activeProfile
                ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-100 hover:bg-emerald-500/25'
                : 'bg-slate-800/90 border-slate-700/85 text-slate-100 hover:bg-slate-700/85'
            }`}
            title={
              activeProfile
                ? `Perfil ativo: ${activeProfile.name} (Portal de 6 Notas)`
                : 'Abrir Portal da Melodia Secreta de 6 Notas'
            }
            aria-label="Portal do Perfil"
          >
            {activeAvatar ? (
              <span className="text-base leading-none">{activeAvatar.emoji}</span>
            ) : (
              <KeyRound className="w-[18px] h-[18px] text-amber-300 shrink-0" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSongDrawer}
            className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/85 text-slate-100 transition cursor-pointer flex items-center gap-1.5 min-w-0 max-w-[130px] sm:max-w-[175px] md:max-w-[205px] lg:max-w-[240px]"
            title="Trocar Música ou Buscar Online"
          >
            <Library className="w-[18px] h-[18px] text-cyan-400 shrink-0" />
            <span className="truncate font-display text-sm font-bold">
              {songTitle || 'Músicas'}
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className={`min-h-[46px] px-3.5 sm:px-4 rounded-xl font-display text-sm sm:text-base font-extrabold transition cursor-pointer shadow-lg flex items-center justify-center gap-1.5 shrink-0 ${
              isPlaying
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950'
            }`}
            title={isPlaying ? 'Pausar (Espaço)' : 'Tocar (Espaço)'}
          >
            {isPlaying ? (
              <Pause className="w-[18px] h-[18px] fill-current shrink-0" />
            ) : (
              <Play className="w-[18px] h-[18px] fill-current shrink-0" />
            )}
            <span>{isReplaying ? 'Replay' : isPlaying ? 'Pausar' : 'Tocar'}</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/85 hover:bg-slate-700/85 border border-slate-700/80 text-slate-100 transition cursor-pointer flex items-center justify-center shrink-0"
            title="Reiniciar do começo"
            aria-label="Reiniciar"
          >
            <RotateCcw className="w-[18px] h-[18px]" />
          </button>

          {/* Level Selector: 4 big finger buttons on Tablet (lg+), single "Nv.X" button on Phone */}
          <div className="hidden lg:flex items-center gap-1 bg-slate-900/95 border border-slate-800 rounded-xl p-1 shrink-0">
            {([1, 2, 3, 4] as DifficultyLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => onChangeLevel(lvl)}
                title={`Nível ${lvl}`}
                className={`min-h-[38px] min-w-[38px] rounded-lg font-display text-sm font-extrabold transition cursor-pointer ${
                  level === lvl
                    ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/60'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="lg:hidden min-h-[44px] px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-500/40 text-cyan-200 font-display text-sm font-extrabold transition cursor-pointer shrink-0"
            title="Escolher Nível"
          >
            Nv.{level}
          </button>
        </div>

        {/* CENTER: Guitar Hero Multiplier Ring + Score + Overdrive Touch Trigger */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div
            className={`relative w-11 h-11 rounded-full border flex items-center justify-center shrink-0 transition-all ${
              multColor.ringBg
            } ${isOverdrive && themeMode === 'arcade' ? 'animate-overdrive-pulse' : ''}`}
            title={`Multiplicador ${mult}x`}
          >
            <svg className="w-full h-full -rotate-90" viewBox="0 0 42 42">
              <circle
                cx="21"
                cy="21"
                r={ringRadius}
                fill="none"
                stroke="rgba(148,163,184,0.16)"
                strokeWidth="3.5"
              />
              <circle
                cx="21"
                cy="21"
                r={ringRadius}
                fill="none"
                stroke={multColor.stroke}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-[stroke-dashoffset] duration-150"
              />
            </svg>
            <span className={`absolute font-display font-extrabold text-sm ${multColor.text}`}>
              {mult}x
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-3">
            <div className="flex flex-col leading-tight">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-display">
                Combo
              </span>
              <div className="flex items-center gap-0.5 font-mono-num text-sm font-extrabold text-slate-100">
                {scoreState.streak >= 10 && themeMode === 'arcade' && (
                  <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400/70" />
                )}
                <span>{scoreState.streak}</span>
              </div>
            </div>

            <div className="flex flex-col leading-tight">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-display">
                Pontos
              </span>
              <span className="font-mono-num text-sm font-extrabold text-cyan-200">
                {scoreState.score.toLocaleString('pt-BR')}
              </span>
            </div>
          </div>

          {canActivateOverdrive ? (
            <button
              type="button"
              onClick={onActivateOverdrive}
              className="min-h-[44px] px-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-cyan-300 text-slate-950 font-display font-extrabold text-xs sm:text-sm uppercase tracking-wide cursor-pointer animate-overdrive-pulse transition hover:scale-105 flex items-center gap-1.5"
              title="Ativar OVERDRIVE (até 8x!)"
            >
              <Zap className="w-4 h-4 fill-current shrink-0" />
              <span>OVERDRIVE!</span>
            </button>
          ) : (
            <div
              className="hidden xl:flex flex-col gap-1 w-24"
              title={`Energia Star Power: ${Math.round(scoreState.overdriveCharge)}%`}
            >
              <div className="flex items-center justify-between text-[10px] font-display uppercase tracking-wider">
                <span className={isOverdrive ? 'text-amber-300 font-bold' : 'text-slate-400'}>
                  {isOverdrive ? '8x ATIVO!' : 'Overdrive'}
                </span>
                <span className="font-mono-num text-slate-300">
                  {isOverdrive
                    ? `${(scoreState.overdriveRemainingMs / 1000).toFixed(1)}s`
                    : `${Math.round(scoreState.overdriveCharge)}%`}
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    isOverdrive
                      ? 'bg-gradient-to-r from-amber-300 via-cyan-300 to-amber-300 overdrive-shimmer-bg'
                      : 'bg-gradient-to-r from-cyan-500 to-violet-400'
                  }`}
                  style={{ width: `${overdriveBarPercent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Big Mic Button + Visible Arcade/Zen Toggle + Big Ajustes Button */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMic}
            disabled={isMicConnecting}
            title={
              micError ||
              (isMicConnected
                ? 'Desativar microfone'
                : 'Ativar microfone para ouvir o Revas KB-330')
            }
            className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl border font-display text-sm font-bold transition cursor-pointer flex items-center gap-1.5 ${
              isMicConnected
                ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                : 'bg-slate-800/90 hover:bg-slate-700/90 border-slate-700/85 text-slate-100'
            }`}
          >
            {isMicConnected ? (
              <Mic className="w-[18px] h-[18px] text-emerald-400 shrink-0" />
            ) : (
              <MicOff className="w-[18px] h-[18px] text-slate-400 shrink-0" />
            )}
            <span className="hidden md:inline">
              {isMicConnecting ? '...' : 'Mic'}
            </span>
            {isMicConnected && (
              <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                {[0.15, 0.35, 0.6, 0.85].map((thresh, idx) => {
                  const lit = micLevel >= thresh;
                  return (
                    <span
                      key={idx}
                      style={{ height: `${35 + idx * 20}%` }}
                      className={`w-[3px] rounded-full transition-colors duration-75 ${
                        lit
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'
                          : 'bg-slate-700'
                      }`}
                    />
                  );
                })}
              </span>
            )}
          </button>

          {/* Visible 44px Arcade 🔥 ⇄ Zen ✨ Sensory Toggle Pill */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={
              themeMode === 'arcade'
                ? 'Modo Arcade ativo (fogos de artifício, chamas e faíscas) — clique para Modo Zen'
                : 'Modo Zen ativo (estúdio limpo, sem partículas) — clique para Modo Arcade'
            }
            className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl border font-display text-sm font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
              themeMode === 'arcade'
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/65 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.22)]'
                : 'bg-indigo-500/20 hover:bg-indigo-500/30 border-indigo-400/60 text-indigo-200'
            }`}
          >
            {themeMode === 'arcade' ? (
              <>
                <Flame className="w-[18px] h-[18px] text-amber-400 shrink-0" />
                <span className="hidden sm:inline">Arcade</span>
              </>
            ) : (
              <>
                <Sparkles className="w-[18px] h-[18px] text-indigo-300 shrink-0" />
                <span className="hidden sm:inline">Zen</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className={`relative min-h-[44px] px-2.5 sm:px-3 rounded-xl border font-display text-sm font-bold transition cursor-pointer flex items-center gap-1.5 ${
              isBoostSpeed
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/70 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.28)]'
                : 'bg-slate-800/90 hover:bg-slate-700/90 border-slate-700/85 text-slate-100'
            }`}
            title="Abrir Ajustes (Velocidade, Modo Explorador, Som Guia, Loop A–B, USB-MIDI)"
          >
            <SlidersHorizontal className="w-[18px] h-[18px] text-cyan-300 shrink-0" />
            <span className="hidden md:inline">Ajustes</span>
            {isCustomSpeed ? (
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono-num text-[11px] font-extrabold leading-none ${
                  isBoostSpeed
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950'
                    : 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                }`}
              >
                {isBoostSpeed ? '🚀 120%' : `${speedBadgePct}%`}
              </span>
            ) : (
              hasActiveSpecialSettings && (
                <span
                  className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
                  aria-label="Modo especial ativo"
                />
              )
            )}
          </button>
        </div>
      </div>

      {/* Non-blocking Mic or MIDI Error Notice (only shown on error) */}
      {(micError || midiError) && (
        <div className="px-3 py-1.5 bg-amber-500/15 border-t border-amber-400/30 text-amber-200 text-xs flex items-center justify-between gap-2">
          <span>{midiError || micError}</span>
          <span className="text-amber-300/80 hidden sm:inline">
            Você também pode tocar direto nas teclas ou usando o teclado do PC!
          </span>
        </div>
      )}
    </header>
  );
};

export default GuitarHeroHud;
