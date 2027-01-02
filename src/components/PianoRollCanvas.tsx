'use client';

import React, { useEffect, useRef } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import {
  beatsPerMeasureOf,
  isBlackKey,
  midiToNoteName,
  snapBeat,
} from '@/engine';
import {
  CompositionNote,
  GridSubdivision,
  NoteNotationMode,
} from '@/types/music';

export type PianoRollTool = 'move' | 'draw';

export interface LiveRecordingNote {
  midiNote: number;
  startBeat: number;
  velocity: number;
}

export interface PianoRollCanvasProps {
  notes: CompositionNote[];
  ghostNotes?: Array<{ note: CompositionNote; color: string }>;
  trackColor?: string;
  timeSignature: { beats: number; beatType: number };
  measureCount: number;
  gridSubdivision: GridSubdivision;
  snapEnabled: boolean;
  tool: PianoRollTool;
  notationMode: NoteNotationMode;
  minMidi: number; // bottom visible MIDI note (36..72); displays 25 semitones upward
  zoomPxPerBeat: number;
  selectedNoteId: string | null;
  rewindTrigger?: number;
  isPlaying: boolean;
  isRecording: boolean;
  currentBeatRef: React.RefObject<number>;
  activeMidisRef: React.RefObject<Set<number>>;
  liveRecordingNotesRef: React.RefObject<Map<number, LiveRecordingNote>>;
  onSelectNote: (noteId: string | null) => void;
  onAddNote: (midiNote: number, startBeat: number, durationBeats: number) => void;
  onPreviewUpdateNote: (noteId: string, patch: Partial<CompositionNote>) => void;
  onCommitNoteEdit: (beforeNotes: CompositionNote[]) => void;
  onDeleteNote: (noteId: string) => void;
  onDuplicateNote: (noteId: string) => void;
  onPreviewNote: (midiNote: number) => void;
  onSeekBeat: (beat: number) => void;
  onShiftMinMidi: (nextMinMidi: number) => void;
}

const KEY_RULER_WIDTH = 62;
const TIME_RULER_HEIGHT = 30;
export const VISIBLE_SEMITONES = 25; // ~2 comfortable octaves
const MIN_KEYBOARD_MIDI = 36; // C2
const MAX_KEYBOARD_MIDI = 96; // C7
const RESIZE_HANDLE_PX = 18;

