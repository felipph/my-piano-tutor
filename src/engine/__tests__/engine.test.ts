import { describe, expect, it } from 'vitest';
import type { NoteEvent, ScoreNote, SongDocument } from '@/types/music';
import {
  detectPitchMpm,
  foldMidiToKeyboardRange,
  midiToNoteName,
  parseMusicXmlToSong,
  ScoringEngine,
} from '@/engine';

const TEST_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Engine Test Song</work-title></work>
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
      </attributes>
      <direction><sound tempo="120"/></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff></note>
      <note><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><staff>1</staff></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note>
      <note><pitch><step>G</step><octave>1</octave></pitch><duration>4</duration><staff>2</staff></note>
    </measure>
    <measure number="2">
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>
      <note><chord/><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>
      <note><pitch><step>D</step><octave>7</octave></pitch><duration>4</duration><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>8</duration><staff>2</staff></note>
    </measure>
    <measure number="3">
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><tie type="start"/><staff>1</staff></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><staff>1</staff></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>F</step><octave>2</octave></pitch><duration>4</duration><staff>2</staff></note>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note>
    </measure>
    <measure number="4">
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><staff>1</staff></note>
      <backup><duration>8</duration></backup>
      <note><pitch><step>C</step><octave>3</octave></pitch><duration>8</duration><staff>2</staff></note>
    </measure>
  </part>
