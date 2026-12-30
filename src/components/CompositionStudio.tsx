'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Guitar,
  Hand,
  Home,
  Magnet,
  Mic,
  MicOff,
  Music,
  Pause,
  Pencil,
  Play,
  Radio,
  Redo2,
  Repeat,
  SlidersHorizontal,
  Square,
  Target,
  Undo2,
  Usb,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  beatsPerMeasureOf,
  beatToMs,
  clearNotesInRange,
  compositionToMusicXml,
  computeRequiredMeasures,
  exportCompositionXmlFilename,
  msToBeat,
  NoteEventBus,
  parseMusicXmlToSong,
  PianoSynth,
  quantizeNotes,
} from '@/engine';
import {
  CompositionDocument,
  CompositionNote,
  GridSubdivision,
  KeyboardLayoutMode,
  MidiDeviceInfo,
  NoteEvent,
  NoteNotationMode,
  SongDocument,
} from '@/types/music';
import {
  LiveRecordingNote,
  PianoRollCanvas,
  PianoRollTool,
  VISIBLE_SEMITONES,
} from './PianoRollCanvas';
import { SheetMusicView } from './SheetMusicView';

type StudioViewMode = 'pianoroll' | 'sheet' | 'split';
type RecordingMode = 'overdub' | 'replace';

const MAX_UNDO_STEPS = 30;
const MIN_KEYBOARD_MIDI = 36; // C2
const MAX_KEYBOARD_MIDI = 96; // C7

