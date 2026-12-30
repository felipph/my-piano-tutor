import { describe, expect, it } from 'vitest';
import type { CompositionDocument, CompositionNote } from '@/types/music';
import {
  beatToMs,
  beatsPerMeasureOf,
  clearNotesInRange,
  compositionToMusicXml,
  computeRequiredMeasures,
  createEmptyComposition,
  exportCompositionXmlFilename,
  msToBeat,
  parseMusicXmlToSong,
  quantizeNotes,
  snapBeat,
} from '@/engine';

function note(
  partial: Partial<CompositionNote> & Pick<CompositionNote, 'id' | 'midiNote' | 'startBeat'>,
): CompositionNote {
  return {
    durationBeats: partial.durationBeats ?? 1,
    velocity: partial.velocity ?? 0.8,
    ...partial,
  };
}

function withNotes(
  doc: CompositionDocument,
  notes: CompositionNote[],
  extras?: Partial<CompositionDocument>,
): CompositionDocument {
  return {
    ...doc,
    ...extras,
    tracks: doc.tracks.map((track, index) =>
      index === 0 ? { ...track, notes } : track,
    ),
  };
}

describe('composition helpers', () => {
  it('creates an empty composition and converts beats, time, and snap grid', () => {
    const empty = createEmptyComposition('profile-1');
    expect(empty.id.startsWith('comp-')).toBe(true);
    expect(empty.profileId).toBe('profile-1');
    expect(empty.title).toBe('Minha Música #1');
    expect(empty.bpm).toBe(100);
    expect(empty.timeSignature).toEqual({ beats: 4, beatType: 4 });
    expect(empty.measureCount).toBe(8);
    expect(empty.gridSubdivision).toBe(2);
    expect(empty.tracks).toEqual([
      {
        id: 'track-piano-1',
        name: 'Teclado Principal',
        instrument: 'piano',
        color: '#22d3ee',
        volume: 0.9,
        muted: false,
        solo: false,
        notes: [],
      },
    ]);

    expect(createEmptyComposition('profile-1', 'Tema Zelda').title).toBe('Tema Zelda');
    expect(beatsPerMeasureOf({ beats: 4, beatType: 4 })).toBe(4);
    expect(beatsPerMeasureOf({ beats: 3, beatType: 4 })).toBe(3);
    expect(beatsPerMeasureOf({ beats: 6, beatType: 8 })).toBe(3);
    expect(beatToMs(2, 100)).toBe(1200);
    expect(msToBeat(1200, 100)).toBe(2);
    expect(beatToMs(1, 10)).toBe(2000);
    expect(snapBeat(1.3, 2)).toBe(1.5);
    expect(snapBeat(1.26, 4)).toBe(1.25);
    expect(snapBeat(-0.4, 1)).toBe(0);
    expect(snapBeat(1.23456, 0)).toBe(1.235);
    expect(exportCompositionXmlFilename('Minha Música #1')).toBe('minha-musica-1.musicxml');
    expect(exportCompositionXmlFilename('***')).toBe('minha-composicao.musicxml');
  });

  it('quantizes and clears notes without mutating the source arrays', () => {
    const source = [
      note({ id: 'a', midiNote: 60, startBeat: 0.06, durationBeats: 0.4 }),
      note({ id: 'b', midiNote: 64, startBeat: 1.48, durationBeats: 0.9 }),
      note({ id: 'c', midiNote: 67, startBeat: 2.01, durationBeats: 1 }),
    ];
    const snapshot = structuredClone(source);

    const quantized = quantizeNotes(source, 2);
    expect(source).toEqual(snapshot);
    expect(quantized).not.toBe(source);
    expect(quantized[0]).not.toBe(source[0]);
    expect(quantized[0]?.startBeat).toBe(0);
    expect(quantized[0]?.durationBeats).toBe(0.5);
    expect(quantized[1]?.startBeat).toBe(1.5);
    expect(quantized[1]?.durationBeats).toBe(1);

    const cleared = clearNotesInRange(source, 1.5, 2.02);
    expect(source).toEqual(snapshot);
    expect(cleared.map((item) => item.id)).toEqual(['a']);
    expect(computeRequiredMeasures(source, { beats: 4, beatType: 4 })).toBe(8);
    expect(
      computeRequiredMeasures(
        [note({ id: 'late', midiNote: 72, startBeat: 31.5, durationBeats: 1 })],
        { beats: 4, beatType: 4 },
        8,
      ),
    ).toBe(9);
  });
});

