import { HttpResponse } from '@angular/common/http';

/**
 * Saving a file the API sent as a blob - the data export, a repair's files.
 *
 * Through HttpClient rather than a plain link: the API is another origin, so a
 * bare navigation may not carry the session, and this path is the same
 * authenticated one every other call takes.
 */

/** Hands the blob to the browser to save, and answers with the name it used. */
export function saveDownload(response: HttpResponse<Blob>, fallbackName: string): string {
  const blob = response.body;

  if (!blob || blob.size === 0) {
    throw new Error('empty');
  }

  // The server's name for it. Content-Disposition is only readable
  // cross-origin if the API lists it in Access-Control-Expose-Headers;
  // without that the fallback still gives a sensible name rather than "blob".
  const name = fileNameFrom(response.headers.get('content-disposition')) ?? fallbackName;

  saveBlob(blob, name);
  return name;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Revoked a moment later rather than at once: some browsers start reading
  // the object URL only after click() has returned, and a revoked one saves
  // an empty file.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function fileNameFrom(header: string | null): string | null {
  if (!header) {
    return null;
  }

  // filename* (RFC 5987) first when both are given: it is the one that
  // survives a name outside ASCII.
  const extended = /filename\*\s*=\s*(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const match = extended ?? plain;

  if (!match) {
    return null;
  }

  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return match[1].trim();
  }
}

/**
 * The API's sentence from a failed blob request.
 *
 * A blob request gets its error body back as a Blob too, which the
 * interceptor cannot read, so the curated 4xx text is dug out here.
 */
export async function blobErrorMessage(error: unknown): Promise<string> {
  const body = (error as { error?: unknown })?.error;

  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    try {
      const parsed = JSON.parse(await body.text());

      return String(
        parsed?.responseBody?.description ?? parsed?.ResponseBody?.Description ?? parsed?.message ?? ''
      ).trim();
    } catch {
      return '';
    }
  }

  return '';
}

/** "12.4 MB" - for a file somebody is about to download. */
export function readableSize(bytes: number | null | undefined): string {
  const value = Number(bytes) || 0;

  if (value < 1024 * 1024) {
    return `${Math.max(1, Math.round(value / 1024))} KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
