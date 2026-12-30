import { beforeEach, describe, expect, it } from 'vitest';
import { MELODY_PRESETS, SecretMelodyMatcher } from '@/auth/secret-melody';
import {
  DEFAULT_SENSORY_PREFERENCES,
  deleteCustomSong,
  deleteProfile,
  getBestConcertReplay,
  listCustomSongs,
  listPersonalBests,
  listProfiles,
  recordPersonalBest,
  saveConcertReplay,
  saveCustomSong,
  saveProfile,
  setActiveProfileId,
  updateProfilePreferences,
} from '@/storage/profile-store';
import type { ConcertReplayRecord, PlayerProfile, StoredCustomSong } from '@/types/music';

const SARIAS_SONG = MELODY_PRESETS.find((preset) => preset.id === 'sarias-song')!.pitchClasses;

function note(midiNote: number, timestampMs: number) {
  return {
    midiNote,
    pitchClass: midiNote % 12,
    timestampMs,
  };
}

function makeProfile(id: string): PlayerProfile {
  return {
    id,
    name: 'Herói do Piano',
    avatarId: 'ocarina-hero',
    secretMelodyPitchClasses: [...SARIAS_SONG],
    preferences: { ...DEFAULT_SENSORY_PREFERENCES },
    createdAt: 1_700_000_000_000,
  };
}

describe('SecretMelodyMatcher', () => {
  let matcher: SecretMelodyMatcher;

  beforeEach(() => {
    matcher = new SecretMelodyMatcher();
  });

  it("unlocks Saria's Song across mixed octaves", () => {
    const sequence = [
      note(53, 0), // F3
      note(81, 200), // A5
      note(71, 400), // B4
      note(65, 600), // F4
      note(57, 800), // A3
      note(83, 1000), // B5
    ];

    const results = sequence.map((event) => matcher.pushNote(event, SARIAS_SONG));
    expect(results.slice(0, 5).every((result) => result.status === 'progress')).toBe(true);
    expect(results[5]).toEqual({
      status: 'unlocked',
      enteredPitchClasses: [5, 9, 11, 5, 9, 11],
    });
    expect(matcher.getEnteredPitchClasses()).toEqual([]);
  });

  it('ignores acoustic resonance of the same pitch class within 180ms', () => {
    expect(matcher.pushNote(note(65, 0), SARIAS_SONG).status).toBe('progress');
    const ignored = matcher.pushNote(note(77, 120), SARIAS_SONG); // F5 resonance
    expect(ignored).toEqual({ status: 'ignored', enteredPitchClasses: [5] });
    expect(matcher.getEnteredPitchClasses()).toEqual([5]);

    const accepted = matcher.pushNote(note(69, 200), SARIAS_SONG); // A4
    expect(accepted).toEqual({ status: 'progress', enteredPitchClasses: [5, 9] });
  });

  it('clears a stale half-entered melody after 4000ms of idle time', () => {
    matcher.pushNote(note(65, 0), SARIAS_SONG);
    matcher.pushNote(note(69, 250), SARIAS_SONG);
    expect(matcher.getEnteredPitchClasses()).toEqual([5, 9]);

    const restarted = matcher.pushNote(note(71, 4300), SARIAS_SONG);
    expect(restarted).toEqual({ status: 'progress', enteredPitchClasses: [11] });
    expect(matcher.getEnteredPitchClasses()).toEqual([11]);
  });

  it('resets the buffer when C2 is played after at least one note', () => {
    matcher.pushNote(note(65, 0), SARIAS_SONG);
    matcher.pushNote(note(69, 200), SARIAS_SONG);

    const reset = matcher.pushNote(note(36, 400), SARIAS_SONG);
    expect(reset).toEqual({ status: 'reset', enteredPitchClasses: [] });
    expect(matcher.getEnteredPitchClasses()).toEqual([]);
  });

  it('treats C2 as a melody note when the next expected pitch class is C', () => {
    const hero = MELODY_PRESETS.find((preset) => preset.id === 'hero-triad')!.pitchClasses;
    const first = matcher.pushNote(note(36, 0), hero);
    expect(first).toEqual({ status: 'progress', enteredPitchClasses: [0] });
  });

  it('returns mismatch and clears the buffer so the player can retry', () => {
    const wrongEnding = [
      note(65, 0),
      note(69, 200),
      note(71, 400),
      note(65, 600),
      note(69, 800),
      note(60, 1000), // C4 instead of B
    ];
    const results = wrongEnding.map((event) => matcher.pushNote(event, SARIAS_SONG));
    expect(results[5]).toEqual({
      status: 'mismatch',
      enteredPitchClasses: [5, 9, 11, 5, 9, 0],
    });
    expect(matcher.getEnteredPitchClasses()).toEqual([]);

    const retry = matcher.pushNote(note(65, 1200), SARIAS_SONG);
    expect(retry).toEqual({ status: 'progress', enteredPitchClasses: [5] });
  });

  it('records a new 6-note password when no target melody is provided', () => {
    const sequence = [
      note(60, 0),
      note(64, 200),
      note(67, 400),
      note(72, 600),
      note(67, 800),
      note(64, 1000),
    ];
    const results = sequence.map((event) => matcher.pushNote(event));
    expect(results[5]).toEqual({
      status: 'unlocked',
      enteredPitchClasses: [0, 4, 7, 0, 7, 4],
    });
    expect(matcher.getEnteredPitchClasses()).toEqual([]);
  });
});

