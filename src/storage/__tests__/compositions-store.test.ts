import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteComposition,
  duplicateComposition,
  getCompositionById,
  listCompositions,
  saveComposition,
} from '@/storage/profile-store';
import type { CompositionDocument } from '@/types/music';

const PROFILE_A = 'profile-compositions-a';
const PROFILE_B = 'profile-compositions-b';

function makeComposition(
  overrides: Partial<CompositionDocument> & Pick<CompositionDocument, 'id' | 'profileId' | 'title' | 'updatedAt'>,
): CompositionDocument {
  return {
    bpm: 120,
    timeSignature: { beats: 4, beatType: 4 },
    measureCount: 8,
    gridSubdivision: 2,
    createdAt: overrides.updatedAt,
    tracks: [
      {
        id: `${overrides.id}-track`,
        name: 'Piano',
        instrument: 'piano',
        color: '#10b981',
        volume: 0.9,
        muted: false,
        solo: false,
        notes: [
          {
            id: `${overrides.id}-note`,
            midiNote: 60,
            startBeat: 0,
            durationBeats: 1,
            velocity: 0.8,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('compositions store', () => {
  beforeEach(async () => {
    const existing = [
      ...(await listCompositions(PROFILE_A)),
      ...(await listCompositions(PROFILE_B)),
    ];
    await Promise.all(existing.map((doc) => deleteComposition(doc.id)));
  });

  it('saves compositions, lists them by updatedAt desc, and isolates profiles', async () => {
    await saveComposition(
      makeComposition({
        id: 'comp-old',
        profileId: PROFILE_A,
        title: 'Antiga',
        updatedAt: 100,
      }),
    );
    await saveComposition(
      makeComposition({
        id: 'comp-new',
        profileId: PROFILE_A,
        title: 'Nova',
        updatedAt: 300,
      }),
    );
    await saveComposition(
      makeComposition({
        id: 'comp-other',
        profileId: PROFILE_B,
        title: 'Outro perfil',
        updatedAt: 400,
      }),
    );

    const listed = await listCompositions(PROFILE_A);
    expect(listed.map((doc) => doc.id)).toEqual(['comp-new', 'comp-old']);
    expect(listed.every((doc) => doc.profileId === PROFILE_A)).toBe(true);

    listed[0].title = 'Mutação indevida';
    const reloaded = await getCompositionById('comp-new');
    expect(reloaded?.title).toBe('Nova');
  });

  it('overwrites an existing composition on auto-save', async () => {
    await saveComposition(
      makeComposition({
        id: 'comp-edit',
        profileId: PROFILE_A,
        title: 'Rascunho',
        updatedAt: 10,
      }),
    );

    await saveComposition(
      makeComposition({
        id: 'comp-edit',
        profileId: PROFILE_A,
        title: 'Rascunho salvo',
        updatedAt: 20,
        bpm: 132,
      }),
    );

    const listed = await listCompositions(PROFILE_A);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.title).toBe('Rascunho salvo');
    expect(listed[0]?.bpm).toBe(132);
    expect(listed[0]?.updatedAt).toBe(20);
  });

  it('duplicates a composition with fresh ids and a (Cópia) title', async () => {
    const original = makeComposition({
      id: 'comp-source',
      profileId: PROFILE_A,
      title: 'Tema do Bosque',
      updatedAt: 50,
    });
    await saveComposition(original);

    const copy = await duplicateComposition('comp-source');
    expect(copy).not.toBeNull();
    expect(copy?.id).not.toBe(original.id);
    expect(copy?.title).toBe('Tema do Bosque (Cópia)');
    expect(copy?.profileId).toBe(PROFILE_A);
    expect(copy?.tracks[0]?.id).not.toBe(original.tracks[0]?.id);
    expect(copy?.tracks[0]?.notes[0]?.id).not.toBe(original.tracks[0]?.notes[0]?.id);
    expect(copy?.tracks[0]?.notes[0]?.midiNote).toBe(60);

    copy!.tracks[0]!.notes[0]!.midiNote = 72;
    const untouched = await getCompositionById('comp-source');
    expect(untouched?.tracks[0]?.notes[0]?.midiNote).toBe(60);

    const listed = await listCompositions(PROFILE_A);
    expect(listed).toHaveLength(2);
    expect(await duplicateComposition('missing-composition')).toBeNull();
  });

  it('deletes a composition without touching the others', async () => {
    await saveComposition(
      makeComposition({
        id: 'comp-keep',
        profileId: PROFILE_A,
        title: 'Manter',
        updatedAt: 1,
      }),
    );
    await saveComposition(
      makeComposition({
        id: 'comp-drop',
        profileId: PROFILE_A,
        title: 'Apagar',
        updatedAt: 2,
      }),
    );

    await deleteComposition('comp-drop');

    expect(await getCompositionById('comp-drop')).toBeNull();
    expect((await listCompositions(PROFILE_A)).map((doc) => doc.id)).toEqual(['comp-keep']);
  });
});
