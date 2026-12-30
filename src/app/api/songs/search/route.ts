import { NextResponse } from 'next/server';
import type { OnlineSongSearchResult } from '@/types/music';

const SEARCH_TIMEOUT_MS = 6500;
const DEFAULT_QUERY = 'zelda piano';

interface BitMidiSearchItem {
  id?: string | number;
  name?: string;
  downloadUrl?: string;
  plays?: number;
}

interface ArchiveSearchDoc {
  identifier?: string;
  title?: string;
  creator?: string | string[];
}

function cleanBitMidiTitle(name: string): string {
  return name.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').trim();
}

async function searchBitMidi(query: string): Promise<OnlineSongSearchResult[]> {
  const url = `https://bitmidi.com/api/midi/search?q=${encodeURIComponent(query)}&page=0&pageSize=14`;
  const response = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`BitMidi search failed with status ${response.status}`);
  }

  const data = (await response.json()) as {
    result?: { results?: BitMidiSearchItem[] };
  };
  const items = data.result?.results ?? [];

  return items
    .filter((item) => item.id !== undefined && item.downloadUrl)
    .map((item) => ({
      id: `bitmidi-${item.id}`,
      title: cleanBitMidiTitle(String(item.name ?? item.id)),
      source: 'bitmidi' as const,
      format: 'midi' as const,
      downloadTarget: String(item.downloadUrl),
      plays: typeof item.plays === 'number' ? item.plays : undefined,
    }));
}

async function searchInternetArchive(query: string): Promise<OnlineSongSearchResult[]> {
  const url =
    `https://archive.org/advancedsearch.php?q=(${encodeURIComponent(query)})+AND+format:(MusicXML+OR+MIDI)` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&rows=8&page=1&output=json`;
  const response = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Internet Archive search failed with status ${response.status}`);
  }

  const data = (await response.json()) as {
    response?: { docs?: ArchiveSearchDoc[] };
  };
  const docs = data.response?.docs ?? [];

  return docs
    .filter((doc) => Boolean(doc.identifier))
    .map((doc) => {
      const creator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
      return {
        id: `archive-${doc.identifier}`,
        title: String(doc.title || doc.identifier),
        source: 'archive' as const,
        format: 'musicxml' as const,
        downloadTarget: String(doc.identifier),
        creator: creator ? String(creator) : undefined,
      };
    });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const rawQuery = url.searchParams.get('q')?.trim() ?? '';
  const query = rawQuery.length >= 2 ? rawQuery : DEFAULT_QUERY;

  const settled = await Promise.allSettled([searchBitMidi(query), searchInternetArchive(query)]);
  const results: OnlineSongSearchResult[] = [];

  for (const entry of settled) {
    if (entry.status === 'fulfilled') {
      results.push(...entry.value);
    }
  }

  return NextResponse.json({ results }, { status: 200 });
}
