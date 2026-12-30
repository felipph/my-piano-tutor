const ZIP_LOCAL_SIG = 0x04034b50;
const ZIP_CENTRAL_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const MIDI_HEADER_SIG = 'MThd';
const MIDI_TRACK_SIG = 'MTrk';
const XML_DIVISIONS = 4;
const DEFAULT_BPM = 120;
const DEFAULT_BEATS = 4;
const DEFAULT_BEAT_TYPE = 4;

interface ZipEntry {
  fileName: string;
  compression: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

interface MidiNoteEvent {
  midiNote: number;
  velocity: number;
  startTick: number;
  endTick: number;
  channel: number;
}

interface MidiParseResult {
  format: number;
  ticksPerQuarter: number;
  bpm: number;
  beats: number;
  beatType: number;
  title: string;
  notes: MidiNoteEvent[];
}

function readUint16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readUint32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

function findEocdOffset(view: DataView): number {
  const min = Math.max(0, view.byteLength - 22 - 65535);
  for (let offset = view.byteLength - 22; offset >= min; offset -= 1) {
    if (readUint32(view, offset) === ZIP_EOCD_SIG) {
      return offset;
    }
  }
  return -1;
}

function parseCentralDirectory(view: DataView): ZipEntry[] {
  const eocd = findEocdOffset(view);
  if (eocd < 0) {
    return [];
  }

  const entryCount = readUint16(view, eocd + 10);
  let offset = readUint32(view, eocd + 16);
  const entries: ZipEntry[] = [];

  for (let i = 0; i < entryCount; i += 1) {
    if (offset + 46 > view.byteLength || readUint32(view, offset) !== ZIP_CENTRAL_SIG) {
      break;
    }
    const compression = readUint16(view, offset + 10);
    const compressedSize = readUint32(view, offset + 20);
    const uncompressedSize = readUint32(view, offset + 24);
    const nameLen = readUint16(view, offset + 28);
    const extraLen = readUint16(view, offset + 30);
    const commentLen = readUint16(view, offset + 32);
    const localHeaderOffset = readUint32(view, offset + 42);
    const nameBytes = new Uint8Array(view.buffer, view.byteOffset + offset + 46, nameLen);
    entries.push({
      fileName: decodeUtf8(nameBytes),
      compression,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function parseLocalHeaders(bytes: Uint8Array, view: DataView): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let offset = 0;

  while (offset + 30 <= view.byteLength) {
    if (readUint32(view, offset) !== ZIP_LOCAL_SIG) {
      offset += 1;
      continue;
    }
    const flags = readUint16(view, offset + 6);
    const compression = readUint16(view, offset + 8);
    let compressedSize = readUint32(view, offset + 18);
    const uncompressedSize = readUint32(view, offset + 22);
    const nameLen = readUint16(view, offset + 26);
    const extraLen = readUint16(view, offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const fileName = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLen));

    if ((flags & 0x8) !== 0 && compressedSize === 0) {
      const nextSig = findNextSignature(view, dataStart);
      compressedSize = Math.max(0, nextSig - dataStart);
    }

    entries.push({
      fileName,
      compression,
      compressedSize,
      uncompressedSize,
      localHeaderOffset: offset,
    });
    offset = dataStart + compressedSize;
  }

  return entries;
}

function findNextSignature(view: DataView, start: number): number {
  for (let offset = start; offset + 4 <= view.byteLength; offset += 1) {
    const sig = readUint32(view, offset);
    if (sig === ZIP_LOCAL_SIG || sig === ZIP_CENTRAL_SIG || sig === ZIP_EOCD_SIG) {
      return offset;
    }
  }
  return view.byteLength;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not available in this environment.');
  }

  const copy = new Uint8Array(data.byteLength);
  copy.set(data);

  const decompressor = new DecompressionStream('deflate-raw');
  const writer = decompressor.writable.getWriter();
  const reader = decompressor.readable.getReader();
  const writeTask = writer.write(copy).then(() => writer.close());

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    if (!value) {
      continue;
    }
    const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
    chunks.push(chunk);
    total += chunk.byteLength;
  }
  await writeTask;

  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

async function readZipEntry(bytes: Uint8Array, view: DataView, entry: ZipEntry): Promise<Uint8Array> {
  const local = entry.localHeaderOffset;
  if (local + 30 > view.byteLength || readUint32(view, local) !== ZIP_LOCAL_SIG) {
    throw new Error(`Invalid ZIP local header for ${entry.fileName}`);
  }
  const nameLen = readUint16(view, local + 26);
  const extraLen = readUint16(view, local + 28);
  const dataStart = local + 30 + nameLen + extraLen;
  const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compression === 0) {
    return compressed;
  }
  if (entry.compression === 8) {
    return inflateRaw(compressed);
  }
  throw new Error(`Unsupported ZIP compression method ${entry.compression} for ${entry.fileName}`);
}

function pickMusicXmlEntry(entries: ZipEntry[], containerXml: string | null): ZipEntry | null {
  if (containerXml) {
    const match = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
    const fullPath = match?.[1];
    if (fullPath) {
      const found = entries.find((entry) => entry.fileName === fullPath);
      if (found) {
        return found;
      }
    }
  }

  return (
    entries.find((entry) => {
      const name = entry.fileName.replace(/\\/g, '/');
      if (name.startsWith('META-INF/')) {
        return false;
      }
      const lower = name.toLowerCase();
      return lower.endsWith('.musicxml') || lower.endsWith('.xml');
    }) ?? null
  );
}

export async function extractMxlToMusicXml(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const entries = parseCentralDirectory(view);
  const zipEntries = entries.length > 0 ? entries : parseLocalHeaders(bytes, view);
  if (zipEntries.length === 0) {
    throw new Error('No ZIP entries found in .mxl archive.');
  }

  const containerEntry = zipEntries.find(
    (entry) => entry.fileName.replace(/\\/g, '/') === 'META-INF/container.xml',
  );
  const containerXml = containerEntry
    ? decodeUtf8(await readZipEntry(bytes, view, containerEntry))
    : null;
  const xmlEntry = pickMusicXmlEntry(zipEntries, containerXml);
  if (!xmlEntry) {
    throw new Error('No MusicXML document found inside .mxl archive.');
  }

  return decodeUtf8(await readZipEntry(bytes, view, xmlEntry));
}

function readUint32BE(view: DataView, offset: number): number {
  return view.getUint32(offset, false);
}

function readUint16BE(view: DataView, offset: number): number {
  return view.getUint16(offset, false);
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function readVarLen(bytes: Uint8Array, offset: number): { value: number; next: number } {
  let value = 0;
  let next = offset;
  for (let i = 0; i < 4; i += 1) {
    const byte = bytes[next] ?? 0;
    next += 1;
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      break;
    }
  }
  return { value, next };
}

function parseMidiBuffer(buffer: ArrayBuffer, fallbackTitle?: string): MidiParseResult {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 14 || readAscii(bytes, 0, 4) !== MIDI_HEADER_SIG) {
    throw new Error('Invalid Standard MIDI file.');
  }