describe('profile-store', () => {
  const profileId = 'profile-secret-melody-test';

  beforeEach(async () => {
    setActiveProfileId(null);
    await deleteProfile(profileId);
    await deleteCustomSong('custom-song-1');
  });

  it('creates and lists player profiles', async () => {
    const profile = makeProfile(profileId);
    await saveProfile(profile);

    const profiles = await listProfiles();
    expect(profiles.some((entry) => entry.id === profileId)).toBe(true);
    expect(profiles.find((entry) => entry.id === profileId)?.name).toBe('Herói do Piano');
  });

  it('updates sensory preferences for an existing profile', async () => {
    await saveProfile(makeProfile(profileId));

    const updated = await updateProfilePreferences(profileId, {
      themeMode: 'zen',
      metronomeEnabled: false,
    });

    expect(updated?.preferences.themeMode).toBe('zen');
    expect(updated?.preferences.metronomeEnabled).toBe(false);
    expect(updated?.preferences.notationMode).toBe('cde');

    const missing = await updateProfilePreferences('missing-profile', { synthMuted: true });
    expect(missing).toBeNull();
  });

  it('saves, lists, and deletes custom songs for a profile', async () => {
    const song: StoredCustomSong = {
      id: 'custom-song-1',
      profileId,
      title: 'Minha Partitura',
      subtitle: 'Importada',
      format: 'musicxml',
      xmlText: '<score-partwise />',
      addedAt: 42,
    };

    await saveCustomSong(song);
    expect(await listCustomSongs(profileId)).toEqual([song]);
    expect(await listCustomSongs('other-profile')).toEqual([]);

    await deleteCustomSong(song.id);
    expect(await listCustomSongs(profileId)).toEqual([]);
  });

  it('records a personal best and keeps the higher score', async () => {
    const first = await recordPersonalBest({
      profileId,
      songId: 'lost-woods',
      level: 2,
      score: 1200,
      rank: 'A',
      accuracyPercent: 88,
      maxStreak: 14,
    });
    expect(first.isNewBest).toBe(true);
    expect(first.best.key).toBe(`${profileId}:lost-woods:L2`);

    const lower = await recordPersonalBest({
      profileId,
      songId: 'lost-woods',
      level: 2,
      score: 900,
      rank: 'B',
      accuracyPercent: 70,
      maxStreak: 8,
    });
    expect(lower.isNewBest).toBe(false);
    expect(lower.best.score).toBe(1200);

    const higher = await recordPersonalBest({
      profileId,
      songId: 'lost-woods',
      level: 2,
      score: 1800,
      rank: 'S',
      accuracyPercent: 95,
      maxStreak: 22,
    });
    expect(higher.isNewBest).toBe(true);
    expect(higher.best.score).toBe(1800);

    const listed = await listPersonalBests(profileId);
    expect(listed['lost-woods:L2']?.score).toBe(1800);
  });

  it('stores and returns the best concert replay for a song level', async () => {
    const weaker: ConcertReplayRecord = {
      id: 'replay-weak',
      profileId,
      songId: 'song-of-storms',
      songTitle: 'Song of Storms',
      level: 4,
      score: 1000,
      rank: 'B',
      accuracyPercent: 74,
      maxStreak: 9,
      recordedAt: 10,
      frames: [{ midiNote: 62, velocity: 0.8, songTimeMs: 0, durationMs: 200 }],
    };
    const stronger: ConcertReplayRecord = {
      ...weaker,
      id: 'replay-strong',
      score: 1600,
      rank: 'S',
      accuracyPercent: 96,
      maxStreak: 28,
      recordedAt: 20,
    };

    await saveConcertReplay(weaker);
    await saveConcertReplay(stronger);
    await saveConcertReplay({ ...weaker, id: 'replay-ignored', score: 800 });

    const best = await getBestConcertReplay(profileId, 'song-of-storms', 4);
    expect(best?.id).toBe('replay-strong');
    expect(best?.score).toBe(1600);
    expect(await getBestConcertReplay(profileId, 'lost-woods', 1)).toBeNull();
  });
});
