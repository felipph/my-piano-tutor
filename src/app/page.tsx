'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SEED_SONGS } from '@/data/seed-songs';
import {
  compositionToMusicXml,
  createEmptyComposition,
  forkMusicXmlToComposition,
  importSongFileToMusicXml,
  MicInputAdapter,
  NoteEventBus,
  parseMusicXmlToSong,
  PianoSynth,
  ScoringEngine,
  VirtualKeyboardAdapter,
  WebMidiAdapter,
} from '@/engine';
import { useWakeLock } from '@/hooks/useWakeLock';
import {
  DEFAULT_SENSORY_PREFERENCES,
  deleteComposition,
  deleteCustomSong,
  duplicateComposition,
  getActiveProfileId,
  getBestConcertReplay,
  listCompositions,
  listCustomSongs,
  listPersonalBests,
  listProfiles,
  PersonalBestEntry,
  recordPersonalBest,
  saveComposition,
  saveConcertReplay,
  saveCustomSong,
  setActiveProfileId,
  updateProfilePreferences,
} from '@/storage/profile-store';
import {
  AudioGuideMode,
  CompositionDocument,
  ConcertReplayRecord,
  DifficultyLevel,
  GameScoreState,
  HandTrack,
  HitFeedbackEvent,
  HitJudgment,
  KeyboardLayoutMode,
  MidiDeviceInfo,
  NoteEvent,
  NoteNotationMode,
  OnlineSongSearchResult,
  PlayerProfile,
  PracticePlayMode,
  ReadingAidMode,
  RecordedNoteFrame,
  SeedSongMeta,
  SensoryPreferences,
  SongDocument,
  StoredCustomSong,
  VisualThemeMode,
} from '@/types/music';
import { CompositionStudio } from '@/components/CompositionStudio';
import { GuitarHeroHud, StageViewMode } from '@/components/GuitarHeroHud';
import { HomeHub } from '@/components/HomeHub';
import { Keyboard61 } from '@/components/Keyboard61';
import { LandscapeGuard } from '@/components/LandscapeGuard';
import { MelodyPortalModal } from '@/components/MelodyPortalModal';
import { ResultsModal, SavedPersonalBest } from '@/components/ResultsModal';
import { SheetMusicView } from '@/components/SheetMusicView';
import { SongSelectorDrawer } from '@/components/SongSelectorDrawer';
import { TouchSettingsModal } from '@/components/TouchSettingsModal';
import { LoopRange, WaterfallHighway } from '@/components/WaterfallHighway';

type AppScreen = 'hub' | 'stage' | 'studio';

const FREE_PROFILE_ID = 'free-mode';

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
  expressiveHits: 0,
  rank: 'C',
};

interface ActiveXmlSource {
  id: string;
  subtitleOverride?: string;
  xmlText: string;
}