  const headerLength = readUint32BE(view, 4);
  const format = readUint16BE(view, 8);
  const trackCount = readUint16BE(view, 10);
  const division = readUint16BE(view, 12);
  if (format > 1) {
    throw new Error(`Unsupported MIDI format ${format}.`);
  }
  if ((division & 0x8000) !== 0) {
    throw new Error('SMPTE MIDI timing is not supported.');
  }

  const ticksPerQuarter = division || 480;
  let offset = 8 + headerLength;
  let bpm = DEFAULT_BPM;
  let beats = DEFAULT_BEATS;
  let beatType = DEFAULT_BEAT_TYPE;
  let title = '';
  const notes: MidiNoteEvent[] = [];

  for (let trackIndex = 0; trackIndex < trackCount && offset + 8 <= bytes.length; trackIndex += 1) {
    if (readAscii(bytes, offset, 4) !== MIDI_TRACK_SIG) {
      break;
    }
    const trackLength = readUint32BE(view, offset + 4);
    const trackStart = offset + 8;
    const trackEnd = Math.min(bytes.length, trackStart + trackLength);
    offset = trackEnd;

    let cursor = trackStart;
    let tick = 0;
    let runningStatus = 0;
    const active = new Map<
      string,
      { startTick: number; velocity: number; midiNote: number; channel: number }
    >();

    while (cursor < trackEnd) {
      const delta = readVarLen(bytes, cursor);
      tick += delta.value;
      cursor = delta.next;
      if (cursor >= trackEnd) {
        break;
      }

      let status = bytes[cursor] ?? 0;
      if (status < 0x80) {
        if (runningStatus === 0) {
          break;
        }
        status = runningStatus;
      } else {
        cursor += 1;
        if (status < 0xf0) {
          runningStatus = status;
        }
      }

      if (status === 0xff) {
        const type = bytes[cursor] ?? 0;
        cursor += 1;
        const lengthInfo = readVarLen(bytes, cursor);
        cursor = lengthInfo.next;
        const data = bytes.subarray(cursor, cursor + lengthInfo.value);
        cursor += lengthInfo.value;

        if (type === 0x03 && data.length > 0 && !title) {
          title = decodeUtf8(data).trim();
        } else if (type === 0x51 && data.length === 3) {
          const micros = (data[0]! << 16) | (data[1]! << 8) | data[2]!;
          if (micros > 0) {
            bpm = Math.round(60000000 / micros);
          }
        } else if (type === 0x58 && data.length >= 2) {
          beats = data[0] || DEFAULT_BEATS;
          beatType = 2 ** (data[1] ?? 2);
        }
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        const lengthInfo = readVarLen(bytes, cursor);
        cursor = lengthInfo.next + lengthInfo.value;
        continue;
      }

      const command = status & 0xf0;
      const data1 = bytes[cursor] ?? 0;
      cursor += 1;
      let data2 = 0;
      if (command !== 0xc0 && command !== 0xd0) {
        data2 = bytes[cursor] ?? 0;
        cursor += 1;
      }

      const channel = status & 0x0f;
      const key = `${trackIndex}:${channel}:${data1}`;

      if (command === 0x90 && data2 > 0) {
        const previous = active.get(key);
        if (previous) {
          notes.push({
            midiNote: previous.midiNote,
            velocity: previous.velocity,
            startTick: previous.startTick,
            endTick: Math.max(previous.startTick + 1, tick),
            channel: previous.channel,
          });
        }
        active.set(key, {
          startTick: tick,
          velocity: data2 / 127,
          midiNote: data1,
          channel,
        });
      } else if (command === 0x80 || (command === 0x90 && data2 === 0)) {
        const previous = active.get(key);
        if (previous) {
          notes.push({
            midiNote: previous.midiNote,
            velocity: previous.velocity,
            startTick: previous.startTick,
            endTick: Math.max(previous.startTick + 1, tick),
            channel: previous.channel,
          });
          active.delete(key);
        }
      }
    }

    for (const leftover of active.values()) {
      notes.push({
        midiNote: leftover.midiNote,
        velocity: leftover.velocity,
        startTick: leftover.startTick,
        endTick: leftover.startTick + ticksPerQuarter,
        channel: leftover.channel,
      });
    }
  }

