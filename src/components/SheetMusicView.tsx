'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PracticePlayMode, ReadingAidMode, SongDocument } from '@/types/music';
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

interface MeasureXRange {
  measureNumber: number;
  leftPx: number;
  widthPx: number;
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
  const measureBoundsRef = useRef<MeasureXRange[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Render MusicXML with OpenSheetMusicDisplay whenever the song XML or zoom mode changes
  useEffect(() => {
    const mountEl = osmdMountRef.current;
    if (!mountEl || !song?.rawMusicXml) return;

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    measureBoundsRef.current = [];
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
        });

        await osmd.load(song.rawMusicXml);
        if (cancelled) return;

        osmd.Zoom = compact ? 0.68 : fullHeight ? 0.96 : 0.8;
        osmd.render();

        const extracted: MeasureXRange[] = [];
        try {
          const svgEl = mountEl.querySelector('svg');
          const svgWidth = svgEl ? svgEl.getBoundingClientRect().width : mountEl.scrollWidth;
          const unitToPx = 10 * osmd.Zoom;
          const measureList = osmd.GraphicSheet?.MeasureList;

          if (measureList && measureList.length > 0) {
            for (let i = 0; i < measureList.length; i++) {
              const staffMeasure = measureList[i]?.[0];
              const pos = staffMeasure?.PositionAndShape;
              if (pos && pos.AbsolutePosition && pos.Size) {
                const leftPx = Math.max(0, (pos.AbsolutePosition.x + pos.BorderLeft) * unitToPx);
                const widthPx = Math.max(24, (pos.BorderRight - pos.BorderLeft) * unitToPx);
                extracted.push({
                  measureNumber: i + 1,
                  leftPx,
                  widthPx,
                });
              }
            }
          }

          if (extracted.length === 0 && song.measures.length > 0 && svgWidth > 0) {
            const leadPad = Math.min(72, svgWidth * 0.05);
            const usable = Math.max(100, svgWidth - leadPad);
            const step = usable / song.measures.length;
            song.measures.forEach((m, idx) => {
              extracted.push({
                measureNumber: m.number,
                leftPx: leadPad + idx * step,
                widthPx: step,
              });
            });
          }
        } catch {
          // Safe fallback handled during scroll loop
        }

        measureBoundsRef.current = extracted;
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
  }, [song?.id, song?.rawMusicXml, compact, fullHeight, song?.measures]);

  // Smooth horizontal scroll & playhead cursor synced to currentTimeMsRef
  useEffect(() => {
    if (!song) return;

    let rafId = 0;
    let lastMeasureShown = -1;

    const tick = () => {
      const scrollEl = scrollContainerRef.current;
      const playheadEl = playheadRef.current;
      const bandEl = highlightBandRef.current;
      const nowMs = Math.max(0, currentTimeMsRef.current ?? 0);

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

        const bounds = measureBoundsRef.current;
        let cursorX = 0;
        let bandLeft = 0;
        let bandW = 60;

        if (bounds[activeIdx]) {
          bandLeft = bounds[activeIdx].leftPx;
          bandW = bounds[activeIdx].widthPx;
          cursorX = bandLeft + bandW * frac;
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
            scrollEl.scrollLeft += diff * 0.18;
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
      <div className="pointer-events-none absolute top-1.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2">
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
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Mão Dir.
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-violet-400" />
            Mão Esq.
          </span>
        </div>
      </div>

      {/* Horizontal Scrolling Dark-Studio Sheet Surface */}
      <div
        ref={scrollContainerRef}
        className="osmd-dark-surface relative flex-1 w-full overflow-x-auto overflow-y-hidden flex items-center"
      >
        <div className="relative min-w-full flex items-center py-2 px-4">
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

          {/* Glowing Vertical Playhead */}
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
          <div ref={osmdMountRef} className="relative z-0 min-h-[76px]" />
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
