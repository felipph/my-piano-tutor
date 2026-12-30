import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEED_SONGS } from '@/data/seed-songs';
import type { DifficultyLevel, ScoreNote } from '@/types/music';
import { parseMusicXmlToSong } from '@/engine';

const LEVELS: DifficultyLevel[] = [1, 2, 3, 4];

function allNotes(playableNotes: ScoreNote[], backingNotes: ScoreNote[]): ScoreNote[] {
  return [...playableNotes, ...backingNotes];
}

function loadSeedSongXml(xmlUrl: string): string {
  const relative = xmlUrl.replace(/^\//, '');
  return readFileSync(path.join(process.cwd(), 'public', relative), 'utf8');
}

function rightHandMeasureNotes(notes: ScoreNote[], measureNumber: number): ScoreNote[] {
  return notes
    .filter((note) => note.hand === 'right' && note.measureNumber === measureNumber)
    .sort((a, b) => a.startTimeMs - b.startTimeMs || b.midiNote - a.midiNote);
}

describe('seed song MusicXML integration', () => {
  it('loads every arrangement listed in SEED_SONGS', () => {
    expect(SEED_SONGS).toHaveLength(14);
    for (const song of SEED_SONGS) {
      expect(song.xmlUrl.endsWith('.musicxml')).toBe(true);
      expect(loadSeedSongXml(song.xmlUrl).length).toBeGreaterThan(0);
    }
  });

  it.each(SEED_SONGS)('parses $id across levels 1-4', (seed) => {
    const xmlText = loadSeedSongXml(seed.xmlUrl);

    for (const level of LEVELS) {
      const song = parseMusicXmlToSong(xmlText, { id: seed.id, level, layout: '61-key' });

      expect(song.measures).toHaveLength(16);
      expect(song.playableNotes.length).toBeGreaterThan(0);

      if (level === 1 || level === 2) {
        expect(song.backingNotes.length).toBeGreaterThan(0);
      }

      for (const note of allNotes(song.playableNotes, song.backingNotes)) {
        expect(note.midiNote).toBeGreaterThanOrEqual(36);
        expect(note.midiNote).toBeLessThanOrEqual(96);
      }
    }
  });

  it.each(SEED_SONGS)('keeps exact bar durations for $id', (seed) => {
    const xmlText = loadSeedSongXml(seed.xmlUrl);
    const song = parseMusicXmlToSong(xmlText, { id: seed.id, level: 4, layout: '61-key' });
    const expectedBarMs =
      song.timeSignature.beats * (60000 / song.bpm) * (4 / song.timeSignature.beatType);

    expect(song.measures).toHaveLength(16);
    for (const [index, measure] of song.measures.entries()) {
      const barMs = measure.endTimeMs - measure.startTimeMs;
      expect(barMs).toBeCloseTo(expectedBarMs, 9);
      expect(measure.startTimeMs).toBeCloseTo(index * expectedBarMs, 9);
      expect(measure.endTimeMs).toBeCloseTo((index + 1) * expectedBarMs, 9);
    }
  });

  it('starts Lost Woods measure 3 on B4-G4-E4 without repeating B4-C5', () => {
    const xmlText = loadSeedSongXml('/songs/lost-woods.musicxml');
    const song = parseMusicXmlToSong(xmlText, { id: 'lost-woods', level: 4, layout: '61-key' });
    const notes = rightHandMeasureNotes(song.playableNotes, 3);
    const eighthMs = (60000 / song.bpm) * 0.5;
    const halfMs = (60000 / song.bpm) * 2;

    expect(notes.slice(0, 3).map((note) => note.midiNote)).toEqual([71, 67, 64]);
    expect(notes[0]?.durationMs).toBe(eighthMs);
    expect(notes[1]?.durationMs).toBe(eighthMs);
    expect(notes[2]?.durationMs).toBe(halfMs);
    expect(`${notes[0]?.midiNote}-${notes[1]?.midiNote}`).not.toBe('71-72');
  });

  it('starts Song of Storms measure 1 with D4-F4-D5 windmill rhythm', () => {
    const xmlText = loadSeedSongXml('/songs/song-of-storms.musicxml');
    const song = parseMusicXmlToSong(xmlText, { id: 'song-of-storms', level: 4, layout: '61-key' });
    const notes = rightHandMeasureNotes(song.playableNotes, 1);
    const eighthMs = (60000 / song.bpm) * 0.5;
    const halfMs = (60000 / song.bpm) * 2;

    expect(notes.slice(0, 3).map((note) => note.midiNote)).toEqual([62, 65, 74]);
    expect(notes[0]?.durationMs).toBe(eighthMs);
    expect(notes[1]?.durationMs).toBe(eighthMs);
    expect(notes[2]?.durationMs).toBe(halfMs);
  });
});