  return {
    format,
    ticksPerQuarter,
    bpm: bpm > 0 ? bpm : DEFAULT_BPM,
    beats: beats > 0 ? beats : DEFAULT_BEATS,
    beatType: beatType > 0 ? beatType : DEFAULT_BEAT_TYPE,
    title: title || fallbackTitle?.trim() || 'Imported MIDI',
    notes: notes.sort((a, b) => a.startTick - b.startTick || a.midiNote - b.midiNote),
  };
}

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

function midiToPitchXml(midiNote: number): string {
  const pc = ((midiNote % 12) + 12) % 12;
  const octave = Math.floor(midiNote / 12) - 1;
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

interface QuantizedNote {
  midiNote: number;
  startDiv: number;
  durationDiv: number;
  staff: 1 | 2;
  velocity: number;
}

const MAX_SONG_MEASURES = 96;
const DRUM_CHANNEL = 9;
const MAX_RIGHT_HAND_CHORD = 3;
const MAX_LEFT_HAND_CHORD = 2;

interface ChordEvent {
  startDiv: number;
  durationDiv: number;
  midiNotes: number[];
}

function assignVoices(chords: ChordEvent[]): ChordEvent[][] {
  const voices: ChordEvent[][] = [];
  const voiceEnds: number[] = [];

  for (const chord of chords) {
    let placed = false;
    for (let i = 0; i < voices.length; i += 1) {
      if ((voiceEnds[i] ?? 0) <= chord.startDiv) {
        voices[i]!.push(chord);
        voiceEnds[i] = chord.startDiv + chord.durationDiv;
        placed = true;
        break;
      }
    }
    if (!placed) {
      voices.push([chord]);
      voiceEnds.push(chord.startDiv + chord.durationDiv);
    }
  }

  return voices;
}

function writeNoteXml(
  midiNote: number,
  durationDiv: number,
  staff: 1 | 2,
  voice: number,
  chord: boolean,
): string {
  const { type, dots } = durationType(durationDiv);
  const dotXml = dots > 0 && typeDivisions(type, dots) === durationDiv ? '<dot/>' : '';
  return [
    '<note>',
    chord ? '<chord/>' : '',
    midiToPitchXml(midiNote),
    `<duration>${durationDiv}</duration>`,
    `<voice>${voice}</voice>`,
    `<type>${type}</type>`,
    dotXml,
    `<staff>${staff}</staff>`,
    '</note>',
  ].join('');
}

function writeRestXml(durationDiv: number, staff: 1 | 2, voice: number): string {
  if (durationDiv <= 0) {
    return '';
  }

  let remaining = durationDiv;
  let xml = '';
  while (remaining > 0) {
    const { type, dots } = durationType(remaining);
    let chunk = typeDivisions(type, dots);
    if (chunk <= 0 || chunk > remaining) {
      chunk = remaining;
    }
    const useDots = dots > 0 && chunk === typeDivisions(type, dots);
    xml += `<note><rest/><duration>${chunk}</duration><voice>${voice}</voice><type>${type}</type>${
      useDots ? '<dot/>' : ''
    }<staff>${staff}</staff></note>`;
    remaining -= chunk;
  }
  return xml;
}

function writeVoiceXml(
  chords: ChordEvent[],
  measureStartDiv: number,
  measureDivisions: number,
  staff: 1 | 2,
  voice: number,
): { xml: string; lengthDiv: number } {
  let cursor = 0;
  let xml = '';

  for (const chord of chords) {
    const localStart = chord.startDiv - measureStartDiv;
    if (localStart > cursor) {
      xml += writeRestXml(localStart - cursor, staff, voice);
      cursor = localStart;
    }
    const duration = Math.max(1, Math.min(chord.durationDiv, measureDivisions - localStart));
    chord.midiNotes.forEach((midiNote, index) => {
      xml += writeNoteXml(midiNote, duration, staff, voice, index > 0);
    });
    cursor = localStart + duration;
  }

  if (cursor < measureDivisions) {
    xml += writeRestXml(measureDivisions - cursor, staff, voice);
    cursor = measureDivisions;
  }

  return { xml, lengthDiv: cursor };
}

function selectPianoNotes(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  const melodic = notes.filter((note) => note.channel !== DRUM_CHANNEL);
  return melodic.length > 0 ? melodic : notes;
}

function trimLeadingEmptyMeasures(
  notes: MidiNoteEvent[],
  ticksPerQuarter: number,
  beats: number,
  beatType: number,
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return notes;
  }
  const ticksPerMeasure = Math.max(1, ticksPerQuarter * beats * (4 / beatType));
  const firstNoteTick = notes.reduce((min, note) => Math.min(min, note.startTick), Number.POSITIVE_INFINITY);
  if (!Number.isFinite(firstNoteTick) || firstNoteTick < ticksPerMeasure) {
    return notes;
  }
  const shift = Math.floor(firstNoteTick / ticksPerMeasure) * ticksPerMeasure;
  return notes.map((note) => ({
    ...note,
    startTick: Math.max(0, note.startTick - shift),
    endTick: Math.max(1, note.endTick - shift),
  }));
}

