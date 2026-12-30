'use client';

import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Flame,
  KeyRound,
  Library,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Upload,
  Usb,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  DifficultyLevel,
  GameScoreState,
  MidiDeviceInfo,
  NoteNotationMode,
  PlayerProfile,
  PracticePlayMode,
  ReadingAidMode,
  VisualThemeMode,
} from '@/types/music';
import { AVATAR_CATALOG } from './MelodyPortalModal';
import { LoopRange } from './WaterfallHighway';

export type StageViewMode = 'hybrid' | 'waterfall' | 'sheet';

export interface GuitarHeroHudProps {
  songTitle: string;
  songSubtitle?: string;
  totalMeasures: number;
  activeProfile: PlayerProfile | null;
  scoreState: GameScoreState;
  isPlaying: boolean;
  isReplaying?: boolean;
  countInBeat: number | null;
  level: DifficultyLevel;
  playbackRate: number;
  viewMode: StageViewMode;
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  practiceMode: PracticePlayMode;
  readingAidMode: ReadingAidMode;
  isMicConnected: boolean;
  isMicConnecting: boolean;
  micLevel: number; // 0..1
  micError: string | null;
  isMidiSupported: boolean;
  isMidiConnected: boolean;
  midiDevices: MidiDeviceInfo[];
  midiError: string | null;
  isSynthMuted: boolean;
  loopRange: LoopRange | null;
  compact?: boolean;
  onOpenPortal: () => void;
  onOpenSongDrawer: () => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onActivateOverdrive: () => void;
  onToggleMic: () => void;
  onToggleMidi: () => void;
  onToggleSynthMute: () => void;
  onChangeLevel: (lvl: DifficultyLevel) => void;
  onChangePlaybackRate: (rate: number) => void;
  onChangeViewMode: (mode: StageViewMode) => void;
  onToggleNotation: () => void;
  onToggleTheme: () => void;
  onTogglePracticeMode: () => void;
  onCycleReadingAid: () => void;
  onUploadSongFile: (file: File) => void;
  onApplyLoop: (range: LoopRange) => void;
  onClearLoop: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 0.9, 1.0, 1.1] as const;

const LEVEL_TOOLTIPS: Record<DifficultyLevel, string> = {
  1: 'Nível 1: Melodia (com acompanhamento)',
  2: 'Nível 2: Mão Direita Completa',
  3: 'Nível 3: Duas Mãos (Essencial)',
  4: 'Nível 4: Mestre (Original)',
};

const READING_AID_META: Record<ReadingAidMode, { label: string; title: string }> = {
  'ledger-only': {
    label: 'Dicas: Supl.',
    title: 'Ajudas Graduais: mostra nomes apenas nas linhas suplementares (fora da pauta)',
  },
  all: {
    label: 'Dicas: Todas',
    title: 'Mostra o nome da nota em todas as barras',
  },
  off: {
    label: 'Dicas: Off',
    title: 'Sem nomes nas barras — desafio de leitura pura!',
  },
};

