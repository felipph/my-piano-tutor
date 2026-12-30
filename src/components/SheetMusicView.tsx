'use client';

import React, { useEffect, useRef, useState } from 'react';
import { HandTrack, PracticePlayMode, ReadingAidMode, SongDocument } from '@/types/music';
import { LoopRange } from './WaterfallHighway';

export interface SheetMusicViewProps {
  song: SongDocument | null;
  currentTimeMsRef: React.RefObject<number>;
  isPlaying: boolean;
  compact?: boolean;
  fullHeight?: boolean;
  loopRange: LoopRange | null;
  readingAidMode?: ReadingAidMode;
  practiceMode?: PracticePlayMode;
  isOverdriveActive?: boolean;
}

interface MeasureNoteAnchor {
  frac: number; // 0..1 relative timestamp inside measure
  xPx: number;  // exact horizontal px inside scroll wrapper (including mountOffsetLeft)
}

interface MeasureTimelineGeometry {
  measureNumber: number;
  bandLeftPx: number;
  bandWidthPx: number;
  anchors: MeasureNoteAnchor[];
}

interface RenderedSheetNote {
  el: Element;
  startTimeMs: number;
  endTimeMs: number;
  hand: HandTrack;
  appliedClass: string;
}

interface OsmdGraphicalNoteLike {
  sourceNote?: {
    isRest?: () => boolean;
    Length?: { RealValue?: number };
  };
  getSVGGElement?: () => Element | null | undefined;
  vfnote?: Array<{ attrs?: { el?: Element | null } }>;
}

interface OsmdVoiceEntryLike {
  notes?: OsmdGraphicalNoteLike[];
}

interface OsmdStaffEntryLike {
  relInMeasureTimestamp?: { RealValue?: number };
  graphicalVoiceEntries?: OsmdVoiceEntryLike[];
  PositionAndShape?: {
    AbsolutePosition?: { x?: number };
  };
}

interface OsmdStaffMeasureLike {
  staffEntries?: OsmdStaffEntryLike[];
  PositionAndShape?: {
    AbsolutePosition?: { x?: number };
    BorderLeft?: number;
    BorderRight?: number;
  };
}

interface OsmdSourceMeasureLike {
  Duration?: { RealValue?: number };
}

function interpolateAnchorX(anchors: MeasureNoteAnchor[], frac: number): number {
  if (anchors.length === 0) return 0;
  if (anchors.length === 1 || frac <= anchors[0].frac) {
    return anchors[0].xPx;
  }
  const last = anchors[anchors.length - 1];
  if (frac >= last.frac) {
    return last.xPx;
  }

  for (let i = 0; i < anchors.length - 1; i++) {
    const a0 = anchors[i];
    const a1 = anchors[i + 1];
    if (frac >= a0.frac && frac <= a1.frac) {
      const span = a1.frac - a0.frac;
      if (span <= 0.00001) return a0.xPx;
      const t = (frac - a0.frac) / span;
      return a0.xPx + (a1.xPx - a0.xPx) * t;
    }
  }
  return last.xPx;
}

function normalizeDarkSvgPalette(svgEl: SVGSVGElement | null) {
  if (!svgEl) return;
  const darkNodes = svgEl.querySelectorAll(
    '[stroke="#000000"], [fill="#000000"], [stroke="black"], [fill="black"], [stroke="#000"], [fill="#000"], [stroke="#999999"]',
  );
  darkNodes.forEach((node) => {
    const fill = node.getAttribute('fill');
    const stroke = node.getAttribute('stroke');
    if (fill === '#000000' || fill === 'black' || fill === '#000') {
      node.setAttribute('fill', '#e2e8f0');
    }
    if (
      stroke === '#000000' ||
      stroke === 'black' ||
      stroke === '#000' ||
      stroke === '#999999'
    ) {
      const sw = Number(node.getAttribute('stroke-width') ?? '1');
      // Soft slate for thin staff lines, brighter slate for clefs/stems/barlines
      node.setAttribute('stroke', sw <= 1.1 ? '#64748b' : '#cbd5e1');
    }
  });
}

