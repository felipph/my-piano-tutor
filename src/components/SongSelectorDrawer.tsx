'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  FolderOpen,
  GitFork,
  Globe,
  Keyboard,
  Loader2,
  Music2,
  Search,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { PersonalBestEntry } from '@/storage/profile-store';
import {
  CompositionDocument,
  DifficultyLevel,
  KeyboardLayoutMode,
  OnlineSongSearchResult,
  SeedSongMeta,
  StoredCustomSong,
} from '@/types/music';

type DrawerTab = 'ocarina' | 'online' | 'library';
type OcarinaCategoryFilter = 'all' | 'ocarina-melody' | 'warp-song' | 'hyrule-theme';

export interface SongSelectorDrawerProps {
  open: boolean;
  seedSongs: SeedSongMeta[];
  customSongs: StoredCustomSong[];
  compositions?: CompositionDocument[];
  personalBests: Record<string, PersonalBestEntry>;
  activeSongId: string;
  activeLevel: DifficultyLevel;
  keyboardLayout: KeyboardLayoutMode;
  onSelectSeedSong: (meta: SeedSongMeta) => void;
  onSelectCustomSong: (song: StoredCustomSong) => void;
  onForkSeedSong?: (meta: SeedSongMeta) => void;
  onForkCustomSong?: (song: StoredCustomSong) => void;
  forkingSongId?: string | null;
  onSelectComposition?: (doc: CompositionDocument) => void;
  onEditComposition?: (doc: CompositionDocument) => void;
  onDeleteCustomSong: (songId: string) => void;
  onUploadSongFile: (file: File) => void;
  onImportOnlineBuffer: (
    fileName: string,
    buffer: ArrayBuffer,
    meta: OnlineSongSearchResult,
  ) => Promise<void>;
  onChangeKeyboardLayout: (layout: KeyboardLayoutMode) => void;
  onClose: () => void;
}

const FORMAT_BADGE: Record<StoredCustomSong['format'], string> = {
  musicxml: 'XML',
  mxl: 'MXL',
  midi: 'MIDI',
};

const QUICK_DISCOVERY_CHIPS = [
  'Super Mario',
  'Minecraft',
  'Undertale',
  'Pokémon',
  'Sonic',
  'Star Wars',
  'Harry Potter',
  'Dragon Ball',
  'Chopin',
];

const OCARINA_CATEGORY_PILLS: Array<{ id: OcarinaCategoryFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'ocarina-melody', label: 'Melodias da Ocarina' },
  { id: 'warp-song', label: 'Canções de Teleporte' },
  { id: 'hyrule-theme', label: 'Temas de Hyrule' },
];

