import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DifficultyLevel, ScoreNote } from '@/types/music';
import { parseMusicXmlToSong } from '@/engine';

const SONGS_DIR = path.join(process.cwd(), 'public/songs');
const LEVELS: DifficultyLevel[] = [1, 2, 3, 4];

function loadSeedXmlFiles(): Array<{ fileName: string; xmlText: string }> {
  return readdirSync(SONGS_DIR)
    .filter((fileName) => fileName.endsWith('.musicxml'))
    .sort()
    .map((fileName) => ({
      fileName,
      xmlText: readFileSync(path.join(SONGS_DIR, fileName), 'utf8'),
    }));
}

function allNotes(playableNotes: ScoreNote[], backingNotes: ScoreNote[]): ScoreNote[] {
  return [...playableNotes, ...backingNotes];
}

describe('seed song MusicXML integration', () => {
  const songs = loadSeedXmlFiles();

  it('loads the three seed arrangements from public/songs', () => {
    expect(songs).toHaveLength(3);
    expect(songs.map((song) => song.fileName)).toEqual([
      'lost-woods.musicxml',
      'song-of-storms.musicxml',
      'zeldas-lullaby.musicxml',
    ]);
  });

  it.each(songs)('parses $fileName across levels 1-4', ({ fileName, xmlText }) => {
    const songId = fileName.replace(/\.musicxml$/, '');

    for (const level of LEVELS) {
      const song = parseMusicXmlToSong(xmlText, { id: songId, level, layout: '61-key' });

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
});
