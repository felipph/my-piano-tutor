import type {
  CompositionDocument,
  CompositionNote,
  CompositionTrack,
  GridSubdivision,
  KeyboardLayoutMode,
  ScoreNote,
} from '@/types/music';
import { parseMusicXmlToSong } from './musicxml-parser';

const XML_DIVISIONS = 4;
const STANDARD_DURATIONS = [16, 12, 8, 6, 4, 3, 2, 1] as const;

const STEP_NAMES: Array<{ step: string; alter: number }> = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];

interface QuantizedNote {
  midiNote: number;
  startDiv: number;
  durationDiv: number;
  staff: 1 | 2;
}

interface ChordEvent {
  startDiv: number;
  durationDiv: number;
  midiNotes: number[];
  staff: 1 | 2;
  voice: number;
  tieStart: boolean;
  tieStop: boolean;
}

function cloneNote(note: CompositionNote): CompositionNote {
  return {
    id: note.id,
    midiNote: note.midiNote,
    startBeat: note.startBeat,
    durationBeats: note.durationBeats,
    velocity: note.velocity,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function midiToPitchXml(midiNote: number): string {
  const rounded = Math.round(midiNote);
  const pc = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  const pitch = STEP_NAMES[pc]!;
  const alterXml = pitch.alter !== 0 ? `<alter>${pitch.alter}</alter>` : '';
  return `<pitch><step>${pitch.step}</step>${alterXml}<octave>${octave}</octave></pitch>`;
}

function durationType(divisions: number): { type: string; dots: number } {
  if (divisions >= 16) return { type: 'whole', dots: 0 };
  if (divisions >= 12) return { type: 'half', dots: 1 };
  if (divisions >= 8) return { type: 'half', dots: 0 };
  if (divisions >= 6) return { type: 'quarter', dots: 1 };
  if (divisions >= 4) return { type: 'quarter', dots: 0 };
  if (divisions >= 3) return { type: 'eighth', dots: 1 };
  if (divisions >= 2) return { type: 'eighth', dots: 0 };
  return { type: '16th', dots: 0 };
}

function typeDivisions(type: string, dots: number): number {
  const base =
    type === 'whole' ? 16 : type === 'half' ? 8 : type === 'quarter' ? 4 : type === 'eighth' ? 2 : 1;
  return dots > 0 ? base + base / 2 : base;
}

function decomposeDuration(divisions: number): number[] {
  const chunks: number[] = [];
  let remaining = Math.max(0, Math.floor(divisions));
  while (remaining > 0) {
    const chunk = STANDARD_DURATIONS.find((value) => value <= remaining) ?? 1;
    chunks.push(chunk);
    remaining -= chunk;
  }
  return chunks;
}

interface StaffedNote extends CompositionNote {
  staff?: 1 | 2;
}

function collectAudibleNotes(tracks: CompositionTrack[]): StaffedNote[] {
  const hasSolo = tracks.some((track) => track.solo);
  const audible = tracks.filter((track) => (hasSolo ? track.solo && !track.muted : !track.muted));
  return audible.flatMap((track) =>
    track.notes.map((note) => ({
      ...cloneNote(note),
      ...(track.staff === 1 || track.staff === 2 ? { staff: track.staff } : {}),
    })),
  );
}

function staffForNote(note: StaffedNote): 1 | 2 {
  if (note.staff === 1 || note.staff === 2) {
    return note.staff;
  }
  return Math.round(note.midiNote) >= 60 ? 1 : 2;
}

function quantizeForXml(notes: StaffedNote[]): QuantizedNote[] {
  return notes
    .filter((note) => Number.isFinite(note.startBeat) && Number.isFinite(note.durationBeats))
    .map((note) => ({
      midiNote: Math.round(note.midiNote),
      startDiv: Math.max(0, Math.round(note.startBeat * XML_DIVISIONS)),
      durationDiv: Math.max(1, Math.round(note.durationBeats * XML_DIVISIONS)),
      staff: staffForNote(note),
    }));
}

function scoreNoteToCompositionNote(note: ScoreNote, bpm: number, index: number): CompositionNote {
  return {
    id: `fork-${index}-${Math.random().toString(36).slice(2, 9)}`,
    midiNote: note.midiNote,
    startBeat: Math.max(0, Math.round(msToBeat(note.startTimeMs, bpm) * 1000) / 1000),
    durationBeats: Math.max(0.25, Math.round(msToBeat(note.durationMs, bpm) * 1000) / 1000),
    velocity: note.velocity,
  };
}

function inferGridSubdivision(notes: CompositionNote[]): GridSubdivision {
  const hasSixteenth = notes.some((note) => {
    const startOffGrid = Math.abs(note.startBeat * 2 - Math.round(note.startBeat * 2)) > 0.08;
    const durationOffGrid = Math.abs(note.durationBeats * 2 - Math.round(note.durationBeats * 2)) > 0.08;
    return startOffGrid || durationOffGrid;
  });
  return hasSixteenth ? 4 : 2;
}

function groupChords(notes: QuantizedNote[]): Array<Omit<ChordEvent, 'voice' | 'tieStart' | 'tieStop'>> {
  const groups = new Map<string, Omit<ChordEvent, 'voice' | 'tieStart' | 'tieStop'>>();
  for (const note of notes) {
    const key = `${note.staff}:${note.startDiv}:${note.durationDiv}`;
    const existing = groups.get(key);
    if (existing) {
      if (!existing.midiNotes.includes(note.midiNote)) {
        existing.midiNotes.push(note.midiNote);
      }
    } else {
      groups.set(key, {
        startDiv: note.startDiv,
        durationDiv: note.durationDiv,
        midiNotes: [note.midiNote],
        staff: note.staff,
      });
    }
  }

  return [...groups.values()]
    .map((chord) => ({
      ...chord,
      midiNotes: [...chord.midiNotes].sort((a, b) => a - b),
    }))
    .sort((a, b) => a.startDiv - b.startDiv || a.durationDiv - b.durationDiv);
}

function assignVoices(
  chords: Array<Omit<ChordEvent, 'voice' | 'tieStart' | 'tieStop'>>,
  voiceOffset: number,
): ChordEvent[] {
  const voices: ChordEvent[][] = [];
  const voiceEnds: number[] = [];

  for (const chord of chords) {
    let placed = false;
    for (let i = 0; i < voices.length; i += 1) {
      if ((voiceEnds[i] ?? 0) <= chord.startDiv) {
        voices[i]!.push({
          ...chord,
          voice: voiceOffset + i,
          tieStart: false,
          tieStop: false,
        });
        voiceEnds[i] = chord.startDiv + chord.durationDiv;
        placed = true;
        break;
      }
    }
    if (!placed) {
      voices.push([
        {
          ...chord,
          voice: voiceOffset + voices.length,
          tieStart: false,
          tieStop: false,
        },
      ]);
      voiceEnds.push(chord.startDiv + chord.durationDiv);
    }
  }

  return voices.flat();
}

function splitChordAcrossMeasures(chord: ChordEvent, measureDivisions: number): ChordEvent[] {
  const fragments: ChordEvent[] = [];
  let remaining = chord.durationDiv;
  let start = chord.startDiv;

  while (remaining > 0) {
    const measureEnd = (Math.floor(start / measureDivisions) + 1) * measureDivisions;
    const duration = Math.min(remaining, Math.max(1, measureEnd - start));
    fragments.push({
      ...chord,
      startDiv: start,
      durationDiv: duration,
      midiNotes: [...chord.midiNotes],
    });
    start += duration;
    remaining -= duration;
  }

  return fragments.map((fragment, index) => ({
    ...fragment,
    tieStop: index > 0,
    tieStart: index < fragments.length - 1,
  }));
}

function tieXml(tieStart: boolean, tieStop: boolean): { ties: string; notations: string } {
  const ties = `${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}`;
  if (!tieStart && !tieStop) {
    return { ties: '', notations: '' };
  }
  const notations = [
    '<notations>',
    tieStop ? '<tied type="stop"/>' : '',
    tieStart ? '<tied type="start"/>' : '',
    '</notations>',
  ].join('');
  return { ties, notations };
}

function writeNoteXml(
  midiNote: number,
  durationDiv: number,
  staff: 1 | 2,
  voice: number,
  chord: boolean,
  tieStart: boolean,
  tieStop: boolean,
): string {
  const { type, dots } = durationType(durationDiv);
  const dotXml = dots > 0 && typeDivisions(type, dots) === durationDiv ? '<dot/>' : '';
  const { ties, notations } = tieXml(tieStart, tieStop);
  return [
    '<note>',
    chord ? '<chord/>' : '',
    midiToPitchXml(midiNote),
    `<duration>${durationDiv}</duration>`,
    ties,
    `<voice>${voice}</voice>`,
    `<type>${type}</type>`,
    dotXml,
    `<staff>${staff}</staff>`,
    notations,
    '</note>',
  ].join('');
}

function writeRestXml(durationDiv: number, staff: 1 | 2, voice: number): string {
  if (durationDiv <= 0) {
    return '';
  }

  return decomposeDuration(durationDiv)
    .map((chunk) => {
      const { type, dots } = durationType(chunk);
      const dotXml = dots > 0 && typeDivisions(type, dots) === chunk ? '<dot/>' : '';
      return `<note><rest/><duration>${chunk}</duration><voice>${voice}</voice><type>${type}</type>${dotXml}<staff>${staff}</staff></note>`;
    })
    .join('');
}

function writeChordXml(chord: ChordEvent): string {
  const chunks = decomposeDuration(chord.durationDiv);
  let xml = '';
  chunks.forEach((chunk, index) => {
    const tieStop = chord.tieStop || index > 0;
    const tieStart = chord.tieStart || index < chunks.length - 1;
    chord.midiNotes.forEach((midiNote, noteIndex) => {
      xml += writeNoteXml(
        midiNote,
        chunk,
        chord.staff,
        chord.voice,
        noteIndex > 0,
        tieStart,
        tieStop,
      );
    });
  });
  return xml;
}

function writeVoiceXml(
  chords: ChordEvent[],
  measureStartDiv: number,
  measureDivisions: number,
  staff: 1 | 2,
  voice: number,
): string {
  let cursor = 0;
  let xml = '';
  const ordered = [...chords].sort((a, b) => a.startDiv - b.startDiv || a.durationDiv - b.durationDiv);

  for (const chord of ordered) {
    const localStart = chord.startDiv - measureStartDiv;
    if (localStart > cursor) {
      xml += writeRestXml(localStart - cursor, staff, voice);
      cursor = localStart;
    }
    xml += writeChordXml(chord);
    cursor = localStart + chord.durationDiv;
  }

  if (cursor < measureDivisions) {
    xml += writeRestXml(measureDivisions - cursor, staff, voice);
  }

  return xml;
}

function writeStaffXml(
  chords: ChordEvent[],
  measureStartDiv: number,
  measureDivisions: number,
  staff: 1 | 2,
  fallbackVoice: number,
): { xml: string; voiceCount: number } {
  if (chords.length === 0) {
    return {
      xml: writeRestXml(measureDivisions, staff, fallbackVoice),
      voiceCount: 1,
    };
  }

  const voices = [...new Set(chords.map((chord) => chord.voice))].sort((a, b) => a - b);
  let xml = '';
  voices.forEach((voice, index) => {
    if (index > 0) {
      xml += `<backup><duration>${measureDivisions}</duration></backup>`;
    }
    xml += writeVoiceXml(
      chords.filter((chord) => chord.voice === voice),
      measureStartDiv,
      measureDivisions,
      staff,
      voice,
    );
  });

  return { xml, voiceCount: voices.length };
}

export function beatsPerMeasureOf(timeSignature: { beats: number; beatType: number }): number {
  return timeSignature.beats * (4 / timeSignature.beatType);
}

export function beatToMs(beat: number, bpm: number): number {
  return (beat * 60000) / Math.max(30, bpm);
}

export function msToBeat(ms: number, bpm: number): number {
  return (ms * Math.max(30, bpm)) / 60000;
}

export function createEmptyComposition(profileId: string, title?: string): CompositionDocument {
  const now = Date.now();
  return {
    id: `comp-${now}-${Math.random().toString(36).slice(2, 7)}`,
    profileId,
    title: title || 'Minha Música #1',
    bpm: 100,
    timeSignature: { beats: 4, beatType: 4 },
    measureCount: 8,
    gridSubdivision: 2,
    tracks: [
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
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function snapBeat(beat: number, subdivision: GridSubdivision | 0): number {
  if (subdivision === 0) {
    return Math.max(0, Math.round(beat * 1000) / 1000);
  }
  return Math.max(0, Math.round(beat * subdivision) / subdivision);
}

export function quantizeNotes(
  notes: CompositionNote[],
  subdivision: GridSubdivision,
): CompositionNote[] {
  const step = 1 / subdivision;
  return notes.map((note) => ({
    ...cloneNote(note),
    startBeat: Math.max(0, Math.round(note.startBeat * subdivision) / subdivision),
    durationBeats: Math.max(step, Math.round(note.durationBeats * subdivision) / subdivision),
  }));
}

export function clearNotesInRange(
  notes: CompositionNote[],
  startBeat: number,
  endBeat: number,
): CompositionNote[] {
  return notes
    .filter((note) => !(note.startBeat >= startBeat - 0.02 && note.startBeat < endBeat))
    .map(cloneNote);
}

export function computeRequiredMeasures(
  notes: CompositionNote[],
  timeSignature: { beats: number; beatType: number },
  minMeasures?: number,
): number {
  const minimum = minMeasures ?? 8;
  const beatsPerMeasure = Math.max(beatsPerMeasureOf(timeSignature), Number.EPSILON);
  let maxEndBeat = 0;
  for (const note of notes) {
    maxEndBeat = Math.max(maxEndBeat, note.startBeat + note.durationBeats);
  }
  const needed = maxEndBeat <= 0 ? 0 : Math.ceil(maxEndBeat / beatsPerMeasure - 1e-9);
  return Math.max(minimum, needed);
}

export function compositionToMusicXml(doc: CompositionDocument): string {
  const measureDivisions = Math.max(
    1,
    Math.round(beatsPerMeasureOf(doc.timeSignature) * XML_DIVISIONS),
  );
  const audibleNotes = collectAudibleNotes(doc.tracks);
  const quantized = quantizeForXml(audibleNotes);
  const rightChords = assignVoices(
    groupChords(quantized.filter((note) => note.staff === 1)),
    1,
  );
  const rightVoiceCount = Math.max(1, new Set(rightChords.map((chord) => chord.voice)).size);
  const leftChords = assignVoices(
    groupChords(quantized.filter((note) => note.staff === 2)),
    rightVoiceCount + 1,
  );

  const splitRight = rightChords.flatMap((chord) => splitChordAcrossMeasures(chord, measureDivisions));
  const splitLeft = leftChords.flatMap((chord) => splitChordAcrossMeasures(chord, measureDivisions));
  const measureCount = Math.max(
    1,
    doc.measureCount,
    computeRequiredMeasures(audibleNotes, doc.timeSignature, 1),
  );

  const bpm = Math.max(30, doc.bpm);
  const metronomeBeatUnit = doc.timeSignature.beatType === 8 ? 'eighth' : 'quarter';
  const metronomePerMinute =
    doc.timeSignature.beatType === 8 ? Math.round(bpm * 2) : Math.round(bpm);

  const measuresXml: string[] = [];
  for (let measureIndex = 0; measureIndex < measureCount; measureIndex += 1) {
    const measureStart = measureIndex * measureDivisions;
    const inMeasure = (chord: ChordEvent) =>
      chord.startDiv >= measureStart && chord.startDiv < measureStart + measureDivisions;
    const right = splitRight.filter(inMeasure);
    const left = splitLeft.filter(inMeasure);

    let body = '';
    if (measureIndex === 0) {
      body += [
        '<attributes>',
        `<divisions>${XML_DIVISIONS}</divisions>`,
        '<key><fifths>0</fifths><mode>major</mode></key>',
        `<time><beats>${doc.timeSignature.beats}</beats><beat-type>${doc.timeSignature.beatType}</beat-type></time>`,
        '<staves>2</staves>',
        '<clef number="1"><sign>G</sign><line>2</line></clef>',
        '<clef number="2"><sign>F</sign><line>4</line></clef>',
        '</attributes>',
        '<direction placement="above">',
        '<direction-type>',
        `<metronome><beat-unit>${metronomeBeatUnit}</beat-unit><per-minute>${metronomePerMinute}</per-minute></metronome>`,
        '</direction-type>',
        '<staff>1</staff>',
        `<sound tempo="${bpm}"/>`,
        '</direction>',
      ].join('');
    }

    const rightXml = writeStaffXml(right, measureStart, measureDivisions, 1, 1);
    body += rightXml.xml;
    body += `<backup><duration>${measureDivisions}</duration></backup>`;
    const leftFallbackVoice = rightXml.voiceCount + 1;
    body += writeStaffXml(left, measureStart, measureDivisions, 2, leftFallbackVoice).xml;

    measuresXml.push(`<measure number="${measureIndex + 1}">${body}</measure>`);
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<score-partwise version="4.0">',
    `<work><work-title>${escapeXml(doc.title)}</work-title></work>`,
    '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>',
    `<part id="P1">${measuresXml.join('')}</part>`,
    '</score-partwise>',
  ].join('');
}

export function forkMusicXmlToComposition(
  xmlText: string,
  options: {
    profileId: string;
    sourceSongId: string;
    titleOverride?: string;
    layout?: KeyboardLayoutMode;
  },
): CompositionDocument {
  const song = parseMusicXmlToSong(xmlText, {
    id: options.sourceSongId,
    level: 4,
    layout: options.layout ?? '61-key',
  });
  const baseTitle = options.titleOverride?.trim() || song.title || 'Música';
  const bpm = Math.min(180, Math.max(50, Math.round(song.bpm || 100)));
  const rightNotes = song.playableNotes
    .filter((note) => note.hand === 'right')
    .map((note, index) => scoreNoteToCompositionNote(note, song.bpm, index));
  const leftNotes = song.playableNotes
    .filter((note) => note.hand === 'left')
    .map((note, index) => scoreNoteToCompositionNote(note, song.bpm, rightNotes.length + index));
  const now = Date.now();
  const tracks: CompositionTrack[] = [
    {
      id: 'track-right',
      name: 'Mão Direita',
      instrument: 'piano',
      color: '#22d3ee',
      staff: 1,
      volume: 0.95,
      muted: false,
      solo: false,
      notes: rightNotes,
    },
  ];

  if (leftNotes.length > 0) {
    tracks.push({
      id: 'track-left',
      name: 'Mão Esquerda',
      instrument: 'piano',
      color: '#a78bfa',
      staff: 2,
      volume: 0.85,
      muted: false,
      solo: false,
      notes: leftNotes,
    });
  }

  return {
    id: `comp-${now}-${Math.random().toString(36).slice(2, 7)}`,
    profileId: options.profileId,
    title: `${baseTitle} (Cópia)`,
    forkedFrom: { songId: options.sourceSongId, title: baseTitle },
    bpm,
    timeSignature: {
      beats: song.timeSignature.beats || 4,
      beatType: song.timeSignature.beatType || 4,
    },
    measureCount: Math.max(8, song.measures.length),
    gridSubdivision: inferGridSubdivision([...rightNotes, ...leftNotes]),
    tracks,
    createdAt: now,
    updatedAt: now,
  };
}

export function exportCompositionXmlFilename(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'minha-composicao'}.musicxml`;
}