function quantizeNotes(notes: MidiNoteEvent[], ticksPerQuarter: number): QuantizedNote[] {
  const sixteenthTicks = ticksPerQuarter / XML_DIVISIONS;
  return notes.map((note) => {
    const startDiv = Math.max(0, Math.round(note.startTick / sixteenthTicks));
    const endDiv = Math.max(startDiv + 1, Math.round(note.endTick / sixteenthTicks));
    return {
      midiNote: note.midiNote,
      startDiv,
      durationDiv: endDiv - startDiv,
      staff: note.midiNote >= 60 ? 1 : 2,
      velocity: note.velocity,
    };
  });
}

function dedupeAndCapChordDensity(notes: QuantizedNote[]): QuantizedNote[] {
  const bestByPitch = new Map<string, QuantizedNote>();
  for (const note of notes) {
    const key = `${note.staff}:${note.startDiv}:${note.midiNote}`;
    const previous = bestByPitch.get(key);
    if (
      !previous ||
      note.durationDiv > previous.durationDiv ||
      (note.durationDiv === previous.durationDiv && note.velocity > previous.velocity)
    ) {
      bestByPitch.set(key, note);
    }
  }

  const byOnset = new Map<string, QuantizedNote[]>();
  for (const note of bestByPitch.values()) {
    const key = `${note.staff}:${note.startDiv}`;
    const group = byOnset.get(key) ?? [];
    group.push(note);
    byOnset.set(key, group);
  }

  const capped: QuantizedNote[] = [];
  for (const group of byOnset.values()) {
    const staff = group[0]?.staff ?? 1;
    if (staff === 1) {
      group.sort((a, b) => b.midiNote - a.midiNote);
      capped.push(...group.slice(0, MAX_RIGHT_HAND_CHORD));
    } else {
      group.sort((a, b) => a.midiNote - b.midiNote);
      capped.push(...group.slice(0, MAX_LEFT_HAND_CHORD));
    }
  }
  return capped;
}

