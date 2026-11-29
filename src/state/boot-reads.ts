// The reads the app needs before it can draw a chat start as the page loads (src/main.tsx), so they cross a slow link
// to the server while the app's code is still arriving. Each is taken once; one nobody takes soon is dropped.
import { readLastConversation } from "@/lib/last-conversation";

export const MESSAGE_PAGE_SIZE = 200;
export const SESSION_PATH = "/api/auth/session";
const KEPT_MS = 15_000;
/** as long as the store's own snapshot read waits: the store opens its live stream only once the chat read settles, so
 *  one that never answered (a home restarted under it) left the page on its loading cover for good (2026-11-28) */
export const BOOT_READ_MS = 30_000;

export function chatSnapshotPath(selected: string): string {
  return `/api/bots?messages=${MESSAGE_PAGE_SIZE}&selected=${encodeURIComponent(selected)}`;
}

const reads = new Map<string, { at: number; response: Promise<Response> }>();

function startRead(path: string, init: RequestInit, fetchImpl: typeof fetch, now: number): void {
  // a timer rather than AbortSignal.timeout, so it stops once the read settles (and a test's fake clock moves it)
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(new DOMException("The boot read timed out.", "TimeoutError")), BOOT_READ_MS);
  const response = fetchImpl(path, { ...init, signal: stop.signal });
  response.then(() => clearTimeout(timer), () => clearTimeout(timer));
  reads.set(path, { at: now, response });
}

/** The session and the open chat's snapshot, as src/lib/session.ts and the store would ask for them. */
export function startBootReads(fetchImpl: typeof fetch = fetch, now = Date.now()): void {
  startRead(SESSION_PATH, { credentials: "same-origin" }, fetchImpl, now);
  startRead(chatSnapshotPath(readLastConversation() ?? ""), { headers: { "content-type": "application/json" } }, fetchImpl, now);
}

export function takeBootRead(path: string, now = Date.now()): Promise<Response> | undefined {
  const read = reads.get(path);
  reads.delete(path);
  return read && now - read.at <= KEPT_MS ? read.response : undefined;
}
