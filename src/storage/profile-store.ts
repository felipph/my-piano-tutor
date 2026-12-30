import type {
  CompositionDocument,
  ConcertReplayRecord,
  DifficultyLevel,
  PerformanceRank,
  PlayerProfile,
  SensoryPreferences,
  StoredCustomSong,
} from '@/types/music';

export const DEFAULT_SENSORY_PREFERENCES: SensoryPreferences = {
  notationMode: 'cde',
  themeMode: 'arcade',
  keyboardLayout: '61-key',
  readingAidMode: 'ledger-only',
  practiceMode: 'performance',
  audioGuideMode: 'guide-and-backing',
  synthMuted: false,
  metronomeEnabled: true,
};

export interface PersonalBestEntry {
  key: string;
  profileId: string;
  songId: string;
  level: DifficultyLevel;
  score: number;
  rank: PerformanceRank;
  accuracyPercent: number;
  maxStreak: number;
  updatedAt: number;
}

const DB_NAME = 'my-piano-tutor-v2';
const DB_VERSION = 2;
const ACTIVE_PROFILE_KEY = 'mpt_active_profile';

const STORE_PROFILES = 'profiles';
const STORE_CUSTOM_SONGS = 'customSongs';
const STORE_PERSONAL_BESTS = 'personalBests';
const STORE_REPLAYS = 'replays';
const STORE_COMPOSITIONS = 'compositions';

type StoreName =
  | typeof STORE_PROFILES
  | typeof STORE_CUSTOM_SONGS
  | typeof STORE_PERSONAL_BESTS
  | typeof STORE_REPLAYS
  | typeof STORE_COMPOSITIONS;

interface ReplaySlot {
  key: string;
  replay: ConcertReplayRecord;
}

const memoryProfiles = new Map<string, PlayerProfile>();
const memoryCustomSongs = new Map<string, StoredCustomSong>();
const memoryPersonalBests = new Map<string, PersonalBestEntry>();
const memoryReplays = new Map<string, ConcertReplayRecord>();
const memoryCompositions = new Map<string, CompositionDocument>();

let memoryActiveProfileId: string | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;
let useMemoryFallback = typeof indexedDB === 'undefined';

function personalBestKey(profileId: string, songId: string, level: DifficultyLevel): string {
  return `${profileId}:${songId}:L${level}`;
}

function replayKey(profileId: string, songId: string, level: DifficultyLevel): string {
  return `${profileId}:${songId}:L${level}`;
}

function canUseLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        db.createObjectStore(STORE_PROFILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_SONGS)) {
        db.createObjectStore(STORE_CUSTOM_SONGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PERSONAL_BESTS)) {
        db.createObjectStore(STORE_PERSONAL_BESTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_REPLAYS)) {
        db.createObjectStore(STORE_REPLAYS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_COMPOSITIONS)) {
        const compositions = db.createObjectStore(STORE_COMPOSITIONS, { keyPath: 'id' });
        compositions.createIndex('profileId', 'profileId');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });

  return dbPromise;
}

async function withStore<T>(
  storeName: StoreName,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => Promise<T> | T,
): Promise<T> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, mode);
  const store = tx.objectStore(storeName);
  const result = await run(store);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
  return result;
}

async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  return withStore(storeName, 'readonly', (store) => requestToPromise(store.getAll() as IDBRequest<T[]>));
}

async function idbGet<T>(storeName: StoreName, key: string): Promise<T | undefined> {
  return withStore(storeName, 'readonly', (store) => requestToPromise(store.get(key) as IDBRequest<T | undefined>));
}

async function idbPut(storeName: StoreName, value: unknown): Promise<void> {
  await withStore(storeName, 'readwrite', (store) => requestToPromise(store.put(value)));
}

async function idbDelete(storeName: StoreName, key: string): Promise<void> {
  await withStore(storeName, 'readwrite', (store) => requestToPromise(store.delete(key)));
}

