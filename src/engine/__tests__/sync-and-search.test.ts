import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as downloadSong } from '@/app/api/songs/download/route';
import { GET as searchSongs } from '@/app/api/songs/search/route';
import { convertMidiBufferToMusicXml, parseMusicXmlToSong, PianoSynth } from '@/engine';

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

function midiHeader(trackCount: number, ticksPerQuarter = 480): number[] {
  return [
    ...'MThd'.split('').map((ch) => ch.charCodeAt(0)),
    ...u32be(6),
    ...u16be(1),
    ...u16be(trackCount),
    ...u16be(ticksPerQuarter),
  ];
}

function buildDrumAndMelodyMidi(): ArrayBuffer {
  const ticks = 480;
  const melody = [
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
    ...encodeVarLen(ticks),
    0x80,
    60,
    0,
    0x00,
    0xff,
    0x2f,
    0x00,
  ];
  const drums = [
    0x00,
    0x99,
    36,
    120,
    ...encodeVarLen(ticks),
    0x89,
    36,
    0,
    0x00,
    0x99,
    38,
    110,
    ...encodeVarLen(ticks),
    0x89,
    38,
    0,
    0x00,
    0xff,
    0x2f,
    0x00,
  ];
  return Uint8Array.from([...midiHeader(2), ...buildMidiTrack(melody), ...buildMidiTrack(drums)])
    .buffer;
}

function buildLeadingSilenceMidi(): ArrayBuffer {
  const ticksPerQuarter = 480;
  const twoMeasures = ticksPerQuarter * 8;
  const track = [
    0x00,
    0xff,
    0x58,
    0x04,
    0x04,
    0x02,
    0x18,
    0x08,
    ...encodeVarLen(twoMeasures),
    0x90,
    64,
    96,
    ...encodeVarLen(ticksPerQuarter),
    0x80,
    64,
    0,
    0x00,
    0xff,
    0x2f,
    0x00,
  ];
  return Uint8Array.from([...midiHeader(1, ticksPerQuarter), ...buildMidiTrack(track)]).buffer;
}

const INCOMPLETE_MEASURE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Short Bar</work-title></work>
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction><sound tempo="120"/></direction>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration></note>
    </measure>
    <measure number="2">
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration></note>
    </measure>
  </part>
</score-partwise>`;

describe('PianoSynth hardware clock', () => {
  it('returns null until the audio context is running', () => {
    const synth = new PianoSynth();
    expect(synth.getHardwareTimeMs()).toBeNull();
  });
});

describe('MusicXML strict measure duration', () => {
  it('keeps incomplete regular measures aligned to the time signature', () => {
    const song = parseMusicXmlToSong(INCOMPLETE_MEASURE_XML, { id: 'short-bar', level: 4 });
    expect(song.measures).toHaveLength(2);
    expect(song.measures[0]?.endTimeMs).toBe(2000);
    expect(song.measures[1]?.startTimeMs).toBe(2000);
    expect(song.playableNotes.find((note) => note.midiNote === 62)?.startTimeMs).toBe(2000);
  });
});

describe('MIDI piano arranger', () => {
  it('skips channel 10 drum notes when melodic notes exist', () => {
    const xmlText = convertMidiBufferToMusicXml(buildDrumAndMelodyMidi(), 'Drum Filter');
    const song = parseMusicXmlToSong(xmlText, { id: 'drum-filter', level: 4 });
    expect(song.playableNotes.some((note) => note.midiNote === 60)).toBe(true);
    expect(song.playableNotes.some((note) => note.midiNote === 36)).toBe(false);
    expect(song.playableNotes.some((note) => note.midiNote === 38)).toBe(false);
  });

  it('trims leading empty measures so the first note starts in measure 1', () => {
    const xmlText = convertMidiBufferToMusicXml(buildLeadingSilenceMidi(), 'Trim Silence');
    const song = parseMusicXmlToSong(xmlText, { id: 'trim-silence', level: 4 });
    const first = song.playableNotes[0];
    expect(first?.midiNote).toBe(64);
    expect(first?.measureNumber).toBe(1);
    expect(first?.startTimeMs).toBe(0);
  });
});

describe('online song search API', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults empty queries and merges BitMidi plus Archive results', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('bitmidi.com/api/midi/search')) {
        expect(url).toContain(encodeURIComponent('zelda piano'));
        return new Response(
          JSON.stringify({
            result: {
              results: [
                {
                  id: 101,
                  name: 'lost_woods.mid',
                  downloadUrl: '/uploads/101.mid',
                  plays: 42,
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('archive.org/advancedsearch.php')) {
        return new Response(
          JSON.stringify({
            response: {
              docs: [{ identifier: 'oot-xml', title: 'Ocarina Suite', creator: ['Koji'] }],
            },
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const response = await searchSongs(new Request('http://localhost/api/songs/search?q='));
    const payload = (await response.json()) as {
      results: Array<{ id: string; title: string; source: string }>;
    };

    expect(response.status).toBe(200);
    expect(payload.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'bitmidi-101', title: 'lost woods', source: 'bitmidi' }),
        expect.objectContaining({ id: 'archive-oot-xml', title: 'Ocarina Suite', source: 'archive' }),
      ]),
    );
  });

  it('rejects unsafe download targets and serves allowed BitMidi files', async () => {
    const blocked = await downloadSong(
      new Request('http://localhost/api/songs/download?source=bitmidi&target=https://evil.example/x.mid'),
    );
    expect(blocked.status).toBe(400);

    const fetchMock = vi.fn(async () => new Response(Uint8Array.from([0x4d, 0x54, 0x68, 0x64]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const allowed = await downloadSong(
      new Request('http://localhost/api/songs/download?source=bitmidi&target=/uploads/101.mid'),
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('Content-Type')).toBe('audio/midi');
    expect(allowed.headers.get('X-Song-Filename')).toBe('101.mid');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://bitmidi.com/uploads/101.mid',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});
