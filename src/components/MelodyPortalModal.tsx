'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { MELODY_PRESETS, SecretMelodyMatcher } from '@/auth/secret-melody';
import { isBlackKey, midiToNoteName, NoteEventBus, pitchClassToName } from '@/engine';
import {
  DEFAULT_SENSORY_PREFERENCES,
  saveProfile,
} from '@/storage/profile-store';
import {
  NoteEvent,
  NoteNotationMode,
  PlayerAvatarId,
  PlayerProfile,
} from '@/types/music';

export const AVATAR_CATALOG: Record<
  PlayerAvatarId,
  { label: string; badge: string; gradient: string; border: string; emoji: string }
> = {
  'ocarina-hero': {
    label: 'Guardião da Ocarina',
    badge: 'Ocarina Hero',
    gradient: 'from-emerald-400/25 via-cyan-400/20 to-teal-500/25',
    border: 'border-emerald-400/60 text-emerald-200',
    emoji: '🌿',
  },
  'electric-maestro': {
    label: 'Maestro Elétrico',
    badge: 'Electric Maestro',
    gradient: 'from-cyan-400/25 via-sky-400/20 to-amber-400/25',
    border: 'border-cyan-400/60 text-cyan-200',
    emoji: '⚡',
  },
  'cyber-synth': {
    label: 'Cyber Synth',
    badge: 'Cyber Synth',
    gradient: 'from-violet-500/25 via-fuchsia-400/20 to-cyan-400/25',
    border: 'border-violet-400/60 text-violet-200',
    emoji: '🎹',
  },
  'star-dragon': {
    label: 'Dragão Estelar',
    badge: 'Star Dragon',
    gradient: 'from-amber-400/25 via-orange-400/20 to-violet-500/25',
    border: 'border-amber-400/60 text-amber-200',
    emoji: '🐉',
  },
};

const MINI_PIANO_MIDIS = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71];
const MINI_WHITE_MIDIS = MINI_PIANO_MIDIS.filter((m) => !isBlackKey(m));
const MINI_BLACK_KEYS: Array<{ midi: number; leftPercent: number }> = [
  { midi: 61, leftPercent: (1 / 7) * 100 - 4.5 },
  { midi: 63, leftPercent: (2 / 7) * 100 - 3.3 },
  { midi: 66, leftPercent: (4 / 7) * 100 - 4.5 },
  { midi: 68, leftPercent: (5 / 7) * 100 - 3.9 },
  { midi: 70, leftPercent: (6 / 7) * 100 - 3.3 },
];

export interface MelodyPortalModalProps {
  open: boolean;
  profiles: PlayerProfile[];
  activeProfile: PlayerProfile | null;
  notationMode: NoteNotationMode;
  eventBus: NoteEventBus | null;
  isMicConnected: boolean;
  isMidiConnected: boolean;
  onToggleMic: () => void;
  onToggleMidi: () => void;
  onPreviewNote: (midiNote: number) => void;
  onProfileUnlocked: (profile: PlayerProfile) => void;
  onProfileCreated: (profile: PlayerProfile) => void;
  onEnterFreeMode: () => void;
  onClose: () => void;
}