async function ensureBackend(): Promise<'idb' | 'memory'> {
  if (useMemoryFallback || typeof indexedDB === 'undefined') {
    useMemoryFallback = true;
    return 'memory';
  }
  try {
    await openDatabase();
    return 'idb';
  } catch {
    useMemoryFallback = true;
    return 'memory';
  }
}

export async function listProfiles(): Promise<PlayerProfile[]> {
  if ((await ensureBackend()) === 'memory') {
    return [...memoryProfiles.values()];
  }
  return idbGetAll<PlayerProfile>(STORE_PROFILES);
}

export async function saveProfile(profile: PlayerProfile): Promise<void> {
  if ((await ensureBackend()) === 'memory') {
    memoryProfiles.set(profile.id, profile);
    return;
  }
  await idbPut(STORE_PROFILES, profile);
}

export async function deleteProfile(profileId: string): Promise<void> {
  if ((await ensureBackend()) === 'memory') {
    memoryProfiles.delete(profileId);
  } else {
    await idbDelete(STORE_PROFILES, profileId);
  }
  if (getActiveProfileId() === profileId) {
    setActiveProfileId(null);
  }
}

export async function updateProfilePreferences(
  profileId: string,
  patch: Partial<SensoryPreferences>,
): Promise<PlayerProfile | null> {
  const profiles = await listProfiles();
  const current = profiles.find((profile) => profile.id === profileId);
  if (!current) return null;

  const updated: PlayerProfile = {
    ...current,
    preferences: {
      ...current.preferences,
      ...patch,
    },
  };
  await saveProfile(updated);
  return updated;
}

export function getActiveProfileId(): string | null {
  if (canUseLocalStorage()) {
    try {
      return localStorage.getItem(ACTIVE_PROFILE_KEY);
    } catch {
      return memoryActiveProfileId;
    }
  }
  return memoryActiveProfileId;
}

export function setActiveProfileId(profileId: string | null): void {
  memoryActiveProfileId = profileId;
  if (!canUseLocalStorage()) return;
  try {
    if (profileId === null) {
      localStorage.removeItem(ACTIVE_PROFILE_KEY);
    } else {
      localStorage.setItem(ACTIVE_PROFILE_KEY, profileId);
    }
  } catch {
    // Memory fallback already updated.
  }
}

export async function listCustomSongs(profileId: string): Promise<StoredCustomSong[]> {
  const songs =
    (await ensureBackend()) === 'memory'
      ? [...memoryCustomSongs.values()]
      : await idbGetAll<StoredCustomSong>(STORE_CUSTOM_SONGS);
  return songs.filter((song) => song.profileId === profileId);
}

export async function saveCustomSong(song: StoredCustomSong): Promise<void> {
  if ((await ensureBackend()) === 'memory') {
    memoryCustomSongs.set(song.id, song);
    return;
  }
  await idbPut(STORE_CUSTOM_SONGS, song);
}

export async function deleteCustomSong(songId: string): Promise<void> {
  if ((await ensureBackend()) === 'memory') {
    memoryCustomSongs.delete(songId);
    return;
  }
  await idbDelete(STORE_CUSTOM_SONGS, songId);
}

export async function recordPersonalBest(
  entry: Omit<PersonalBestEntry, 'key' | 'updatedAt'>,
): Promise<{ isNewBest: boolean; best: PersonalBestEntry }> {
  const key = personalBestKey(entry.profileId, entry.songId, entry.level);
  const previous =
    (await ensureBackend()) === 'memory'
      ? memoryPersonalBests.get(key)
      : await idbGet<PersonalBestEntry>(STORE_PERSONAL_BESTS, key);

  if (previous && entry.score < previous.score) {
    return { isNewBest: false, best: previous };
  }

  const best: PersonalBestEntry = {
    ...entry,
    key,
    updatedAt: Date.now(),
  };

  if ((await ensureBackend()) === 'memory') {
    memoryPersonalBests.set(key, best);
  } else {
    await idbPut(STORE_PERSONAL_BESTS, best);
  }

  return {
    isNewBest: !previous || entry.score > previous.score,
    best,
  };
}