</score-partwise>`;

function makeTone(frequencyHz: number, sampleRate: number, length: number): Float32Array {
  const buffer = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    buffer[i] =
      0.62 * Math.sin(2 * Math.PI * frequencyHz * t) +
      0.26 * Math.sin(2 * Math.PI * frequencyHz * 2 * t) +
      0.12 * Math.sin(2 * Math.PI * frequencyHz * 3 * t);
  }
  return buffer;
}

function makeNote(partial: Partial<ScoreNote> & Pick<ScoreNote, 'id' | 'midiNote' | 'startTimeMs'>): ScoreNote {
  return {
    originalMidiNote: partial.originalMidiNote ?? partial.midiNote,
    octaveFolded: partial.octaveFolded ?? false,
    pitchClass: partial.pitchClass ?? ((partial.midiNote % 12) + 12) % 12,
    hand: partial.hand ?? 'right',
    measureNumber: partial.measureNumber ?? 1,
    durationMs: partial.durationMs ?? 400,
    velocity: partial.velocity ?? 0.8,
    isStarPhrase: partial.isStarPhrase ?? false,
    ...partial,
  };
}

function makeSong(notes: ScoreNote[]): SongDocument {
  const measures = [...new Set(notes.map((note) => note.measureNumber))]
    .sort((a, b) => a - b)
    .map((number) => ({
      number,
      startTimeMs: (number - 1) * 2000,
      endTimeMs: number * 2000,
    }));

  return {
    id: 'score-test',
    title: 'Score Test',
    subtitle: '',
    bpm: 120,
    timeSignature: { beats: 4, beatType: 4 },
    durationMs: Math.max(...notes.map((note) => note.startTimeMs + note.durationMs), 0),
    measures,
    playableNotes: notes,
    backingNotes: [],
    rawMusicXml: '',
  };
}

function noteOn(midiNote: number, source: NoteEvent['source'] = 'virtual'): NoteEvent {
  return {
    midiNote,
    pitchClass: ((midiNote % 12) + 12) % 12,
    velocity: 0.9,
    timestampMs: 0,
    confidence: 1,
    source,
  };
}

describe('note-utils', () => {
  it('formats midi names in cde and doremi', () => {
    expect(midiToNoteName(60, 'cde', true)).toBe('C4');
    expect(midiToNoteName(60, 'cde', false)).toBe('C');
    expect(midiToNoteName(60, 'doremi', true)).toBe('Dó4');
    expect(midiToNoteName(60, 'doremi', false)).toBe('Dó');
    expect(midiToNoteName(61, 'cde', true)).toBe('C#4');
    expect(midiToNoteName(70, 'doremi', false)).toBe('Lá#');
  });

  it('folds out-of-range notes onto the 61-key Revas KB-330', () => {
    expect(foldMidiToKeyboardRange(31, '61-key')).toEqual({ midiNote: 43, folded: true });
    expect(foldMidiToKeyboardRange(98, '61-key')).toEqual({ midiNote: 86, folded: true });
    expect(foldMidiToKeyboardRange(60, '61-key')).toEqual({ midiNote: 60, folded: false });
    expect(midiToNoteName(31, 'cde', true)).toBe('G1');
    expect(midiToNoteName(43, 'cde', true)).toBe('G2');
    expect(midiToNoteName(98, 'cde', true)).toBe('D7');
    expect(midiToNoteName(86, 'cde', true)).toBe('D6');
  });
});

describe('detectPitchMpm', () => {
  it('detects A4 and F4 from synthetic sine+harmonics buffers', () => {
    const sampleRate = 44100;
    const a4 = detectPitchMpm(makeTone(440, sampleRate, 4096), sampleRate);
    const f4 = detectPitchMpm(makeTone(349.23, sampleRate, 4096), sampleRate);

    expect(a4).not.toBeNull();
    expect(f4).not.toBeNull();
    expect(a4!.frequencyHz).toBeGreaterThan(430);
    expect(a4!.frequencyHz).toBeLessThan(450);
    expect(a4!.clarity).toBeGreaterThan(0.8);
    expect(f4!.frequencyHz).toBeGreaterThan(340);
    expect(f4!.frequencyHz).toBeLessThan(360);
    expect(f4!.clarity).toBeGreaterThan(0.8);
  });
});

describe('parseMusicXmlToSong', () => {
  it('parses metadata, folding, ties, star phrases, and levels 1-4', () => {
    const level1 = parseMusicXmlToSong(TEST_MUSICXML, { id: 'engine-test', level: 1 });
    const level2 = parseMusicXmlToSong(TEST_MUSICXML, { id: 'engine-test', level: 2 });
    const level3 = parseMusicXmlToSong(TEST_MUSICXML, { id: 'engine-test', level: 3 });
    const level4 = parseMusicXmlToSong(TEST_MUSICXML, { id: 'engine-test', level: 4 });

    expect(level4.title).toBe('Engine Test Song');
    expect(level4.bpm).toBe(120);
    expect(level4.timeSignature).toEqual({ beats: 4, beatType: 4 });
    expect(level4.measures).toHaveLength(4);
    expect(level4.rawMusicXml).toBe(TEST_MUSICXML);

    const foldedLow = level4.playableNotes.find((note) => note.originalMidiNote === 31);
    const foldedHigh = level4.playableNotes.find((note) => note.originalMidiNote === 98);
    expect(foldedLow).toMatchObject({ midiNote: 43, octaveFolded: true, hand: 'left' });
    expect(foldedHigh).toMatchObject({ midiNote: 86, octaveFolded: true, hand: 'right' });

    const tied = level4.playableNotes.find(
      (note) => note.midiNote === 69 && note.measureNumber === 3,
    );
    expect(tied?.durationMs).toBe(1000);

    expect(level4.playableNotes).toHaveLength(17);
    expect(level4.backingNotes).toHaveLength(0);

    expect(level1.playableNotes.every((note) => note.hand === 'right')).toBe(true);
    expect(level1.playableNotes).toHaveLength(9);
    const chordOnset = level1.playableNotes.filter(
      (note) => note.measureNumber === 2 && note.startTimeMs === 2000,
    );
    expect(chordOnset).toHaveLength(1);
    expect(chordOnset[0]?.midiNote).toBe(67);

    expect(level2.playableNotes.every((note) => note.hand === 'right')).toBe(true);
    expect(level2.backingNotes.every((note) => note.hand === 'left')).toBe(true);
    expect(level2.playableNotes).toHaveLength(11);
    expect(level2.backingNotes).toHaveLength(6);

    expect(level3.playableNotes.filter((note) => note.hand === 'right')).toHaveLength(11);
    expect(level3.playableNotes.filter((note) => note.hand === 'left')).toHaveLength(4);
    expect(level3.backingNotes).toHaveLength(2);

    const starNotes = level4.playableNotes.filter((note) => note.measureNumber === 3);
    expect(starNotes.length).toBeGreaterThan(0);
    expect(starNotes.every((note) => note.isStarPhrase)).toBe(true);
    expect(level4.playableNotes.filter((note) => note.measureNumber === 1).every((note) => !note.isStarPhrase)).toBe(
      true,
    );
  });
});

describe('ScoringEngine', () => {
  it('raises Guitar Hero multipliers, activates Overdrive 8x, and awards S+', () => {
    const notes: ScoreNote[] = [];
    for (let i = 0; i < 30; i += 1) {
      notes.push(
        makeNote({
          id: `n${i}`,
          midiNote: 60 + (i % 5),
          startTimeMs: i * 400,
          measureNumber: i < 10 ? 1 : i < 20 ? 2 : 3,
          isStarPhrase: i >= 20,
        }),
      );
    }

    const engine = new ScoringEngine(makeSong(notes), { latencyOffsetMs: 0 });

    for (let i = 0; i < 9; i += 1) {
      const hit = engine.handleNoteOn(noteOn(notes[i]!.midiNote), notes[i]!.startTimeMs);
      expect(hit?.judgment).toBe('PERFECT');
      expect(hit?.multiplierAfter).toBe(1);
    }
    expect(engine.getState().baseMultiplier).toBe(1);

    const tenth = engine.handleNoteOn(noteOn(notes[9]!.midiNote), notes[9]!.startTimeMs);
    expect(tenth?.streakAfter).toBe(10);
    expect(engine.getState().baseMultiplier).toBe(2);
    expect(engine.getState().milestoneBanner).toBe('10 NOTE STREAK!');

    for (let i = 10; i < 19; i += 1) {
      engine.handleNoteOn(noteOn(notes[i]!.midiNote), notes[i]!.startTimeMs);
    }
    expect(engine.getState().baseMultiplier).toBe(2);

    engine.handleNoteOn(noteOn(notes[19]!.midiNote), notes[19]!.startTimeMs);
    expect(engine.getState().streak).toBe(20);
    expect(engine.getState().baseMultiplier).toBe(3);

    for (let i = 20; i < 29; i += 1) {
      engine.handleNoteOn(noteOn(notes[i]!.midiNote), notes[i]!.startTimeMs);
    }
    expect(engine.getState().baseMultiplier).toBe(3);

    const thirtieth = engine.handleNoteOn(noteOn(notes[29]!.midiNote), notes[29]!.startTimeMs);
    expect(engine.getState().streak).toBe(30);
    expect(engine.getState().baseMultiplier).toBe(4);
    expect(engine.getState().isOverdriveActive).toBe(true);
    expect(engine.getState().effectiveMultiplier).toBe(8);
    expect(thirtieth?.multiplierAfter).toBe(8);
    expect(engine.getState().milestoneBanner).toBe('OVERDRIVE ATIVADO!');

    engine.advanceTime(notes[29]!.startTimeMs + 300);
    const state = engine.getState();
    expect(state.counts.MISS).toBe(0);
    expect(state.counts.PERFECT).toBe(30);
    expect(state.accuracyPercent).toBe(100);
    expect(state.rank).toBe('S+');
    expect(state.milestoneBanner).toBe('FULL COMBO!');
    expect(state.measureStats[1]?.hitNotes).toBe(10);
    expect(state.measureStats[1]?.perfectNotes).toBe(10);
    expect(state.measureStats[3]?.accuracyRatio).toBe(1);
  });

  it('marks late notes as non-blocking MISS and keeps the song running', () => {
    const notes = [
      makeNote({ id: 'a', midiNote: 60, startTimeMs: 0, measureNumber: 1 }),
      makeNote({ id: 'b', midiNote: 62, startTimeMs: 500, measureNumber: 1 }),
      makeNote({ id: 'c', midiNote: 64, startTimeMs: 1000, measureNumber: 2 }),
    ];
    const engine = new ScoringEngine(makeSong(notes));

    const perfect = engine.handleNoteOn(noteOn(60), 10);
    expect(perfect?.judgment).toBe('PERFECT');
    expect(engine.getState().streak).toBe(1);

    const misses = engine.advanceTime(800);
    expect(misses).toHaveLength(1);
    expect(misses[0]?.judgment).toBe('MISS');
    expect(engine.isNoteEvaluated('b')).toBe('MISS');
    expect(engine.getState().streak).toBe(0);
    expect(engine.getState().baseMultiplier).toBe(1);
    expect(engine.getState().rockMeter).toBeGreaterThanOrEqual(15);

    const recovered = engine.handleNoteOn(noteOn(64), 1000);
    expect(recovered?.judgment).toBe('PERFECT');
    expect(engine.getState().streak).toBe(1);
    expect(engine.getState().measureStats[1]?.hitNotes).toBe(1);
    expect(engine.getState().measureStats[1]?.totalNotes).toBe(2);
  });

  it('matches microphone octave errors by pitch class and ignores extra wrong notes', () => {
    const notes = [makeNote({ id: 'melody', midiNote: 65, startTimeMs: 1000, measureNumber: 1 })];
    const engine = new ScoringEngine(makeSong(notes), { latencyOffsetMs: 45 });

    const extra = engine.handleNoteOn(noteOn(72, 'mic'), 1045);
    expect(extra).toBeNull();
    expect(engine.getState().streak).toBe(0);

    const octaveError = engine.handleNoteOn(noteOn(77, 'mic'), 1045);
    expect(octaveError?.judgment).toBe('PERFECT');
    expect(octaveError?.noteId).toBe('melody');
  });
});
