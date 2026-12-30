'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SEED_SONGS } from '@/data/seed-songs';
import {
  MicInputAdapter,
  NoteEventBus,
  parseMusicXmlToSong,
  PianoSynth,
  ScoringEngine,
  VirtualKeyboardAdapter,
} from '@/engine';
import { useWakeLock } from '@/hooks/useWakeLock';
import {
  DifficultyLevel,
  GameScoreState,
  HandTrack,
  HitFeedbackEvent,
  HitJudgment,
  KeyboardLayoutMode,
  NoteEvent,
  NoteNotationMode,
  SeedSongMeta,
  SongDocument,
  VisualThemeMode,
} from '@/types/music';
import { GuitarHeroHud, StageViewMode } from '@/components/GuitarHeroHud';
import { Keyboard61 } from '@/components/Keyboard61';
import { ResultsModal } from '@/components/ResultsModal';
import { SheetMusicView } from '@/components/SheetMusicView';
import {
  CustomUploadedSong,
  SongSelectorDrawer,
} from '@/components/SongSelectorDrawer';
import { LoopRange, WaterfallHighway } from '@/components/WaterfallHighway';

const INITIAL_SCORE_STATE: GameScoreState = {
  score: 0,
  streak: 0,
  maxStreak: 0,
  baseMultiplier: 1,
  effectiveMultiplier: 1,
  overdriveCharge: 0,
  isOverdriveActive: false,
  overdriveRemainingMs: 0,
  counts: { PERFECT: 0, GOOD: 0, OK: 0, MISS: 0 },
  totalNotesEvaluated: 0,
  totalPlayableNotes: 0,
  accuracyPercent: 0,
  rockMeter: 60,
  milestoneBanner: null,
  measureStats: {},
  rank: 'C',
};

interface ActiveXmlSource {
  id: string;
  subtitleOverride?: string;
  xmlText: string;
}