export default function PianoTutorStagePage() {
  // Fase C1 Top-Level Navigation Screen ('hub' | 'stage' | 'studio')
  const [appScreen, setAppScreen] = useState<AppScreen>('hub');
  const [compositions, setCompositions] = useState<CompositionDocument[]>([]);
  const [activeComposition, setActiveComposition] = useState<CompositionDocument | null>(null);
  const [forkingSongId, setForkingSongId] = useState<string | null>(null);

  // Phase 2 Profile & Portal state
  const [profiles, setProfiles] = useState<PlayerProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<PlayerProfile | null>(null);
  const [isPortalOpen, setIsPortalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // User preferences & mode state
  const [level, setLevel] = useState<DifficultyLevel>(1);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [viewMode, setViewMode] = useState<StageViewMode>('hybrid');
  const [notationMode, setNotationMode] = useState<NoteNotationMode>(
    DEFAULT_SENSORY_PREFERENCES.notationMode,
  );
  const [themeMode, setThemeMode] = useState<VisualThemeMode>(
    DEFAULT_SENSORY_PREFERENCES.themeMode,
  );
  const [keyboardLayout, setKeyboardLayout] = useState<KeyboardLayoutMode>(
    DEFAULT_SENSORY_PREFERENCES.keyboardLayout,
  );
  const [readingAidMode, setReadingAidMode] = useState<ReadingAidMode>(
    DEFAULT_SENSORY_PREFERENCES.readingAidMode,
  );
  const [practiceMode, setPracticeMode] = useState<PracticePlayMode>(
    DEFAULT_SENSORY_PREFERENCES.practiceMode,
  );
  // Default to 'guide-and-backing' so pressing Play plays BOTH melody guide + left-hand accompaniment!
  const [audioGuideMode, setAudioGuideMode] = useState<AudioGuideMode>(
    DEFAULT_SENSORY_PREFERENCES.audioGuideMode ?? 'guide-and-backing',
  );

  // Song, Library, Personal Bests & Replay state
  const [activeSource, setActiveSource] = useState<ActiveXmlSource | null>(null);
  const [customSongs, setCustomSongs] = useState<StoredCustomSong[]>([]);
  const [personalBests, setPersonalBests] = useState<Record<string, PersonalBestEntry>>({});
  const [latestResultBest, setLatestResultBest] = useState<SavedPersonalBest | null>(null);
  const [latestIsNewBest, setLatestIsNewBest] = useState(false);
  const [availableReplay, setAvailableReplay] = useState<ConcertReplayRecord | null>(null);
  const [isReplaying, setIsReplaying] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Playback, Explorer Wait & Loop state
  const [isPlaying, setIsPlaying] = useState(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [loopRange, setLoopRange] = useState<LoopRange | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [waitingMidis, setWaitingMidis] = useState<Set<number>>(() => new Set());

  // Audio / Mic / MIDI / Score UI state
  const [scoreState, setScoreState] = useState<GameScoreState>(INITIAL_SCORE_STATE);
  const [visibleBanner, setVisibleBanner] = useState<string | null>(null);
  const [isMicConnected, setIsMicConnected] = useState(false);
  const [isMicConnecting, setIsMicConnecting] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const [isMidiSupported, setIsMidiSupported] = useState(false);
  const [isMidiConnected, setIsMidiConnected] = useState(false);
  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [midiError, setMidiError] = useState<string | null>(null);

  // Visual keyboard reactive highlights
  const [activeMidis, setActiveMidis] = useState<Set<number>>(() => new Set());
  const [upcomingTargets, setUpcomingTargets] = useState<Map<number, HandTrack>>(() => new Map());
  const [recentHitMidis, setRecentHitMidis] = useState<Map<number, HandTrack>>(() => new Map());
  const [isCompactLandscape, setIsCompactLandscape] = useState(false);
  const [eventBusInstance, setEventBusInstance] = useState<NoteEventBus | null>(null);
  const [synthInstance, setSynthInstance] = useState<PianoSynth | null>(null);

  const effectiveProfileId = activeProfile?.id ?? FREE_PROFILE_ID;

  // Keep screen awake on Android tablets/phones while playing, composing, or listening
  useWakeLock(appScreen === 'studio' || isPlaying || isMicConnected || isMidiConnected);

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
  const midiAdapterRef = useRef<WebMidiAdapter | null>(null);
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
  const playedGuideIdsRef = useRef<Set<string>>(new Set());
  const lastBannerValueRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const hitFlashTimersRef = useRef<Map<number, number>>(new Map());

  // Concert Recording & Replay refs
  const recordedFramesRef = useRef<RecordedNoteFrame[]>([]);
  const activeRecordingStartsRef = useRef<Map<number, { songTimeMs: number; velocity: number }>>(
    new Map(),
  );
  const replayRecordRef = useRef<ConcertReplayRecord | null>(null);
  const replayFiredIndicesRef = useRef<Set<number>>(new Set());
  const replayKeyReleaseTimersRef = useRef<number[]>([]);

  // Latest reactive values for rAF & bus callbacks
  const appScreenRef = useRef(appScreen);
  appScreenRef.current = appScreen;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const isReplayingRef = useRef(isReplaying);
  isReplayingRef.current = isReplaying;
  const isPortalOpenRef = useRef(isPortalOpen);
  isPortalOpenRef.current = isPortalOpen;
  const isSettingsOpenRef = useRef(isSettingsOpen);
  isSettingsOpenRef.current = isSettingsOpen;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const practiceModeRef = useRef(practiceMode);
  practiceModeRef.current = practiceMode;
  const audioGuideModeRef = useRef(audioGuideMode);
  audioGuideModeRef.current = audioGuideMode;
  const songRef = useRef(song);
  songRef.current = song;
  const loopRangeRef = useRef(loopRange);
  loopRangeRef.current = loopRange;
  const levelRef = useRef(level);
  levelRef.current = level;
  const effectiveProfileIdRef = useRef(effectiveProfileId);
  effectiveProfileIdRef.current = effectiveProfileId;

  // Apply SensoryPreferences cleanly from an active profile
  const applyPreferences = useCallback((prefs: SensoryPreferences) => {
    setNotationMode(prefs.notationMode);
    setThemeMode(prefs.themeMode);
    setKeyboardLayout(prefs.keyboardLayout);
    setReadingAidMode(prefs.readingAidMode);
    setPracticeMode(prefs.practiceMode);
    const resolvedGuide: AudioGuideMode =
      prefs.audioGuideMode ?? (prefs.synthMuted ? 'muted' : 'guide-and-backing');
    setAudioGuideMode(resolvedGuide);
    synthRef.current?.setMuted(resolvedGuide === 'muted');
    scoringEngineRef.current?.setPracticeMode(prefs.practiceMode);
  }, []);

  // Persist preference changes whenever a profile is active
  const persistPreferencePatch = useCallback(
    (patch: Partial<SensoryPreferences>) => {
      if (!activeProfile) return;
      void updateProfilePreferences(activeProfile.id, patch).then((updated) => {
        if (!updated) return;
        setActiveProfile(updated);
        setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      });
    },
    [activeProfile],
  );

  // Load saved profile data (custom songs + compositions + personal bests)
  const refreshProfileData = useCallback(async (profileId: string) => {
    try {
      const [songs, comps, bests] = await Promise.all([
        listCustomSongs(profileId),
        listCompositions(profileId),
        listPersonalBests(profileId),
      ]);
      setCustomSongs(songs.sort((a, b) => b.addedAt - a.addedAt));
      setCompositions(comps.sort((a, b) => b.updatedAt - a.updatedAt));
      setPersonalBests(bests);
    } catch (err) {
      console.error('Failed to load profile data:', err);
    }
  }, []);

  // Bootstrap profiles on mount
  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      try {
        const storedProfiles = await listProfiles();
        if (cancelled) return;
        setProfiles(storedProfiles);

        const activeId = getActiveProfileId();
        const matched = activeId ? storedProfiles.find((p) => p.id === activeId) : null;
        if (matched) {
          setActiveProfile(matched);
          applyPreferences(matched.preferences);
          await refreshProfileData(matched.id);
        } else {
          await refreshProfileData(FREE_PROFILE_ID);
          if (storedProfiles.length > 0 && !cancelled) {
            setIsPortalOpen(true);
          }
        }
      } catch (err) {
        console.error('Profile bootstrap error:', err);
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applyPreferences, refreshProfileData]);

  // Load saved Concert Replay availability whenever song, level, or profile changes
  useEffect(() => {
    if (!song) {
      setAvailableReplay(null);
      return;
    }
    let cancelled = false;
    void getBestConcertReplay(effectiveProfileId, song.id, level)
      .then((rec) => {
        if (!cancelled) {
          setAvailableReplay(rec);
        }
      })
      .catch(() => {
        if (!cancelled) setAvailableReplay(null);
      });
    return () => {
      cancelled = true;
    };
  }, [song, level, effectiveProfileId]);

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

  const flashRecentHit = useCallback((midiNote: number, hand: HandTrack) => {
    setRecentHitMidis((prev) => {
      const next = new Map(prev);
      next.set(midiNote, hand);
      return next;
    });
    const prevTimer = hitFlashTimersRef.current.get(midiNote);
    if (prevTimer) window.clearTimeout(prevTimer);
    const timer = window.setTimeout(() => {
      setRecentHitMidis((prev) => {
        if (!prev.has(midiNote)) return prev;
        const next = new Map(prev);
        next.delete(midiNote);
        return next;
      });
    }, 220);
    hitFlashTimersRef.current.set(midiNote, timer);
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
    setIsReplaying(false);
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

  // Initialize NoteEventBus, VirtualKeyboardAdapter, MicInputAdapter, WebMidiAdapter, PianoSynth once
  useEffect(() => {
    const bus = new NoteEventBus();
    const mic = new MicInputAdapter();
    const midi = new WebMidiAdapter();
    const virtual = new VirtualKeyboardAdapter();
    const synth = new PianoSynth();
    const hitFlashTimers = hitFlashTimersRef.current;

    eventBusRef.current = bus;
    micAdapterRef.current = mic;
    midiAdapterRef.current = midi;
    virtualAdapterRef.current = virtual;
    synthRef.current = synth;
    setEventBusInstance(bus);
    setSynthInstance(synth);
    setIsMidiSupported(WebMidiAdapter.isSupported());

    const unregMic = bus.registerAdapter(mic);
    const unregMidi = bus.registerAdapter(midi);
    const unregVirtual = bus.registerAdapter(virtual);
    const unsubDevices = midi.onDevicesChange((devices) => {
      setMidiDevices(devices);
    });
    void virtual.connect();

    const unsubOn = bus.onNoteOn((event: NoteEvent) => {
      // CompositionStudio manages its own live synth & recording when active
      if (appScreenRef.current !== 'stage') {
        return;
      }

      activeMidisRef.current.add(event.midiNote);
      setActiveMidis(new Set(activeMidisRef.current));

      if (event.source === 'virtual') {
        void synth.resume();
        synth.noteOn(event.midiNote, event.velocity);
      }

      if (isPortalOpenRef.current || isReplayingRef.current) {
        return;
      }

      const engine = scoringEngineRef.current;
      if (engine && isPlayingRef.current) {
        if (event.source === 'usb-midi' || event.source === 'ble-midi') {
          engine.setLatencyOffsetMs(3);
        } else if (event.source === 'mic') {
          engine.setLatencyOffsetMs(mic.latencyOffsetMs);
        } else {
          engine.setLatencyOffsetMs(0);
        }

        const songTime = currentTimeMsRef.current;
        if (songTime >= -250) {
          activeRecordingStartsRef.current.set(event.midiNote, {
            songTimeMs: Math.max(0, songTime),
            velocity: event.velocity,
          });
        }

        const feedback = engine.handleNoteOn(event, songTime);
        if (feedback) {
          evaluatedJudgmentsRef.current.set(feedback.noteId, feedback.judgment);
          feedbackQueueRef.current.push(feedback);
          syncScoreState(engine.getState());

          if (feedback.judgment !== 'MISS') {
            flashRecentHit(feedback.midiNote, feedback.hand);
          }
        }
      }
    });

    const unsubOff = bus.onNoteOff((event: NoteEvent) => {
      if (appScreenRef.current !== 'stage') {
        return;
      }
      activeMidisRef.current.delete(event.midiNote);
      setActiveMidis(new Set(activeMidisRef.current));
      if (event.source === 'virtual') {
        synth.noteOff(event.midiNote);
      }

      const started = activeRecordingStartsRef.current.get(event.midiNote);
      if (started && isPlayingRef.current && !isReplayingRef.current) {
        activeRecordingStartsRef.current.delete(event.midiNote);
        const dur = Math.max(90, Math.min(4000, currentTimeMsRef.current - started.songTimeMs));
        recordedFramesRef.current.push({
          midiNote: event.midiNote,
          velocity: started.velocity,
          songTimeMs: started.songTimeMs,
          durationMs: dur,
        });
      }
    });

    return () => {
      unsubOn();
      unsubOff();
      unsubDevices();
      unregMic();
      unregMidi();
      unregVirtual();
      void virtual.disconnect();
      void mic.disconnect();
      void midi.disconnect();
      synth.dispose();
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      hitFlashTimers.forEach((t) => window.clearTimeout(t));
      hitFlashTimers.clear();
      replayKeyReleaseTimersRef.current.forEach((t) => window.clearTimeout(t));
      replayKeyReleaseTimersRef.current = [];
    };
  }, [syncScoreState, flashRecentHit]);

  const clearReplayTimers = useCallback(() => {
    replayKeyReleaseTimersRef.current.forEach((t) => window.clearTimeout(t));
    replayKeyReleaseTimersRef.current = [];
  }, []);

  // Reset ScoringEngine & clock cleanly
  const resetRunToStart = useCallback(
    (
      autoPlay: boolean,
      overrideLoop?: LoopRange | null,
      replayOverride?: ConcertReplayRecord | null,
    ) => {
      const currentSong = songRef.current;
      const isReplayRun = Boolean(replayOverride);
      const effectiveLoop = isReplayRun
        ? null
        : overrideLoop !== undefined
          ? overrideLoop
          : loopRangeRef.current;
      if (!currentSong) return;

      clearReplayTimers();
      const { startMs, countInMs } = getPlayWindowBounds(currentSong, effectiveLoop);
      currentTimeMsRef.current = autoPlay ? startMs - countInMs : startMs;
      evaluatedJudgmentsRef.current.clear();
      feedbackQueueRef.current.length = 0;
      playedBackingIdsRef.current.clear();
      playedGuideIdsRef.current.clear();
      recordedFramesRef.current = [];
      activeRecordingStartsRef.current.clear();
      replayFiredIndicesRef.current.clear();
      replayRecordRef.current = replayOverride ?? null;

      setIsReplaying(isReplayRun);
      setWaitingMidis(new Set());
      setVisibleBanner(null);
      lastBannerValueRef.current = null;
      setShowResults(false);
      setCountInBeat(autoPlay ? 1 : null);

      const latency = isReplayRun
        ? 0
        : midiAdapterRef.current?.isConnected()
          ? 3
          : micAdapterRef.current?.isConnected()
            ? micAdapterRef.current.latencyOffsetMs
            : 0;

      const effectivePracticeMode: PracticePlayMode = isReplayRun
        ? 'performance'
        : practiceModeRef.current;

      if (!scoringEngineRef.current) {
        scoringEngineRef.current = new ScoringEngine(currentSong, {
          latencyOffsetMs: latency,
          loopRange: effectiveLoop,
          practiceMode: effectivePracticeMode,
        });
      } else {
        scoringEngineRef.current.reset(currentSong, {
          latencyOffsetMs: latency,
          loopRange: effectiveLoop,
          practiceMode: effectivePracticeMode,
        });
      }

      syncScoreState(scoringEngineRef.current.getState());
      setIsPlaying(autoPlay);
    },
    [clearReplayTimers, getPlayWindowBounds, syncScoreState],
  );

  useEffect(() => {
    if (!song) return;
    resetRunToStart(false);
  }, [song, resetRunToStart]);

  // Persist Personal Best & Concert Replay when a full song completes
  const finalizePerformance = useCallback(
    async (completedSong: SongDocument, finalState: GameScoreState) => {
      const profileId = effectiveProfileIdRef.current;
      const currentLevel = levelRef.current;

      activeRecordingStartsRef.current.forEach((started, midiNote) => {
        recordedFramesRef.current.push({
          midiNote,
          velocity: started.velocity,
          songTimeMs: started.songTimeMs,
          durationMs: 320,
        });
      });
      activeRecordingStartsRef.current.clear();

      try {
        const { isNewBest, best } = await recordPersonalBest({
          profileId,
          songId: completedSong.id,
          level: currentLevel,
          score: finalState.score,
          rank: finalState.rank,
          accuracyPercent: finalState.accuracyPercent,
          maxStreak: finalState.maxStreak,
        });
        setLatestIsNewBest(isNewBest);
        setLatestResultBest(best);
        const allBests = await listPersonalBests(profileId);
        setPersonalBests(allBests);
      } catch (err) {
        console.error('Failed to persist personal best:', err);
      }

      if (recordedFramesRef.current.length > 0) {
        const sortedFrames = [...recordedFramesRef.current].sort(
          (a, b) => a.songTimeMs - b.songTimeMs,
        );
        const replayRecord: ConcertReplayRecord = {
          id: `replay-${completedSong.id}-L${currentLevel}-${Date.now()}`,
          profileId,
          songId: completedSong.id,
          songTitle: completedSong.title,
          level: currentLevel,
          score: finalState.score,
          rank: finalState.rank,
          accuracyPercent: finalState.accuracyPercent,
          maxStreak: finalState.maxStreak,
          recordedAt: Date.now(),
          frames: sortedFrames,
        };
        try {
          await saveConcertReplay(replayRecord);
          const bestReplay = await getBestConcertReplay(
            profileId,
            completedSong.id,
            currentLevel,
          );
          setAvailableReplay(bestReplay ?? replayRecord);
        } catch (err) {
          console.error('Failed to persist concert replay:', err);
          setAvailableReplay(replayRecord);
        }
      }
    },
    [],
  );

  // Main requestAnimationFrame Game Clock Loop — LOCKED to Web Audio Hardware Sample Clock!
  useEffect(() => {
    if (!song) return;

    let rafId = 0;
    let lastFrameTs = performance.now();
    let lastAudioClockMs: number | null = synthRef.current?.getHardwareTimeMs() ?? null;
    let lastCountInBeatSent = -1;
    let lastUiSyncTs = 0;
    let lastUpcomingKey = '';
    let lastWaitingKey = '';

    const tick = (frameTs: number) => {
      const synth = synthRef.current;
      const hwMs = synth?.getHardwareTimeMs() ?? null;

      // Prefer Web Audio hardware clock delta for zero drift between audio & visual scrolling
      let dtRealMs: number;
      if (hwMs !== null && lastAudioClockMs !== null) {
        dtRealMs = Math.min(80, Math.max(0, hwMs - lastAudioClockMs));
      } else {
        dtRealMs = Math.min(80, Math.max(0, frameTs - lastFrameTs));
      }
      lastAudioClockMs = hwMs;
      lastFrameTs = frameTs;

      const currentSong = songRef.current;
      const currentLoop = isReplayingRef.current ? null : loopRangeRef.current;
      const engine = scoringEngineRef.current;
      const mic = micAdapterRef.current;

      if (currentSong && engine) {
        const { startMs, endMs, countInMs, beatsPerMeasure, beatMs } =
          getPlayWindowBounds(currentSong, currentLoop);

        if (isPlayingRef.current) {
          const prevTimeMs = currentTimeMsRef.current;
          let nextTimeMs = prevTimeMs + dtRealMs * playbackRateRef.current;

          // Explorer Wait Mode: clamp smoothly on strike line until target keys are struck
          let activeWaitingNotes: number[] = [];
          if (
            !isReplayingRef.current &&
            practiceModeRef.current === 'explorer' &&
            nextTimeMs >= startMs
          ) {
            const waiting = engine.getWaitingNotes(nextTimeMs);
            if (waiting.length > 0) {
              nextTimeMs = waiting[0].startTimeMs;
              activeWaitingNotes = waiting.map((n) => n.midiNote);
            }
          }

          const nextWaitKey = activeWaitingNotes.join(',');
          if (nextWaitKey !== lastWaitingKey) {
            lastWaitingKey = nextWaitKey;
            setWaitingMidis(new Set(activeWaitingNotes));
          }

          currentTimeMsRef.current = nextTimeMs;

          // 1. Visual + Audio Count-In before startMs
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

            // 2. Concert Replay Mode: fire recorded performance frames live!
            if (isReplayingRef.current && replayRecordRef.current) {
              const frames = replayRecordRef.current.frames;
              for (let idx = 0; idx < frames.length; idx++) {
                if (replayFiredIndicesRef.current.has(idx)) continue;
                const fr = frames[idx];
                if (fr.songTimeMs <= nextTimeMs) {
                  replayFiredIndicesRef.current.add(idx);

                  const scaledDur = fr.durationMs / Math.max(0.25, playbackRateRef.current);
                  synth?.playNote(fr.midiNote, scaledDur, Math.max(0.45, fr.velocity));

                  activeMidisRef.current.add(fr.midiNote);
                  setActiveMidis(new Set(activeMidisRef.current));
                  const relTimer = window.setTimeout(() => {
                    activeMidisRef.current.delete(fr.midiNote);
                    setActiveMidis(new Set(activeMidisRef.current));
                  }, Math.min(2500, Math.max(90, scaledDur)));
                  replayKeyReleaseTimersRef.current.push(relTimer);

                  const syntheticEvent: NoteEvent = {
                    midiNote: fr.midiNote,
                    pitchClass: ((fr.midiNote % 12) + 12) % 12,
                    velocity: fr.velocity,
                    timestampMs: performance.now(),
                    confidence: 1,
                    source: 'usb-midi',
                  };
                  const fb = engine.handleNoteOn(syntheticEvent, nextTimeMs);
                  if (fb) {
                    evaluatedJudgmentsRef.current.set(fb.noteId, fb.judgment);
                    feedbackQueueRef.current.push(fb);
                    syncScoreState(engine.getState());
                    if (fb.judgment !== 'MISS') {
                      flashRecentHit(fb.midiNote, fb.hand);
                    }
                  }
                }
              }
            }

            const currentAudioMode = audioGuideModeRef.current;

            // 3. Auto-play Backing Accompaniment Notes (unless muted)
            if (currentAudioMode !== 'muted') {
              for (const bn of currentSong.backingNotes) {
                if (bn.startTimeMs < startMs || bn.startTimeMs > endMs) continue;
                if (
                  bn.startTimeMs <= nextTimeMs &&
                  bn.startTimeMs >= nextTimeMs - 140 &&
                  !playedBackingIdsRef.current.has(bn.id)
                ) {
                  playedBackingIdsRef.current.add(bn.id);
                  const scaledDur = bn.durationMs / Math.max(0.25, playbackRateRef.current);
                  synth?.playNote(bn.midiNote, scaledDur, bn.velocity * 0.62);
                }
              }
            }

            // 3.5 Auto-play Guide Melody Notes in 'guide-and-backing' mode (skipped during Replay or if player already struck it!)
            if (
              !isReplayingRef.current &&
              currentAudioMode === 'guide-and-backing'
            ) {
              for (const pn of currentSong.playableNotes) {
                if (pn.startTimeMs < startMs || pn.startTimeMs > endMs) continue;
                if (
                  pn.startTimeMs <= nextTimeMs &&
                  pn.startTimeMs >= nextTimeMs - 140 &&
                  !playedGuideIdsRef.current.has(pn.id)
                ) {
                  playedGuideIdsRef.current.add(pn.id);
                  if (!evaluatedJudgmentsRef.current.has(pn.id)) {
                    const scaledDur = pn.durationMs / Math.max(0.25, playbackRateRef.current);
                    synth?.playNote(pn.midiNote, scaledDur, pn.velocity * 0.78);
                  }
                }
              }
            }

            // 4. Advance Scoring Engine
            const misses = engine.advanceTime(nextTimeMs);
            if (misses.length > 0) {
              for (const m of misses) {
                evaluatedJudgmentsRef.current.set(m.noteId, 'MISS');
              }
              syncScoreState(engine.getState());
            } else if (engine.getState().isOverdriveActive && frameTs - lastUiSyncTs > 80) {
              syncScoreState(engine.getState());
            }

            // 5. Feed upcoming/waiting expected MIDI notes to MicInputAdapter
            if (mic?.isConnected() && !isReplayingRef.current) {
              if (activeWaitingNotes.length > 0) {
                mic.setExpectedMidiNotes(activeWaitingNotes);
              } else {
                const expected = engine.getExpectedNotesAt(nextTimeMs, 320);
                mic.setExpectedMidiNotes(expected.map((n) => n.midiNote));
              }
            }

            // 6. Handle A-B Loop Wrap OR End-of-Song Finale / Replay Finish
            if (currentLoop && !isReplayingRef.current) {
              if (nextTimeMs >= endMs + 280) {
                currentTimeMsRef.current = startMs - countInMs;
                evaluatedJudgmentsRef.current.clear();
                feedbackQueueRef.current.length = 0;
                playedBackingIdsRef.current.clear();
                playedGuideIdsRef.current.clear();
                lastCountInBeatSent = -1;
                engine.reset(currentSong, {
                  latencyOffsetMs: midiAdapterRef.current?.isConnected()
                    ? 3
                    : mic?.isConnected()
                      ? mic.latencyOffsetMs
                      : 0,
                  loopRange: currentLoop,
                  practiceMode: practiceModeRef.current,
                });
                syncScoreState(engine.getState());
              }
            } else if (nextTimeMs >= currentSong.durationMs + 600) {
              setIsPlaying(false);
              setCountInBeat(null);
              setWaitingMidis(new Set());
              const finalState = engine.getState();
              syncScoreState(finalState);

              if (isReplayingRef.current) {
                setIsReplaying(false);
                replayRecordRef.current = null;
                engine.setPracticeMode(practiceModeRef.current);
                setShowResults(true);
              } else {
                void finalizePerformance(currentSong, finalState);
                setShowResults(true);
              }
            }
          }
        }

        // Periodic UI updates (~15fps): live mic meter & upcoming key halos on Keyboard61
        if (frameTs - lastUiSyncTs >= 66) {
          lastUiSyncTs = frameTs;

          if (mic?.isConnected()) {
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
  }, [song, getPlayWindowBounds, syncScoreState, flashRecentHit, finalizePerformance]);

  // Transport Handlers
  const handleTogglePlay = useCallback(() => {
    if (synthRef.current) {
      void synthRef.current.resume();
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
      isReplayingRef.current ? null : loopRangeRef.current,
    );

    if (
      currentTimeMsRef.current <= startMs + 5 ||
      currentTimeMsRef.current >= endMs + 200
    ) {
      resetRunToStart(true, undefined, isReplayingRef.current ? replayRecordRef.current : null);
      return;
    }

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

  const handleWatchReplay = useCallback(() => {
    if (!availableReplay) return;
    if (synthRef.current) void synthRef.current.resume();
    resetRunToStart(true, null, availableReplay);
  }, [availableReplay, resetRunToStart]);

  const handleStopReplay = useCallback(() => {
    clearReplayTimers();
    activeMidisRef.current.clear();
    setActiveMidis(new Set());
    resetRunToStart(false, loopRangeRef.current, null);
  }, [clearReplayTimers, resetRunToStart]);

  // Mic & USB/BLE MIDI Handlers
  const handleToggleMic = useCallback(async () => {
    const mic = micAdapterRef.current;
    if (!mic) return;
    setMicError(null);

    if (mic.isConnected()) {
      await mic.disconnect();
      setIsMicConnected(false);
      setMicLevel(0);
      scoringEngineRef.current?.setLatencyOffsetMs(
        midiAdapterRef.current?.isConnected() ? 3 : 0,
      );
      return;
    }

    setIsMicConnecting(true);
    try {
      await mic.connect();
      setIsMicConnected(true);
      if (!midiAdapterRef.current?.isConnected()) {
        scoringEngineRef.current?.setLatencyOffsetMs(mic.latencyOffsetMs);
      }
    } catch (err) {
      console.error('Mic connect failed:', err);
      setIsMicConnected(false);
      setMicError('Não foi possível acessar o microfone. Verifique a permissão no navegador.');
    } finally {
      setIsMicConnecting(false);
    }
  }, []);

  const handleToggleMidi = useCallback(async () => {
    const midi = midiAdapterRef.current;
    if (!midi) return;
    setMidiError(null);

    if (!WebMidiAdapter.isSupported()) {
      setMidiError(
        'Web MIDI não é suportado neste navegador. Use o Chrome no Android (OTG) ou Desktop.',
      );
      return;
    }

    if (midi.isConnected()) {
      await midi.disconnect();
      setIsMidiConnected(false);
      setMidiDevices([]);
      scoringEngineRef.current?.setLatencyOffsetMs(
        micAdapterRef.current?.isConnected() ? micAdapterRef.current.latencyOffsetMs : 0,
      );
      return;
    }

    try {
      await midi.connect();
      setIsMidiConnected(true);
      setMidiDevices(midi.getConnectedDevices());
      scoringEngineRef.current?.setLatencyOffsetMs(3);
    } catch (err) {
      console.error('Web MIDI connect failed:', err);
      setIsMidiConnected(false);
      setMidiError(
        'Não foi possível ativar o Web MIDI. Conecte o cabo USB do Revas KB-330 e tente novamente.',
      );
    }
  }, []);

  // Preference Handlers (auto-saved to active profile!)
  const handleChangeAudioGuideMode = useCallback(
    (mode: AudioGuideMode) => {
      setAudioGuideMode(mode);
      const muted = mode === 'muted';
      synthRef.current?.setMuted(muted);
      persistPreferencePatch({ audioGuideMode: mode, synthMuted: muted });
    },
    [persistPreferencePatch],
  );

  const handleToggleNotation = useCallback(() => {
    setNotationMode((prev) => {
      const next: NoteNotationMode = prev === 'cde' ? 'doremi' : 'cde';
      persistPreferencePatch({ notationMode: next });
      return next;
    });
  }, [persistPreferencePatch]);

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next: VisualThemeMode = prev === 'arcade' ? 'zen' : 'arcade';
      persistPreferencePatch({ themeMode: next });
      return next;
    });
  }, [persistPreferencePatch]);

  const handleChangePracticeMode = useCallback(
    (mode: PracticePlayMode) => {
      setPracticeMode(mode);
      scoringEngineRef.current?.setPracticeMode(mode);
      if (mode === 'performance') {
        setWaitingMidis(new Set());
      }
      persistPreferencePatch({ practiceMode: mode });
    },
    [persistPreferencePatch],
  );

  const handleChangeReadingAidMode = useCallback(
    (mode: ReadingAidMode) => {
      setReadingAidMode(mode);
      persistPreferencePatch({ readingAidMode: mode });
    },
    [persistPreferencePatch],
  );

  const handleChangeKeyboardLayout = useCallback(
    (layout: KeyboardLayoutMode) => {
      setKeyboardLayout(layout);
      persistPreferencePatch({ keyboardLayout: layout });
    },
    [persistPreferencePatch],
  );

  // Shared helper for persisting & loading imported ArrayBuffer (Local upload OR Online download)
  const persistAndLoadImportedBuffer = useCallback(
    async (fileName: string, buffer: ArrayBuffer, titleOverride?: string, sourceLabel?: string) => {
      setLoadError(null);
      const imported = await importSongFileToMusicXml(fileName, buffer);
      const id = `custom-${Date.now()}`;
      const parsed = parseMusicXmlToSong(imported.xmlText, {
        id,
        level: 1,
        layout: keyboardLayout,
        subtitleOverride: sourceLabel ?? `Importada (${imported.format.toUpperCase()})`,
      });

      const storedSong: StoredCustomSong = {
        id,
        profileId: effectiveProfileIdRef.current,
        title: titleOverride || parsed.title || imported.title,
        subtitle: `${parsed.measures.length} compassos · ${parsed.bpm} BPM${
          sourceLabel ? ` · ${sourceLabel}` : ''
        }`,
        format: imported.format,
        xmlText: imported.xmlText,
        addedAt: Date.now(),
      };

      await saveCustomSong(storedSong);
      setCustomSongs((prev) => [storedSong, ...prev]);
      setLoopRange(null);
      setIsReplaying(false);
      setShowResults(false);
      setActiveSource({
        id,
        subtitleOverride: storedSong.subtitle,
        xmlText: storedSong.xmlText,
      });
    },
    [keyboardLayout],
  );

  const handleUploadSongFile = useCallback(
    async (file: File) => {
      try {
        const buffer = await file.arrayBuffer();
        await persistAndLoadImportedBuffer(file.name, buffer);
      } catch (err) {
        console.error('Universal file import failed:', err);
        setLoadError(
          'Não foi possível importar este arquivo. Use arquivos .musicxml, .xml, .mxl (MuseScore) ou .mid válidos.',
        );
      }
    },
    [persistAndLoadImportedBuffer],
  );

  const handleImportOnlineBuffer = useCallback(
    async (fileName: string, buffer: ArrayBuffer, meta: OnlineSongSearchResult) => {
      const sourceLabel = meta.source === 'bitmidi' ? 'BitMidi' : 'Internet Archive';
      await persistAndLoadImportedBuffer(fileName, buffer, meta.title, sourceLabel);
    },
    [persistAndLoadImportedBuffer],
  );

  const handleSelectCustomSong = useCallback((custom: StoredCustomSong) => {
    setLoadError(null);
    setLoopRange(null);
    setIsReplaying(false);
    setShowResults(false);
    setActiveSource({
      id: custom.id,
      subtitleOverride: custom.subtitle,
      xmlText: custom.xmlText,
    });
  }, []);

  const handleDeleteCustomSong = useCallback(async (songId: string) => {
    try {
      await deleteCustomSong(songId);
      setCustomSongs((prev) => prev.filter((s) => s.id !== songId));
    } catch (err) {
      console.error('Failed to delete custom song:', err);
    }
  }, []);

  // A–B Loop Handlers
  const handlePracticeLoop = useCallback(
    (range: LoopRange) => {
      setLoopRange(range);
      loopRangeRef.current = range;
      setShowResults(false);
      if (synthRef.current) void synthRef.current.resume();
      resetRunToStart(true, range, null);
    },
    [resetRunToStart],
  );

  const handleClearLoop = useCallback(() => {
    setLoopRange(null);
    loopRangeRef.current = null;
    resetRunToStart(false, null, null);
  }, [resetRunToStart]);

  // Profile Portal Callbacks
  const handleProfileUnlocked = useCallback(
    (profile: PlayerProfile) => {
      setActiveProfile(profile);
      setActiveProfileId(profile.id);
      applyPreferences(profile.preferences);
      setIsPortalOpen(false);
      void refreshProfileData(profile.id);
    },
    [applyPreferences, refreshProfileData],
  );

  const handleProfileCreated = useCallback(
    (profile: PlayerProfile) => {
      setProfiles((prev) => [...prev, profile]);
      setActiveProfile(profile);
      setActiveProfileId(profile.id);
      applyPreferences(profile.preferences);
      setIsPortalOpen(false);
      void refreshProfileData(profile.id);
    },
    [applyPreferences, refreshProfileData],
  );

  const handleEnterFreeMode = useCallback(() => {
    setActiveProfile(null);
    setActiveProfileId(null);
    setIsPortalOpen(false);
    void refreshProfileData(FREE_PROFILE_ID);
  }, [refreshProfileData]);

  const handlePreviewPortalNote = useCallback((midiNote: number) => {
    const synth = synthRef.current;
    if (!synth) return;
    void synth.resume();
    synth.playNote(midiNote, 360, 0.8);
  }, []);

  // Fase C1 Composition Studio & HomeHub Navigation Handlers
  const handleGoHome = useCallback(() => {
    setIsPlaying(false);
    setCountInBeat(null);
    setIsDrawerOpen(false);
    setIsSettingsOpen(false);
    setShowResults(false);
    setAppScreen('hub');
  }, []);

  const handleOpenStage = useCallback(() => {
    setAppScreen('stage');
  }, []);

  const handleCreateComposition = useCallback(async () => {
    const nextNumber = compositions.length + 1;
    const fresh = createEmptyComposition(
      effectiveProfileIdRef.current,
      `Minha Música #${nextNumber}`,
    );
    try {
      await saveComposition(fresh);
    } catch (err) {
      console.error('Failed to save new composition:', err);
    }
    setCompositions((prev) => [fresh, ...prev]);
    setActiveComposition(fresh);
    setIsPlaying(false);
    setCountInBeat(null);
    setAppScreen('studio');
  }, [compositions.length]);

  const handleOpenComposition = useCallback((doc: CompositionDocument) => {
    setActiveComposition(doc);
    setIsPlaying(false);
    setCountInBeat(null);
    setAppScreen('studio');
  }, []);

  const handleOpenStudioFromStage = useCallback(() => {
    setIsPlaying(false);
    setCountInBeat(null);
    if (activeComposition) {
      setAppScreen('studio');
      return;
    }
    if (compositions.length > 0) {
      setActiveComposition(compositions[0]!);
      setAppScreen('studio');
      return;
    }
    void handleCreateComposition();
  }, [activeComposition, compositions, handleCreateComposition]);

  const handleSaveComposition = useCallback(async (updatedDoc: CompositionDocument) => {
    await saveComposition(updatedDoc);
    setCompositions((prev) => {
      const exists = prev.some((c) => c.id === updatedDoc.id);
      const next = exists
        ? prev.map((c) => (c.id === updatedDoc.id ? updatedDoc : c))
        : [updatedDoc, ...prev];
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
    setActiveComposition((cur) => (cur?.id === updatedDoc.id ? updatedDoc : cur));
  }, []);

  const handleDuplicateComposition = useCallback(async (compositionId: string) => {
    try {
      const copy = await duplicateComposition(compositionId);
      if (!copy) return;
      setCompositions((prev) => [copy, ...prev]);
      if (appScreenRef.current === 'studio') {
        setActiveComposition(copy);
      }
    } catch (err) {
      console.error('Failed to duplicate composition:', err);
    }
  }, []);

  const handleDeleteComposition = useCallback(async (compositionId: string) => {
    try {
      await deleteComposition(compositionId);
      setCompositions((prev) => prev.filter((c) => c.id !== compositionId));
      setActiveComposition((cur) => (cur?.id === compositionId ? null : cur));
    } catch (err) {
      console.error('Failed to delete composition:', err);
    }
  }, []);

  const handlePlayCompositionOnStage = useCallback(async (doc: CompositionDocument) => {
    setLoadError(null);
    try {
      await saveComposition(doc);
    } catch {
      // Proceed even if storage write failed
    }
    const xmlText = compositionToMusicXml(doc);
    setLoopRange(null);
    setIsReplaying(false);
    setShowResults(false);
    setActiveSource({
      id: doc.id,
      subtitleOverride: doc.forkedFrom
        ? `Cópia de ${doc.forkedFrom.title}`
        : 'Composição Própria',
      xmlText,
    });
    setAppScreen('stage');
  }, []);

  // Fork Any Existing Song into an Editable Two-Hand Composition in IndexedDB & Open Studio!
  const handleForkXmlToStudio = useCallback(
    async (xmlText: string, sourceSongId: string, titleOverride?: string) => {
      setLoadError(null);
      setForkingSongId(sourceSongId);
      try {
        const forked = forkMusicXmlToComposition(xmlText, {
          profileId: effectiveProfileIdRef.current,
          sourceSongId,
          titleOverride,
          layout: keyboardLayout,
        });
        await saveComposition(forked);
        setCompositions((prev) => [forked, ...prev.filter((c) => c.id !== forked.id)]);
        setActiveComposition(forked);
        setIsDrawerOpen(false);
        setIsSettingsOpen(false);
        setShowResults(false);
        setIsPlaying(false);
        setCountInBeat(null);
        setAppScreen('studio');
      } catch (err) {
        console.error('Failed to fork song into Studio:', err);
        setLoadError('Não foi possível criar uma cópia editável desta música.');
      } finally {
        setForkingSongId(null);
      }
    },
    [keyboardLayout],
  );

  const handleForkSeedSong = useCallback(
    async (meta: SeedSongMeta) => {
      setForkingSongId(meta.id);
      try {
        const res = await fetch(meta.xmlUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xmlText = await res.text();
        await handleForkXmlToStudio(xmlText, meta.id, meta.title);
      } catch (err) {
        console.error('Failed to fetch seed song for fork:', err);
        setLoadError(`Não foi possível carregar "${meta.title}" para criar cópia.`);
        setForkingSongId(null);
      }
    },
    [handleForkXmlToStudio],
  );

  const handleForkCustomSong = useCallback(
    async (custom: StoredCustomSong) => {
      await handleForkXmlToStudio(custom.xmlText, custom.id, custom.title);
    },
    [handleForkXmlToStudio],
  );

  const handleForkCurrentStageSong = useCallback(async () => {
    if (!activeSource) return;
    await handleForkXmlToStudio(activeSource.xmlText, activeSource.id, song?.title);
  }, [activeSource, song?.title, handleForkXmlToStudio]);

  // Global keyboard shortcuts (Stage only)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPortalOpenRef.current || isSettingsOpenRef.current) {
        if (e.code === 'Escape') {
          setIsPortalOpen(false);
          setIsSettingsOpen(false);
        }
        return;
      }
      if (appScreenRef.current !== 'stage') {
        return;
      }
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
        if (
          !scoreStateRef.current.isOverdriveActive &&
          scoreStateRef.current.overdriveCharge >= 50
        ) {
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

  const handleVirtualKeyDown = useCallback((midiNote: number) => {
    virtualAdapterRef.current?.triggerNoteOn(midiNote, 0.85);
  }, []);

  const handleVirtualKeyUp = useCallback((midiNote: number) => {
    virtualAdapterRef.current?.triggerNoteOff(midiNote);
  }, []);

  const highlightedTargets = useMemo(() => {
    if (waitingMidis.size === 0) return upcomingTargets;
    const merged = new Map(upcomingTargets);
    waitingMidis.forEach((midi) => {
      if (!merged.has(midi)) merged.set(midi, 'right');
    });
    return merged;
  }, [upcomingTargets, waitingMidis]);

  // Split view proportions adapted for Tablet vs Compact Android Phone Landscape
  const sheetHeightClass =
    viewMode === 'sheet'
      ? 'flex-1 min-h-0'
      : viewMode === 'hybrid'
        ? isCompactLandscape
          ? 'h-[26%] min-h-[84px] max-h-[118px] shrink-0'
          : 'h-[30%] min-h-[118px] max-h-[210px] shrink-0'
        : 'hidden';

  const keyboardHeightClass = isCompactLandscape
    ? 'h-[22%] min-h-[68px] max-h-[96px] shrink-0'
    : 'h-[19%] min-h-[92px] max-h-[138px] shrink-0';

  return (
    <LandscapeGuard>
      {appScreen === 'hub' && (
        <HomeHub
          activeProfile={activeProfile}
          notationMode={notationMode}
          themeMode={themeMode}
          compositions={compositions}
          onOpenStage={handleOpenStage}
          onCreateComposition={() => void handleCreateComposition()}
          onOpenComposition={handleOpenComposition}
          onPlayCompositionOnStage={(doc) => void handlePlayCompositionOnStage(doc)}
          onDuplicateComposition={(id) => void handleDuplicateComposition(id)}
          onDeleteComposition={(id) => void handleDeleteComposition(id)}
          onOpenPortal={() => setIsPortalOpen(true)}
          onToggleNotation={handleToggleNotation}
          onToggleTheme={handleToggleTheme}
        />
      )}

      {appScreen === 'studio' && activeComposition && (
        <CompositionStudio
          composition={activeComposition}
          notationMode={notationMode}
          keyboardLayout={keyboardLayout}
          eventBus={eventBusInstance}
          synth={synthInstance}
          isMicConnected={isMicConnected}
          isMicConnecting={isMicConnecting}
          micLevel={micLevel}
          isMidiSupported={isMidiSupported}
          isMidiConnected={isMidiConnected}
          midiDevices={midiDevices}
          onSaveComposition={handleSaveComposition}
          onDuplicateComposition={(id) => void handleDuplicateComposition(id)}
          onPlayOnStage={(doc) => void handlePlayCompositionOnStage(doc)}
          onGoHome={handleGoHome}
          onToggleMic={handleToggleMic}
          onToggleMidi={handleToggleMidi}
        />
      )}

      {appScreen === 'stage' && (
        <main className="w-full h-[100dvh] flex flex-col bg-[#060913] text-slate-100 overflow-hidden">
          {/* Single Spacious Finger-First Guitar Hero Top Bar */}
          <GuitarHeroHud
            songTitle={song?.title ?? 'Carregando...'}
            activeProfile={activeProfile}
            scoreState={scoreState}
            isPlaying={isPlaying}
            isReplaying={isReplaying}
            level={level}
            playbackRate={playbackRate}
            themeMode={themeMode}
            practiceMode={practiceMode}
            isMicConnected={isMicConnected}
            isMicConnecting={isMicConnecting}
            micLevel={micLevel}
            micError={micError}
            isMidiConnected={isMidiConnected}
            midiError={midiError}
            loopRange={loopRange}
            onOpenPortal={() => setIsPortalOpen(true)}
            onGoHome={handleGoHome}
            onOpenStudio={handleOpenStudioFromStage}
            onOpenSongDrawer={() => setIsDrawerOpen(true)}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onTogglePlay={handleTogglePlay}
            onRestart={handleRestart}
            onActivateOverdrive={handleActivateOverdrive}
            onToggleMic={handleToggleMic}
            onToggleTheme={handleToggleTheme}
            onChangeLevel={(lvl) => setLevel(lvl)}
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
            {/* 1. Synchronized OSMD Sheet Music Strip (Exact Notehead Playhead Alignment) */}
            {viewMode !== 'waterfall' && (
              <div className={sheetHeightClass}>
                <SheetMusicView
                  song={song}
                  currentTimeMsRef={currentTimeMsRef}
                  isPlaying={isPlaying}
                  compact={isCompactLandscape}
                  fullHeight={viewMode === 'sheet'}
                  loopRange={loopRange}
                  readingAidMode={readingAidMode}
                  practiceMode={practiceMode}
                  isOverdriveActive={scoreState.isOverdriveActive && themeMode === 'arcade'}
                />
              </div>
            )}

            {/* 2. 60fps Guitar Hero Waterfall Highway */}
            {viewMode !== 'sheet' && (
              <div className="flex-1 min-h-0 relative">
                <WaterfallHighway
                  song={song}
                  layout={keyboardLayout}
                  notationMode={notationMode}
                  themeMode={themeMode}
                  readingAidMode={readingAidMode}
                  practiceMode={practiceMode}
                  waitingMidis={waitingMidis}
                  isReplaying={isReplaying}
                  onStopReplay={handleStopReplay}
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
                upcomingTargets={highlightedTargets}
                recentHitMidis={recentHitMidis}
                effectiveMultiplier={scoreState.effectiveMultiplier}
                isOverdriveActive={scoreState.isOverdriveActive && themeMode === 'arcade'}
                compact={isCompactLandscape}
                onKeyDown={handleVirtualKeyDown}
                onKeyUp={handleVirtualKeyUp}
              />
            </div>
          </section>

          {/* Big-Finger Touch Controls Sheet Modal */}
          <TouchSettingsModal
            open={isSettingsOpen}
            totalMeasures={song?.measures.length ?? 1}
            currentSongTitle={song?.title}
            level={level}
            playbackRate={playbackRate}
            practiceMode={practiceMode}
            audioGuideMode={audioGuideMode}
            viewMode={viewMode}
            readingAidMode={readingAidMode}
            notationMode={notationMode}
            themeMode={themeMode}
            loopRange={loopRange}
            isMidiSupported={isMidiSupported}
            isMidiConnected={isMidiConnected}
            midiDevices={midiDevices}
            onChangeLevel={(lvl) => setLevel(lvl)}
            onChangePlaybackRate={(rate) => setPlaybackRate(rate)}
            onChangePracticeMode={handleChangePracticeMode}
            onChangeAudioGuideMode={handleChangeAudioGuideMode}
            onChangeViewMode={(mode) => setViewMode(mode)}
            onChangeReadingAidMode={handleChangeReadingAidMode}
            onToggleNotation={handleToggleNotation}
            onToggleTheme={handleToggleTheme}
            onToggleMidi={handleToggleMidi}
            onApplyLoop={handlePracticeLoop}
            onClearLoop={handleClearLoop}
            onForkCurrentSong={
              activeSource ? () => void handleForkCurrentStageSong() : undefined
            }
            onClose={() => setIsSettingsOpen(false)}
          />

          {/* 3-Tab Repertoire, 14 Ocarina of Time Songs, Online Search & Saved Compositions */}
          <SongSelectorDrawer
            open={isDrawerOpen}
            seedSongs={SEED_SONGS}
            customSongs={customSongs}
            compositions={compositions}
            personalBests={personalBests}
            activeSongId={activeSource?.id ?? ''}
            activeLevel={level}
            keyboardLayout={keyboardLayout}
            onSelectSeedSong={loadSeedSong}
            onSelectCustomSong={handleSelectCustomSong}
            onForkSeedSong={(meta) => void handleForkSeedSong(meta)}
            onForkCustomSong={(custom) => void handleForkCustomSong(custom)}
            forkingSongId={forkingSongId}
            onSelectComposition={(comp) => void handlePlayCompositionOnStage(comp)}
            onEditComposition={handleOpenComposition}
            onDeleteCustomSong={handleDeleteCustomSong}
            onUploadSongFile={handleUploadSongFile}
            onImportOnlineBuffer={handleImportOnlineBuffer}
            onChangeKeyboardLayout={handleChangeKeyboardLayout}
            onClose={() => setIsDrawerOpen(false)}
          />

          {/* Celebratory Finale, Measure Heatmap A-B Loop & Concert Replay Modal */}
          <ResultsModal
            open={showResults}
            song={song}
            level={level}
            themeMode={themeMode}
            scoreState={scoreState}
            personalBest={latestResultBest}
            isNewBest={latestIsNewBest}
            hasReplay={Boolean(availableReplay && availableReplay.frames.length > 0)}
            onWatchReplay={handleWatchReplay}
            onReplay={handleRestart}
            onPracticeLoop={handlePracticeLoop}
            onOpenSongDrawer={() => {
              setShowResults(false);
              setIsDrawerOpen(true);
            }}
            onClose={() => setShowResults(false)}
          />
        </main>
      )}

      {/* 6-Note Secret Melody Portal & Profile Creator (accessible from Hub & Stage!) */}
      <MelodyPortalModal
        open={isPortalOpen}
        profiles={profiles}
        activeProfile={activeProfile}
        notationMode={notationMode}
        eventBus={eventBusInstance}
        isMicConnected={isMicConnected}
        isMidiConnected={isMidiConnected}
        onToggleMic={handleToggleMic}
        onToggleMidi={handleToggleMidi}
        onPreviewNote={handlePreviewPortalNote}
        onProfileUnlocked={handleProfileUnlocked}
        onProfileCreated={handleProfileCreated}
        onEnterFreeMode={handleEnterFreeMode}
        onClose={() => setIsPortalOpen(false)}
      />
    </LandscapeGuard>
  );
}
