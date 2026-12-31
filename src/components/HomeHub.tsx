'use client';

import React from 'react';
import {
  Clock,
  Copy,
  Flame,
  KeyRound,
  Music2,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CompositionDocument,
  NoteNotationMode,
  PlayerProfile,
  VisualThemeMode,
} from '@/types/music';
import { AVATAR_CATALOG } from './MelodyPortalModal';

export interface HomeHubProps {
  activeProfile: PlayerProfile | null;
  notationMode: NoteNotationMode;
  themeMode: VisualThemeMode;
  compositions: CompositionDocument[];
  onOpenStage: () => void;
  onCreateComposition: () => void;
  onOpenComposition: (doc: CompositionDocument) => void;
  onPlayCompositionOnStage: (doc: CompositionDocument) => void;
  onDuplicateComposition: (compositionId: string) => void;
  onDeleteComposition: (compositionId: string) => void;
  onOpenPortal: () => void;
  onToggleNotation: () => void;
  onToggleTheme: () => void;
}

export const HomeHub: React.FC<HomeHubProps> = ({
  activeProfile,
  notationMode,
  themeMode,
  compositions,
  onOpenStage,
  onCreateComposition,
  onOpenComposition,
  onPlayCompositionOnStage,
  onDuplicateComposition,
  onDeleteComposition,
  onOpenPortal,
  onToggleNotation,
  onToggleTheme,
}) => {
  const activeAvatar = activeProfile
    ? AVATAR_CATALOG[activeProfile.avatarId] ?? AVATAR_CATALOG['ocarina-hero']
    : null;

  return (
    <div className="w-full h-[100dvh] flex flex-col bg-[#060913] text-slate-100 overflow-hidden no-select">
      {/* Ambient Radial Stage Backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-60"
        style={{
          background:
            'radial-gradient(circle at 22% 28%, rgba(16,185,129,0.14), transparent 45%), radial-gradient(circle at 78% 30%, rgba(139,92,246,0.16), transparent 48%), radial-gradient(circle at 50% 90%, rgba(34,211,238,0.08), transparent 50%)',
        }}
        aria-hidden="true"
      />

      {/* Top Navigation Bar */}
      <header className="relative z-10 min-h-[58px] px-3 sm:px-5 py-2 border-b border-slate-800/90 bg-[#080d1c]/90 backdrop-blur-md flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400/25 via-cyan-400/20 to-violet-500/25 border border-cyan-400/50 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(34,211,238,0.18)]">
            <Music2 className="w-5 h-5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-base sm:text-lg text-white tracking-tight truncate">
              My Piano Tutor
            </h1>
            <p className="text-[11px] text-slate-400 hidden sm:block truncate">
              Palco Interativo &amp; Estúdio de Composição · Revas KB-330 (61 teclas)
            </p>
          </div>
        </div>

        {/* Right Controls: Profile Portal, Notation, Arcade/Zen */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPortal}
            className={`min-h-[44px] px-3 sm:px-3.5 rounded-xl border font-display text-sm font-bold transition cursor-pointer flex items-center gap-1.5 ${
              activeProfile
                ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-100 hover:bg-emerald-500/28'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-100'
            }`}
            title="Abrir Portal da Melodia Secreta de 6 Notas"
          >
            {activeAvatar ? (
              <span className="text-base leading-none">{activeAvatar.emoji}</span>
            ) : (
              <KeyRound className="w-[18px] h-[18px] text-amber-300 shrink-0" />
            )}
            <span className="max-w-[120px] truncate">
              {activeProfile ? activeProfile.name : 'Portal'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleNotation}
            className="min-h-[44px] px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/85 text-slate-100 font-display text-sm font-bold transition cursor-pointer"
            title="Alternar notação musical entre C-D-E e Dó-Ré-Mi"
          >
            {notationMode === 'cde' ? 'C-D-E' : 'Dó-Ré-Mi'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className={`min-h-[44px] px-3 rounded-xl border font-display text-sm font-bold transition cursor-pointer flex items-center gap-1.5 ${
              themeMode === 'arcade'
                ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/65 text-amber-200'
                : 'bg-indigo-500/20 hover:bg-indigo-500/30 border-indigo-400/60 text-indigo-200'
            }`}
            title="Alternar estilo visual Arcade (fogos/partículas) vs Zen (estúdio limpo)"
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
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 overflow-y-auto studio-scroll px-3 sm:px-6 py-4 sm:py-5 flex flex-col justify-center gap-4 sm:gap-5 max-w-6xl w-full mx-auto">
        {/* 2 Huge Tactile Landscape Hero Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-5">
          {/* Card 1: Tocar Música (Guitar Hero Stage) */}
          <div className="group relative rounded-3xl bg-gradient-to-br from-[#0c1a2a] via-[#0a1324] to-[#070d1b] border border-emerald-400/40 hover:border-cyan-400/75 p-5 sm:p-6 shadow-[0_18px_60px_rgba(0,0,0,0.55)] flex flex-col justify-between gap-4 transition-all">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 font-display text-xs font-bold uppercase tracking-wider">
                <span>🎸</span>
                <span>Palco Guitar Hero</span>
              </div>
              <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
                Tocar Música
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                14 músicas de <strong className="text-emerald-200">Zelda: Ocarina of Time</strong>, Busca Online, Partitura colorida e Fogos no Modo Arcade.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenStage}
              className="min-h-[54px] w-full px-5 rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-teal-300 hover:from-emerald-300 hover:to-cyan-200 text-slate-950 font-display font-extrabold text-base shadow-[0_8px_28px_rgba(34,211,238,0.28)] transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>Abrir Palco</span>
            </button>
          </div>

          {/* Card 2: Compor Música (Composition Studio) */}
          <div className="group relative rounded-3xl bg-gradient-to-br from-[#171230] via-[#0d1228] to-[#080c1c] border border-violet-400/45 hover:border-cyan-400/75 p-5 sm:p-6 shadow-[0_18px_60px_rgba(0,0,0,0.55)] flex flex-col justify-between gap-4 transition-all">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/18 border border-violet-400/50 text-violet-200 font-display text-xs font-bold uppercase tracking-wider">
                <span>🎼</span>
                <span>Estúdio Criativo</span>
              </div>
              <h2 className="font-display font-extrabold text-xl sm:text-2xl text-white tracking-tight">
                Compor Música
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Grave suas próprias melodias no tempo real pelo teclado ou toque, arraste notas na grade e jogue sua criação no Palco!
              </p>
            </div>

            <button
              type="button"
              onClick={onCreateComposition}
              className="min-h-[54px] w-full px-5 rounded-2xl bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-300 hover:from-violet-300 hover:to-cyan-200 text-slate-950 font-display font-extrabold text-base shadow-[0_8px_28px_rgba(167,139,250,0.3)] transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5 stroke-[2.75]" />
              <span>Nova Composição</span>
            </button>
          </div>
        </div>

        {/* Minhas Composições Horizontal Strip */}
        {compositions.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wider text-violet-200 flex items-center gap-2">
                <span>🎹 Minhas Composições</span>
                <span className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/40 font-mono-num text-[11px]">
                  {compositions.length}
                </span>
              </h3>
            </div>

            <div className="flex items-stretch gap-3 overflow-x-auto pb-2 studio-scroll">
              {compositions.map((doc) => {
                const totalNotes = doc.tracks.reduce((acc, t) => acc + t.notes.length, 0);
                return (
                  <div
                    key={doc.id}
                    className="min-w-[275px] sm:min-w-[310px] max-w-[340px] shrink-0 rounded-2xl bg-[#0b1226]/95 border border-slate-800 hover:border-violet-400/50 p-3.5 flex flex-col justify-between gap-3 transition"
                  >
                    <div className="min-w-0">
                      <div className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                        {doc.title}
                      </div>
                      {doc.forkedFrom && (
                        <div className="mt-1 inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/40 text-violet-200 font-display text-[10px] font-semibold">
                          <span className="truncate">
                            🍴 Cópia de {doc.forkedFrom.title}
                          </span>
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs font-mono-num text-slate-400">
                        <span className="flex items-center gap-1 text-cyan-300">
                          <Clock className="w-3.5 h-3.5" />
                          {doc.bpm} BPM
                        </span>
                        <span>
                          {doc.timeSignature.beats}/{doc.timeSignature.beatType}
                        </span>
                        <span>{doc.measureCount} comp.</span>
                        <span>{totalNotes} notas</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenComposition(doc)}
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-100 font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                        <span>Abrir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPlayCompositionOnStage(doc)}
                        className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 font-display text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Jogar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateComposition(doc.id)}
                        title="Duplicar composição"
                        aria-label={`Duplicar ${doc.title}`}
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center justify-center transition cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteComposition(doc.id)}
                        title="Apagar composição"
                        aria-label={`Apagar ${doc.title}`}
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-amber-200 flex items-center justify-center transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};

export default HomeHub;
