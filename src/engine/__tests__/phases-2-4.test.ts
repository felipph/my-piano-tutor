import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { NoteEvent, ScoreNote, SongDocument } from '@/types/music';
import {
  convertMidiBufferToMusicXml,
  extractMxlToMusicXml,
  importSongFileToMusicXml,
  isLedgerLineMidi,
  parseMusicXmlToSong,
  ScoringEngine,
  WebMidiAdapter,
} from '@/engine';

function makeNote(
  partial: Partial<ScoreNote> & Pick<ScoreNote, 'id' | 'midiNote' | 'startTimeMs'>,
): ScoreNote {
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
  return {
    id: 'phase-test',
    title: 'Phase Test',
    subtitle: '',
    bpm: 120,
    timeSignature: { beats: 4, beatType: 4 },
    durationMs: Math.max(...notes.map((note) => note.startTimeMs + note.durationMs), 0),
    measures: [{ number: 1, startTimeMs: 0, endTimeMs: 4000 }],
    playableNotes: notes,
    backingNotes: [],
    rawMusicXml: '',
  };
}

function noteOn(
  midiNote: number,
  source: NoteEvent['source'] = 'virtual',
  velocity = 0.9,
): NoteEvent {
  return {
    midiNote,
    pitchClass: ((midiNote % 12) + 12) % 12,
    velocity,
    timestampMs: 0,
    confidence: 1,
    source,
  };
}

function encodeVarLen(value: number): number[] {
  const bytes = [value & 0x7f];
  let rest = value >> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  return bytes;
}

function u16be(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff];
}