function splitAcrossMeasures(notes: QuantizedNote[], measureDivisions: number): QuantizedNote[] {
  const split: QuantizedNote[] = [];
  for (const note of notes) {
    let remaining = note.durationDiv;
    let start = note.startDiv;
    while (remaining > 0) {
      const measureEnd = (Math.floor(start / measureDivisions) + 1) * measureDivisions;
      const duration = Math.min(remaining, measureEnd - start);
      split.push({ ...note, startDiv: start, durationDiv: duration });
      start += duration;
      remaining -= duration;
    }
  }
  return split;
}

function groupChords(notes: QuantizedNote[]): ChordEvent[] {
  const groups = new Map<string, ChordEvent>();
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

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function convertMidiBufferToMusicXml(buffer: ArrayBuffer, fallbackTitle?: string): string {
  const parsed = parseMidiBuffer(buffer, fallbackTitle);
  const measureDivisions = Math.max(
    1,
    Math.round(parsed.beats * XML_DIVISIONS * (4 / parsed.beatType)),
  );
  const pianoNotes = trimLeadingEmptyMeasures(
    selectPianoNotes(parsed.notes),
    parsed.ticksPerQuarter,
    parsed.beats,
    parsed.beatType,
  );
  const quantized = dedupeAndCapChordDensity(
    splitAcrossMeasures(quantizeNotes(pianoNotes, parsed.ticksPerQuarter), measureDivisions),
  ).filter((note) => note.startDiv < MAX_SONG_MEASURES * measureDivisions);
  const lastDiv = quantized.reduce(
    (max, note) => Math.max(max, note.startDiv + note.durationDiv),
    measureDivisions,
  );
  const measureCount = Math.min(
    MAX_SONG_MEASURES,
    Math.max(1, Math.ceil(lastDiv / measureDivisions)),
  );
  const measuresXml: string[] = [];
  for (let measureIndex = 0; measureIndex < measureCount; measureIndex += 1) {
    const measureStart = measureIndex * measureDivisions;
    const measureNotes = quantized.filter(
      (note) => note.startDiv >= measureStart && note.startDiv < measureStart + measureDivisions,
    );
    const right = groupChords(measureNotes.filter((note) => note.staff === 1));
    const left = groupChords(measureNotes.filter((note) => note.staff === 2));

    let body = '';
    if (measureIndex === 0) {
      body += [
        '<attributes>',
        `<divisions>${XML_DIVISIONS}</divisions>`,
        '<key><fifths>0</fifths></key>',
        `<time><beats>${parsed.beats}</beats><beat-type>${parsed.beatType}</beat-type></time>`,
        '<staves>2</staves>',
        '<clef number="1"><sign>G</sign><line>2</line></clef>',
        '<clef number="2"><sign>F</sign><line>4</line></clef>',
        '</attributes>',
        '<direction placement="above">',
        '<direction-type><metronome><beat-unit>quarter</beat-unit>',
        `<per-minute>${parsed.bpm}</per-minute></metronome></direction-type>`,
        `<sound tempo="${parsed.bpm}"/>`,
        '</direction>',
      ].join('');
    }

    const rightVoices = assignVoices(right);
    if (rightVoices.length === 0) {
      body += writeRestXml(measureDivisions, 1, 1);
    } else {
      rightVoices.forEach((voiceChords, index) => {
        if (index > 0) {
          body += `<backup><duration>${measureDivisions}</duration></backup>`;
        }
        body += writeVoiceXml(voiceChords, measureStart, measureDivisions, 1, index + 1).xml;
      });
    }

    body += `<backup><duration>${measureDivisions}</duration></backup>`;

    const leftVoices = assignVoices(left);
    if (leftVoices.length === 0) {
      body += writeRestXml(measureDivisions, 2, rightVoices.length + 1);
    } else {
      leftVoices.forEach((voiceChords, index) => {
        if (index > 0) {
          body += `<backup><duration>${measureDivisions}</duration></backup>`;
        }
        body += writeVoiceXml(
          voiceChords,
          measureStart,
          measureDivisions,
          2,
          rightVoices.length + index + 1,
        ).xml;
      });
    }

    measuresXml.push(`<measure number="${measureIndex + 1}">${body}</measure>`);
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<score-partwise version="4.0">',
    `<work><work-title>${escapeXml(parsed.title)}</work-title></work>`,
    '<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>',
    `<part id="P1">${measuresXml.join('')}</part>`,
    '</score-partwise>',
  ].join('');
}

function extensionOf(fileName: string): string {
  const match = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match?.[1] ?? '';
}

function detectFormat(
  fileName: string,
  buffer: ArrayBuffer,
): 'musicxml' | 'mxl' | 'midi' {
  const ext = extensionOf(fileName);
  if (ext === 'mxl') return 'mxl';
  if (ext === 'mid' || ext === 'midi') return 'midi';
  if (ext === 'musicxml' || ext === 'xml') return 'musicxml';

  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return 'mxl';
  }
  if (bytes.length >= 4 && readAscii(bytes, 0, 4) === MIDI_HEADER_SIG) {
    return 'midi';
  }
  return 'musicxml';
}

function titleFromXml(xmlText: string, fallback: string): string {
  const work = xmlText.match(/<work-title[^>]*>([^<]+)<\/work-title>/i)?.[1]?.trim();
  const movement = xmlText.match(/<movement-title[^>]*>([^<]+)<\/movement-title>/i)?.[1]?.trim();
  return work || movement || fallback;
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Song';
}

export async function importSongFileToMusicXml(
  fileName: string,
  buffer: ArrayBuffer,
): Promise<{ title: string; format: 'musicxml' | 'mxl' | 'midi'; xmlText: string }> {
  const format = detectFormat(fileName, buffer);
  const fallbackTitle = titleFromFileName(fileName);

  if (format === 'mxl') {
    const xmlText = await extractMxlToMusicXml(buffer);
    return { title: titleFromXml(xmlText, fallbackTitle), format, xmlText };
  }

  if (format === 'midi') {
    const xmlText = convertMidiBufferToMusicXml(buffer, fallbackTitle);
    return { title: titleFromXml(xmlText, fallbackTitle), format, xmlText };
  }

  const xmlText = decodeUtf8(new Uint8Array(buffer));
  return { title: titleFromXml(xmlText, fallbackTitle), format: 'musicxml', xmlText };
}