export const SongSelectorDrawer: React.FC<SongSelectorDrawerProps> = ({
  open,
  seedSongs,
  customSongs,
  compositions = [],
  personalBests,
  activeSongId,
  activeLevel,
  keyboardLayout,
  onSelectSeedSong,
  onSelectCustomSong,
  onForkSeedSong,
  onForkCustomSong,
  forkingSongId = null,
  onSelectComposition,
  onEditComposition,
  onDeleteCustomSong,
  onUploadSongFile,
  onImportOnlineBuffer,
  onChangeKeyboardLayout,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<DrawerTab>('ocarina');
  const [categoryFilter, setCategoryFilter] = useState<OcarinaCategoryFilter>('all');
  const [isDragging, setIsDragging] = useState(false);

  // Built-in Online Song Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<OnlineSongSearchResult[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const filteredSeedSongs = useMemo(() => {
    if (categoryFilter === 'all') return seedSongs;
    return seedSongs.filter((s) => s.category === categoryFilter);
  }, [seedSongs, categoryFilter]);

  if (!open) return null;

  const handleFile = (file?: File | null) => {
    if (!file) return;
    onUploadSongFile(file);
    onClose();
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const runOnlineSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (trimmed.length < 2) return;
    setSearchQuery(trimmed);
    setIsSearching(true);
    setHasSearched(true);
    setSearchError(null);
    setDownloadError(null);

    try {
      const res = await fetch(`/api/songs/search?q=${encodeURIComponent(trimmed)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { results?: OnlineSongSearchResult[] };
      setSearchResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      console.error('Online song search error:', err);
      setSearchError(
        'Não foi possível buscar online agora. Verifique sua conexão e tente novamente.',
      );
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleDownloadAndPlay = async (item: OnlineSongSearchResult) => {
    setDownloadingId(item.id);
    setDownloadError(null);
    try {
      const url = `/api/songs/download?source=${encodeURIComponent(
        item.source,
      )}&target=${encodeURIComponent(item.downloadTarget)}`;
      const res = await fetch(url);
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errJson?.error || `HTTP ${res.status}`);
      }
      const buffer = await res.arrayBuffer();
      const headerFilename = res.headers.get('X-Song-Filename');
      const fallbackExt = item.format === 'midi' ? '.mid' : '.musicxml';
      const fileName = headerFilename || `${item.title}${fallbackExt}`;
      await onImportOnlineBuffer(fileName, buffer, item);
      onClose();
    } catch (err) {
      console.error('Online song download error:', err);
      setDownloadError(
        `Não foi possível baixar "${item.title}". Tente outro resultado da lista!`,
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const getBestFor = (songId: string) => personalBests[`${songId}:L${activeLevel}`];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030611]/86 backdrop-blur-md p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Biblioteca de Músicas e Busca Online"
    >
      {/* Backdrop click close */}
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      {/* Spacious Touch-First Large Modal Drawer */}
      <aside className="relative z-10 w-full max-w-4xl h-[94dvh] rounded-2xl bg-[#090f20] border border-cyan-500/30 shadow-[0_24px_90px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-400 shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-800 bg-[#070c1a] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-400/20 to-cyan-400/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <Music2 className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-white truncate">
                Repertório & Busca Online
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Smart Range Guard ativo para{' '}
                {keyboardLayout === '61-key' ? '61 teclas (Revas KB-330)' : '88 teclas'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
            aria-label="Fechar biblioteca"
          >
            <X className="w-5 h-5" />
            <span className="hidden sm:inline">Fechar</span>
          </button>
        </div>

        {/* 3 Big 48px-Tall Touch Tabs */}
        <div className="grid grid-cols-3 gap-2 px-3 sm:px-5 py-2.5 bg-[#070d1d] border-b border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('ocarina')}
            className={`min-h-[48px] px-3 rounded-xl border font-display text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'ocarina'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <span className="text-base leading-none">🗡️</span>
            <span className="truncate">Ocarina of Time ({seedSongs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('online')}
            className={`min-h-[48px] px-3 rounded-xl border font-display text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'online'
                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.22)]'
                : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <Globe className="w-4 h-4 text-cyan-300 shrink-0" />
            <span className="truncate">Buscar Online</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className={`min-h-[48px] px-3 rounded-xl border font-display text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'library'
                ? 'bg-violet-500/22 border-violet-400 text-violet-100 shadow-[0_0_16px_rgba(139,92,246,0.22)]'
                : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <FolderOpen className="w-4 h-4 text-violet-300 shrink-0" />
            <span className="truncate">
              Minha Biblioteca ({customSongs.length + compositions.length})
            </span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-3.5 sm:p-5">
          {/* TAB 1: OCARINA OF TIME (14 Built-In Songs + Category Filter Pills) */}
          {activeTab === 'ocarina' && (
            <div className="space-y-4">
              {/* Category Filter Pills */}
              <div className="flex flex-wrap gap-2">
                {OCARINA_CATEGORY_PILLS.map((pill) => {
                  const active = categoryFilter === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setCategoryFilter(pill.id)}
                      className={`min-h-[42px] px-3.5 rounded-xl border font-display text-xs sm:text-sm font-bold transition cursor-pointer ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                          : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {/* Big Touch Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredSeedSongs.map((meta) => {
                  const isSelected = meta.id === activeSongId;
                  const isForking = forkingSongId === meta.id;
                  const best = getBestFor(meta.id);

                  return (
                    <div
                      key={meta.id}
                      onClick={() => {
                        onSelectSeedSong(meta);
                        onClose();
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectSeedSong(meta);
                          onClose();
                        }
                      }}
                      className={`min-h-[84px] w-full text-left rounded-2xl p-3.5 border transition cursor-pointer relative overflow-hidden flex flex-col justify-between gap-2.5 ${
                        isSelected
                          ? 'bg-slate-800/95 border-cyan-400/80 shadow-[0_0_24px_rgba(34,211,238,0.18)]'
                          : 'bg-slate-900/75 hover:bg-slate-800/80 border-slate-800'
                      }`}
                    >
                      <span
                        className="absolute left-0 top-0 bottom-0 w-1.5"
                        style={{ backgroundColor: meta.accentColor || '#22d3ee' }}
                      />

                      <div className="pl-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                            {meta.title}
                          </div>
                          <div className="text-xs text-slate-400 truncate mt-0.5">
                            {meta.baseDifficultyLabel}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-mono-num text-slate-300">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-cyan-400" />
                              {meta.bpm} BPM
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700/80 text-[11px]">
                              {meta.timeSignatureLabel}
                            </span>
                            {best && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-400/15 border border-amber-300/45 text-amber-200 font-bold text-[11px]">
                                <Trophy className="w-3 h-3" />
                                {best.rank} · {best.score.toLocaleString('pt-BR')}
                              </span>
                            )}
                          </div>
                        </div>

                        {isSelected && (
                          <span className="shrink-0 w-8 h-8 rounded-full bg-cyan-400/20 border border-cyan-400/70 flex items-center justify-center text-cyan-200">
                            <Check className="w-4 h-4" />
                          </span>
                        )}
                      </div>

                      {onForkSeedSong && (
                        <div className="pl-2.5 flex items-center justify-end">
                          <button
                            type="button"
                            disabled={forkingSongId !== null}
                            onClick={(e) => {
                              e.stopPropagation();
                              onForkSeedSong(meta);
                            }}
                            className="min-h-[44px] px-3 rounded-xl bg-violet-500/18 hover:bg-violet-500/30 disabled:opacity-50 border border-violet-400/50 text-violet-100 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer"
                            title="Criar uma cópia editável no Estúdio sem alterar a original"
                          >
                            {isForking ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <GitFork className="w-4 h-4 text-violet-300" />
                            )}
                            <span>{isForking ? 'Copiando...' : 'Editar Cópia'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: BUILT-IN ONLINE SONG SEARCH (BitMidi + Internet Archive) */}
          {activeTab === 'online' && (
            <div className="space-y-4">
              {/* Big Finger Search Form */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runOnlineSearch(searchQuery);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Search className="w-5 h-5 text-cyan-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar qualquer música (ex.: Super Mario, Minecraft, Undertale...)"
                    className="w-full min-h-[48px] pl-11 pr-4 rounded-xl bg-slate-900 border border-slate-700 text-base text-white placeholder:text-slate-400 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching || searchQuery.trim().length < 2}
                  className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 disabled:opacity-50 text-slate-950 font-display font-extrabold text-sm sm:text-base transition cursor-pointer flex items-center justify-center gap-2 shrink-0"
                >
                  {isSearching ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Search className="w-5 h-5" />
                  )}
                  <span>Buscar</span>
                </button>
              </form>

              {/* 1-Tap Quick Discovery Chips */}
              <div className="space-y-1.5">
                <div className="text-xs font-display font-bold uppercase tracking-wider text-slate-400">
                  Descoberta Rápida (1 Toque)
                </div>
                <div className="flex flex-wrap gap-2">
                  {QUICK_DISCOVERY_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void runOnlineSearch(chip)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-slate-900/90 hover:bg-cyan-500/20 border border-slate-700/90 hover:border-cyan-400/60 text-slate-100 font-display text-sm font-semibold transition cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Error notices */}
              {(searchError || downloadError) && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-3 text-sm text-amber-200">
                  {downloadError || searchError}
                </div>
              )}

              {/* Loading State */}
              {isSearching && (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-cyan-200">
                  <Loader2 className="w-8 h-8 animate-spin" />
                  <span className="font-display text-sm font-semibold">
                    Buscando partituras e MIDIs no BitMidi e Internet Archive...
                  </span>
                </div>
              )}

              {/* Results List */}
              {!isSearching && searchResults.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-display font-bold uppercase tracking-wider text-slate-400">
                    {searchResults.length} músicas encontradas — toque em &ldquo;Baixar &amp; Tocar&rdquo;
                  </div>
                  <div className="grid grid-cols-1 gap-2.5">
                    {searchResults.map((item) => {
                      const isDownloading = downloadingId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="min-h-[76px] rounded-2xl bg-slate-900/80 border border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md font-display text-[11px] font-bold border ${
                                  item.source === 'bitmidi'
                                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                                    : 'bg-violet-500/15 border-violet-400/45 text-violet-200'
                                }`}
                              >
                                {item.source === 'bitmidi' ? 'BitMidi' : 'Internet Archive'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono-num text-[10px] uppercase">
                                {item.format}
                              </span>
                              {item.plays !== undefined && (
                                <span className="text-xs text-slate-400 font-mono-num">
                                  {item.plays.toLocaleString('pt-BR')} plays
                                </span>
                              )}
                            </div>
                            <div className="mt-1 font-display font-extrabold text-sm sm:text-base text-white truncate">
                              {item.title}
                            </div>
                            {item.creator && (
                              <div className="text-xs text-slate-400 truncate">
                                por {item.creator}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={downloadingId !== null}
                            onClick={() => void handleDownloadAndPlay(item)}
                            className="min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 disabled:opacity-55 text-slate-950 font-display font-extrabold text-sm transition cursor-pointer flex items-center justify-center gap-2 shrink-0"
                          >
                            {isDownloading ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Baixando...</span>
                              </>
                            ) : (
                              <>
                                <Download className="w-4 h-4" />
                                <span>Baixar &amp; Tocar</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Empty Search State */}
              {!isSearching && hasSearched && searchResults.length === 0 && !searchError && (
                <div className="py-10 text-center space-y-2 rounded-2xl bg-slate-900/50 border border-slate-800 p-6">
                  <p className="font-display font-bold text-base text-slate-200">
                    Nenhum resultado encontrado para &ldquo;{searchQuery}&rdquo;
                  </p>
                  <p className="text-sm text-slate-400">
                    Experimente termos em inglês (ex.: &ldquo;Mario&rdquo;, &ldquo;Pokemon&rdquo;, &ldquo;Zelda&rdquo;, &ldquo;Minecraft&rdquo;) ou toque nos chips acima!
                  </p>
                </div>
              )}

              {!isSearching && !hasSearched && (
                <div className="py-8 text-center rounded-2xl bg-slate-900/45 border border-slate-800/80 p-5">
                  <Globe className="w-8 h-8 text-cyan-400/80 mx-auto mb-2" />
                  <p className="font-display font-bold text-sm sm:text-base text-slate-200">
                    Baixe milhares de músicas de games, anime e piano direto no app!
                  </p>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Tudo que você baixar fica salvo automaticamente na aba{' '}
                    <strong className="text-violet-300">Minha Biblioteca</strong> com os 4 níveis prontos.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MINHA BIBLIOTECA (Saved Online Downloads + Local File Upload + Keyboard Layout) */}
          {activeTab === 'library' && (
            <div className="space-y-5">
              {/* Large Touch Local Upload Card */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".musicxml,.xml,.mxl,.mid,.midi"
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
                className={`min-h-[92px] rounded-2xl border-2 border-dashed p-5 text-center cursor-pointer transition flex flex-col items-center justify-center ${
                  isDragging
                    ? 'border-cyan-400 bg-cyan-500/15'
                    : 'border-slate-700 hover:border-cyan-400/60 bg-slate-900/55'
                }`}
              >
                <Upload className="w-6 h-6 text-cyan-400 mb-1.5" />
                <p className="font-display text-sm sm:text-base font-bold text-slate-100">
                  Toque aqui para importar arquivo{' '}
                  <span className="text-cyan-300">.musicxml</span>,{' '}
                  <span className="text-cyan-300">.mxl</span> ou{' '}
                  <span className="text-emerald-300">.mid</span> do aparelho
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Salvo automaticamente no seu perfil · compatível com MuseScore, NinSheetMusic e BitMidi.
                </p>
              </div>

              {/* Saved Compositions Created in the Studio */}
              {compositions.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-violet-300">
                    🎼 Minhas Composições ({compositions.length})
                  </h3>
                  <div className="space-y-2.5">
                    {compositions.map((comp) => {
                      const isSelected = comp.id === activeSongId;
                      const best = getBestFor(comp.id);
                      const noteCount = comp.tracks.reduce((sum, t) => sum + t.notes.length, 0);
                      return (
                        <div
                          key={comp.id}
                          className={`rounded-2xl border transition flex items-center justify-between gap-3 p-3 ${
                            isSelected
                              ? 'bg-slate-800/95 border-violet-400/80'
                              : 'bg-slate-900/75 hover:bg-slate-800/75 border-slate-800'
                          }`}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 font-display text-[11px] font-bold">
                                AUTORAL
                              </span>
                              <span className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                                {comp.title}
                              </span>
                            </div>
                            {comp.forkedFrom && (
                              <div className="mt-1 inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/40 text-violet-200 font-display text-[10px] font-semibold">
                                <span className="truncate">
                                  🍴 Cópia de {comp.forkedFrom.title}
                                </span>
                              </div>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs font-mono-num text-slate-400">
                              <span>{comp.bpm} BPM</span>
                              <span>
                                {comp.timeSignature.beats}/{comp.timeSignature.beatType}
                              </span>
                              <span>{noteCount} notas</span>
                              {best && (
                                <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                                  <Trophy className="w-3 h-3" />
                                  {best.rank} · {best.score.toLocaleString('pt-BR')}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {onEditComposition && (
                              <button
                                type="button"
                                onClick={() => {
                                  onEditComposition(comp);
                                  onClose();
                                }}
                                className="min-h-[46px] px-3 rounded-xl bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/50 text-violet-100 font-display text-sm font-bold cursor-pointer"
                              >
                                Editar
                              </button>
                            )}
                            {onSelectComposition && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectComposition(comp);
                                  onClose();
                                }}
                                className="min-h-[46px] px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 font-display text-sm font-bold cursor-pointer"
                              >
                                Jogar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Saved Custom & Downloaded Songs */}
              {customSongs.length > 0 ? (
                <section className="space-y-2.5">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-400">
                    Músicas Salvas ({customSongs.length})
                  </h3>
                  <div className="space-y-2.5">
                    {customSongs.map((item) => {
                      const isSelected = item.id === activeSongId;
                      const best = getBestFor(item.id);
                      return (
                        <div
                          key={item.id}
                          className={`rounded-2xl border transition flex items-center justify-between gap-3 p-3 ${
                            isSelected
                              ? 'bg-slate-800/95 border-emerald-400/75'
                              : 'bg-slate-900/75 hover:bg-slate-800/75 border-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectCustomSong(item);
                              onClose();
                            }}
                            className="flex-1 min-w-0 min-h-[46px] text-left cursor-pointer flex flex-col justify-center"
                          >
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 font-mono-num text-[11px] font-bold">
                                {FORMAT_BADGE[item.format]}
                              </span>
                              <span className="font-display font-extrabold text-sm sm:text-base text-white truncate">
                                {item.title}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
                              <span className="truncate">{item.subtitle}</span>
                              {best && (
                                <span className="inline-flex items-center gap-1 text-amber-300 font-mono-num font-bold">
                                  <Trophy className="w-3 h-3" />
                                  {best.rank} · {best.score.toLocaleString('pt-BR')}
                                </span>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
                            {onForkCustomSong && (
                              <button
                                type="button"
                                disabled={forkingSongId !== null}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onForkCustomSong(item);
                                }}
                                className="min-h-[44px] px-3 rounded-xl bg-violet-500/18 hover:bg-violet-500/30 disabled:opacity-50 border border-violet-400/50 text-violet-100 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer"
                                title="Criar uma cópia editável no Estúdio sem alterar a original"
                              >
                                {forkingSongId === item.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <GitFork className="w-4 h-4 text-violet-300" />
                                )}
                                <span className="hidden sm:inline">Editar Cópia</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCustomSong(item);
                                onClose();
                              }}
                              className="min-h-[44px] px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-100 font-display text-sm font-bold cursor-pointer"
                            >
                              Tocar
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomSong(item.id)}
                              title="Remover música da biblioteca"
                              aria-label={`Remover ${item.title}`}
                              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-amber-200 flex items-center justify-center transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <div className="py-8 text-center rounded-2xl bg-slate-900/45 border border-slate-800 p-5">
                  <p className="font-display font-bold text-sm text-slate-200">
                    Sua biblioteca pessoal ainda está vazia.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Use a aba <strong className="text-cyan-300">Buscar Online</strong> ou importe um arquivo acima!
                  </p>
                </div>
              )}

              {/* Keyboard Layout Selector (Revas KB-330 61-key vs 88-key) */}
              <section className="space-y-2.5 pt-3 border-t border-slate-800">
                <div className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-slate-400">
                  <Keyboard className="w-4 h-4 text-cyan-400" />
                  Alcance do Teclado
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onChangeKeyboardLayout('61-key')}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition cursor-pointer ${
                      keyboardLayout === '61-key'
                        ? 'bg-cyan-500/18 border-cyan-400 text-cyan-100'
                        : 'bg-slate-900/75 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-display text-sm font-extrabold">61 Teclas (Padrão)</div>
                    <div className="text-xs opacity-80">Revas KB-330 · C2–C7</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeKeyboardLayout('88-key')}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition cursor-pointer ${
                      keyboardLayout === '88-key'
                        ? 'bg-cyan-500/18 border-cyan-400 text-cyan-100'
                        : 'bg-slate-900/75 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="font-display text-sm font-extrabold">88 Teclas</div>
                    <div className="text-xs opacity-80">Piano Completo · A0–C8</div>
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};

export default SongSelectorDrawer;