function u32be(value: number): number[] {
  return [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function buildMidiTrack(events: number[]): number[] {
  return [...'MTrk'].map((ch) => ch.charCodeAt(0)).concat(u32be(events.length), events);
}

function buildSyntheticMidi(): ArrayBuffer {
  const ticksPerQuarter = 480;
  const melody: number[] = [
    0x00,
    0xff,
    0x03,
    0x09,
    ...'MIDI Demo'.split('').map((ch) => ch.charCodeAt(0)),
    0x00,
    0xff,
    0x51,
    0x03,
    0x07,
    0xa1,
    0x20,
    0x00,
    0xff,
    0x58,
    0x04,
    0x04,
    0x02,
    0x18,
    0x08,
    0x00,
    0x90,
    60,
    100,
    ...encodeVarLen(ticksPerQuarter),
    0x80,
    60,
    0,
    0x00,
    0x90,
    64,
    96,
    ...encodeVarLen(ticksPerQuarter),
    0x80,
    64,
    0,
    0x00,
    0x90,
    67,
    90,
    ...encodeVarLen(ticksPerQuarter),
    0x80,
    67,
    0,
    0x00,
    0xff,
    0x2f,
    0x00,
  ];
  const bass: number[] = [
    0x00,
    0x90,
    48,
    80,
    ...encodeVarLen(ticksPerQuarter * 3),
    0x80,
    48,
    0,
    0x00,
    0xff,
    0x2f,
    0x00,
  ];

  const header = [
    ...'MThd'.split('').map((ch) => ch.charCodeAt(0)),
    ...u32be(6),
    ...u16be(1),
    ...u16be(2),
    ...u16be(ticksPerQuarter),
  ];
  const bytes = Uint8Array.from([...header, ...buildMidiTrack(melody), ...buildMidiTrack(bass)]);
  return bytes.buffer;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16le(value: number): number[] {
  return [value & 0xff, (value >> 8) & 0xff];
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
}

function buildZip(
  files: Array<{ name: string; data: Uint8Array; deflate?: boolean }>,
): ArrayBuffer {
  const localParts: number[] = [];
  const centralParts: number[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = Array.from(new TextEncoder().encode(file.name));
    const uncompressed = file.data;
    const compressed = file.deflate ? deflateRawSync(uncompressed) : uncompressed;
    const method = file.deflate ? 8 : 0;
    const crc = crc32(uncompressed);
    const localHeader = [
      ...u32le(0x04034b50),
      ...u16le(20),
      ...u16le(0),
      ...u16le(method),
      ...u16le(0),
      ...u16le(0),
      ...u32le(crc),
      ...u32le(compressed.length),
      ...u32le(uncompressed.length),
      ...u16le(nameBytes.length),
      ...u16le(0),
      ...nameBytes,
      ...compressed,
    ];
    const centralHeader = [
      ...u32le(0x02014b50),
      ...u16le(20),
      ...u16le(20),
      ...u16le(0),
      ...u16le(method),
      ...u16le(0),
      ...u16le(0),
      ...u32le(crc),
      ...u32le(compressed.length),
      ...u32le(uncompressed.length),
      ...u16le(nameBytes.length),
      ...u16le(0),
      ...u16le(0),
      ...u16le(0),
      ...u16le(0),
      ...u32le(0),
      ...u32le(offset),
      ...nameBytes,
    ];
    localParts.push(...localHeader);
    centralParts.push(...centralHeader);
    offset += localHeader.length;
  }

  const eocd = [
    ...u32le(0x06054b50),
    ...u16le(0),
    ...u16le(0),
    ...u16le(files.length),
    ...u16le(files.length),
    ...u32le(centralParts.length),
    ...u32le(localParts.length),
    ...u16le(0),
  ];

  return Uint8Array.from([...localParts, ...centralParts, ...eocd]).buffer;
}

const SCORE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Packed Score</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction>
        <direction-type><dynamics><p/></dynamics></direction-type>
        <staff>1</staff>
      </direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><staff>1</staff></note>
    </measure>
  </part>
</score-partwise>`;

const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container>
  <rootfiles>
    <rootfile full-path="score.xml"/>
  </rootfiles>
</container>`;

describe('isLedgerLineMidi', () => {
  it('flags notes outside the treble and bass staff comfort zones', () => {
    expect(isLedgerLineMidi(62, 'right')).toBe(false);
    expect(isLedgerLineMidi(79, 'right')).toBe(false);
    expect(isLedgerLineMidi(61, 'right')).toBe(true);
    expect(isLedgerLineMidi(80, 'right')).toBe(true);
    expect(isLedgerLineMidi(41, 'left')).toBe(false);
    expect(isLedgerLineMidi(59, 'left')).toBe(false);
    expect(isLedgerLineMidi(40, 'left')).toBe(true);
    expect(isLedgerLineMidi(60, 'left')).toBe(true);
  });
});

describe('WebMidiAdapter', () => {
  it('parses NoteOn/NoteOff, scales velocity, and lists devices', async () => {
    type MidiHandler = ((event: { data: Uint8Array | ArrayLike<number> | null }) => void) | null;
    const input = {
      id: 'revas-1',
      name: 'Revas KB-330',
      manufacturer: 'Roland',
      onmidimessage: null as MidiHandler,
    };
    const bleInput = {
      id: 'ble-1',
      name: 'Bluetooth Piano',
      manufacturer: 'Generic',
      onmidimessage: null as MidiHandler,
    };
    const inputs = [input, bleInput];
    const access = {
      inputs: {
        forEach(cb: (item: (typeof inputs)[number]) => void) {
          for (const item of inputs) cb(item);
        },
      },
      onstatechange: null as ((event: unknown) => void) | null,
    };

    const adapter = new WebMidiAdapter(async () => ({
      inputs: {
        forEach(cb) {
          for (const item of inputs) {
            cb(item);
          }
        },
      },
      onstatechange: access.onstatechange,
    }));
    const noteOns: NoteEvent[] = [];
    const noteOffs: NoteEvent[] = [];
    adapter.onNoteOn((event) => noteOns.push(event));
    adapter.onNoteOff((event) => noteOffs.push(event));

    await adapter.connect();
    expect(adapter.isConnected()).toBe(true);
    expect(adapter.getConnectedDevices()).toEqual([
      { id: 'revas-1', name: 'Revas KB-330', manufacturer: 'Roland', transport: 'usb-midi' },
      { id: 'ble-1', name: 'Bluetooth Piano', manufacturer: 'Generic', transport: 'ble-midi' },
    ]);

    input.onmidimessage?.({ data: Uint8Array.from([0x90, 60, 64]) });
    input.onmidimessage?.({ data: Uint8Array.from([0x80, 60, 0]) });
    input.onmidimessage?.({ data: Uint8Array.from([0x90, 64, 127]) });
    input.onmidimessage?.({ data: Uint8Array.from([0x90, 64, 0]) });
    bleInput.onmidimessage?.({ data: Uint8Array.from([0x91, 67, 32]) });

    expect(noteOns).toHaveLength(3);
    expect(noteOns[0]).toMatchObject({
      midiNote: 60,
      velocity: 64 / 127,
      source: 'usb-midi',
      confidence: 1,
    });
    expect(noteOns[1]?.midiNote).toBe(64);
    expect(noteOns[2]).toMatchObject({ midiNote: 67, source: 'ble-midi' });
    expect(noteOffs.map((event) => event.midiNote)).toEqual([60, 64]);

    await adapter.disconnect();
    expect(adapter.isConnected()).toBe(false);
  });
});

describe('MIDI and MXL importers', () => {
  it('converts a synthetic MIDI buffer into parseable two-staff MusicXML', () => {
    const xmlText = convertMidiBufferToMusicXml(buildSyntheticMidi(), 'Fallback');
    expect(xmlText).toContain('<score-partwise');
    expect(xmlText).toContain('<staff>1</staff>');
    expect(xmlText).toContain('<staff>2</staff>');
    expect(xmlText).toContain('<backup>');

    const level2 = parseMusicXmlToSong(xmlText, { id: 'midi-demo', level: 2 });
    const level4 = parseMusicXmlToSong(xmlText, { id: 'midi-demo', level: 4 });

    expect(level4.title).toBe('MIDI Demo');
    expect(level4.playableNotes.some((note) => note.midiNote === 60 && note.hand === 'right')).toBe(
      true,
    );
    expect(level4.playableNotes.some((note) => note.midiNote === 64)).toBe(true);
    expect(level4.playableNotes.some((note) => note.midiNote === 67)).toBe(true);
    expect(level4.playableNotes.some((note) => note.midiNote === 48 && note.hand === 'left')).toBe(
      true,
    );
    expect(level2.playableNotes.every((note) => note.hand === 'right')).toBe(true);
    expect(level2.backingNotes.some((note) => note.midiNote === 48)).toBe(true);
  });

  it('extracts MusicXML from stored and deflated .mxl archives', async () => {
    const encoder = new TextEncoder();
    const stored = buildZip([
      { name: 'META-INF/container.xml', data: encoder.encode(CONTAINER_XML) },
      { name: 'score.xml', data: encoder.encode(SCORE_XML) },
    ]);
    const deflated = buildZip([
      { name: 'META-INF/container.xml', data: encoder.encode(CONTAINER_XML), deflate: true },
      { name: 'score.xml', data: encoder.encode(SCORE_XML), deflate: true },
    ]);

    await expect(extractMxlToMusicXml(stored)).resolves.toContain('Packed Score');
    await expect(extractMxlToMusicXml(deflated)).resolves.toContain('<dynamics><p/></dynamics>');

    const imported = await importSongFileToMusicXml('packed.mxl', stored);
    expect(imported.format).toBe('mxl');
    expect(imported.title).toBe('Packed Score');

    const parsed = parseMusicXmlToSong(imported.xmlText, { id: 'packed', level: 4 });
    expect(parsed.playableNotes[0]?.dynamic).toBe('p');
  });
});

describe('ScoringEngine explorer mode and expressive dynamics', () => {
  it('waits on the current chord, never marks MISS, and resumes after the chord is played', () => {
    const notes = [
      makeNote({ id: 'c', midiNote: 60, startTimeMs: 1000 }),
      makeNote({ id: 'e', midiNote: 64, startTimeMs: 1020 }),
      makeNote({ id: 'g', midiNote: 67, startTimeMs: 1800 }),
    ];
    const engine = new ScoringEngine(makeSong(notes), { practiceMode: 'explorer' });

    expect(engine.getPracticeMode()).toBe('explorer');
    expect(engine.getWaitingNotes(900)).toEqual([]);
    expect(engine.getWaitingNotes(1000).map((note) => note.id)).toEqual(['c', 'e']);

    const misses = engine.advanceTime(2000);
    expect(misses).toEqual([]);
    expect(engine.isNoteEvaluated('c')).toBeUndefined();
    expect(engine.getState().counts.MISS).toBe(0);

    const hitC = engine.handleNoteOn(noteOn(60), 1400);
    expect(hitC?.judgment).toBe('PERFECT');
    expect(engine.getWaitingNotes(1400).map((note) => note.id)).toEqual(['e']);

    const hitE = engine.handleNoteOn(noteOn(64), 1400);
    expect(hitE?.judgment).toBe('PERFECT');
    expect(engine.getWaitingNotes(1400)).toEqual([]);
    expect(engine.getWaitingNotes(1800).map((note) => note.id)).toEqual(['g']);
  });

  it('awards USB-MIDI expressive dynamic bonuses', () => {
    const notes = [
      makeNote({ id: 'soft', midiNote: 60, startTimeMs: 500, dynamic: 'p' }),
      makeNote({ id: 'loud', midiNote: 64, startTimeMs: 1000, dynamic: 'f' }),
    ];
    const engine = new ScoringEngine(makeSong(notes));

    const soft = engine.handleNoteOn(noteOn(60, 'usb-midi', 0.4), 500);
    expect(soft?.expressiveBonus).toBe(true);
    expect(soft?.pointsAwarded).toBe(125);
    expect(engine.getState().expressiveHits).toBe(1);
    expect(engine.getState().milestoneBanner).toBe('TOQUE EXPRESSIVO! ✨');

    const loudMiss = engine.handleNoteOn(noteOn(64, 'usb-midi', 0.4), 1000);
    expect(loudMiss?.judgment).toBe('PERFECT');
    expect(loudMiss?.expressiveBonus).toBeUndefined();
    expect(engine.getState().expressiveHits).toBe(1);
  });
});