type ActiveGesture =
  | { kind: 'none' }
  | { kind: 'key-ruler'; lastMidi: number }
  | { kind: 'time-ruler' }
  | {
      kind: 'pan';
      startClientX: number;
      startClientY: number;
      startScrollLeft: number;
      startMinMidi: number;
    }
  | {
      kind: 'drag-note';
      noteId: string;
      beforeNotes: CompositionNote[];
      startBeat: number;
      startMidi: number;
      grabOffsetBeats: number;
      lastMidi: number;
      moved: boolean;
    }
  | {
      kind: 'resize-note';
      noteId: string;
      beforeNotes: CompositionNote[];
      noteStartBeat: number;
      moved: boolean;
    };

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const PianoRollCanvas: React.FC<PianoRollCanvasProps> = ({
  notes,
  ghostNotes = [],
  trackColor = '#22d3ee',
  timeSignature,
  measureCount,
  gridSubdivision,
  snapEnabled,
  tool,
  notationMode,
  minMidi,
  zoomPxPerBeat,
  selectedNoteId,
  rewindTrigger = 0,
  isPlaying,
  isRecording,
  currentBeatRef,
  activeMidisRef,
  liveRecordingNotesRef,
  onSelectNote,
  onAddNote,
  onPreviewUpdateNote,
  onCommitNoteEdit,
  onDeleteNote,
  onDuplicateNote,
  onPreviewNote,
  onSeekBeat,
  onShiftMinMidi,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollLeftRef = useRef<number>(0);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 800, height: 360 });
  const gestureRef = useRef<ActiveGesture>({ kind: 'none' });

  const propsRef = useRef({
    notes,
    ghostNotes,
    trackColor,
    timeSignature,
    measureCount,
    gridSubdivision,
    snapEnabled,
    tool,
    notationMode,
    minMidi,
    zoomPxPerBeat,
    selectedNoteId,
    isPlaying,
    isRecording,
  });
  propsRef.current = {
    notes,
    ghostNotes,
    trackColor,
    timeSignature,
    measureCount,
    gridSubdivision,
    snapEnabled,
    tool,
    notationMode,
    minMidi,
    zoomPxPerBeat,
    selectedNoteId,
    isPlaying,
    isRecording,
  };

  // Snap horizontal Piano Roll viewport cleanly back to Measure 1 Beat 1 on rewind trigger
  useEffect(() => {
    if (rewindTrigger > 0) {
      scrollLeftRef.current = 0;
    }
  }, [rewindTrigger]);

  // Clamp scrollLeft when song shrinks or zooms out
  const clampScrollLeft = (candidate: number) => {
    const { measureCount: mCount, timeSignature: ts, zoomPxPerBeat: pxPerBeat } =
      propsRef.current;
    const totalBeats = mCount * beatsPerMeasureOf(ts);
    const gridW = Math.max(100, sizeRef.current.width - KEY_RULER_WIDTH);
    const maxScroll = Math.max(0, totalBeats * pxPerBeat - gridW + pxPerBeat * 2);
    return Math.max(0, Math.min(maxScroll, candidate));
  };

  // 60fps HTML5 Canvas Render Loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      sizeRef.current = { width: w, height: h };
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;

    const render = (nowTs: number) => {
      const { width, height } = sizeRef.current;
      const {
        notes: curNotes,
        ghostNotes: curGhostNotes,
        trackColor: curTrackColor,
        timeSignature: ts,
        measureCount: mCount,
        gridSubdivision: subdiv,
        notationMode: nMode,
        minMidi: lowMidi,
        zoomPxPerBeat: pxPerBeat,
        selectedNoteId: selId,
        isPlaying: playing,
        isRecording: recording,
      } = propsRef.current;

      const bpmBeats = beatsPerMeasureOf(ts);
      const totalBeats = mCount * bpmBeats;
      const gridW = Math.max(1, width - KEY_RULER_WIDTH);
      const gridH = Math.max(1, height - TIME_RULER_HEIGHT);
      const rowH = gridH / VISIBLE_SEMITONES;
      const topMidi = lowMidi + VISIBLE_SEMITONES - 1;
      const curBeat = Math.max(0, currentBeatRef.current ?? 0);

      // Auto-scroll smoothly during playback / recording so playhead stays in view
      if (playing || recording) {
        const playheadGridX = curBeat * pxPerBeat - scrollLeftRef.current;
        if (playheadGridX > gridW * 0.72) {
          const target = curBeat * pxPerBeat - gridW * 0.3;
          scrollLeftRef.current = clampScrollLeft(
            scrollLeftRef.current + (target - scrollLeftRef.current) * 0.16,
          );
        } else if (playheadGridX < 0) {
          scrollLeftRef.current = clampScrollLeft(curBeat * pxPerBeat - gridW * 0.2);
        }
      } else {
        scrollLeftRef.current = clampScrollLeft(scrollLeftRef.current);
      }

      const scrollX = scrollLeftRef.current;
      const activeMidis = activeMidisRef.current;
      const liveRec = liveRecordingNotesRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Base Obsidian Stage Fill
      ctx.fillStyle = '#060a15';
      ctx.fillRect(0, 0, width, height);

      // 2. Horizontal Pitch Rows (Grid Area)
      ctx.save();
      ctx.beginPath();
      ctx.rect(KEY_RULER_WIDTH, TIME_RULER_HEIGHT, gridW, gridH);
      ctx.clip();

      for (let i = 0; i < VISIBLE_SEMITONES; i++) {
        const midi = topMidi - i;
        const y = TIME_RULER_HEIGHT + i * rowH;
        const black = isBlackKey(midi);
        const isC = midi % 12 === 0;
        const isMiddleC = midi === 60;

        if (black) {
          ctx.fillStyle = 'rgba(2, 5, 14, 0.58)';
          ctx.fillRect(KEY_RULER_WIDTH, y, gridW, rowH);
        } else if (isMiddleC) {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.065)';
          ctx.fillRect(KEY_RULER_WIDTH, y, gridW, rowH);
        }

        // Row bottom divider
        ctx.strokeStyle = isC
          ? 'rgba(34, 211, 238, 0.22)'
          : 'rgba(148, 163, 184, 0.07)';
        ctx.lineWidth = isC ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(KEY_RULER_WIDTH, y + rowH);
        ctx.lineTo(width, y + rowH);
        ctx.stroke();
      }

      // 3. Vertical Subdivision, Beat & Measure Grid Lines
      const stepBeats = 1 / Math.max(1, subdiv);
      const firstVisibleBeat = Math.max(0, Math.floor(scrollX / pxPerBeat));
      const lastVisibleBeat = Math.min(totalBeats, Math.ceil((scrollX + gridW) / pxPerBeat) + 1);

      for (let b = firstVisibleBeat; b <= lastVisibleBeat; b++) {
        const isMeasureLine = Math.abs(b % bpmBeats) < 0.001;
        const x = KEY_RULER_WIDTH + b * pxPerBeat - scrollX;

        ctx.strokeStyle = isMeasureLine
          ? 'rgba(148, 163, 184, 0.34)'
          : 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = isMeasureLine ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, TIME_RULER_HEIGHT);
        ctx.lineTo(x, height);
        ctx.stroke();

        // Subdivision ticks inside this beat
        if (subdiv > 1 && b < totalBeats) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.055)';
          ctx.lineWidth = 1;
          for (let s = 1; s < subdiv; s++) {
            const sx = KEY_RULER_WIDTH + (b + s * stepBeats) * pxPerBeat - scrollX;
            ctx.beginPath();
            ctx.moveTo(sx, TIME_RULER_HEIGHT);
            ctx.lineTo(sx, height);
            ctx.stroke();
          }
        }
      }

      // 3.5 Ghost Reference Bars from Non-Active Track(s) (e.g., Left Hand while editing Right Hand)
      if (curGhostNotes.length > 0) {
        ctx.save();
        for (const ghost of curGhostNotes) {
          const gn = ghost.note;
          if (gn.midiNote < lowMidi || gn.midiNote > topMidi) continue;
          const x = KEY_RULER_WIDTH + gn.startBeat * pxPerBeat - scrollX;
          const w = Math.max(8, gn.durationBeats * pxPerBeat);
          if (x + w < KEY_RULER_WIDTH - 4 || x > width + 4) continue;

          const rowIdx = topMidi - gn.midiNote;
          const y = TIME_RULER_HEIGHT + rowIdx * rowH + 2;
          const h = Math.max(6, rowH - 4);

          drawRoundedRect(ctx, x, y, w, h, 4);
          ctx.globalAlpha = 0.24;
          ctx.fillStyle = ghost.color || '#a78bfa';
          ctx.fill();

          ctx.globalAlpha = 0.45;
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = ghost.color || '#a78bfa';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 4. Committed Composition Notes (Active Track)
      const isLeftVioletTrack =
        curTrackColor.toLowerCase().includes('a78bfa') ||
        curTrackColor.toLowerCase().includes('8b5cf6') ||
        curTrackColor.toLowerCase().includes('c084fc');

      for (const note of curNotes) {
        if (note.midiNote < lowMidi || note.midiNote > topMidi) continue;
        const x = KEY_RULER_WIDTH + note.startBeat * pxPerBeat - scrollX;
        const w = Math.max(10, note.durationBeats * pxPerBeat);
        if (x + w < KEY_RULER_WIDTH - 4 || x > width + 4) continue;

        const rowIdx = topMidi - note.midiNote;
        const y = TIME_RULER_HEIGHT + rowIdx * rowH + 1.5;
        const h = Math.max(8, rowH - 3);
        const isSel = note.id === selId;
        const isPlayheadOver =
          (playing || recording) &&
          curBeat >= note.startBeat &&
          curBeat <= note.startBeat + note.durationBeats;

        ctx.save();
        drawRoundedRect(ctx, x, y, w, h, 5);
        const grad = ctx.createLinearGradient(x, y, x + w, y);
        if (isLeftVioletTrack) {
          if (isPlayheadOver) {
            grad.addColorStop(0, '#e879f9');
            grad.addColorStop(1, '#fbbf24');
          } else if (isSel) {
            grad.addColorStop(0, '#c084fc');
            grad.addColorStop(1, '#f59e0b');
          } else {
            grad.addColorStop(0, '#8b5cf6');
            grad.addColorStop(1, '#d97706');
          }
        } else {
          if (isPlayheadOver) {
            grad.addColorStop(0, '#67e8f9');
            grad.addColorStop(1, '#34d399');
          } else if (isSel) {
            grad.addColorStop(0, '#38bdf8');
            grad.addColorStop(1, '#22d3ee');
          } else {
            grad.addColorStop(0, '#0891b2');
            grad.addColorStop(1, '#10b981');
          }
        }
        ctx.fillStyle = grad;
        if (isSel || isPlayheadOver) {
          ctx.shadowColor = isLeftVioletTrack
            ? 'rgba(192, 132, 252, 0.75)'
            : isPlayheadOver
              ? 'rgba(52, 211, 153, 0.75)'
              : 'rgba(56, 189, 248, 0.7)';
          ctx.shadowBlur = 10;
        }
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = isSel ? '#ffffff' : 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.stroke();

        // Note label inside bar
        if (w >= 26 && h >= 12) {
          ctx.fillStyle = '#04121d';
          ctx.font = `700 ${h >= 18 ? 11 : 9.5}px var(--font-space-grotesk), system-ui, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(midiToNoteName(note.midiNote, nMode, false), x + 5, y + h / 2);
        }

        // Visible Right-Edge Resize Grip Pill when selected
        if (isSel && w >= 18) {
          const gripX = x + w - 7;
          drawRoundedRect(ctx, gripX, y + 3, 4, Math.max(4, h - 6), 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Live Recording Notes (Pulsing Red/Amber Bars)
      if (recording && liveRec && liveRec.size > 0) {
        const pulse = 0.8 + 0.2 * Math.sin(nowTs * 0.014);
        liveRec.forEach((lr) => {
          if (lr.midiNote < lowMidi || lr.midiNote > topMidi) return;
          const x = KEY_RULER_WIDTH + lr.startBeat * pxPerBeat - scrollX;
          const dur = Math.max(0.18, curBeat - lr.startBeat);
          const w = Math.max(10, dur * pxPerBeat);
          const rowIdx = topMidi - lr.midiNote;
          const y = TIME_RULER_HEIGHT + rowIdx * rowH + 1.5;
          const h = Math.max(8, rowH - 3);

          ctx.save();
          drawRoundedRect(ctx, x, y, w, h, 5);
          const g = ctx.createLinearGradient(x, y, x + w, y);
          g.addColorStop(0, `rgba(244, 63, 94, ${pulse.toFixed(2)})`);
          g.addColorStop(1, `rgba(245, 158, 11, ${pulse.toFixed(2)})`);
          ctx.fillStyle = g;
          ctx.shadowColor = 'rgba(244, 63, 94, 0.85)';
          ctx.shadowBlur = 12;
          ctx.fill();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        });
      }

      // 6. Glowing Vertical Playhead Line
      const playheadX = KEY_RULER_WIDTH + curBeat * pxPerBeat - scrollX;
      if (playheadX >= KEY_RULER_WIDTH && playheadX <= width) {
        ctx.save();
        ctx.strokeStyle = recording ? '#fb7185' : '#22d3ee';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = recording
          ? 'rgba(244, 63, 94, 0.95)'
          : 'rgba(34, 211, 238, 0.95)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(playheadX, TIME_RULER_HEIGHT);
        ctx.lineTo(playheadX, height);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore(); // End grid clip

      // 7. Top Measure & Beat Ruler (30px tall)
      ctx.fillStyle = '#090f20';
      ctx.fillRect(KEY_RULER_WIDTH, 0, gridW, TIME_RULER_HEIGHT);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, TIME_RULER_HEIGHT);
      ctx.lineTo(width, TIME_RULER_HEIGHT);
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      ctx.rect(KEY_RULER_WIDTH, 0, gridW, TIME_RULER_HEIGHT);
      ctx.clip();

      for (let b = firstVisibleBeat; b <= lastVisibleBeat; b++) {
        const x = KEY_RULER_WIDTH + b * pxPerBeat - scrollX;
        const isMeasure = Math.abs(b % bpmBeats) < 0.001;
        if (isMeasure) {
          const mNum = Math.round(b / bpmBeats) + 1;
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x, 4);
          ctx.lineTo(x, TIME_RULER_HEIGHT);
          ctx.stroke();

          ctx.fillStyle = '#e2e8f0';
          ctx.font = '700 11px var(--font-jetbrains-mono), monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${mNum}`, x + 5, TIME_RULER_HEIGHT / 2);
        } else {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, TIME_RULER_HEIGHT - 8);
          ctx.lineTo(x, TIME_RULER_HEIGHT);
          ctx.stroke();
        }
      }

      // Playhead Triangle Cap on Ruler
      if (playheadX >= KEY_RULER_WIDTH - 6 && playheadX <= width + 6) {
        ctx.fillStyle = recording ? '#f43f5e' : '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(playheadX - 6, TIME_RULER_HEIGHT - 12);
        ctx.lineTo(playheadX + 6, TIME_RULER_HEIGHT - 12);
        ctx.lineTo(playheadX, TIME_RULER_HEIGHT);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 8. Left Piano Key Ruler (62px wide)
      ctx.fillStyle = '#070b18';
      ctx.fillRect(0, 0, KEY_RULER_WIDTH, height);

      // Top-left corner cap
      ctx.fillStyle = '#0a1226';
      ctx.fillRect(0, 0, KEY_RULER_WIDTH, TIME_RULER_HEIGHT);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 10px var(--font-space-grotesk), system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(nMode === 'cde' ? 'C-D-E' : 'Dó-Ré', KEY_RULER_WIDTH / 2, TIME_RULER_HEIGHT / 2);

      for (let i = 0; i < VISIBLE_SEMITONES; i++) {
        const midi = topMidi - i;
        const y = TIME_RULER_HEIGHT + i * rowH;
        const black = isBlackKey(midi);
        const isC = midi % 12 === 0;
        const isMiddleC = midi === 60;
        const isPressed = Boolean(activeMidis?.has(midi));

        if (isPressed) {
          ctx.fillStyle = recording ? '#fb7185' : '#22d3ee';
          ctx.fillRect(1, y + 0.5, KEY_RULER_WIDTH - 2, rowH - 1);
        } else if (black) {
          ctx.fillStyle = '#151c2f';
          ctx.fillRect(1, y + 0.5, KEY_RULER_WIDTH - 8, rowH - 1);
          ctx.fillStyle = '#0b1020';
          ctx.fillRect(KEY_RULER_WIDTH - 7, y + 0.5, 6, rowH - 1);
        } else {
          ctx.fillStyle = isMiddleC ? '#cffafe' : '#e2e8f0';
          ctx.fillRect(1, y + 0.5, KEY_RULER_WIDTH - 2, rowH - 1);
        }

        ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y + rowH);
        ctx.lineTo(KEY_RULER_WIDTH, y + rowH);
        ctx.stroke();

        // Key Name Label
        const showLabel = !black || rowH >= 17 || isPressed;
        if (showLabel) {
          const label = midiToNoteName(midi, nMode, isC);
          ctx.fillStyle = isPressed
            ? '#04121d'
            : black
              ? '#94a3b8'
              : isMiddleC
                ? '#0e7490'
                : '#0f172a';
          ctx.font = `${isC || isPressed ? '800' : '600'} ${
            rowH >= 19 ? 10.5 : 9
          }px var(--font-space-grotesk), system-ui, sans-serif`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, KEY_RULER_WIDTH - (black ? 11 : 6), y + rowH / 2);
        }
      }

      // Vertical separator between key ruler and grid
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(KEY_RULER_WIDTH, 0);
      ctx.lineTo(KEY_RULER_WIDTH, height);
      ctx.stroke();

      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [currentBeatRef, activeMidisRef, liveRecordingNotesRef]);

  // Helper: map client pointer coordinates to canvas local (x, y), beat, and midiNote
  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const gridH = Math.max(1, sizeRef.current.height - TIME_RULER_HEIGHT);
    const rowH = gridH / VISIBLE_SEMITONES;
    const topMidi = propsRef.current.minMidi + VISIBLE_SEMITONES - 1;
    const rowIdx = Math.floor((y - TIME_RULER_HEIGHT) / rowH);
    const midiNote = Math.max(
      MIN_KEYBOARD_MIDI,
      Math.min(MAX_KEYBOARD_MIDI, topMidi - rowIdx),
    );
    const beat = Math.max(
      0,
      (x - KEY_RULER_WIDTH + scrollLeftRef.current) / propsRef.current.zoomPxPerBeat,
    );
    return { x, y, midiNote, beat, rowH };
  };

  const hitTestNote = (x: number, y: number, rowH: number) => {
    const { notes: curNotes, minMidi: lowMidi, zoomPxPerBeat: pxPerBeat, selectedNoteId: selId } =
      propsRef.current;
    const topMidi = lowMidi + VISIBLE_SEMITONES - 1;
    const scrollX = scrollLeftRef.current;

    // Check selected note's right-edge resize handle FIRST (generous 18px touch target)
    if (selId) {
      const sel = curNotes.find((n) => n.id === selId);
      if (sel && sel.midiNote >= lowMidi && sel.midiNote <= topMidi) {
        const ny = TIME_RULER_HEIGHT + (topMidi - sel.midiNote) * rowH;
        const nx = KEY_RULER_WIDTH + sel.startBeat * pxPerBeat - scrollX;
        const nw = Math.max(10, sel.durationBeats * pxPerBeat);
        const rightEdge = nx + nw;
        if (
          y >= ny - 4 &&
          y <= ny + rowH + 4 &&
          x >= rightEdge - RESIZE_HANDLE_PX * 0.65 &&
          x <= rightEdge + RESIZE_HANDLE_PX * 0.75
        ) {
          return { note: sel, isResizeHandle: true };
        }
      }
    }

    // Check all note bodies (top-most / latest first)
    for (let i = curNotes.length - 1; i >= 0; i--) {
      const n = curNotes[i];
      if (n.midiNote < lowMidi || n.midiNote > topMidi) continue;
      const ny = TIME_RULER_HEIGHT + (topMidi - n.midiNote) * rowH;
      const nx = KEY_RULER_WIDTH + n.startBeat * pxPerBeat - scrollX;
      const nw = Math.max(14, n.durationBeats * pxPerBeat);
      if (y >= ny - 2 && y <= ny + rowH + 2 && x >= nx - 2 && x <= nx + nw + 2) {
        return { note: n, isResizeHandle: false };
      }
    }

    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }

    const { x, y, midiNote, beat, rowH } = getPointerCoords(e);

    // 1. Left Piano Key Ruler -> instant note preview
    if (x < KEY_RULER_WIDTH && y >= TIME_RULER_HEIGHT) {
      gestureRef.current = { kind: 'key-ruler', lastMidi: midiNote };
      onPreviewNote(midiNote);
      return;
    }

    // 2. Top Measure & Beat Ruler -> scrub Playhead
    if (x >= KEY_RULER_WIDTH && y < TIME_RULER_HEIGHT) {
      gestureRef.current = { kind: 'time-ruler' };
      const snapped = propsRef.current.snapEnabled
        ? snapBeat(beat, propsRef.current.gridSubdivision)
        : beat;
      onSeekBeat(Math.max(0, snapped));
      return;
    }

    if (x < KEY_RULER_WIDTH || y < TIME_RULER_HEIGHT) return;

    const hit = hitTestNote(x, y, rowH);

    // 3. DRAW Tool: tap existing note to delete, tap empty cell to create
    if (propsRef.current.tool === 'draw') {
      if (hit) {
        onDeleteNote(hit.note.id);
        return;
      }
      const { gridSubdivision: subdiv, snapEnabled: snap } = propsRef.current;
      const step = 1 / Math.max(1, subdiv);
      const snappedStart = snap ? Math.floor(beat / step) * step : beat;
      const defaultDur = Math.max(0.25, step);
      onAddNote(midiNote, Math.max(0, snappedStart), defaultDur);
      onPreviewNote(midiNote);
      return;
    }

    // 4. MOVE / EDIT Tool: resize selected handle, drag note body, or pan empty grid
    if (hit && hit.isResizeHandle) {
      gestureRef.current = {
        kind: 'resize-note',
        noteId: hit.note.id,
        beforeNotes: propsRef.current.notes.map((n) => ({ ...n })),
        noteStartBeat: hit.note.startBeat,
        moved: false,
      };
      return;
    }

    if (hit) {
      onSelectNote(hit.note.id);
      onPreviewNote(hit.note.midiNote);
      gestureRef.current = {
        kind: 'drag-note',
        noteId: hit.note.id,
        beforeNotes: propsRef.current.notes.map((n) => ({ ...n })),
        startBeat: hit.note.startBeat,
        startMidi: hit.note.midiNote,
        grabOffsetBeats: beat - hit.note.startBeat,
        lastMidi: hit.note.midiNote,
        moved: false,
      };
      return;
    }

    // Empty grid -> smooth touch pan/scroll (zero accidental notes!)
    onSelectNote(null);
    gestureRef.current = {
      kind: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startScrollLeft: scrollLeftRef.current,
      startMinMidi: propsRef.current.minMidi,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gestureRef.current;
    if (g.kind === 'none') return;
    e.preventDefault();

    const { midiNote, beat, rowH } = getPointerCoords(e);

    if (g.kind === 'key-ruler') {
      if (midiNote !== g.lastMidi) {
        g.lastMidi = midiNote;
        onPreviewNote(midiNote);
      }
      return;
    }

    if (g.kind === 'time-ruler') {
      const snapped = propsRef.current.snapEnabled
        ? snapBeat(beat, propsRef.current.gridSubdivision)
        : beat;
      onSeekBeat(Math.max(0, snapped));
      return;
    }

    if (g.kind === 'pan') {
      const dx = e.clientX - g.startClientX;
      const dy = e.clientY - g.startClientY;
      scrollLeftRef.current = clampScrollLeft(g.startScrollLeft - dx);
      const semitoneDelta = Math.round(dy / Math.max(14, rowH));
      const nextMin = Math.max(
        MIN_KEYBOARD_MIDI,
        Math.min(MAX_KEYBOARD_MIDI - VISIBLE_SEMITONES + 1, g.startMinMidi + semitoneDelta),
      );
      if (nextMin !== propsRef.current.minMidi) {
        onShiftMinMidi(nextMin);
      }
      return;
    }

    if (g.kind === 'drag-note') {
      const rawStart = Math.max(0, beat - g.grabOffsetBeats);
      const nextStart = propsRef.current.snapEnabled
        ? snapBeat(rawStart, propsRef.current.gridSubdivision)
        : Math.round(rawStart * 100) / 100;
      const nextMidi = Math.max(MIN_KEYBOARD_MIDI, Math.min(MAX_KEYBOARD_MIDI, midiNote));
      if (nextMidi !== g.lastMidi) {
        g.lastMidi = nextMidi;
        onPreviewNote(nextMidi);
      }
      if (Math.abs(nextStart - g.startBeat) > 0.01 || nextMidi !== g.startMidi) {
        g.moved = true;
      }
      onPreviewUpdateNote(g.noteId, { startBeat: Math.max(0, nextStart), midiNote: nextMidi });
      return;
    }

    if (g.kind === 'resize-note') {
      const rawEnd = Math.max(g.noteStartBeat + 0.125, beat);
      const snappedEnd = propsRef.current.snapEnabled
        ? snapBeat(rawEnd, propsRef.current.gridSubdivision)
        : Math.round(rawEnd * 100) / 100;
      const minDur = propsRef.current.snapEnabled
        ? 1 / Math.max(1, propsRef.current.gridSubdivision)
        : 0.25;
      const nextDur = Math.max(minDur, snappedEnd - g.noteStartBeat);
      g.moved = true;
      onPreviewUpdateNote(g.noteId, { durationBeats: nextDur });
    }
  };

  const handlePointerUp = () => {
    const g = gestureRef.current;
    gestureRef.current = { kind: 'none' };
    if ((g.kind === 'drag-note' || g.kind === 'resize-note') && g.moved) {
      onCommitNoteEdit(g.beforeNotes);
    }
  };

  const selectedNote = selectedNoteId
    ? notes.find((n) => n.id === selectedNoteId) ?? null
    : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#060a15] no-select"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`block w-full h-full touch-none ${
          tool === 'draw' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Floating 44px Touch Action Pill when a note is selected */}
      {selectedNote && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-[#0b1328]/95 border border-cyan-400/55 shadow-[0_10px_36px_rgba(0,0,0,0.75)] backdrop-blur-md">
          <span className="font-mono-num text-xs font-bold text-cyan-200 px-1.5">
            {midiToNoteName(selectedNote.midiNote, notationMode, true)}
          </span>
          <button
            type="button"
            onClick={() => onDuplicateNote(selectedNote.id)}
            className="min-h-[44px] px-3.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>Duplicar</span>
          </button>
          <button
            type="button"
            onClick={() => onDeleteNote(selectedNote.id)}
            className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 font-display text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Apagar</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default PianoRollCanvas;