export const MelodyPortalModal: React.FC<MelodyPortalModalProps> = ({
  open,
  profiles,
  activeProfile,
  notationMode,
  eventBus,
  isMicConnected,
  isMidiConnected,
  onToggleMic,
  onToggleMidi,
  onPreviewNote,
  onProfileUnlocked,
  onProfileCreated,
  onEnterFreeMode,
  onClose,
}) => {
  const [tab, setTab] = useState<'unlock' | 'create'>(
    profiles.length > 0 ? 'unlock' : 'create',
  );
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    activeProfile?.id ?? profiles[0]?.id ?? '',
  );

  // Unlock crystal state
  const matcherRef = useRef<SecretMelodyMatcher>(new SecretMelodyMatcher());
  const [enteredPcs, setEnteredPcs] = useState<number[]>([]);
  const [unlockStatus, setUnlockStatus] = useState<
    'idle' | 'progress' | 'unlocked' | 'mismatch' | 'reset'
  >('idle');
  const [showPinInput, setShowPinInput] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);

  // Create Profile form state
  const [newName, setNewName] = useState('Herói do Piano');
  const [newAvatar, setNewAvatar] = useState<PlayerAvatarId>('ocarina-hero');
  const [newMelodyPcs, setNewMelodyPcs] = useState<number[]>([5, 9, 11, 5, 9, 11]);
  const [newPin, setNewPin] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [lastActiveMidi, setLastActiveMidi] = useState<number | null>(null);

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) ?? profiles[0] ?? null,
    [profiles, selectedProfileId],
  );

  // Reset modal state whenever opened
  useEffect(() => {
    if (!open) return;
    matcherRef.current.clear();
    setEnteredPcs([]);
    setUnlockStatus('idle');
    setShowPinInput(false);
    setPinAttempt('');
    setPinFeedback(null);
    if (profiles.length === 0) {
      setTab('create');
    } else {
      setTab('unlock');
      setSelectedProfileId((prev) =>
        profiles.some((p) => p.id === prev) ? prev : activeProfile?.id ?? profiles[0].id,
      );
    }
  }, [open, profiles, activeProfile]);

  const handleNoteInput = useRef<(event: NoteEvent) => void>(() => undefined);
  handleNoteInput.current = (event: NoteEvent) => {
    setLastActiveMidi(event.midiNote);
    window.setTimeout(() => {
      setLastActiveMidi((cur) => (cur === event.midiNote ? null : cur));
    }, 240);

    if (tab === 'unlock' && selectedProfile) {
      const result = matcherRef.current.pushNote(
        event,
        selectedProfile.secretMelodyPitchClasses,
      );
      if (result.status === 'ignored') return;

      if (result.status === 'reset') {
        setEnteredPcs([]);
        setUnlockStatus('reset');
        return;
      }

      if (result.status === 'progress') {
        setEnteredPcs(result.enteredPitchClasses);
        setUnlockStatus('progress');
        return;
      }

      if (result.status === 'unlocked') {
        setEnteredPcs(result.enteredPitchClasses);
        setUnlockStatus('unlocked');
        window.setTimeout(() => {
          onProfileUnlocked(selectedProfile);
        }, 620);
        return;
      }

      if (result.status === 'mismatch') {
        setEnteredPcs(result.enteredPitchClasses);
        setUnlockStatus('mismatch');
        window.setTimeout(() => {
          setEnteredPcs([]);
          setUnlockStatus('idle');
        }, 900);
      }
    } else if (tab === 'create') {
      // Live-record up to 6 notes for the new profile's Secret Melody
      setNewMelodyPcs((prev) => {
        if (prev.length >= 6) return [event.pitchClass];
        return [...prev, event.pitchClass];
      });
    }
  };

  // Subscribe to NoteEventBus (Mic, USB-MIDI, PC keyboard) while modal is open
  useEffect(() => {
    if (!open || !eventBus) return;
    const unsub = eventBus.onNoteOn((event) => {
      handleNoteInput.current(event);
    });
    return unsub;
  }, [open, eventBus]);

  if (!open) return null;

  const triggerMiniPianoNote = (midi: number) => {
    onPreviewNote(midi);
    const ev: NoteEvent = {
      midiNote: midi,
      pitchClass: ((midi % 12) + 12) % 12,
      velocity: 0.85,
      timestampMs: performance.now(),
      confidence: 1,
      source: 'virtual',
    };
    handleNoteInput.current(ev);
  };

  const handleClearCrystals = () => {
    matcherRef.current.clear();
    setEnteredPcs([]);
    setUnlockStatus('idle');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile?.fallbackPin) return;
    if (pinAttempt.trim() === selectedProfile.fallbackPin.trim()) {
      setUnlockStatus('unlocked');
      setPinFeedback(null);
      window.setTimeout(() => {
        onProfileUnlocked(selectedProfile);
      }, 420);
    } else {
      setPinFeedback('PIN diferente — tente novamente.');
      setPinAttempt('');
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newMelodyPcs.length !== 6) return;
    const trimmedName = newName.trim() || 'Herói do Piano';
    const trimmedPin = newPin.trim();
    const melodyTuple = [
      newMelodyPcs[0],
      newMelodyPcs[1],
      newMelodyPcs[2],
      newMelodyPcs[3],
      newMelodyPcs[4],
      newMelodyPcs[5],
    ] as [number, number, number, number, number, number];

    const profile: PlayerProfile = {
      id: `profile-${Date.now()}`,
      name: trimmedName,
      avatarId: newAvatar,
      secretMelodyPitchClasses: melodyTuple,
      fallbackPin: trimmedPin.length === 4 ? trimmedPin : undefined,
      preferences: { ...DEFAULT_SENSORY_PREFERENCES, notationMode },
      createdAt: Date.now(),
    };

    setIsSaving(true);
    try {
      await saveProfile(profile);
      onProfileCreated(profile);
    } finally {
      setIsSaving(false);
    }
  };

  const formatPc = (pc: number) => pitchClassToName(pc, notationMode);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030611]/88 backdrop-blur-md p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Portal da Melodia Secreta de 6 Notas"
    >
      <div className="relative w-full max-w-2xl rounded-2xl bg-gradient-to-b from-[#0b1329] to-[#060913] border border-cyan-500/30 shadow-[0_24px_90px_rgba(0,0,0,0.9),0_0_48px_rgba(16,185,129,0.12)] overflow-hidden my-auto">
        {/* Radiant Portal Header Strip */}
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-400" />

        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-800/90 bg-[#070c1b]/90">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400/20 to-cyan-400/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                Portal da Melodia Secreta
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Toque suas 6 notas no Revas KB-330 ou no mini-teclado abaixo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEnterFreeMode}
              className="min-h-[44px] px-3.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-cyan-200 font-display text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              Modo Livre (Entrar Direto)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition cursor-pointer"
              aria-label="Fechar portal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4 max-h-[84dvh] overflow-y-auto studio-scroll">
          {/* Mode Tabs + Live Input Badges */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-slate-900/90 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                disabled={profiles.length === 0}
                onClick={() => {
                  setTab('unlock');
                  handleClearCrystals();
                }}
                className={`min-h-[44px] flex items-center gap-1.5 px-3.5 rounded-lg font-display text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  tab === 'unlock'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <KeyRound className="w-4 h-4" />
                Abrir Portal ({profiles.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('create')}
                className={`min-h-[44px] flex items-center gap-1.5 px-3.5 rounded-lg font-display text-xs sm:text-sm font-bold transition cursor-pointer ${
                  tab === 'create'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Plus className="w-4 h-4" />
                Novo Perfil
              </button>
            </div>

            {/* Quick Mic & USB-MIDI activation right inside the portal */}
            <div className="flex items-center gap-2 text-xs sm:text-sm">
              <button
                type="button"
                onClick={onToggleMic}
                className={`min-h-[44px] px-3 rounded-xl border font-display font-semibold transition cursor-pointer ${
                  isMicConnected
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {isMicConnected ? '🎙️ Mic Ouvindo' : '🎙️ Ligar Mic'}
              </button>
              <button
                type="button"
                onClick={onToggleMidi}
                className={`min-h-[44px] px-3 rounded-xl border font-display font-semibold transition cursor-pointer ${
                  isMidiConnected
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {isMidiConnected ? '🎹 MIDI Ativo' : '🎹 Ligar MIDI'}
              </button>
            </div>
          </div>

          {tab === 'unlock' && selectedProfile ? (
            <div className="space-y-4">
              {/* Saved Profile Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {profiles.map((prof) => {
                  const av = AVATAR_CATALOG[prof.avatarId] ?? AVATAR_CATALOG['ocarina-hero'];
                  const isSel = prof.id === selectedProfile.id;
                  return (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => {
                        setSelectedProfileId(prof.id);
                        handleClearCrystals();
                        setShowPinInput(false);
                      }}
                      className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        isSel
                          ? `bg-gradient-to-r ${av.gradient} ${av.border} shadow-[0_0_20px_rgba(34,211,238,0.16)]`
                          : 'bg-slate-900/70 border-slate-800 hover:bg-slate-800/70 text-slate-300'
                      }`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-[#070d1d] border border-slate-700/80 flex items-center justify-center text-xl shrink-0">
                        {av.emoji}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-display font-bold text-sm text-white truncate">
                          {prof.name}
                        </div>
                        <div className="text-[10px] text-slate-300/80 truncate">{av.label}</div>
                      </div>
                      {activeProfile?.id === prof.id && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-display font-bold">
                          Ativo
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 6 Glowing Rune Crystals */}
              <div
                className={`rounded-2xl border p-4 transition-all ${
                  unlockStatus === 'unlocked'
                    ? 'bg-emerald-500/15 border-emerald-400/70 shadow-[0_0_32px_rgba(16,185,129,0.35)]'
                    : 'bg-[#070c1b] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
                    Cristais Sonoros (6 Notas — Qualquer Oitava)
                  </span>
                  <button
                    type="button"
                    onClick={handleClearCrystals}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 flex items-center gap-1.5 text-xs font-display font-semibold text-slate-300 hover:text-cyan-200 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-2 sm:gap-3">
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const pc = enteredPcs[idx];
                    const isFilled = pc !== undefined;
                    const isUnlocked = unlockStatus === 'unlocked';
                    const isMismatch = unlockStatus === 'mismatch';
                    return (
                      <div
                        key={idx}
                        className={`h-14 sm:h-16 rounded-xl border-2 flex flex-col items-center justify-center transition-all duration-200 ${
                          isUnlocked
                            ? 'bg-gradient-to-b from-amber-300/30 to-emerald-400/30 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.6)] scale-105'
                            : isMismatch
                              ? 'bg-slate-800/70 border-slate-600/80 text-slate-400 opacity-70'
                              : isFilled
                                ? 'bg-gradient-to-b from-cyan-400/25 to-emerald-500/25 border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.45)]'
                                : 'bg-slate-900/70 border-slate-800 text-slate-600'
                        }`}
                      >
                        <span className="text-[9px] font-mono-num opacity-65">#{idx + 1}</span>
                        <span
                          className={`font-display font-extrabold text-sm sm:text-base mt-0.5 ${
                            isUnlocked
                              ? 'text-amber-100'
                              : isFilled
                                ? 'text-cyan-100'
                                : 'text-slate-600'
                          }`}
                        >
                          {isFilled ? formatPc(pc) : '◇'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Calm non-punitive feedback line */}
                <div className="mt-3 min-h-[20px] flex items-center justify-between text-xs">
                  {unlockStatus === 'unlocked' ? (
                    <span className="flex items-center gap-1.5 text-emerald-300 font-display font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      Portal aberto! Bem-vindo de volta, {selectedProfile.name}!
                    </span>
                  ) : unlockStatus === 'mismatch' ? (
                    <span className="text-slate-300">
                      Melodia diferente — respire fundo e tente novamente (ou toque C2 para limpar).
                    </span>
                  ) : unlockStatus === 'reset' ? (
                    <span className="text-cyan-300">Cristais reiniciados pela tecla C2.</span>
                  ) : (
                    <span className="text-slate-400 text-[11px]">
                      Dica: tocar a tecla mais grave (<strong className="text-slate-300">C2</strong>) limpa os cristais instantaneamente.
                    </span>
                  )}

                  {selectedProfile.fallbackPin && (
                    <button
                      type="button"
                      onClick={() => setShowPinInput((v) => !v)}
                      className="text-[11px] text-cyan-300 hover:text-cyan-200 underline ml-2 shrink-0 cursor-pointer"
                    >
                      {showPinInput ? 'Ocultar PIN' : 'Usar PIN'}
                    </button>
                  )}
                </div>

                {/* Discrete 4-digit PIN Fallback */}
                {showPinInput && selectedProfile.fallbackPin && (
                  <form
                    onSubmit={handlePinSubmit}
                    className="mt-3 pt-3 border-t border-slate-800 flex items-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={pinAttempt}
                      onChange={(e) => setPinAttempt(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="PIN de 4 dígitos"
                      className="w-36 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-mono-num text-white focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400/50 text-cyan-100 font-display text-xs font-bold cursor-pointer"
                    >
                      Entrar
                    </button>
                    {pinFeedback && (
                      <span className="text-[11px] text-amber-300">{pinFeedback}</span>
                    )}
                  </form>
                )}
              </div>
            </div>
          ) : (
            /* CREATE PROFILE FLOW */
            <form onSubmit={handleCreateProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block font-display text-xs font-semibold text-slate-300">
                    Nome do Pianista
                  </label>
                  <div className="relative">
                    <UserCircle2 className="w-4 h-4 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      maxLength={28}
                      placeholder="Ex.: Herói do Piano"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block font-display text-xs font-semibold text-slate-300">
                    PIN de Reserva (Opcional · 4 dígitos)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Ex.: 1234 (para ambiente barulhento)"
                    className="w-full px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-sm font-mono-num text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              {/* Gamer Avatar Picker */}
              <div className="space-y-1.5">
                <label className="block font-display text-xs font-semibold text-slate-300">
                  Escolha seu Emblema
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(Object.keys(AVATAR_CATALOG) as PlayerAvatarId[]).map((avId) => {
                    const av = AVATAR_CATALOG[avId];
                    const selected = newAvatar === avId;
                    return (
                      <button
                        key={avId}
                        type="button"
                        onClick={() => setNewAvatar(avId)}
                        className={`p-2.5 rounded-xl border text-center transition cursor-pointer ${
                          selected
                            ? `bg-gradient-to-b ${av.gradient} ${av.border}`
                            : 'bg-slate-900/70 border-slate-800 hover:bg-slate-800/70 text-slate-400'
                        }`}
                      >
                        <div className="text-2xl leading-none">{av.emoji}</div>
                        <div className="mt-1.5 font-display text-[11px] font-bold text-white leading-tight">
                          {av.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6-Note Secret Melody Builder */}
              <div className="rounded-2xl bg-[#070c1b] border border-slate-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
                      Sua Melodia Secreta (6 Notas)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Toque 6 notas no piano/mini-teclado ou escolha uma melodia lendária:
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNewMelodyPcs([])}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 flex items-center gap-1.5 text-xs font-display font-semibold text-slate-300 hover:text-cyan-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Limpar
                  </button>
                </div>

                {/* Preset Melody Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {MELODY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setNewMelodyPcs([...preset.pitchClasses]);
                        onPreviewNote(60 + preset.pitchClasses[0]);
                      }}
                      className="min-h-[44px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs text-cyan-100 font-display font-semibold transition cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3 text-amber-300" />
                      <span>{preset.label}</span>
                      <span className="text-slate-400 font-mono-num text-[10px]">
                        ({preset.pitchClasses.map(formatPc).join('-')})
                      </span>
                    </button>
                  ))}
                </div>

                {/* 6 Crystal Slots */}
                <div className="grid grid-cols-6 gap-2">
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const pc = newMelodyPcs[idx];
                    const filled = pc !== undefined;
                    return (
                      <div
                        key={idx}
                        className={`h-12 rounded-xl border flex flex-col items-center justify-center transition ${
                          filled
                            ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                            : 'bg-slate-900/60 border-slate-800 text-slate-600'
                        }`}
                      >
                        <span className="text-[8px] font-mono-num opacity-65">#{idx + 1}</span>
                        <span className="font-display font-extrabold text-sm">
                          {filled ? formatPc(pc) : '◇'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={newMelodyPcs.length !== 6 || isSaving}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-300 hover:from-emerald-300 hover:to-amber-200 disabled:opacity-45 text-slate-950 font-display font-extrabold text-sm shadow-lg transition cursor-pointer"
              >
                <Zap className="w-4 h-4 fill-current" />
                <span>
                  {isSaving
                    ? 'Criando Perfil...'
                    : newMelodyPcs.length === 6
                      ? 'Criar Perfil e Abrir Portal'
                      : `Faltam ${6 - newMelodyPcs.length} notas para completar`}
                </span>
              </button>
            </form>
          )}

          {/* Interactive 1-Octave Mini-Piano inside the Portal (works on Android Touch & Mouse!) */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-display font-semibold text-slate-300">
                Mini-Teclado do Portal (1 Oitava · Toque ou use o Revas KB-330)
              </span>
              <span className="font-mono-num text-[10px]">
                {notationMode === 'cde' ? 'C – B' : 'Dó – Si'}
              </span>
            </div>
            <div className="relative h-24 w-full rounded-xl overflow-hidden border border-slate-700/80 bg-[#050811] select-none no-select">
              {/* 7 White Keys */}
              <div className="grid grid-cols-7 h-full w-full">
                {MINI_WHITE_MIDIS.map((midi) => {
                  const active = lastActiveMidi === midi;
                  return (
                    <button
                      key={midi}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        triggerMiniPianoNote(midi);
                      }}
                      className={`border-r border-slate-700/80 last:border-r-0 flex flex-col justify-end items-center pb-2 transition cursor-pointer ${
                        active
                          ? 'bg-gradient-to-b from-emerald-200 to-cyan-300 text-slate-950'
                          : 'bg-gradient-to-b from-slate-100 to-slate-300 hover:from-white hover:to-cyan-100 text-slate-800'
                      }`}
                    >
                      <span className="font-display font-bold text-xs">
                        {midiToNoteName(midi, notationMode, false)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* 5 Black Keys */}
              {MINI_BLACK_KEYS.map(({ midi, leftPercent }) => {
                const active = lastActiveMidi === midi;
                return (
                  <button
                    key={midi}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      triggerMiniPianoNote(midi);
                    }}
                    style={{ left: `${leftPercent}%`, width: '8.4%', height: '60%' }}
                    className={`absolute top-0 z-10 rounded-b-md border-x border-b flex flex-col justify-end items-center pb-1.5 transition cursor-pointer ${
                      active
                        ? 'bg-gradient-to-b from-cyan-300 to-emerald-400 border-cyan-200 text-slate-950'
                        : 'bg-gradient-to-b from-slate-800 to-slate-950 hover:from-slate-700 border-slate-700 text-slate-200 shadow-lg'
                    }`}
                  >
                    <span className="font-display font-bold text-[9px]">
                      {midiToNoteName(midi, notationMode, false)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MelodyPortalModal;
