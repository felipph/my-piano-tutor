'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Keyboard,
  Music2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  DifficultyLevel,
  KeyboardLayoutMode,
  SeedSongMeta,
} from '@/types/music';
import {
  getPersonalBestKey,
  loadAllPersonalBests,
  SavedPersonalBest,
} from './ResultsModal';

export interface CustomUploadedSong {
  id: string;
  title: string;
  subtitle: string;
  xmlText: string;
}

export interface SongSelectorDrawerProps {
  open: boolean;
  seedSongs: SeedSongMeta[];
  customSongs: CustomUploadedSong[];
  activeSongId: string;
  activeLevel: DifficultyLevel;
  keyboardLayout: KeyboardLayoutMode;
  onSelectSeedSong: (meta: SeedSongMeta) => void;
  onSelectCustomSong: (song: CustomUploadedSong) => void;
  onUploadMusicXml: (file: File) => void;
  onChangeKeyboardLayout: (layout: KeyboardLayoutMode) => void;
  onClose: () => void;
}

export const SongSelectorDrawer: React.FC<SongSelectorDrawerProps> = ({
  open,
  seedSongs,
  customSongs,
  activeSongId,
  activeLevel,
  keyboardLayout,
  onSelectSeedSong,
  onSelectCustomSong,
  onUploadMusicXml,
  onChangeKeyboardLayout,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [bests, setBests] = useState<Record<string, SavedPersonalBest>>({});
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (open) {
      setBests(loadAllPersonalBests());
    }
  }, [open]);

  if (!open) return null;

  const handleFile = (file?: File | null) => {
    if (!file) return;
    onUploadMusicXml(file);
    onClose();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#03060f]/75 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside
        className="relative z-10 w-full max-w-md h-full bg-[#090f20] border-r border-slate-800 shadow-[12px_0_48px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden"
        aria-label="Biblioteca de Músicas"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-[#070c1a]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-400/20 to-cyan-400/20 border border-cyan-400/40 flex items-center justify-center">
              <Music2 className="w-4 h-4 text-cyan-300" />
            </div>
            <div>
              <h2 className="font-display font-bold text-sm text-white">
                Biblioteca de Repertório
              </h2>
              <p className="text-[11px] text-slate-400">
                Smart Range Guard ativo para {keyboardLayout === '61-key' ? '61 teclas (C2–C7)' : '88 teclas'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
            aria-label="Fechar biblioteca"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5">
          {/* Seed Songs */}
          <section className="space-y-2">
            <h3 className="font-display text-[11px] font-bold uppercase tracking-widest text-slate-400">
              Músicas Prontas para Tocar
            </h3>
            <div className="space-y-2">
              {seedSongs.map((meta) => {
                const isSelected = meta.id === activeSongId;
                const best = bests[getPersonalBestKey(meta.id, activeLevel)];

                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => {
                      onSelectSeedSong(meta);
                      onClose();
                    }}
                    className={`w-full text-left rounded-xl p-3 border transition cursor-pointer relative overflow-hidden ${
                      isSelected
                        ? 'bg-slate-800/90 border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.16)]'
                        : 'bg-slate-900/70 hover:bg-slate-800/70 border-slate-800'
                    }`}
                  >
                    {/* Left Accent Stripe */}
                    <span
                      className="absolute left-0 top-0 bottom-0 w-1"
                      style={{ backgroundColor: meta.accentColor || '#22d3ee' }}
                    />

                    <div className="pl-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-display uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                            {meta.franchise}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {meta.baseDifficultyLabel}
                          </span>
                        </div>
                        <div className="mt-1 font-display font-bold text-sm text-white truncate">
                          {meta.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {meta.subtitle}
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 text-[10px] font-mono-num text-slate-400">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-cyan-400" />
                            {meta.bpm} BPM
                          </span>
                          <span>{meta.timeSignatureLabel}</span>
                          {best && (
                            <span className="flex items-center gap-1 text-amber-300 font-semibold">
                              <Trophy className="w-3 h-3" />
                              {best.rank} · {best.score.toLocaleString('pt-BR')}
                            </span>
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <span className="shrink-0 w-6 h-6 rounded-full bg-cyan-400/20 border border-cyan-400/60 flex items-center justify-center text-cyan-300">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Custom Uploaded Songs */}
          {customSongs.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Suas Partituras Importadas
              </h3>
              <div className="space-y-2">
                {customSongs.map((item) => {
                  const isSelected = item.id === activeSongId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectCustomSong(item);
                        onClose();
                      }}
                      className={`w-full text-left rounded-xl p-3 border transition cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-slate-800/90 border-emerald-400/70'
                          : 'bg-slate-900/70 hover:bg-slate-800/70 border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Drag & Drop / Upload Local MusicXML */}
          <section className="space-y-2">
            <h3 className="font-display text-[11px] font-bold uppercase tracking-widest text-slate-400">
              Importar MusicXML Local
            </h3>
            <input
              ref={fileInputRef}
              type="file"
              accept=".musicxml,.xml"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition ${
                isDragging
                  ? 'border-cyan-400 bg-cyan-500/15'
                  : 'border-slate-700 hover:border-cyan-400/60 bg-slate-900/50'
              }`}
            >
              <Upload className="w-5 h-5 text-cyan-400 mx-auto mb-1.5" />
              <p className="font-display text-xs font-semibold text-slate-200">
                Clique ou arraste um arquivo <span className="text-cyan-300">.musicxml</span> /{' '}
                <span className="text-cyan-300">.xml</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                Compatível com partituras do NinSheetMusic e MuseScore Studio (os 4 níveis são gerados na hora!).
              </p>
            </div>
          </section>

          {/* Keyboard Layout Selector (Revas KB-330 61-key vs 88-key) */}
          <section className="space-y-2 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-widest text-slate-400">
              <Keyboard className="w-3.5 h-3.5 text-cyan-400" />
              Alcance do Teclado
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeKeyboardLayout('61-key')}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  keyboardLayout === '61-key'
                    ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-100'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-display text-xs font-bold">61 Teclas (Padrão)</div>
                <div className="text-[10px] opacity-80">Revas KB-330 · C2–C7</div>
              </button>
              <button
                type="button"
                onClick={() => onChangeKeyboardLayout('88-key')}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  keyboardLayout === '88-key'
                    ? 'bg-cyan-500/15 border-cyan-400/60 text-cyan-100'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-display text-xs font-bold">88 Teclas</div>
                <div className="text-[10px] opacity-80">Piano Completo · A0–C8</div>
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};

export default SongSelectorDrawer;