export async function listPersonalBests(profileId: string): Promise<Record<string, PersonalBestEntry>> {
  const entries =
    (await ensureBackend()) === 'memory'
      ? [...memoryPersonalBests.values()]
      : await idbGetAll<PersonalBestEntry>(STORE_PERSONAL_BESTS);

  const result: Record<string, PersonalBestEntry> = {};
  for (const entry of entries) {
    if (entry.profileId !== profileId) continue;
    result[`${entry.songId}:L${entry.level}`] = entry;
  }
  return result;
}

export async function saveConcertReplay(replay: ConcertReplayRecord): Promise<void> {
  const key = replayKey(replay.profileId, replay.songId, replay.level);
  const previous = await getBestConcertReplay(replay.profileId, replay.songId, replay.level);
  if (previous && replay.score < previous.score) {
    return;
  }

  if ((await ensureBackend()) === 'memory') {
    memoryReplays.set(key, replay);
    return;
  }
  const slot: ReplaySlot = { key, replay };
  await idbPut(STORE_REPLAYS, slot);
}

export async function getBestConcertReplay(
  profileId: string,
  songId: string,
  level: DifficultyLevel,
): Promise<ConcertReplayRecord | null> {
  const key = replayKey(profileId, songId, level);
  if ((await ensureBackend()) === 'memory') {
    return memoryReplays.get(key) ?? null;
  }
  const slot = await idbGet<ReplaySlot>(STORE_REPLAYS, key);
  return slot?.replay ?? null;
}

function cloneComposition(doc: CompositionDocument): CompositionDocument {
  return structuredClone(doc);
}

function freshCompositionId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function readAllCompositions(): Promise<CompositionDocument[]> {
  if ((await ensureBackend()) === 'memory') {
    return [...memoryCompositions.values()].map(cloneComposition);
  }
  const docs = await idbGetAll<CompositionDocument>(STORE_COMPOSITIONS);
  return docs.map(cloneComposition);
}

export async function listCompositions(profileId: string): Promise<CompositionDocument[]> {
  const docs = await readAllCompositions();
  return docs
    .filter((doc) => doc.profileId === profileId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getCompositionById(compositionId: string): Promise<CompositionDocument | null> {
  if ((await ensureBackend()) === 'memory') {
    const doc = memoryCompositions.get(compositionId);
    return doc ? cloneComposition(doc) : null;
  }
  const doc = await idbGet<CompositionDocument>(STORE_COMPOSITIONS, compositionId);
  return doc ? cloneComposition(doc) : null;
}

export async function saveComposition(doc: CompositionDocument): Promise<void> {
  const stored = cloneComposition({
    ...doc,
    updatedAt: doc.updatedAt || Date.now(),
  });
  if ((await ensureBackend()) === 'memory') {
    memoryCompositions.set(stored.id, stored);
    return;
  }
  await idbPut(STORE_COMPOSITIONS, stored);
}

export async function deleteComposition(compositionId: string): Promise<void> {
  if ((await ensureBackend()) === 'memory') {
    memoryCompositions.delete(compositionId);
    return;
  }
  await idbDelete(STORE_COMPOSITIONS, compositionId);
}

export async function duplicateComposition(compositionId: string): Promise<CompositionDocument | null> {
  const original = await getCompositionById(compositionId);
  if (!original) return null;

  const now = Date.now();
  const copy: CompositionDocument = {
    ...cloneComposition(original),
    id: freshCompositionId('composition'),
    title: `${original.title} (Cópia)`,
    createdAt: now,
    updatedAt: now,
    tracks: original.tracks.map((track) => ({
      ...track,
      id: freshCompositionId('track'),
      notes: track.notes.map((note) => ({
        ...note,
        id: freshCompositionId('note'),
      })),
    })),
  };

  await saveComposition(copy);
  return cloneComposition(copy);
}