describe('compositionToMusicXml', () => {
  it('round-trips unquantized 4/4 piano writing through parseMusicXmlToSong', () => {
    const doc = withNotes(createEmptyComposition('profile-1', 'Estúdio & Palco'), [
      note({ id: 'c4', midiNote: 60, startBeat: 0.06, durationBeats: 0.9 }),
      note({ id: 'e4', midiNote: 64, startBeat: 0.06, durationBeats: 0.9 }),
      note({ id: 'g4', midiNote: 67, startBeat: 0.06, durationBeats: 0.9 }),
      note({ id: 'c3', midiNote: 48, startBeat: 0.06, durationBeats: 1.9 }),
      note({ id: 'hold', midiNote: 72, startBeat: 3.52, durationBeats: 1.9 }),
      note({ id: 'later', midiNote: 74, startBeat: 1.48, durationBeats: 0.48 }),
    ]);
    const original = structuredClone(doc);

    const xml = compositionToMusicXml(doc);
    expect(doc).toEqual(original);
    expect(xml).toContain('<score-partwise version="4.0">');
    expect(xml).toContain('<work-title>Estúdio &amp; Palco</work-title>');
    expect(xml).toContain('<divisions>4</divisions>');
    expect(xml).toContain('<staves>2</staves>');
    expect(xml).toContain('<sound tempo="100"/>');
    expect(xml).toContain('<tie type="start"/>');
    expect(xml).toContain('<chord/>');

    const parsedXml = new DOMParser().parseFromString(xml, 'text/xml');
    expect(parsedXml.querySelector('parsererror')).toBeNull();
    expect(parsedXml.querySelectorAll('measure')).toHaveLength(8);

    const level2 = parseMusicXmlToSong(xml, { id: doc.id, level: 2 });
    const level4 = parseMusicXmlToSong(xml, { id: doc.id, level: 4 });

    expect(level2.title).toBe('Estúdio & Palco');
    expect(level2.bpm).toBe(100);
    expect(level2.timeSignature).toEqual({ beats: 4, beatType: 4 });
    expect(level2.measures).toHaveLength(8);
    expect(level2.playableNotes.length).toBeGreaterThan(0);
    expect(level2.backingNotes.length).toBeGreaterThan(0);
    expect(level4.playableNotes.length).toBeGreaterThan(level2.playableNotes.length);
    expect(level4.backingNotes).toHaveLength(0);

    const playableMidis = level2.playableNotes.map((item) => item.midiNote).sort((a, b) => a - b);
    expect(playableMidis).toEqual(expect.arrayContaining([60, 64, 67, 72, 74]));
    expect(level2.backingNotes.map((item) => item.midiNote)).toContain(48);

    const held = level4.playableNotes.find((item) => item.midiNote === 72);
    expect(held).toBeDefined();
    expect(held!.durationMs).toBeCloseTo(beatToMs(2, 100), 5);
    expect(held!.startTimeMs).toBeCloseTo(beatToMs(3.5, 100), 5);

    const later = level4.playableNotes.find((item) => item.midiNote === 74);
    expect(later?.startTimeMs).toBeCloseTo(beatToMs(1.5, 100), 5);
  });

  it('round-trips a 3/4 composition with exact measure count', () => {
    const doc = withNotes(
      createEmptyComposition('profile-1', 'Valsa'),
      [
        note({ id: 'rh', midiNote: 71, startBeat: 0.04, durationBeats: 1.02 }),
        note({ id: 'lh', midiNote: 43, startBeat: 0.04, durationBeats: 2.9 }),
        note({ id: 'cross', midiNote: 76, startBeat: 2.48, durationBeats: 1.1 }),
      ],
      { timeSignature: { beats: 3, beatType: 4 }, bpm: 90, measureCount: 8 },
    );

    const xml = compositionToMusicXml(doc);
    const song = parseMusicXmlToSong(xml, { id: doc.id, level: 2 });

    expect(song.timeSignature).toEqual({ beats: 3, beatType: 4 });
    expect(song.bpm).toBe(90);
    expect(song.measures).toHaveLength(8);
    expect(song.playableNotes.map((item) => item.midiNote)).toEqual(expect.arrayContaining([71, 76]));
    expect(song.backingNotes.map((item) => item.midiNote)).toContain(43);

    const expectedBarMs = 3 * (60000 / 90);
    for (const measure of song.measures) {
      expect(measure.endTimeMs - measure.startTimeMs).toBeCloseTo(expectedBarMs, 9);
    }

    const crossed = parseMusicXmlToSong(xml, { id: doc.id, level: 4 }).playableNotes.find(
      (item) => item.midiNote === 76,
    );
    expect(crossed?.startTimeMs).toBeCloseTo(beatToMs(2.5, 90), 5);
    expect(crossed?.durationMs).toBeCloseTo(beatToMs(1, 90), 5);
  });
});
