import { NextResponse } from 'next/server';

const DOWNLOAD_TIMEOUT_MS = 10000;
const MAX_ARCHIVE_BYTES = 4 * 1024 * 1024;
const BITMIDI_PATH = /^\/uploads\/[\w.-]+\.mid$/i;
const BITMIDI_URL = /^https:\/\/bitmidi\.com(\/uploads\/[\w.-]+\.mid)$/i;
const ARCHIVE_IDENTIFIER = /^[\w.-]+$/;

interface ArchiveFile {
  name?: string;
  size?: string | number;
}

function jsonError(message: string, status: number): Response {
  return NextResponse.json({ error: message }, { status });
}

function bitmidiPathFromTarget(target: string): string | null {
  if (BITMIDI_PATH.test(target)) {
    return target;
  }
  const match = target.match(BITMIDI_URL);
  return match?.[1] ?? null;
}

function isExcludedArchiveXml(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    lower.endsWith('_meta.xml') ||
    lower.endsWith('_files.xml') ||
    lower.endsWith('_reviews.xml')
  );
}

function pickArchiveFile(files: ArchiveFile[]): ArchiveFile | null {
  const named = files.filter((file) => typeof file.name === 'string' && file.name.length > 0);

  const byExt = (predicate: (name: string) => boolean): ArchiveFile | undefined =>
    named.find((file) => predicate(file.name!.toLowerCase()));

  return (
    byExt((name) => name.endsWith('.mxl')) ??
    byExt((name) => name.endsWith('.musicxml')) ??
    byExt((name) => name.endsWith('.xml') && !isExcludedArchiveXml(name)) ??
    byExt((name) => name.endsWith('.mid') || name.endsWith('.midi')) ??
    null
  );
}

function contentTypeForFile(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
    return 'audio/midi';
  }
  if (lower.endsWith('.mxl')) {
    return 'application/vnd.recordare.musicxml';
  }
  return 'application/xml';
}

async function readCappedBuffer(response: Response, maxBytes: number): Promise<ArrayBuffer | null> {
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return null;
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    return null;
  }
  return buffer;
}

async function downloadBitMidi(target: string): Promise<Response> {
  const path = bitmidiPathFromTarget(target);
  if (!path) {
    return jsonError('Invalid BitMidi download target.', 400);
  }

  const fileName = path.split('/').pop() ?? 'song.mid';
  const response = await fetch(`https://bitmidi.com${path}`, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    return jsonError('BitMidi file was not found.', 404);
  }

  const buffer = await response.arrayBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'audio/midi',
      'X-Song-Filename': fileName,
    },
  });
}

async function downloadArchive(target: string): Promise<Response> {
  if (!ARCHIVE_IDENTIFIER.test(target)) {
    return jsonError('Invalid Internet Archive identifier.', 400);
  }

  const metadataResponse = await fetch(
    `https://archive.org/metadata/${encodeURIComponent(target)}`,
    { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) },
  );
  if (!metadataResponse.ok) {
    return jsonError('Internet Archive item was not found.', 404);
  }

  const metadata = (await metadataResponse.json()) as { files?: ArchiveFile[] };
  const chosen = pickArchiveFile(metadata.files ?? []);
  if (!chosen?.name) {
    return jsonError('No MusicXML or MIDI file found for this item.', 404);
  }

  const declaredSize = Number(chosen.size ?? 0);
  if (Number.isFinite(declaredSize) && declaredSize > MAX_ARCHIVE_BYTES) {
    return jsonError('Archive file exceeds the 4MB download limit.', 400);
  }

  const fileResponse = await fetch(
    `https://archive.org/download/${encodeURIComponent(target)}/${encodeURIComponent(chosen.name)}`,
    { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) },
  );
  if (!fileResponse.ok) {
    return jsonError('Internet Archive file was not found.', 404);
  }

  const buffer = await readCappedBuffer(fileResponse, MAX_ARCHIVE_BYTES);
  if (!buffer) {
    return jsonError('Archive file exceeds the 4MB download limit.', 400);
  }

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': contentTypeForFile(chosen.name),
      'X-Song-Filename': chosen.name,
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const source = url.searchParams.get('source');
  const target = url.searchParams.get('target')?.trim() ?? '';

  if (!source || !target) {
    return jsonError('Missing source or target.', 400);
  }

  try {
    if (source === 'bitmidi') {
      return await downloadBitMidi(target);
    }
    if (source === 'archive') {
      return await downloadArchive(target);
    }
    return jsonError('Unsupported download source.', 400);
  } catch {
    return jsonError('Song download failed.', 404);
  }
}