export const SheetMusicView: React.FC<SheetMusicViewProps> = ({
  song,
  currentTimeMsRef,
  isPlaying,
  compact = false,
  fullHeight = false,
  loopRange,
  readingAidMode = 'all',
  practiceMode = 'performance',
  isOverdriveActive = false,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const osmdMountRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const highlightBandRef = useRef<HTMLDivElement | null>(null);
  const measureBadgeRef = useRef<HTMLSpanElement | null>(null);
  const measureTimelinesRef = useRef<MeasureTimelineGeometry[]>([]);
  const renderedNotesRef = useRef<RenderedSheetNote[]>([]);
  const isOverdriveRef = useRef(isOverdriveActive);
  isOverdriveRef.current = isOverdriveActive;

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Render MusicXML with OpenSheetMusicDisplay in native dark mode + extract notehead SVG handles
  useEffect(() => {
    const mountEl = osmdMountRef.current;
    if (!mountEl || !song?.rawMusicXml) return;

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    measureTimelinesRef.current = [];
    renderedNotesRef.current = [];
    mountEl.innerHTML = '';

    const loadAndRender = async () => {
      try {
        const osmdModule = await import('opensheetmusicdisplay');
        if (cancelled) return;

        const { OpenSheetMusicDisplay } = osmdModule;
        const osmd = new OpenSheetMusicDisplay(mountEl, {
          autoResize: false,
          backend: 'svg',
          renderSingleHorizontalStaffline: true,
          drawTitle: false,
          drawSubtitle: false,
          drawComposer: false,
          drawLyricist: false,
          drawCredits: false,
          drawPartNames: false,
          drawPartAbbreviations: false,
          drawMeasureNumbers: true,
          drawMeasureNumbersOnlyAtSystemStart: false,
          drawingParameters: 'compacttight',
          defaultColorMusic: '#e2e8f0',
          defaultColorNotehead: '#f1f5f9',
          defaultColorStem: '#cbd5e1',
          defaultColorRest: '#94a3b8',
          defaultColorLabel: '#cbd5e1',
        });

        await osmd.load(song.rawMusicXml);
        if (cancelled) return;

        // Compact phone landscape uses 0.56 zoom so both Treble & Bass staves fit cleanly without clipping
        osmd.Zoom = compact ? 0.56 : fullHeight ? 0.96 : 0.78;
        osmd.render();

        // Normalize any hardcoded black strokes/fills VexFlow leaves on staff lines/barlines
        const svgRoot = mountEl.querySelector('svg');
        normalizeDarkSvgPalette(svgRoot);

        const extracted: MeasureTimelineGeometry[] = [];
        const collectedNotes: RenderedSheetNote[] = [];

        try {
          const mountOffsetLeft = mountEl.offsetLeft || 16;
          const unitToPx = 10 * osmd.Zoom;
          const measureList = osmd.GraphicSheet?.MeasureList as
            | Array<Array<OsmdStaffMeasureLike | undefined>>
            | undefined;
          const sourceMeasures = osmd.Sheet?.SourceMeasures as
            | Array<OsmdSourceMeasureLike | undefined>
            | undefined;
          const fallbackDurReal =
            song.timeSignature.beats / Math.max(1, song.timeSignature.beatType);

          if (measureList && measureList.length > 0) {
            for (let i = 0; i < measureList.length; i++) {
              const staffMeasures = measureList[i] ?? [];
              const primaryStaff = staffMeasures.find((sm) => Boolean(sm?.PositionAndShape));
              const pos = primaryStaff?.PositionAndShape;
              const measureDurReal =
                sourceMeasures?.[i]?.Duration?.RealValue || fallbackDurReal;
              const songMeasure = song.measures[i];
              const measureStartMs = songMeasure?.startTimeMs ?? 0;
              const measureDurMs = songMeasure
                ? Math.max(1, songMeasure.endTimeMs - songMeasure.startTimeMs)
                : (60000 / Math.max(30, song.bpm)) * (song.timeSignature.beats || 4);

              const rawMeasureLeftX = pos
                ? mountOffsetLeft +
                  ((pos.AbsolutePosition?.x ?? 0) + (pos.BorderLeft ?? 0)) * unitToPx
                : mountOffsetLeft;
              const rawMeasureEndX = pos
                ? mountOffsetLeft +
                  ((pos.AbsolutePosition?.x ?? 0) + (pos.BorderRight ?? 0)) * unitToPx
                : rawMeasureLeftX + 60;

              // Collect notehead / staffEntry X positions & live SVG elements across BOTH staves
              const rawAnchors: MeasureNoteAnchor[] = [];
              for (let staffIdx = 0; staffIdx < staffMeasures.length; staffIdx++) {
                const sm = staffMeasures[staffIdx];
                const entries = sm?.staffEntries;
                if (!entries || entries.length === 0) continue;
                const hand: HandTrack = staffIdx === 0 ? 'right' : 'left';

                for (const entry of entries) {
                  const relReal = entry?.relInMeasureTimestamp?.RealValue;
                  const absX = entry?.PositionAndShape?.AbsolutePosition?.x;
                  const frac =
                    typeof relReal === 'number'
                      ? Math.min(
                          0.999,
                          Math.max(0, relReal / Math.max(0.0001, measureDurReal)),
                        )
                      : 0;

                  if (typeof relReal === 'number' && typeof absX === 'number') {
                    const xPx = mountOffsetLeft + absX * unitToPx;
                    rawAnchors.push({ frac, xPx });
                  }

                  // Bind individual SVG notehead elements for real-time keyboard-moment coloring
                  const voiceEntries = entry?.graphicalVoiceEntries;
                  if (voiceEntries && voiceEntries.length > 0 && typeof relReal === 'number') {
                    const noteStartMs = measureStartMs + frac * measureDurMs;
                    for (const gve of voiceEntries) {
                      const gNotes = gve?.notes;
                      if (!gNotes) continue;
                      for (const gNote of gNotes) {
                        if (gNote?.sourceNote?.isRest?.()) continue;
                        const svgEl =
                          (typeof gNote?.getSVGGElement === 'function'
                            ? gNote.getSVGGElement()
                            : null) ??
                          gNote?.vfnote?.[0]?.attrs?.el ??
                          null;
                        if (!svgEl) continue;

                        const noteLenReal = gNote?.sourceNote?.Length?.RealValue ?? 0.25;
                        const noteDurMs = Math.max(
                          120,
                          (noteLenReal / Math.max(0.0001, measureDurReal)) * measureDurMs,
                        );
                        collectedNotes.push({
                          el: svgEl,
                          startTimeMs: noteStartMs,
                          endTimeMs: noteStartMs + noteDurMs,
                          hand,
                          appliedClass: '',
                        });
                      }
                    }
                  }
                }
              }

              // Sort & deduplicate anchors with matching beat timestamps (within 0.003)
              rawAnchors.sort((a, b) => a.frac - b.frac);
              const merged: MeasureNoteAnchor[] = [];
              for (const anc of rawAnchors) {
                const prev = merged[merged.length - 1];
                if (prev && Math.abs(anc.frac - prev.frac) < 0.003) {
                  prev.xPx = (prev.xPx + anc.xPx) / 2;
                } else {
                  merged.push({ ...anc });
                }
              }

              for (let k = 1; k < merged.length; k++) {
                if (merged[k].xPx < merged[k - 1].xPx) {
                  merged[k].xPx = merged[k - 1].xPx;
                }
              }

              const endAnchorX =
                merged.length > 0
                  ? Math.max(rawMeasureEndX, merged[merged.length - 1].xPx + 8)
                  : Math.max(rawMeasureEndX, rawMeasureLeftX + 24);

              if (merged.length > 0) {
                const firstNoteX = merged[0].xPx;
                merged.push({ frac: 1.0, xPx: endAnchorX });

                const bandLeftPx = Math.max(0, firstNoteX - 10);
                const bandWidthPx = Math.max(24, endAnchorX - bandLeftPx);
                extracted.push({
                  measureNumber: i + 1,
                  bandLeftPx,
                  bandWidthPx,
                  anchors: merged,
                });
              } else {
                const safeLeft = Math.max(0, rawMeasureLeftX);
                const safeWidth = Math.max(24, endAnchorX - safeLeft);
                extracted.push({
                  measureNumber: i + 1,
                  bandLeftPx: safeLeft,
                  bandWidthPx: safeWidth,
                  anchors: [
                    { frac: 0, xPx: safeLeft + 8 },
                    { frac: 1, xPx: safeLeft + safeWidth },
                  ],
                });
              }
            }
          }

          if (extracted.length === 0 && song.measures.length > 0) {
            const svgWidth = svgRoot ? svgRoot.getBoundingClientRect().width : mountEl.scrollWidth;
            const leadPad = mountOffsetLeft + Math.min(84, svgWidth * 0.08);
            const usable = Math.max(100, svgWidth - leadPad);
            const step = usable / song.measures.length;
            song.measures.forEach((m, idx) => {
              const leftPx = leadPad + idx * step;
              extracted.push({
                measureNumber: m.number,
                bandLeftPx: leftPx,
                bandWidthPx: step,
                anchors: [
                  { frac: 0, xPx: leftPx + 8 },
                  { frac: 1, xPx: leftPx + step },
                ],
              });
            });
          }
        } catch {
          // Safe fallback handled during scroll loop
        }

        measureTimelinesRef.current = extracted;
        renderedNotesRef.current = collectedNotes;
        setIsLoading(false);
      } catch (err) {
        if (!cancelled) {
          console.error('OSMD render error:', err);
          setErrorMsg('Não foi possível desenhar a partitura deste XML, mas o Waterfall está pronto!');
          setIsLoading(false);
        }
      }
    };

    void loadAndRender();

    return () => {
      cancelled = true;
    };
  }, [song?.id, song?.rawMusicXml, compact, fullHeight, song?.measures, song?.timeSignature, song?.bpm]);

  // Smooth horizontal scroll, notehead playhead cursor & REAL-TIME SVG note coloring
  useEffect(() => {
    if (!song) return;

    let rafId = 0;
    let lastMeasureShown = -1;

    const tick = () => {
      const scrollEl = scrollContainerRef.current;
      const playheadEl = playheadRef.current;
      const bandEl = highlightBandRef.current;
      const rawTimeMs = currentTimeMsRef.current ?? 0;
      const nowMs = Math.max(0, rawTimeMs);
      const isOverdrive = isOverdriveRef.current;

      if (scrollEl && song.measures.length > 0) {
        let activeIdx = 0;
        for (let i = 0; i < song.measures.length; i++) {
          if (nowMs >= song.measures[i].startTimeMs) {
            activeIdx = i;
          } else {
            break;
          }
        }

        const activeMeasure = song.measures[activeIdx];
        const mDur = Math.max(1, activeMeasure.endTimeMs - activeMeasure.startTimeMs);
        const frac = Math.min(1, Math.max(0, (nowMs - activeMeasure.startTimeMs) / mDur));

        if (measureBadgeRef.current && lastMeasureShown !== activeMeasure.number) {
          lastMeasureShown = activeMeasure.number;
          measureBadgeRef.current.textContent = `Compasso ${activeMeasure.number}/${song.measures.length}`;
        }

        const timelines = measureTimelinesRef.current;
        let cursorX = 0;
        let bandLeft = 0;
        let bandW = 60;

        const geom = timelines[activeIdx];
        if (geom) {
          bandLeft = geom.bandLeftPx;
          bandW = geom.bandWidthPx;
          cursorX = interpolateAnchorX(geom.anchors, frac);
        } else {
          const totalW = Math.max(scrollEl.scrollWidth, 1);
          const ratio = song.durationMs > 0 ? Math.min(1, nowMs / song.durationMs) : 0;
          cursorX = ratio * totalW;
          bandW = totalW / Math.max(1, song.measures.length);
          bandLeft = activeIdx * bandW;
        }

        if (playheadEl) {
          playheadEl.style.transform = `translate3d(${cursorX.toFixed(1)}px, 0, 0)`;
        }
        if (bandEl) {
          bandEl.style.transform = `translate3d(${bandLeft.toFixed(1)}px, 0, 0)`;
          bandEl.style.width = `${bandW.toFixed(1)}px`;
        }

        if (isPlaying || nowMs === 0) {
          const viewportW = scrollEl.clientWidth;
          const targetScrollLeft = Math.max(0, cursorX - viewportW * 0.28);
          const diff = targetScrollLeft - scrollEl.scrollLeft;
          if (Math.abs(diff) > 0.75) {
            scrollEl.scrollLeft += diff * 0.2;
          }
        }
      }

      // Real-time SVG notehead coloring synced to exact keyboard press moment!
      const notes = renderedNotesRef.current;
      if (notes.length > 0) {
        const evalTimeMs = rawTimeMs;
        for (let i = 0; i < notes.length; i++) {
          const item = notes[i];
          const isInitialFirstNote = !isPlaying && evalTimeMs === 0 && item.startTimeMs <= 10;
          const isActive =
            isInitialFirstNote ||
            ((isPlaying || evalTimeMs > 0) &&
              evalTimeMs >= item.startTimeMs - 45 &&
              evalTimeMs <= item.endTimeMs + 30);
          const isUpcoming =
            !isActive &&
            isPlaying &&
            evalTimeMs >= item.startTimeMs - 300 &&
            evalTimeMs < item.startTimeMs - 45;

          let nextClass = '';
          if (isActive) {
            nextClass = isOverdrive
              ? 'sheet-note-active-overdrive'
              : item.hand === 'right'
                ? 'sheet-note-active-right'
                : 'sheet-note-active-left';
          } else if (isUpcoming) {
            nextClass =
              item.hand === 'right'
                ? 'sheet-note-upcoming-right'
                : 'sheet-note-upcoming-left';
          }

          if (nextClass !== item.appliedClass) {
            if (item.appliedClass) {
              item.el.classList.remove(item.appliedClass);
            }
            if (nextClass) {
              item.el.classList.add(nextClass);
            }
            item.appliedClass = nextClass;
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [song, currentTimeMsRef, isPlaying]);

  const readingAidLabel =
    readingAidMode === 'ledger-only'
      ? 'Dicas: Suplementares'
      : readingAidMode === 'off'
        ? 'Leitura Pura'
        : null;

  return (
    <div
      className={`relative w-full h-full flex flex-col bg-[#080d1b] border-b transition-colors duration-300 overflow-hidden ${
        isOverdriveActive ? 'border-amber-400/50' : 'border-slate-800/90'
      }`}
    >
      {/* Subtle Top Overlay Info Bar */}
      <div className="pointer-events-none absolute top-1 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            ref={measureBadgeRef}
            className="font-mono-num text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#060913]/85 border border-cyan-500/30 text-cyan-200 shadow"
          >
            Compasso 1/{song?.measures.length ?? '—'}
          </span>
          {loopRange && (
            <span className="font-display text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-cyan-100">
              Loop M{loopRange.startMeasure}–M{loopRange.endMeasure}
            </span>
          )}
          {practiceMode === 'explorer' && (
            <span className="font-display text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-100">
              🧭 Explorador
            </span>
          )}
          {readingAidLabel && (
            <span className="hidden md:inline-flex font-display text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/40 text-violet-200">
              {readingAidLabel}
            </span>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-2.5 px-2.5 py-0.5 rounded-full bg-[#060913]/80 border border-slate-700/60 text-[10px] text-slate-300">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.85)]" />
            Mão Dir.
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_6px_rgba(192,132,252,0.85)]" />
            Mão Esq.
          </span>
        </div>
      </div>

      {/* Horizontal Scrolling Dark-Studio Sheet Surface */}
      <div
        ref={scrollContainerRef}
        className="osmd-dark-surface relative flex-1 w-full overflow-x-auto overflow-y-hidden flex items-center"
      >
        <div
          className={`relative min-w-full flex items-center px-4 ${
            compact ? 'py-0.5' : 'py-1.5'
          }`}
        >
          {/* Active Measure Spotlight Band */}
          <div
            ref={highlightBandRef}
            className={`pointer-events-none absolute top-1 bottom-1 left-0 rounded-lg border transition-colors duration-300 ${
              isOverdriveActive
                ? 'bg-amber-400/12 border-amber-300/40'
                : 'bg-cyan-400/10 border-cyan-400/30'
            }`}
            style={{ width: 64, willChange: 'transform, width' }}
          />

          {/* Glowing Vertical Playhead aligned dead-center to noteheads */}
          <div
            ref={playheadRef}
            className={`pointer-events-none absolute top-1 bottom-1 left-0 w-[2.5px] z-10 rounded-full ${
              isOverdriveActive
                ? 'bg-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.95)]'
                : 'bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.9)]'
            }`}
            style={{ willChange: 'transform' }}
          />

          {/* OSMD SVG Target */}
          <div ref={osmdMountRef} className="relative z-0 min-h-[64px]" />
        </div>
      </div>

      {/* Loading Shimmer */}
      {isLoading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080d1b]/85 backdrop-blur-xs">
          <div className="flex items-center gap-2.5 text-xs text-cyan-200 font-display">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-cyan-300 border-t-transparent animate-spin" />
            Renderizando partitura...
          </div>
        </div>
      )}

      {/* Non-blocking Error Fallback */}
      {errorMsg && !isLoading && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#080d1b]/90 px-4 text-center">
          <p className="text-xs text-slate-300 max-w-md">{errorMsg}</p>
        </div>
      )}
    </div>
  );
};

export default SheetMusicView;