export const GuitarHeroHud: React.FC<GuitarHeroHudProps> = ({
  songTitle,
  totalMeasures,
  activeProfile,
  scoreState,
  isPlaying,
  isReplaying = false,
  countInBeat,
  level,
  playbackRate,
  viewMode,
  notationMode,
  themeMode,
  practiceMode,
  readingAidMode,
  isMicConnected,
  isMicConnecting,
  micLevel,
  micError,
  isMidiSupported,
  isMidiConnected,
  midiDevices,
  midiError,
  isSynthMuted,
  loopRange,
  compact = false,
  onOpenPortal,
  onOpenSongDrawer,
  onTogglePlay,
  onRestart,
  onActivateOverdrive,
  onToggleMic,
  onToggleMidi,
  onToggleSynthMute,
  onChangeLevel,
  onChangePlaybackRate,
  onChangeViewMode,
  onToggleNotation,
  onToggleTheme,
  onTogglePracticeMode,
  onCycleReadingAid,
  onUploadSongFile,
  onApplyLoop,
  onClearLoop,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showLoopEditor, setShowLoopEditor] = useState(false);
  const [draftStart, setDraftStart] = useState<number>(loopRange?.startMeasure ?? 1);
  const [draftEnd, setDraftEnd] = useState<number>(
    loopRange?.endMeasure ?? Math.min(4, Math.max(1, totalMeasures)),
  );

  const mult = scoreState.effectiveMultiplier;
  const isOverdrive = scoreState.isOverdriveActive;
  const canActivateOverdrive = !isOverdrive && scoreState.overdriveCharge >= 50;
  const overdriveBarPercent = isOverdrive
    ? Math.min(100, Math.max(0, (scoreState.overdriveRemainingMs / 8000) * 100))
    : Math.min(100, Math.max(0, scoreState.overdriveCharge));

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
      onUploadSongFile(file);
    }
    e.target.value = '';
  };

  const openLoopEditor = () => {
    const maxM = Math.max(1, totalMeasures);
    setDraftStart(loopRange ? Math.min(loopRange.startMeasure, maxM) : 1);
    setDraftEnd(loopRange ? Math.min(loopRange.endMeasure, maxM) : Math.min(4, maxM));
    setShowLoopEditor((v) => !v);
  };

  const submitLoopRange = () => {
    const maxM = Math.max(1, totalMeasures);
    const startMeasure = Math.max(1, Math.min(draftStart, maxM));
    const endMeasure = Math.max(startMeasure, Math.min(draftEnd, maxM));
    onApplyLoop({ startMeasure, endMeasure });
    setShowLoopEditor(false);
  };

  const activeAvatar = activeProfile
    ? AVATAR_CATALOG[activeProfile.avatarId] ?? AVATAR_CATALOG['ocarina-hero']
    : null;

  const midiLabel = !isMidiConnected
    ? 'MIDI'
    : midiDevices.length > 0
      ? midiDevices[0].name.length > 14
        ? `${midiDevices[0].name.slice(0, 14)}…`
        : midiDevices[0].name
      : 'MIDI Pronto';

  const aidInfo = READING_AID_META[readingAidMode];

  return (
    <header
      className={`relative w-full shrink-0 z-30 border-b backdrop-blur-md transition-colors duration-300 no-select ${
        isOverdrive && themeMode === 'arcade'
          ? 'bg-[#0a1024]/95 border-amber-400/50 shadow-[0_4px_24px_rgba(251,191,36,0.18)]'
          : 'bg-[#080d1c]/95 border-slate-800/90'
      }`}
    >
      {/* Hidden Universal Song Import Input (.musicxml, .xml, .mxl, .mid, .midi) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".musicxml,.xml,.mxl,.mid,.midi"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Importar música MusicXML, MXL ou MIDI"
      />

      {/* ROW 1: Profile Portal, Song Picker, Transport, Guitar Hero Telemetry, MIDI + Mic */}
      <div
        className={`flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-3 ${
          compact ? 'py-1' : 'py-1.5'
        }`}
      >
        {/* Left: Profile Portal Pill + Song Picker + Play/Pause/Restart + Audio */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onOpenPortal}
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border font-display text-xs font-semibold transition cursor-pointer shrink-0 ${
              activeProfile
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-100 hover:bg-emerald-500/25'
                : 'bg-slate-800/85 border-slate-700/80 text-slate-200 hover:bg-slate-700/85'
            }`}
            title={
              activeProfile
                ? `Perfil ativo: ${activeProfile.name} (clique para abrir Portal de 6 Notas)`
                : 'Abrir Portal da Melodia Secreta de 6 Notas'
            }
          >
            {activeAvatar ? (
              <span className="text-xs leading-none">{activeAvatar.emoji}</span>
            ) : (
              <KeyRound className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span className="hidden lg:inline max-w-[96px] truncate">
              {activeProfile ? activeProfile.name : 'Portal'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSongDrawer}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg bg-slate-800/85 hover:bg-slate-700/85 border border-slate-700/80 text-slate-100 transition cursor-pointer max-w-[125px] sm:max-w-[185px]"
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
            className={`flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg font-display text-xs font-bold transition cursor-pointer shadow-md ${
              isPlaying
                ? 'bg-amber-400/90 hover:bg-amber-300 text-slate-950'
                : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950'
            }`}
            title={isPlaying ? 'Pausar (Espaço)' : 'Tocar (Espaço)'}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span className="hidden md:inline">
              {isReplaying ? 'Replay' : isPlaying ? 'Pausar' : 'Tocar'}
            </span>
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

          {countInBeat !== null && (
            <div className="hidden xl:flex items-center gap-1 px-2 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/50">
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

          <div className="flex items-center gap-2 sm:gap-3">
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

          {/* Overdrive Star Power Bar / Button */}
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
                className="hidden md:flex flex-col gap-0.5 w-20 lg:w-24"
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

        {/* Right: USB/BLE MIDI Pill + Mic Live Toggle & Level Meter */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMidi}
            title={
              !isMidiSupported
                ? 'Web MIDI não disponível neste navegador (use Chrome no Android/Desktop com cabo USB-OTG)'
                : isMidiConnected
                  ? `USB/BLE MIDI conectado (${midiDevices.map((d) => d.name).join(', ') || 'aguardando teclado'}) — clique para desconectar`
                  : 'Conectar teclado USB-MIDI / Bluetooth MIDI (Revas KB-330)'
            }
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-lg border font-display text-xs font-semibold transition cursor-pointer ${
              isMidiConnected
                ? 'bg-cyan-500/20 border-cyan-400/65 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.28)]'
                : isMidiSupported
                  ? 'bg-slate-800/85 hover:bg-slate-700/85 border-slate-700/80 text-slate-200'
                  : 'bg-slate-900/70 border-slate-800 text-slate-500'
            }`}
          >
            <Usb
              className={`w-3.5 h-3.5 shrink-0 ${
                isMidiConnected ? 'text-cyan-300' : 'text-slate-400'
              }`}
            />
            <span className="hidden sm:inline max-w-[115px] truncate">{midiLabel}</span>
            {isMidiConnected && midiDevices.length > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
            )}
          </button>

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
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg border font-display text-xs font-semibold transition cursor-pointer ${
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
              {isMicConnecting ? 'Ligando...' : isMicConnected ? 'Mic' : 'Mic'}
            </span>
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

      {/* ROW 2: Level, Speed, Practice Mode, View, Reading Aids, Loop A-B, Notation, Arcade/Zen, Upload */}
      <div
        className={`flex items-center justify-between gap-2 px-2 sm:px-3 border-t border-slate-800/70 bg-[#060a16]/75 overflow-x-auto studio-scroll ${
          compact ? 'py-1' : 'py-1.5'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Difficulty Level 1 | 2 | 3 | 4 */}
          <div className="flex items-center gap-0.5 bg-slate-900/90 border border-slate-800 rounded-lg p-0.5">
            <span className="text-[10px] font-display text-slate-400 px-1.5 hidden xl:inline">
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

          {/* Practice Mode: Fluxo 🔥 ⇄ Explorador 🧭 (Phase 3 Wait Mode) */}
          <button
            type="button"
            onClick={onTogglePracticeMode}
            title={
              practiceMode === 'performance'
                ? 'Modo Fluxo: música contínua estilo Guitar Hero (clique para Modo Explorador)'
                : 'Modo Explorador (Wait Mode): pausa suavemente até você encontrar cada tecla!'
            }
            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border font-display text-[11px] font-semibold transition cursor-pointer ${
              practiceMode === 'explorer'
                ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100 shadow-[0_0_10px_rgba(34,211,238,0.2)]'
                : 'bg-slate-900/90 border-slate-700/80 text-slate-200 hover:bg-slate-800'
            }`}
          >
            {practiceMode === 'explorer' ? (
              <>
                <Compass className="w-3 h-3 text-cyan-300" />
                <span>Explorador</span>
              </>
            ) : (
              <>
                <Flame className="w-3 h-3 text-amber-400" />
                <span>Fluxo</span>
              </>
            )}
          </button>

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

        {/* Right Controls: Interactive Loop A-B, Gradual Reading Aids, Notation, Arcade/Zen, Upload */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Interactive A–B Loop Trigger / Active Pill */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={openLoopEditor}
              title="Definir Loop A–B de compassos"
              className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border font-display text-[11px] font-semibold transition cursor-pointer ${
                loopRange
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                  : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-300'
              }`}
            >
              <Repeat className="w-3 h-3 text-cyan-300" />
              <span>
                {loopRange
                  ? `M${loopRange.startMeasure}–M${loopRange.endMeasure}`
                  : 'Loop A–B'}
              </span>
            </button>
            {loopRange && (
              <button
                type="button"
                onClick={onClearLoop}
                className="p-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 cursor-pointer"
                title="Sair do Loop"
                aria-label="Sair do Loop"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Gradual Reading Aids (Suplementares | Todas | Off) */}
          <button
            type="button"
            onClick={onCycleReadingAid}
            title={aidInfo.title}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border font-display text-[11px] font-semibold transition cursor-pointer ${
              readingAidMode === 'ledger-only'
                ? 'bg-violet-500/18 border-violet-400/50 text-violet-200'
                : readingAidMode === 'off'
                  ? 'bg-slate-900/90 border-slate-700/80 text-slate-400'
                  : 'bg-slate-900/90 border-slate-700/80 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <BookOpen className="w-3 h-3 text-violet-300" />
            <span>{aidInfo.label}</span>
          </button>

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

          {/* Universal Local File Import (.musicxml, .xml, .mxl, .mid, .midi) */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-slate-200 font-display text-[11px] font-semibold transition cursor-pointer"
            title="Importar música (.musicxml, .xml, .mxl ou .mid)"
          >
            <Upload className="w-3 h-3 text-cyan-400" />
            <span className="hidden lg:inline">Importar</span>
          </button>
        </div>
      </div>

      {/* Inline Interactive A–B Loop Editor Strip (Phase 3) */}
      {showLoopEditor && (
        <div className="px-3 py-1.5 bg-[#0a1328] border-t border-cyan-500/35 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-bold text-cyan-200 flex items-center gap-1">
              <Repeat className="w-3.5 h-3.5" />
              Loop de Treino (A–B):
            </span>
            <label className="flex items-center gap-1.5 text-slate-300">
              <span>De M</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, totalMeasures)}
                value={draftStart}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(Number(e.target.value) || 1, Math.max(1, totalMeasures)));
                  setDraftStart(val);
                  if (val > draftEnd) setDraftEnd(val);
                }}
                className="w-14 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-white text-center"
              />
            </label>
            <label className="flex items-center gap-1.5 text-slate-300">
              <span>até M</span>
              <input
                type="number"
                min={draftStart}
                max={Math.max(1, totalMeasures)}
                value={draftEnd}
                onChange={(e) => {
                  const val = Math.max(
                    draftStart,
                    Math.min(Number(e.target.value) || draftStart, Math.max(1, totalMeasures)),
                  );
                  setDraftEnd(val);
                }}
                className="w-14 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono-num text-white text-center"
              />
            </label>
            <span className="text-[11px] text-slate-400">
              (total: {Math.max(1, totalMeasures)} compassos)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={submitLoopRange}
              className="px-3 py-1 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950 font-display font-bold text-[11px] cursor-pointer"
            >
              Ativar Loop
            </button>
            {loopRange && (
              <button
                type="button"
                onClick={() => {
                  onClearLoop();
                  setShowLoopEditor(false);
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-display text-[11px] cursor-pointer"
              >
                Desativar
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLoopEditor(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              aria-label="Fechar seletor de loop"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Non-blocking Mic or MIDI Error Notice */}
      {(micError || midiError) && (
        <div className="px-3 py-1 bg-amber-500/15 border-t border-amber-400/30 text-amber-200 text-[11px] flex items-center justify-between gap-2">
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
