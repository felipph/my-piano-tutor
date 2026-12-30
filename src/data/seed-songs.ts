import type { SeedSongMeta } from '@/types/music';

export const SEED_SONGS: SeedSongMeta[] = [
  {
    id: 'lost-woods',
    title: "Lost Woods (Saria's Song)",
    subtitle: 'The Legend of Zelda: Ocarina of Time',
    franchise: 'The Legend of Zelda',
    bpm: 132,
    timeSignatureLabel: '4/4',
    xmlUrl: '/songs/lost-woods.musicxml',
    accentColor: '#10b981',
    baseDifficultyLabel: 'Aventura • Ritmo Vivo',
  },
  {
    id: 'zeldas-lullaby',
    title: "Zelda's Lullaby",
    subtitle: 'The Legend of Zelda: Ocarina of Time',
    franchise: 'The Legend of Zelda',
    bpm: 108,
    timeSignatureLabel: '3/4',
    xmlUrl: '/songs/zeldas-lullaby.musicxml',
    accentColor: '#38bdf8',
    baseDifficultyLabel: 'Melódico • Valsa 3/4',
  },
  {
    id: 'song-of-storms',
    title: 'Song of Storms',
    subtitle: 'The Legend of Zelda: Ocarina of Time',
    franchise: 'The Legend of Zelda',
    bpm: 144,
    timeSignatureLabel: '3/4',
    xmlUrl: '/songs/song-of-storms.musicxml',
    accentColor: '#a855f7',
    baseDifficultyLabel: 'Energético • Moinho',
  },
];

export function findSeedSongById(id: string): SeedSongMeta {
  const song = SEED_SONGS.find((entry) => entry.id === id);
  if (!song) {
    throw new Error(`Unknown seed song: ${id}`);
  }
  return song;
}