export default function PianoTutorStagePage() {
  // User preferences & mode state
  const [level, setLevel] = useState<DifficultyLevel>(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [viewMode, setViewMode] = useState<StageViewMode>('hybrid');
  const [notationMode, setNotationMode] = useState<NoteNotationMode>('cde');
  const [themeMode, setThemeMode] = useState<VisualThemeMode>('arcade');
  const [keyboardLayout, setKeyboardLayout] = useState<KeyboardLayoutMode>('61-key');

  // Song & Library state
  const [activeSource, setActiveSource] = useState<ActiveXmlSource | null>(null);
  const [customSongs, setCustomSongs] = useState<CustomUploadedSong[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Playback & Loop state
  const [isPlaying, setIsPlaying] = useState(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [loopRange, setLoopRange] = useState<LoopRange | null>(null);
  const [showResults, setShowResults] = useState(false);

  // Audio / Mic / Score UI state
  const [scoreState, setScoreState] = useState<GameScoreState>(INITIAL_SCORE_STATE);
  const [visibleBanner, setVisibleBanner] = useState<string | null>(null);
  const [isMicConnected, setIsMicConnected] = useState(false);
  const [isMicConnecting, setIsMicConnecting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [isSynthMuted, setIsSynthMuted] = useState(false);

  // Visual keyboard reactive highlights (throttled/event-driven, separate from 60fps canvas refs)
  const [activeMidis, setActiveMidis] = useState<Set<number>>(() => new Set());
  const [upcomingTargets, setUpcomingTargets] = useState<Map<number, HandTrack>>(() => new Map());
  const [recentHitMidis, setRecentHitMidis] = useState<Map<number, HandTrack>>(() => new Map());
  const [isCompactLandscape, setIsCompactLandscape] = useState(false);

  // Keep screen awake on Android tablets/phones while playing or listening with mic
  useWakeLock(isPlaying || isMicConnected);

  // Parse SongDocument whenever XML source, level, or keyboard layout changes
  const song: SongDocument | null = useMemo(() => {
    if (!activeSource) return null;
    try {
      return parseMusicXmlToSong(activeSource.xmlText, {
        id: activeSource.id,
        level,
        layout: keyboardLayout,
        subtitleOverride: activeSource.subtitleOverride,
      });
    } catch (err) {
      console.error('Failed to parse MusicXML:', err);
      return null;
    }
  }, [activeSource, level, keyboardLayout]);

  // Persistent engine instances
  const eventBusRef = useRef<NoteEventBus | null>(null);
  const micAdapterRef = useRef<MicInputAdapter | null>(null);
  const virtualAdapterRef = useRef<VirtualKeyboardAdapter | null>(null);
  const synthRef = useRef<PianoSynth | null>(null);
  const scoringEngineRef = useRef<ScoringEngine | null>(null);

  // High-frequency 60fps refs shared with WaterfallHighway & SheetMusicView
  const currentTimeMsRef = useRef<number>(0);
  const activeMidisRef = useRef<Set<number>>(new Set());
  const scoreStateRef = useRef<GameScoreState>(INITIAL_SCORE_STATE);
  const feedbackQueueRef = useRef<HitFeedbackEvent[]>([]);
  const evaluatedJudgmentsRef = useRef<Map<string, HitJudgment>>(new Map());
  const playedBackingIdsRef = useRef<Set<string>>(new Set());
  const lastBannerValueRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const hitFlashTimersRef = useRef<Map<number, number>>(new Map());

  // Latest reactive values for callbacks
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const songRef = useRef(song);
  songRef.current = song;
  const loopRangeRef = useRef(loopRange);
  loopRangeRef.current = loopRange;

  // Compute loop boundaries in ms
  const getPlayWindowBounds = useCallback(
    (targetSong: SongDocument | null, targetLoop: LoopRange | null) => {
      if (!targetSong) {
        return { startMs: 0, endMs: 0, countInMs: 0, beatsPerMeasure: 4, beatMs: 500 };
      }
      const beatMs = 60000 / Math.max(30, targetSong.bpm);
      const beatsPerMeasure = targetSong.timeSignature.beats || 4;
      const countInMs = beatMs * beatsPerMeasure;

      if (targetLoop && targetSong.measures.length > 0) {
        const startMeasure = targetSong.measures.find((m) => m.number === targetLoop.startMeasure);
        const endMeasure = targetSong.measures.find((m) => m.number === targetLoop.endMeasure);
        const startMs = startMeasure ? startMeasure.startTimeMs : 0;
        const endMs = endMeasure ? endMeasure.endTimeMs : targetSong.durationMs;
        return { startMs, endMs, countInMs, beatsPerMeasure, beatMs };
      }

      return {
        startMs: 0,
        endMs: targetSong.durationMs,
        countInMs,
        beatsPerMeasure,
        beatMs,
      };
    },
    [],
  );

  // Helper to update milestone banner with auto-dismiss after 2.6s
  const syncScoreState = useCallback((next: GameScoreState) => {
    scoreStateRef.current = next;
    setScoreState(next);

    if (next.milestoneBanner && next.milestoneBanner !== lastBannerValueRef.current) {
      lastBannerValueRef.current = next.milestoneBanner;
      setVisibleBanner(next.milestoneBanner);
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setVisibleBanner(null);
      }, 2600);
    } else if (!next.milestoneBanner) {
      lastBannerValueRef.current = null;
    }
  }, []);

  // Detect compact Android landscape height
  useEffect(() => {
    const checkViewport = () => {
      setIsCompactLandscape(window.innerHeight < 520);
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Load initial seed song (Lost Woods!)
  const loadSeedSong = useCallback(async (meta: SeedSongMeta) => {
    setLoadError(null);
    setIsPlaying(false);
    setShowResults(false);
    setLoopRange(null);
    setCountInBeat(null);
    try {
      const res = await fetch(meta.xmlUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xmlText = await res.text();
      setActiveSource({
        id: meta.id,
        subtitleOverride: meta.subtitle,
        xmlText,
      });
    } catch (err) {
      console.error('Error loading seed song:', err);
      setLoadError(`Não foi possível carregar "${meta.title}".`);
    }
  }, []);

  useEffect(() => {
    if (SEED_SONGS.length > 0) {
      void loadSeedSong(SEED_SONGS[0]);
    }
  }, [loadSeedSong]);

  // Initialize NoteEventBus, VirtualKeyboardAdapter, MicInputAdapter, PianoSynth once
  useEffect(() => {
    const bus = new NoteEventBus();
    const mic = new MicInputAdapter();
    const virtual = new VirtualKeyboardAdapter();
    const synth = new PianoSynth();
    const hitFlashTimers = hitFlashTimersRef.current;

    eventBusRef.current = bus;
    micAdapterRef.current = mic;
    virtualAdapterRef.current = virtual;
    synthRef.current = synth;

    const unregMic = bus.registerAdapter(mic);
    const unregVirtual = bus.registerAdapter(virtual);
    void virtual.connect();

    const unsubOn = bus.onNoteOn((event: NoteEvent) => {
      activeMidisRef.current.add(event.midiNote);
      setActiveMidis(new Set(activeMidisRef.current));

      // Play immediate synth audio for touch / PC keyboard input (never double-play mic input!)
      if (event.source === 'virtual') {
        void synth.resume();
        synth.noteOn(event.midiNote, event.velocity);
      }

      // Score the note if song is actively playing
      const engine = scoringEngineRef.current;
      if (engine && isPlayingRef.current) {
        const feedback = engine.handleNoteOn(event, currentTimeMsRef.current);
        if (feedback) {
          evaluatedJudgmentsRef.current.set(feedback.noteId, feedback.judgment);
          feedbackQueueRef.current.push(feedback);
          syncScoreState(engine.getState());

          if (feedback.judgment !== 'MISS') {
            setRecentHitMidis((prev) => {
              const next = new Map(prev);
              next.set(feedback.midiNote, feedback.hand);
              return next;
            });
            const prevTimer = hitFlashTimersRef.current.get(feedback.midiNote);
            if (prevTimer) window.clearTimeout(prevTimer);
            const timer = window.setTimeout(() => {
              setRecentHitMidis((prev) => {
                if (!prev.has(feedback.midiNote)) return prev;
                const next = new Map(prev);
                next.delete(feedback.midiNote);
                return next;
              });
            }, 220);
            hitFlashTimersRef.current.set(feedback.midiNote, timer);
          }
        }
      }
    });

    const unsubOff = bus.onNoteOff((event: NoteEvent) => {
      activeMidisRef.current.delete(event.midiNote);
      setActiveMidis(new Set(activeMidisRef.current));
      if (event.source === 'virtual') {
        synth.noteOff(event.midiNote);
      }
    });

    return () => {
      unsubOn();
      unsubOff();
      unregMic();
      unregVirtual();
      void virtual.disconnect();
      void mic.disconnect();
      synth.dispose();
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      hitFlashTimers.forEach((t) => window.clearTimeout(t));
      hitFlashTimers.clear();
    };
  }, [syncScoreState]);

  // Reset ScoringEngine & clock whenever song or loopRange changes
  const resetRunToStart = useCallback(
    (autoPlay: boolean, overrideLoop?: LoopRange | null) => {
      const currentSong = songRef.current;
      const effectiveLoop = overrideLoop !== undefined ? overrideLoop : loopRangeRef.current;
      if (!currentSong) return;

      const { startMs, countInMs } = getPlayWindowBounds(currentSong, effectiveLoop);
      currentTimeMsRef.current = autoPlay ? startMs - countInMs : startMs;
      evaluatedJudgmentsRef.current.clear();
      feedbackQueueRef.current.length = 0;
      playedBackingIdsRef.current.clear();
      setVisibleBanner(null);
      lastBannerValueRef.current = null;
      setShowResults(false);
      setCountInBeat(autoPlay ? 1 : null);

      const latency = micAdapterRef.current?.isConnected()
        ? micAdapterRef.current.latencyOffsetMs
        : 0;

      if (!scoringEngineRef.current) {
        scoringEngineRef.current = new ScoringEngine(currentSong, {
          latencyOffsetMs: latency,
          loopRange: effectiveLoop,
        });
      } else {
        scoringEngineRef.current.reset(currentSong, {
          latencyOffsetMs: latency,
          loopRange: effectiveLoop,
        });
      }

      syncScoreState(scoringEngineRef.current.getState());
      setIsPlaying(autoPlay);
    },
    [getPlayWindowBounds, syncScoreState],
  );

  useEffect(() => {
    if (!song) return;
    resetRunToStart(false);
  }, [song, resetRunToStart]);

  // Main requestAnimationFrame Game Clock Loop (Count-in, Backing Synth, Mic Expected Notes, Scoring, Loop, Finale)
  useEffect(() => {
    if (!song) return;

    let rafId = 0;
    let lastFrameTs = performance.now();
    let lastCountInBeatSent = -1;
    let lastUiSyncTs = 0;
    let lastUpcomingKey = '';

    const tick = (frameTs: number) => {
      const dtRealMs = Math.min(80, Math.max(0, frameTs - lastFrameTs));
      lastFrameTs = frameTs;

      const currentSong = songRef.current;
      const currentLoop = loopRangeRef.current;
      const engine = scoringEngineRef.current;
      const synth = synthRef.current;
      const mic = micAdapterRef.current;

      if (currentSong && engine) {
        const { startMs, endMs, countInMs, beatsPerMeasure, beatMs } =
          getPlayWindowBounds(currentSong, currentLoop);

        if (isPlayingRef.current) {
          const prevTimeMs = currentTimeMsRef.current;
          const nextTimeMs = prevTimeMs + dtRealMs * playbackRateRef.current;
          currentTimeMsRef.current = nextTimeMs;

          // 1. 4-Beat (or 3-Beat for 3/4) Visual + Audio Count-In before startMs
          if (nextTimeMs < startMs) {
            const elapsedCountIn = nextTimeMs - (startMs - countInMs);
            const beatNum = Math.min(
              beatsPerMeasure,
              Math.max(1, Math.floor(elapsedCountIn / beatMs) + 1),
            );
            if (beatNum !== lastCountInBeatSent) {
              lastCountInBeatSent = beatNum;
              setCountInBeat(beatNum);
              synth?.playMetronomeTick(beatNum === 1);
            }
          } else {
            if (lastCountInBeatSent !== -1) {
              lastCountInBeatSent = -1;
              setCountInBeat(null);
            }

            // 2. Auto-play Backing Accompaniment Notes (e.g., Left Hand in Levels 1 & 2)
            for (const bn of currentSong.backingNotes) {
              if (bn.startTimeMs < startMs || bn.startTimeMs > endMs) continue;
              if (
                bn.startTimeMs <= nextTimeMs &&
                bn.startTimeMs >= nextTimeMs - 140 &&
                !playedBackingIdsRef.current.has(bn.id)
              ) {
                playedBackingIdsRef.current.add(bn.id);
                const scaledDur = bn.durationMs / Math.max(0.25, playbackRateRef.current);
                synth?.playNote(bn.midiNote, scaledDur, bn.velocity * 0.65);
              }
            }

            // 3. Advance Scoring Engine (detect missed notes non-punitively & drain overdrive)
            const misses = engine.advanceTime(nextTimeMs);
            if (misses.length > 0) {
              for (const m of misses) {
                evaluatedJudgmentsRef.current.set(m.noteId, 'MISS');
              }
              syncScoreState(engine.getState());
            } else if (engine.getState().isOverdriveActive && frameTs - lastUiSyncTs > 80) {
              syncScoreState(engine.getState());
            }

            // 4. Feed upcoming expected MIDI notes to MicInputAdapter for Score-Informed FFT polyphony
            if (mic?.isConnected()) {
              const expected = engine.getExpectedNotesAt(nextTimeMs, 320);
              mic.setExpectedMidiNotes(expected.map((n) => n.midiNote));
            }

            // 5. Handle A-B Loop Wrap OR End-of-Song Finale!
            if (currentLoop) {
              if (nextTimeMs >= endMs + 280) {
                // Seamless A-B measure loop restart with 1-measure count-in
                currentTimeMsRef.current = startMs - countInMs;
                evaluatedJudgmentsRef.current.clear();
                feedbackQueueRef.current.length = 0;
                playedBackingIdsRef.current.clear();
                lastCountInBeatSent = -1;
                engine.reset(currentSong, {
                  latencyOffsetMs: mic?.isConnected() ? mic.latencyOffsetMs : 0,
                  loopRange: currentLoop,
                });
                syncScoreState(engine.getState());
              }
            } else if (nextTimeMs >= currentSong.durationMs + 600) {
              setIsPlaying(false);
              setCountInBeat(null);
              syncScoreState(engine.getState());
              setShowResults(true);
            }
          }
        }

        // Periodic UI updates (~15fps): live mic meter & upcoming key halos on Keyboard61
        if (frameTs - lastUiSyncTs >= 66) {
          lastUiSyncTs = frameTs;

          if (mic?.isConnected()) {
            // Boost gentle piano RMS into crisp visual meter 0..1
            const rawLvl = mic.getInputLevel();
            setMicLevel(Math.min(1, rawLvl * 7.5));
          }

          const nowMs = currentTimeMsRef.current;
          const nextMap = new Map<number, HandTrack>();
          for (const note of currentSong.playableNotes) {
            if (note.startTimeMs >= nowMs - 60 && note.startTimeMs <= nowMs + 650) {
              if (!evaluatedJudgmentsRef.current.has(note.id)) {
                nextMap.set(note.midiNote, note.hand);
              }
            }
          }
          let keySig = '';
          nextMap.forEach((h, m) => {
            keySig += `${m}:${h},`;
          });
          if (keySig !== lastUpcomingKey) {
            lastUpcomingKey = keySig;
            setUpcomingTargets(nextMap);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [song, getPlayWindowBounds, syncScoreState]);

  // Handlers
  const handleTogglePlay = useCallback(() => {
    const synth = synthRef.current;
    if (synth) {
      void synth.resume();
    }
    const currentSong = songRef.current;
    if (!currentSong) return;

    if (isPlayingRef.current) {
      setIsPlaying(false);
      setCountInBeat(null);
      return;
    }

    const { startMs, endMs } = getPlayWindowBounds(
      currentSong,
      loopRangeRef.current,
    );

    // If at start or already finished, launch cleanly with 1-measure count-in
    if (
      currentTimeMsRef.current <= startMs + 5 ||
      currentTimeMsRef.current >= endMs + 200
    ) {
      resetRunToStart(true);
      return;
    }

    // Resume mid-song directly
    setShowResults(false);
    setIsPlaying(true);
  }, [getPlayWindowBounds, resetRunToStart]);

  const handleRestart = useCallback(() => {
    if (synthRef.current) void synthRef.current.resume();
    resetRunToStart(true);
  }, [resetRunToStart]);

  const handleActivateOverdrive = useCallback(() => {
    const engine = scoringEngineRef.current;
    if (!engine) return;
    if (engine.activateOverdrive()) {
      syncScoreState(engine.getState());
    }
  }, [syncScoreState]);

  const handleToggleMic = useCallback(async () => {
    const mic = micAdapterRef.current;
    if (!mic) return;
    setMicError(null);

    if (mic.isConnected()) {
      await mic.disconnect();
      setIsMicConnected(false);
      setMicLevel(0);
      scoringEngineRef.current?.setLatencyOffsetMs(0);
      return;
    }

    setIsMicConnecting(true);
    try {
      await mic.connect();
      setIsMicConnected(true);
      scoringEngineRef.current?.setLatencyOffsetMs(mic.latencyOffsetMs);
    } catch (err) {
      console.error('Mic connect failed:', err);
      setIsMicConnected(false);
      setMicError(
        'Não foi possível acessar o microfone. Verifique a permissão no navegador.',
      );
    } finally {
      setIsMicConnecting(false);
    }
  }, []);

  const handleToggleSynthMute = useCallback(() => {
    const synth = synthRef.current;
    if (!synth) return;
    const nextMuted = !synth.isMuted();
    synth.setMuted(nextMuted);
    setIsSynthMuted(nextMuted);
  }, []);

  const handleUploadMusicXml = useCallback(async (file: File) => {
    setLoadError(null);
    try {
      const xmlText = await file.text();
      const baseName = file.name.replace(/\.(musicxml|xml)$/i, '');
      const id = `custom-${Date.now()}`;
      // Validate parsing immediately before switching
      const parsed = parseMusicXmlToSong(xmlText, {
        id,
        level: 1,
        layout: keyboardLayout,
        subtitleOverride: 'Partitura Importada',
      });
      const entry: CustomUploadedSong = {
        id,
        title: parsed.title || baseName,
        subtitle: `${parsed.measures.length} compassos · ${parsed.bpm} BPM`,
        xmlText,
      };
      setCustomSongs((prev) => [entry, ...prev]);
      setLoopRange(null);
      setActiveSource({
        id,
        subtitleOverride: 'Partitura Importada',
        xmlText,
      });
    } catch (err) {
      console.error('Upload XML failed:', err);
      setLoadError(
        'O arquivo não parece ser um MusicXML (.musicxml / .xml) válido. Exporte sem compressão no MuseScore.',
      );
    }
  }, [keyboardLayout]);

  const handleSelectCustomSong = useCallback((custom: CustomUploadedSong) => {
    setLoadError(null);
    setLoopRange(null);
    setShowResults(false);
    setActiveSource({
      id: custom.id,
      subtitleOverride: custom.subtitle,
      xmlText: custom.xmlText,
    });
  }, []);

  const handlePracticeLoop = useCallback(
    (range: LoopRange) => {
      setLoopRange(range);
      loopRangeRef.current = range;
      setShowResults(false);
      if (synthRef.current) void synthRef.current.resume();
      resetRunToStart(true, range);
    },
    [resetRunToStart],
  );

  const handleClearLoop = useCallback(() => {
    setLoopRange(null);
    loopRangeRef.current = null;
    resetRunToStart(false, null);
  }, [resetRunToStart]);

  // Global keyboard shortcuts (Space = Play/Pause, Enter = Overdrive, Escape = close overlays)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'Enter') {
        if (!scoreStateRef.current.isOverdriveActive && scoreStateRef.current.overdriveCharge >= 50) {
          e.preventDefault();
          handleActivateOverdrive();
        }
      } else if (e.code === 'Escape') {
        setIsDrawerOpen(false);
        setShowResults(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleActivateOverdrive]);

  // Direct touch / pointer callbacks from Keyboard61
  const handleVirtualKeyDown = useCallback((midiNote: number) => {
    virtualAdapterRef.current?.triggerNoteOn(midiNote, 0.85);
  }, []);

  const handleVirtualKeyUp = useCallback((midiNote: number) => {
    virtualAdapterRef.current?.triggerNoteOff(midiNote);
  }, []);

  // Split view proportions adapted for Tablet vs Compact Android Phone Landscape
  const sheetHeightClass =
    viewMode === 'sheet'
      ? 'flex-1 min-h-0'
      : viewMode === 'hybrid'
        ? isCompactLandscape
          ? 'h-[24%] min-h-[82px] max-h-[115px] shrink-0'
          : 'h-[30%] min-h-[118px] max-h-[210px] shrink-0'
        : 'hidden';

  const keyboardHeightClass = isCompactLandscape
    ? 'h-[22%] min-h-[68px] max-h-[96px] shrink-0'
    : 'h-[19%] min-h-[92px] max-h-[138px] shrink-0';

  return (
    <main className="w-full h-[100dvh] flex flex-col bg-[#060913] text-slate-100 overflow-hidden">
      {/* Top Guitar Hero HUD */}
      <GuitarHeroHud
        songTitle={song?.title ?? 'Carregando...'}
        songSubtitle={song?.subtitle}
        scoreState={scoreState}
        isPlaying={isPlaying}
        countInBeat={countInBeat}
        level={level}
        playbackRate={playbackRate}
        viewMode={viewMode}
        notationMode={notationMode}
        themeMode={themeMode}
        isMicConnected={isMicConnected}
        isMicConnecting={isMicConnecting}
        micLevel={micLevel}
        micError={micError}
        isSynthMuted={isSynthMuted}
        loopRange={loopRange}
        compact={isCompactLandscape}
        onOpenSongDrawer={() => setIsDrawerOpen(true)}
        onTogglePlay={handleTogglePlay}
        onRestart={handleRestart}
        onActivateOverdrive={handleActivateOverdrive}
        onToggleMic={handleToggleMic}
        onToggleSynthMute={handleToggleSynthMute}
        onChangeLevel={(lvl) => setLevel(lvl)}
        onChangePlaybackRate={(rate) => setPlaybackRate(rate)}
        onChangeViewMode={(mode) => setViewMode(mode)}
        onToggleNotation={() =>
          setNotationMode((prev) => (prev === 'cde' ? 'doremi' : 'cde'))
        }
        onToggleTheme={() =>
          setThemeMode((prev) => (prev === 'arcade' ? 'zen' : 'arcade'))
        }
        onUploadMusicXml={handleUploadMusicXml}
        onClearLoop={handleClearLoop}
      />

      {/* Non-blocking load error notice */}
      {loadError && (
        <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-400/35 text-amber-200 text-xs flex items-center justify-between">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setLoadError(null)}
            className="text-amber-100 underline ml-3 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Main Performance Stage */}
      <section className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 1. Synchronized OSMD Sheet Music Strip (Hybrid or Sheet-only) */}
        {viewMode !== 'waterfall' && (
          <div className={sheetHeightClass}>
            <SheetMusicView
              song={song}
              currentTimeMsRef={currentTimeMsRef}
              isPlaying={isPlaying}
              compact={isCompactLandscape}
              fullHeight={viewMode === 'sheet'}
              loopRange={loopRange}
              isOverdriveActive={scoreState.isOverdriveActive && themeMode === 'arcade'}
            />
          </div>
        )}

        {/* 2. 60fps Guitar Hero Waterfall Highway (Hybrid or Waterfall-only) */}
        {viewMode !== 'sheet' && (
          <div className="flex-1 min-h-0 relative">
            <WaterfallHighway
              song={song}
              layout={keyboardLayout}
              notationMode={notationMode}
              themeMode={themeMode}
              playbackRate={playbackRate}
              isPlaying={isPlaying}
              countInBeat={countInBeat}
              loopRange={loopRange}
              currentTimeMsRef={currentTimeMsRef}
              activeMidisRef={activeMidisRef}
              scoreStateRef={scoreStateRef}
              feedbackQueueRef={feedbackQueueRef}
              evaluatedJudgmentsRef={evaluatedJudgmentsRef}
              milestoneBanner={visibleBanner}
            />
          </div>
        )}

        {/* 3. 1:1 Pixel-Aligned 61-Key Revas KB-330 Interactive Keyboard Mirror */}
        <div className={keyboardHeightClass}>
          <Keyboard61
            layout={keyboardLayout}
            notationMode={notationMode}
            themeMode={themeMode}
            activeMidis={activeMidis}
            upcomingTargets={upcomingTargets}
            recentHitMidis={recentHitMidis}
            effectiveMultiplier={scoreState.effectiveMultiplier}
            isOverdriveActive={scoreState.isOverdriveActive && themeMode === 'arcade'}
            compact={isCompactLandscape}
            onKeyDown={handleVirtualKeyDown}
            onKeyUp={handleVirtualKeyUp}
          />
        </div>
      </section>

      {/* Slide-Over Song Library Drawer */}
      <SongSelectorDrawer
        open={isDrawerOpen}
        seedSongs={SEED_SONGS}
        customSongs={customSongs}
        activeSongId={activeSource?.id ?? ''}
        activeLevel={level}
        keyboardLayout={keyboardLayout}
        onSelectSeedSong={loadSeedSong}
        onSelectCustomSong={handleSelectCustomSong}
        onUploadMusicXml={handleUploadMusicXml}
        onChangeKeyboardLayout={(lay) => setKeyboardLayout(lay)}
        onClose={() => setIsDrawerOpen(false)}
      />

      {/* Celebratory Finale & Measure Heatmap A-B Loop Modal */}
      <ResultsModal
        open={showResults}
        song={song}
        level={level}
        scoreState={scoreState}
        onReplay={handleRestart}
        onPracticeLoop={handlePracticeLoop}
        onOpenSongDrawer={() => {
          setShowResults(false);
          setIsDrawerOpen(true);
        }}
        onClose={() => setShowResults(false)}
      />
    </main>
  );
}