function makeNoteId(): string {
  return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function cloneNotes(notes: CompositionNote[]): CompositionNote[] {
  return notes.map((n) => ({ ...n }));
}

export interface CompositionStudioProps {
  composition: CompositionDocument;
  notationMode: NoteNotationMode;
  keyboardLayout: KeyboardLayoutMode;
  eventBus: NoteEventBus | null;
  synth: PianoSynth | null;
  isMicConnected: boolean;
  isMicConnecting: boolean;
  micLevel: number;
  isMidiSupported: boolean;
  isMidiConnected: boolean;
  midiDevices: MidiDeviceInfo[];
  onSaveComposition: (doc: CompositionDocument) => Promise<void> | void;
  onDuplicateComposition: (compositionId: string) => void;
  onPlayOnStage: (doc: CompositionDocument) => void;
  onGoHome: () => void;
  onToggleMic: () => void;
  onToggleMidi: () => void;
}

export const CompositionStudio: React.FC<CompositionStudioProps> = ({
  composition,
  notationMode,
  keyboardLayout,
  eventBus,
  synth,
  isMicConnected,
  isMicConnecting,
  micLevel,
  isMidiSupported,
  isMidiConnected,
  midiDevices,
  onSaveComposition,
  onDuplicateComposition,
  onPlayOnStage,
  onGoHome,
  onToggleMic,
  onToggleMidi,
}) => {
  const [doc, setDoc] = useState<CompositionDocument>(composition);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  // Undo / Redo Stacks (30 steps of track[0].notes snapshots)
  const [undoStack, setUndoStack] = useState<CompositionNote[][]>([]);
  const [redoStack, setRedoStack] = useState<CompositionNote[][]>([]);

  // Editor Controls State
  const [tool, setTool] = useState<PianoRollTool>('move');
  const [viewMode, setViewMode] = useState<StudioViewMode>('pianoroll');
  const [recordingMode, setRecordingMode] = useState<RecordingMode>('overdub');
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [metronomeAudioEnabled, setMetronomeAudioEnabled] = useState<boolean>(true);
  const [micLatencyMs, setMicLatencyMs] = useState<number>(45);
  const [minMidi, setMinMidi] = useState<number>(60); // Default C4..C6
  const [zoomPxPerBeat, setZoomPxPerBeat] = useState<number>(68);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [isStudioSettingsOpen, setIsStudioSettingsOpen] = useState(false);
  const [isCompactHeight, setIsCompactHeight] = useState(false);

  // Playback / Recording Transport State
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [countInBeat, setCountInBeat] = useState<number | null>(null);
  const [visualBeatDot, setVisualBeatDot] = useState<number>(0); // 1..beats, 0 when idle

  // High-frequency Refs for 60fps PianoRollCanvas & SheetMusicView
  const currentBeatRef = useRef<number>(0);
  const currentTimeMsRef = useRef<number>(0);
  const activeMidisRef = useRef<Set<number>>(new Set());
  const liveRecordingNotesRef = useRef<Map<number, LiveRecordingNote>>(new Map());
  const playedNoteIdsRef = useRef<Set<string>>(new Set());

  // Recording take tracking refs (for atomic Undo + Replace range clearing)
  const takeBeforeNotesRef = useRef<CompositionNote[] | null>(null);
  const takeStartBeatRef = useRef<number>(0);
  const takeRecordedNotesRef = useRef<CompositionNote[]>([]);
  const isCountingInRef = useRef<boolean>(false);
  const countInRemainingBeatsRef = useRef<number>(0);

  // Latest state refs for rAF & EventBus closures
  const docRef = useRef(doc);
  docRef.current = doc;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const recordingModeRef = useRef(recordingMode);
  recordingModeRef.current = recordingMode;
  const metronomeAudioRef = useRef(metronomeAudioEnabled);
  metronomeAudioRef.current = metronomeAudioEnabled;
  const micLatencyRef = useRef(micLatencyMs);
  micLatencyRef.current = micLatencyMs;

  // Reset local editor when switching to a different composition ID
  const loadedCompIdRef = useRef<string>(composition.id);
  useEffect(() => {
    if (composition.id !== loadedCompIdRef.current) {
      loadedCompIdRef.current = composition.id;
      setDoc(composition);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedNoteId(null);
      setIsPlaying(false);
      setIsRecording(false);
      setCountInBeat(null);
      currentBeatRef.current = 0;
      currentTimeMsRef.current = 0;
      liveRecordingNotesRef.current.clear();
      setSaveState('saved');
    }
  }, [composition]);

  // Detect compact landscape height (disable split sheet on short phones)
  useEffect(() => {
    const check = () => setIsCompactHeight(window.innerHeight < 540);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // Continuous Debounced Auto-Save (400ms) to IndexedDB
  const isFirstRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      void Promise.resolve(onSaveComposition({ ...doc, updatedAt: Date.now() })).finally(() => {
        setSaveState('saved');
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [doc, onSaveComposition]);

  // Primary Piano Track Notes
  const trackNotes = useMemo(() => doc.tracks[0]?.notes ?? [], [doc.tracks]);

  // Live SheetMusicView SongDocument (generated only when Sheet or Split is open!)
  const sheetSong: SongDocument | null = useMemo(() => {
    if (viewMode === 'pianoroll') return null;
    try {
      const xmlText = compositionToMusicXml(doc);
      return parseMusicXmlToSong(xmlText, {
        id: doc.id,
        level: 4,
        layout: keyboardLayout,
        subtitleOverride: 'Composição Própria',
      });
    } catch (err) {
      console.error('Studio MusicXML preview error:', err);
      return null;
    }
  }, [doc, viewMode, keyboardLayout]);

  // Immutable helper to update track[0].notes with optional atomic Undo push
  const applyNotesUpdate = useCallback(
    (nextNotes: CompositionNote[], pushUndoSnapshot?: CompositionNote[] | null) => {
      if (pushUndoSnapshot) {
        setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), cloneNotes(pushUndoSnapshot)]);
        setRedoStack([]);
      }
      setDoc((prev) => {
        const nextTracks = prev.tracks.map((tr, idx) =>
          idx === 0 ? { ...tr, notes: nextNotes } : tr,
        );
        const neededMeasures = computeRequiredMeasures(
          nextNotes,
          prev.timeSignature,
          prev.measureCount,
        );
        return {
          ...prev,
          measureCount: neededMeasures,
          tracks: nextTracks,
          updatedAt: Date.now(),
        };
      });
    },
    [],
  );

  // Undo / Redo Handlers
  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previousNotes = prev[prev.length - 1]!;
      const currentNotes = cloneNotes(docRef.current.tracks[0]?.notes ?? []);
      setRedoStack((r) => [...r.slice(-(MAX_UNDO_STEPS - 1)), currentNotes]);
      applyNotesUpdate(previousNotes, null);
      setSelectedNoteId(null);
      return prev.slice(0, -1);
    });
  }, [applyNotesUpdate]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const nextNotes = prev[prev.length - 1]!;
      const currentNotes = cloneNotes(docRef.current.tracks[0]?.notes ?? []);
      setUndoStack((u) => [...u.slice(-(MAX_UNDO_STEPS - 1)), currentNotes]);
      applyNotesUpdate(nextNotes, null);
      setSelectedNoteId(null);
      return prev.slice(0, -1);
    });
  }, [applyNotesUpdate]);

  // 1-Tap Quantize ("🧲 Encaixar")
  const handleQuantize = useCallback(() => {
    const cur = docRef.current.tracks[0]?.notes ?? [];
    if (cur.length === 0) return;
    const quantized = quantizeNotes(cur, docRef.current.gridSubdivision);
    applyNotesUpdate(quantized, cur);
  }, [applyNotesUpdate]);

  // PianoRollCanvas Edit Callbacks
  const handleAddNote = useCallback(
    (midiNote: number, startBeat: number, durationBeats: number) => {
      const cur = docRef.current.tracks[0]?.notes ?? [];
      const newNote: CompositionNote = {
        id: makeNoteId(),
        midiNote,
        startBeat: Math.max(0, startBeat),
        durationBeats: Math.max(0.25, durationBeats),
        velocity: 0.85,
      };
      applyNotesUpdate([...cur, newNote], cur);
      setSelectedNoteId(newNote.id);
    },
    [applyNotesUpdate],
  );

  const handlePreviewUpdateNote = useCallback(
    (noteId: string, patch: Partial<CompositionNote>) => {
      setDoc((prev) => ({
        ...prev,
        tracks: prev.tracks.map((tr, idx) =>
          idx === 0
            ? {
                ...tr,
                notes: tr.notes.map((n) => (n.id === noteId ? { ...n, ...patch } : n)),
              }
            : tr,
        ),
        updatedAt: Date.now(),
      }));
    },
    [],
  );

  const handleCommitNoteEdit = useCallback(
    (beforeNotes: CompositionNote[]) => {
      const cur = docRef.current.tracks[0]?.notes ?? [];
      setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), cloneNotes(beforeNotes)]);
      setRedoStack([]);
      const needed = computeRequiredMeasures(
        cur,
        docRef.current.timeSignature,
        docRef.current.measureCount,
      );
      if (needed > docRef.current.measureCount) {
        setDoc((prev) => ({ ...prev, measureCount: needed, updatedAt: Date.now() }));
      }
    },
    [],
  );

  const handleDeleteNote = useCallback(
    (noteId: string) => {
      const cur = docRef.current.tracks[0]?.notes ?? [];
      const filtered = cur.filter((n) => n.id !== noteId);
      if (filtered.length === cur.length) return;
      applyNotesUpdate(filtered, cur);
      setSelectedNoteId((sel) => (sel === noteId ? null : sel));
    },
    [applyNotesUpdate],
  );

  const handleDuplicateNote = useCallback(
    (noteId: string) => {
      const cur = docRef.current.tracks[0]?.notes ?? [];
      const target = cur.find((n) => n.id === noteId);
      if (!target) return;
      const copy: CompositionNote = {
        ...target,
        id: makeNoteId(),
        startBeat: target.startBeat + target.durationBeats,
      };
      applyNotesUpdate([...cur, copy], cur);
      setSelectedNoteId(copy.id);
    },
    [applyNotesUpdate],
  );

  const handlePreviewNote = useCallback(
    (midiNote: number) => {
      if (!synth) return;
      void synth.resume();
      synth.playNote(midiNote, 280, 0.82);
    },
    [synth],
  );

  const handleSeekBeat = useCallback((beat: number) => {
    const clamped = Math.max(0, beat);
    currentBeatRef.current = clamped;
    currentTimeMsRef.current = beatToMs(clamped, docRef.current.bpm);
    playedNoteIdsRef.current.clear();
  }, []);

  // Octave Controls & Smart Frame Notes ("🎯 Enquadrar Notas")
  const handleShiftOctave = useCallback((deltaOctaves: number) => {
    setMinMidi((prev) =>
      Math.max(
        MIN_KEYBOARD_MIDI,
        Math.min(MAX_KEYBOARD_MIDI - VISIBLE_SEMITONES + 1, prev + deltaOctaves * 12),
      ),
    );
  }, []);

  const handleFrameNotes = useCallback(() => {
    const cur = docRef.current.tracks[0]?.notes ?? [];
    if (cur.length === 0) {
      setMinMidi(60); // Default C4..C6
      return;
    }
    let low = Infinity;
    let high = -Infinity;
    for (const n of cur) {
      if (n.midiNote < low) low = n.midiNote;
      if (n.midiNote > high) high = n.midiNote;
    }
    const mid = Math.round((low + high) / 2);
    const targetMin = mid - Math.floor(VISIBLE_SEMITONES / 2);
    setMinMidi(
      Math.max(
        MIN_KEYBOARD_MIDI,
        Math.min(MAX_KEYBOARD_MIDI - VISIBLE_SEMITONES + 1, targetMin),
      ),
    );
  }, []);

  // Stop Playback / Commit Atomic Recording Take
  const stopTransport = useCallback(() => {
    if (isRecordingRef.current) {
      const endBeat = currentBeatRef.current;
      // Flush any still-held live recording notes
      liveRecordingNotesRef.current.forEach((lr) => {
        const dur = Math.max(0.25, endBeat - lr.startBeat);
        takeRecordedNotesRef.current.push({
          id: makeNoteId(),
          midiNote: lr.midiNote,
          startBeat: Math.max(0, lr.startBeat),
          durationBeats: dur,
          velocity: lr.velocity,
        });
      });
      liveRecordingNotesRef.current.clear();

      const beforeNotes = takeBeforeNotesRef.current;
      const recorded = takeRecordedNotesRef.current;
      if (beforeNotes && (recorded.length > 0 || recordingModeRef.current === 'replace')) {
        let baseNotes = beforeNotes;
        if (recordingModeRef.current === 'replace' && endBeat > takeStartBeatRef.current) {
          baseNotes = clearNotesInRange(beforeNotes, takeStartBeatRef.current, endBeat);
        }
        const merged = [...baseNotes, ...recorded].sort((a, b) => a.startBeat - b.startBeat);
        applyNotesUpdate(merged, beforeNotes);
      }

      takeBeforeNotesRef.current = null;
      takeRecordedNotesRef.current = [];
      isCountingInRef.current = false;
      setIsRecording(false);
      setCountInBeat(null);
    }

    setIsPlaying(false);
    setVisualBeatDot(0);
    playedNoteIdsRef.current.clear();
  }, [applyNotesUpdate]);

  // Toggle Play ("▶ Ouvir" / "⏸")
  const handleTogglePlay = useCallback(() => {
    if (synth) void synth.resume();
    if (isRecordingRef.current || isPlayingRef.current) {
      stopTransport();
      return;
    }
    const totalBeats =
      docRef.current.measureCount * beatsPerMeasureOf(docRef.current.timeSignature);
    if (currentBeatRef.current >= totalBeats - 0.1) {
      currentBeatRef.current = 0;
      currentTimeMsRef.current = 0;
    }
    playedNoteIdsRef.current.clear();
    setIsPlaying(true);
  }, [synth, stopTransport]);

  // Toggle Record ("🔴 Gravar" / "⏹ Parar")
  const handleToggleRecord = useCallback(() => {
    if (synth) void synth.resume();
    if (isRecordingRef.current) {
      stopTransport();
      return;
    }

    const curNotes = cloneNotes(docRef.current.tracks[0]?.notes ?? []);
    takeBeforeNotesRef.current = curNotes;
    takeStartBeatRef.current = currentBeatRef.current;
    takeRecordedNotesRef.current = [];
    liveRecordingNotesRef.current.clear();
    playedNoteIdsRef.current.clear();

    const beatsPerBar = Math.max(1, docRef.current.timeSignature.beats);
    isCountingInRef.current = true;
    countInRemainingBeatsRef.current = beatsPerBar;
    setCountInBeat(1);
    setIsRecording(true);
    setIsPlaying(true);
  }, [synth, stopTransport]);

  // Subscribe to NoteEventBus (Mic, USB-MIDI, PC keyboard) for Live Recording + Key Highlight
  useEffect(() => {
    if (!eventBus) return;

    const unsubOn = eventBus.onNoteOn((event: NoteEvent) => {
      activeMidisRef.current.add(event.midiNote);

      // Immediate audio for virtual keyboard input (never double-play real piano Mic/MIDI)
      if (event.source === 'virtual' && synth) {
        void synth.resume();
        synth.noteOn(event.midiNote, event.velocity);
      }

      // Live capture when recording & count-in has finished
      if (isRecordingRef.current && !isCountingInRef.current) {
        const latencyMs =
          event.source === 'mic'
            ? micLatencyRef.current
            : event.source === 'usb-midi' || event.source === 'ble-midi'
              ? 3
              : 0;
        const compensatedBeat = Math.max(
          0,
          currentBeatRef.current - msToBeat(latencyMs, docRef.current.bpm),
        );
        const clampedMidi = Math.max(
          MIN_KEYBOARD_MIDI,
          Math.min(MAX_KEYBOARD_MIDI, Math.round(event.midiNote)),
        );
        liveRecordingNotesRef.current.set(clampedMidi, {
          midiNote: clampedMidi,
          startBeat: compensatedBeat,
          velocity: Math.max(0.25, Math.min(1, event.velocity)),
        });
      }
    });

    const unsubOff = eventBus.onNoteOff((event: NoteEvent) => {
      activeMidisRef.current.delete(event.midiNote);
      if (event.source === 'virtual' && synth) {
        synth.noteOff(event.midiNote);
      }

      const clampedMidi = Math.max(
        MIN_KEYBOARD_MIDI,
        Math.min(MAX_KEYBOARD_MIDI, Math.round(event.midiNote)),
      );
      const started = liveRecordingNotesRef.current.get(clampedMidi);
      if (started && isRecordingRef.current && !isCountingInRef.current) {
        liveRecordingNotesRef.current.delete(clampedMidi);
        const dur = Math.max(0.25, currentBeatRef.current - started.startBeat);
        const finishedNote: CompositionNote = {
          id: makeNoteId(),
          midiNote: clampedMidi,
          startBeat: started.startBeat,
          durationBeats: dur,
          velocity: started.velocity,
        };
        takeRecordedNotesRef.current.push(finishedNote);

        // Immediately show committed note in track preview during the take!
        setDoc((prev) => {
          const curTrackNotes = prev.tracks[0]?.notes ?? [];
          const nextNotes = [...curTrackNotes, finishedNote];
          const needed = computeRequiredMeasures(
            nextNotes,
            prev.timeSignature,
            prev.measureCount,
          );
          return {
            ...prev,
            measureCount: needed,
            tracks: prev.tracks.map((tr, idx) =>
              idx === 0 ? { ...tr, notes: nextNotes } : tr,
            ),
          };
        });
      }
    });

    return () => {
      unsubOn();
      unsubOff();
    };
  }, [eventBus, synth]);

  // Studio Playback, Count-In, Auto-Expand & Safe High-Frequency Metronome Loop
  useEffect(() => {
    let rafId = 0;
    let lastFrameTs = performance.now();
    let lastHwMs: number | null = synth?.getHardwareTimeMs() ?? null;
    let lastBeatTriggered = -1;
    let lastCountInTriggered = -1;

    const tick = (frameTs: number) => {
      const hwMs = synth?.getHardwareTimeMs() ?? null;
      let dtMs: number;
      if (hwMs !== null && lastHwMs !== null) {
        dtMs = Math.min(80, Math.max(0, hwMs - lastHwMs));
      } else {
        dtMs = Math.min(80, Math.max(0, frameTs - lastFrameTs));
      }
      lastHwMs = hwMs;
      lastFrameTs = frameTs;

      if (isPlayingRef.current) {
        const curDoc = docRef.current;
        const beatsPerBar = beatsPerMeasureOf(curDoc.timeSignature);
        const dtBeats = msToBeat(dtMs, curDoc.bpm);

        // 1. 1-Measure Count-In before Recording starts
        if (isRecordingRef.current && isCountingInRef.current) {
          const totalCountBeats = Math.max(1, curDoc.timeSignature.beats);
          const beatStep = curDoc.timeSignature.beatType === 8 ? dtBeats * 2 : dtBeats;
          countInRemainingBeatsRef.current -= beatStep;

          const elapsedBeats = totalCountBeats - countInRemainingBeatsRef.current;
          const beatNum = Math.min(totalCountBeats, Math.max(1, Math.floor(elapsedBeats) + 1));

          if (beatNum !== lastCountInTriggered) {
            lastCountInTriggered = beatNum;
            setCountInBeat(beatNum);
            setVisualBeatDot(beatNum);
            if (metronomeAudioRef.current) {
              synth?.playStudioClick(beatNum === 1);
            }
          }

          if (countInRemainingBeatsRef.current <= 0) {
            isCountingInRef.current = false;
            lastCountInTriggered = -1;
            lastBeatTriggered = -1;
            setCountInBeat(null);
          }
        } else {
          // 2. Normal Playback or Active Recording Clock
          const nextBeat = currentBeatRef.current + dtBeats;
          currentBeatRef.current = nextBeat;
          currentTimeMsRef.current = beatToMs(nextBeat, curDoc.bpm);

          // Visual + Optional Audio Studio Metronome Pulse
          const beatsInBarCount = Math.max(1, curDoc.timeSignature.beats);
          const beatUnit = curDoc.timeSignature.beatType === 8 ? 0.5 : 1;
          const absoluteBeatIndex = Math.floor(nextBeat / beatUnit);
          if (absoluteBeatIndex !== lastBeatTriggered) {
            lastBeatTriggered = absoluteBeatIndex;
            const dotIndex = (absoluteBeatIndex % beatsInBarCount) + 1;
            setVisualBeatDot(dotIndex);
            if (isRecordingRef.current && metronomeAudioRef.current) {
              synth?.playStudioClick(dotIndex === 1);
            }
          }

          // 3. Play Existing Track Notes (during Playback or Overdub Recording)
          const notes = curDoc.tracks[0]?.notes ?? [];
          const suppressRange = isRecordingRef.current && recordingModeRef.current === 'replace';
          for (const n of notes) {
            if (playedNoteIdsRef.current.has(n.id)) continue;
            if (
              suppressRange &&
              n.startBeat >= takeStartBeatRef.current - 0.02 &&
              !takeRecordedNotesRef.current.some((rn) => rn.id === n.id)
            ) {
              continue;
            }
            if (n.startBeat <= nextBeat && n.startBeat >= nextBeat - 0.35) {
              playedNoteIdsRef.current.add(n.id);
              // Avoid double-triggering notes we just recorded during this same take
              if (
                isRecordingRef.current &&
                takeRecordedNotesRef.current.some((rn) => rn.id === n.id)
              ) {
                continue;
              }
              const durMs = Math.max(80, beatToMs(n.durationBeats, curDoc.bpm));
              synth?.playNote(n.midiNote, durMs, n.velocity * 0.85);
            }
          }

          // 4. Auto-Expand Measure Count (+4 measures) while Recording near the end!
          const totalBeats = curDoc.measureCount * beatsPerBar;
          if (isRecordingRef.current && nextBeat >= totalBeats - beatsPerBar) {
            setDoc((prev) => ({
              ...prev,
              measureCount: prev.measureCount + 4,
              updatedAt: Date.now(),
            }));
          } else if (!isRecordingRef.current && nextBeat >= totalBeats) {
            // Stop cleanly at end of playback
            currentBeatRef.current = 0;
            currentTimeMsRef.current = 0;
            playedNoteIdsRef.current.clear();
            lastBeatTriggered = -1;
            setIsPlaying(false);
            setVisualBeatDot(0);
          }
        }
      } else {
        lastBeatTriggered = -1;
        lastCountInTriggered = -1;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [synth]);

  // Export .musicxml File Download
  const handleExportMusicXml = useCallback(() => {
    const xml = compositionToMusicXml(docRef.current);
    const filename = exportCompositionXmlFilename(docRef.current.title);
    const blob = new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  // Cycle Studio View ('pianoroll' -> 'sheet' -> 'split' on tablets)
  const handleCycleViewMode = () => {
    setViewMode((prev) => {
      if (isCompactHeight) {
        return prev === 'pianoroll' ? 'sheet' : 'pianoroll';
      }
      if (prev === 'pianoroll') return 'split';
      if (prev === 'split') return 'sheet';
      return 'pianoroll';
    });
  };

  const beatsDotsCount = Math.max(1, doc.timeSignature.beats);

  return (
    <div className="w-full h-[100dvh] flex flex-col bg-[#060913] text-slate-100 overflow-hidden no-select">
      {/* 1. SINGLE SPACIOUS TOP BAR (min-h-[56px], every button >= 44px, zero overflow!) */}
      <header className="min-h-[56px] px-2 sm:px-3 py-1.5 border-b border-slate-800 bg-[#080d1c]/95 backdrop-blur-md flex items-center justify-between gap-1.5 shrink-0 z-30">
        {/* Left: Home, Play on Stage, Title & Save Badge */}
        <div className="flex items-center gap-1.5 min-w-0 shrink">
          <button
            type="button"
            onClick={() => {
              stopTransport();
              onGoHome();
            }}
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/85 text-slate-100 flex items-center justify-center transition cursor-pointer shrink-0"
            title="Voltar ao Início (Home Hub)"
            aria-label="Voltar ao Início"
          >
            <Home className="w-[18px] h-[18px] text-cyan-300" />
          </button>

          <button
            type="button"
            onClick={() => {
              stopTransport();
              onPlayOnStage(doc);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-gradient-to-r from-emerald-500/25 to-cyan-500/25 hover:from-emerald-500/35 hover:to-cyan-500/35 border border-emerald-400/60 text-emerald-100 font-display text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition cursor-pointer shrink-0"
            title="Jogar Minha Música no Palco Guitar Hero!"
          >
            <Guitar className="w-[18px] h-[18px] text-emerald-300 shrink-0" />
            <span className="hidden md:inline">Palco</span>
          </button>

          <button
            type="button"
            onClick={() => setIsStudioSettingsOpen(true)}
            className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-left flex items-center gap-2 min-w-0 max-w-[125px] sm:max-w-[185px] transition cursor-pointer"
            title="Clique para editar título, BPM e compasso"
          >
            <span className="font-display text-xs sm:text-sm font-bold text-white truncate">
              {doc.title}
            </span>
            <span
              className="hidden lg:inline-flex items-center gap-0.5 text-[10px] font-display text-emerald-300 shrink-0"
              aria-live="polite"
            >
              {saveState === 'saved' ? (
                <>
                  <Check className="w-3 h-3" /> Salvo
                </>
              ) : (
                '...'
              )}
            </span>
          </button>
        </div>

        {/* Center-Left: Play/Pause, Record/Stop, Move/Draw Tool Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`min-h-[44px] px-3 sm:px-3.5 rounded-xl font-display text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
              isPlaying && !isRecording
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                : 'bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-slate-950'
            }`}
            title={isPlaying ? 'Pausar' : 'Ouvir composição'}
          >
            {isPlaying && !isRecording ? (
              <Pause className="w-[18px] h-[18px] fill-current" />
            ) : (
              <Play className="w-[18px] h-[18px] fill-current" />
            )}
            <span className="hidden sm:inline">{isPlaying && !isRecording ? 'Pausar' : 'Ouvir'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleRecord}
            className={`min-h-[44px] px-3 sm:px-3.5 rounded-xl border font-display text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
              isRecording
                ? 'bg-rose-500 hover:bg-rose-400 border-rose-300 text-white animate-pulse shadow-[0_0_20px_rgba(244,63,94,0.65)]'
                : 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/60 text-rose-100'
            }`}
            title={isRecording ? 'Parar gravação' : 'Gravar notas ao vivo (com 1 compasso de contagem)'}
          >
            {isRecording ? (
              <Square className="w-4 h-4 fill-current" />
            ) : (
              <Radio className="w-[18px] h-[18px] text-rose-400" />
            )}
            <span className="hidden sm:inline">{isRecording ? 'Parar' : 'Gravar'}</span>
          </button>

          {/* Segmented Move / Draw Touch Tools */}
          <div className="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setTool('move')}
              className={`min-h-[40px] px-2.5 sm:px-3 rounded-lg font-display text-xs sm:text-sm font-bold flex items-center gap-1 transition cursor-pointer ${
                tool === 'move'
                  ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
              title="Mover notas, esticar duração ou deslizar a grade"
            >
              <Hand className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Mover</span>
            </button>
            <button
              type="button"
              onClick={() => setTool('draw')}
              className={`min-h-[40px] px-2.5 sm:px-3 rounded-lg font-display text-xs sm:text-sm font-bold flex items-center gap-1 transition cursor-pointer ${
                tool === 'draw'
                  ? 'bg-violet-500/25 text-violet-100 border border-violet-400/60'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
              title="Toque na grade para desenhar ou apagar notas"
            >
              <Pencil className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Desenhar</span>
            </button>
          </div>
        </div>

        {/* Center-Right: Undo, Redo, Quantize */}
        <div className="hidden md:flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/85 hover:bg-slate-700 disabled:opacity-35 border border-slate-700/80 text-slate-100 flex items-center justify-center transition cursor-pointer disabled:cursor-default"
            title="Desfazer (Undo)"
            aria-label="Desfazer"
          >
            <Undo2 className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800/85 hover:bg-slate-700 disabled:opacity-35 border border-slate-700/80 text-slate-100 flex items-center justify-center transition cursor-pointer disabled:cursor-default"
            title="Refazer (Redo)"
            aria-label="Refazer"
          >
            <Redo2 className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            disabled={trackNotes.length === 0}
            onClick={handleQuantize}
            className="min-h-[44px] px-2.5 rounded-xl bg-slate-800/85 hover:bg-slate-700 disabled:opacity-35 border border-slate-700/80 text-cyan-200 font-display text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:cursor-default"
            title="Encaixar todas as notas na grade (Quantizar)"
          >
            <Magnet className="w-4 h-4 text-cyan-300 shrink-0" />
            <span className="hidden xl:inline">Encaixar</span>
          </button>
        </div>

        {/* Right: View Mode Toggle (Piano Roll / Sheet / Split), Mic, Studio Settings */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCycleViewMode}
            className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl border font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
              viewMode !== 'pianoroll'
                ? 'bg-violet-500/22 border-violet-400/60 text-violet-100'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/85 text-slate-100'
            }`}
            title="Alternar entre Piano Roll, Partitura e Split"
          >
            <Music className="w-[18px] h-[18px] text-violet-300 shrink-0" />
            <span className="hidden xl:inline">
              {viewMode === 'pianoroll' ? 'Grade' : viewMode === 'split' ? 'Split' : 'Partitura'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleMic}
            disabled={isMicConnecting}
            className={`min-h-[44px] px-2.5 rounded-xl border font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
              isMicConnected
                ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100'
                : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700/85 text-slate-100'
            }`}
            title={isMicConnected ? 'Microfone ativo' : 'Ativar microfone para gravar do Revas KB-330'}
          >
            {isMicConnected ? (
              <Mic className="w-[18px] h-[18px] text-emerald-400 shrink-0" />
            ) : (
              <MicOff className="w-[18px] h-[18px] text-slate-400 shrink-0" />
            )}
            {isMicConnected && (
              <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                {[0.2, 0.45, 0.75].map((t, idx) => (
                  <span
                    key={idx}
                    style={{ height: `${40 + idx * 25}%` }}
                    className={`w-[3px] rounded-full ${
                      micLevel >= t ? 'bg-emerald-400' : 'bg-slate-700'
                    }`}
                  />
                ))}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setIsStudioSettingsOpen(true)}
            className="min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/85 text-slate-100 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer"
            title="Configurações do Estúdio (BPM, Compasso, Metrônomo, Exportar .musicxml)"
          >
            <SlidersHorizontal className="w-[18px] h-[18px] text-cyan-300 shrink-0" />
            <span className="hidden lg:inline">Estúdio</span>
          </button>
        </div>
      </header>

      {/* 2. PULSING VISUAL METRONOME & OCTAVE / ZOOM CONTROL STRIP (44px tall!) */}
      <div className="min-h-[46px] px-2 sm:px-3 py-1 border-b border-slate-800/85 bg-[#070b18] flex items-center justify-between gap-2 overflow-x-auto studio-scroll shrink-0">
        {/* Left: Pulsing Beat Dots + BPM + TimeSig + Overdub/Replace */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Pulsing Visual Metronome Dots */}
          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800"
            title="Metrônomo Visual"
          >
            {Array.from({ length: beatsDotsCount }, (_, i) => i + 1).map((dot) => {
              const active = visualBeatDot === dot;
              const isDownbeat = dot === 1;
              return (
                <span
                  key={dot}
                  className={`w-3 h-3 rounded-full transition-all duration-75 ${
                    active
                      ? isRecording
                        ? 'bg-rose-400 scale-125 shadow-[0_0_12px_rgba(244,63,94,0.95)]'
                        : isDownbeat
                          ? 'bg-emerald-300 scale-125 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                          : 'bg-cyan-300 scale-115 shadow-[0_0_8px_rgba(34,211,238,0.85)]'
                      : 'bg-slate-700'
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setIsStudioSettingsOpen(true)}
            className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 font-mono-num text-xs font-bold text-cyan-200 transition cursor-pointer"
          >
            {doc.bpm} BPM · {doc.timeSignature.beats}/{doc.timeSignature.beatType}
          </button>

          <button
            type="button"
            onClick={() =>
              setRecordingMode((prev) => (prev === 'overdub' ? 'replace' : 'overdub'))
            }
            className={`min-h-[38px] px-2.5 rounded-lg border font-display text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
              recordingMode === 'overdub'
                ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                : 'bg-amber-500/15 border-amber-400/45 text-amber-200'
            }`}
            title={
              recordingMode === 'overdub'
                ? 'Modo Somar (Overdub): grava novas notas mantendo as anteriores'
                : 'Modo Substituir: limpa as notas anteriores no trecho gravado'
            }
          >
            <Repeat className="w-3.5 h-3.5 shrink-0" />
            <span>{recordingMode === 'overdub' ? '➕ Somar' : '🔁 Substituir'}</span>
          </button>

          {/* Compact Mobile Undo & Quantize shortcuts when md:hidden */}
          <div className="flex md:hidden items-center gap-1">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-35 text-slate-200 flex items-center justify-center"
              aria-label="Desfazer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={trackNotes.length === 0}
              onClick={handleQuantize}
              className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900 border border-slate-800 disabled:opacity-35 text-cyan-300 flex items-center justify-center"
              aria-label="Encaixar no tempo"
            >
              <Magnet className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Octave Window (+1 / -1), Frame Notes & Horizontal Zoom */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleShiftOctave(1)}
            disabled={minMidi >= MAX_KEYBOARD_MIDI - VISIBLE_SEMITONES + 1}
            className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-800 text-slate-200 font-display text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            title="Subir 1 oitava na grade"
          >
            <ArrowUp className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">+1 Oitava</span>
          </button>

          <button
            type="button"
            onClick={() => handleShiftOctave(-1)}
            disabled={minMidi <= MIN_KEYBOARD_MIDI}
            className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-35 border border-slate-800 text-slate-200 font-display text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            title="Descer 1 oitava na grade"
          >
            <ArrowDown className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">-1 Oitava</span>
          </button>

          <button
            type="button"
            onClick={handleFrameNotes}
            className="min-h-[38px] px-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-cyan-100 font-display text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            title="Centralizar janela vertical nas notas gravadas"
          >
            <Target className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden md:inline">Enquadrar</span>
          </button>

          <div className="flex items-center gap-0.5 bg-slate-900 border border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setZoomPxPerBeat((z) => Math.max(36, z - 12))}
              className="min-h-[34px] min-w-[34px] rounded-md hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              title="Diminuir zoom horizontal"
              aria-label="Diminuir zoom"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoomPxPerBeat((z) => Math.min(120, z + 12))}
              className="min-h-[34px] min-w-[34px] rounded-md hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
              title="Aumentar zoom horizontal"
              aria-label="Aumentar zoom"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. MAIN WORKSPACE: Sheet Music (Split/Full) + 60fps Touch Piano Roll */}
      <section className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Sheet Music Preview inside Studio */}
        {viewMode !== 'pianoroll' && (
          <div
            className={
              viewMode === 'sheet'
                ? 'flex-1 min-h-0'
                : 'h-[34%] min-h-[120px] max-h-[210px] shrink-0'
            }
          >
            <SheetMusicView
              song={sheetSong}
              currentTimeMsRef={currentTimeMsRef}
              isPlaying={isPlaying}
              compact={isCompactHeight}
              fullHeight={viewMode === 'sheet'}
              loopRange={null}
              readingAidMode="all"
              practiceMode="performance"
              isOverdriveActive={false}
            />
          </div>
        )}

        {/* Touch Piano Roll Canvas */}
        {viewMode !== 'sheet' && (
          <div className="flex-1 min-h-0 relative">
            <PianoRollCanvas
              notes={trackNotes}
              timeSignature={doc.timeSignature}
              measureCount={doc.measureCount}
              gridSubdivision={doc.gridSubdivision}
              snapEnabled={snapEnabled}
              tool={tool}
              notationMode={notationMode}
              minMidi={minMidi}
              zoomPxPerBeat={zoomPxPerBeat}
              selectedNoteId={selectedNoteId}
              isPlaying={isPlaying}
              isRecording={isRecording}
              currentBeatRef={currentBeatRef}
              activeMidisRef={activeMidisRef}
              liveRecordingNotesRef={liveRecordingNotesRef}
              onSelectNote={setSelectedNoteId}
              onAddNote={handleAddNote}
              onPreviewUpdateNote={handlePreviewUpdateNote}
              onCommitNoteEdit={handleCommitNoteEdit}
              onDeleteNote={handleDeleteNote}
              onDuplicateNote={handleDuplicateNote}
              onPreviewNote={handlePreviewNote}
              onSeekBeat={handleSeekBeat}
              onShiftMinMidi={setMinMidi}
            />
          </div>
        )}

        {/* 1-Measure Count-In Recording Overlay */}
        {countInBeat !== null && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#060913]/45 backdrop-blur-[1.5px]">
            <div className="flex flex-col items-center gap-2">
              <div className="w-24 h-24 rounded-full border-2 border-rose-400 bg-[#140a16]/90 shadow-[0_0_36px_rgba(244,63,94,0.55)] flex items-center justify-center">
                <span className="font-display font-black text-5xl text-rose-200">
                  {countInBeat}
                </span>
              </div>
              <span className="font-display text-xs font-bold uppercase tracking-[0.2em] text-rose-200 bg-[#060913]/85 px-3.5 py-1 rounded-full border border-rose-400/45">
                Gravando já já...
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 4. STUDIO SETTINGS MODAL ("🎛️ Estúdio" — Big 48px Touch Controls!) */}
      {isStudioSettingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#030611]/86 backdrop-blur-md p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Configurações do Estúdio"
        >
          <div className="relative w-full max-w-2xl rounded-2xl bg-gradient-to-b from-[#0d162e] to-[#070b17] border border-violet-400/35 shadow-[0_24px_90px_rgba(0,0,0,0.9)] overflow-hidden my-auto flex flex-col max-h-[92dvh]">
            <div className="h-1.5 w-full bg-gradient-to-r from-violet-400 via-cyan-400 to-emerald-400 shrink-0" />

            <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-800 bg-[#080e1f] shrink-0">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-white flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-cyan-300" />
                Ajustes do Estúdio
              </h2>
              <button
                type="button"
                onClick={() => setIsStudioSettingsOpen(false)}
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display text-sm font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
                <span className="hidden sm:inline">Fechar</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-5">
              {/* Composition Title */}
              <section className="space-y-1.5">
                <label className="block font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Nome da Composição
                </label>
                <input
                  type="text"
                  value={doc.title}
                  maxLength={48}
                  onChange={(e) =>
                    setDoc((prev) => ({
                      ...prev,
                      title: e.target.value,
                      updatedAt: Date.now(),
                    }))
                  }
                  placeholder="Ex.: Minha Música #1"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-slate-900 border border-slate-700 text-base font-display font-bold text-white focus:outline-none focus:border-cyan-400"
                />
              </section>

              {/* BPM Touch Slider (50..180 BPM) */}
              <section className="rounded-2xl bg-[#080f22] border border-slate-800 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                    Andamento (BPM)
                  </span>
                  <span className="font-mono-num text-lg font-extrabold text-emerald-200">
                    {doc.bpm} BPM
                  </span>
                </div>
                <div className="relative h-12 flex items-center">
                  <div className="pointer-events-none absolute left-0 right-0 h-3 rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                      style={{ width: `${((doc.bpm - 50) / 130) * 100}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={180}
                    step={2}
                    value={doc.bpm}
                    onChange={(e) =>
                      setDoc((prev) => ({
                        ...prev,
                        bpm: Number(e.target.value),
                        updatedAt: Date.now(),
                      }))
                    }
                    className="touch-speed-slider relative z-10"
                  />
                </div>
              </section>

              {/* Time Signature + Grid Subdivision */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <section className="space-y-2">
                  <span className="block font-display text-xs font-bold uppercase tracking-wider text-violet-300">
                    Compasso
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { beats: 4, beatType: 4, label: '4/4' },
                      { beats: 3, beatType: 4, label: '3/4' },
                      { beats: 6, beatType: 8, label: '6/8' },
                    ].map((ts) => {
                      const active =
                        doc.timeSignature.beats === ts.beats &&
                        doc.timeSignature.beatType === ts.beatType;
                      return (
                        <button
                          key={ts.label}
                          type="button"
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              timeSignature: { beats: ts.beats, beatType: ts.beatType },
                              updatedAt: Date.now(),
                            }))
                          }
                          className={`min-h-[48px] rounded-xl border font-mono-num text-sm font-extrabold transition cursor-pointer ${
                            active
                              ? 'bg-violet-500/25 border-violet-400 text-violet-100'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {ts.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-2">
                  <span className="block font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                    Subdivisão da Grade
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { sub: 1, label: '1/4' },
                        { sub: 2, label: '1/8' },
                        { sub: 4, label: '1/16' },
                      ] as Array<{ sub: GridSubdivision; label: string }>
                    ).map((opt) => {
                      const active = doc.gridSubdivision === opt.sub;
                      return (
                        <button
                          key={opt.sub}
                          type="button"
                          onClick={() =>
                            setDoc((prev) => ({
                              ...prev,
                              gridSubdivision: opt.sub,
                              updatedAt: Date.now(),
                            }))
                          }
                          className={`min-h-[48px] rounded-xl border font-mono-num text-sm font-extrabold transition cursor-pointer ${
                            active
                              ? 'bg-cyan-500/22 border-cyan-400 text-cyan-100'
                              : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Snap, Metronome Audio, USB-MIDI */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSnapEnabled((v) => !v)}
                  className={`min-h-[52px] px-3 rounded-xl border font-display text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                    snapEnabled
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <Magnet className="w-4 h-4" />
                  <span>{snapEnabled ? 'Imã Ligado' : 'Arraste Livre'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMetronomeAudioEnabled((v) => !v)}
                  className={`min-h-[52px] px-3 rounded-xl border font-display text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                    metronomeAudioEnabled
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  {metronomeAudioEnabled ? (
                    <>
                      <Volume2 className="w-4 h-4" />
                      <span>Clique Agudo</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-4 h-4" />
                      <span>Só Visual</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onToggleMidi}
                  className={`min-h-[52px] px-3 rounded-xl border font-display text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                    isMidiConnected
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : isMidiSupported
                        ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                        : 'bg-slate-900/60 border-slate-800 text-slate-500'
                  }`}
                >
                  <Usb className="w-4 h-4" />
                  <span className="truncate">
                    {isMidiConnected ? midiDevices[0]?.name || 'MIDI Ativo' : 'Conectar MIDI'}
                  </span>
                </button>
              </div>

              {/* Microphone Latency Slider (0..120ms) */}
              <section className="rounded-2xl bg-[#080f22] border border-slate-800 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-display font-bold uppercase tracking-wider text-slate-300">
                    Compensação de Latência do Microfone
                  </span>
                  <span className="font-mono-num font-bold text-cyan-200">{micLatencyMs} ms</span>
                </div>
                <div className="relative h-12 flex items-center">
                  <div className="pointer-events-none absolute left-0 right-0 h-3 rounded-full bg-slate-800 border border-slate-700/80 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-400"
                      style={{ width: `${(micLatencyMs / 120) * 100}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={120}
                    step={5}
                    value={micLatencyMs}
                    onChange={(e) => setMicLatencyMs(Number(e.target.value))}
                    className="touch-speed-slider relative z-10"
                  />
                </div>
              </section>

              {/* Duplicate & Export .musicxml Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onDuplicateComposition(doc.id);
                    setIsStudioSettingsOpen(false);
                  }}
                  className="min-h-[50px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-violet-300" />
                  <span>Duplicar Composição</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportMusicXml}
                  className="min-h-[50px] px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-display text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar .musicxml</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CompositionStudio;
