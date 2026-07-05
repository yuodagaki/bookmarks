const listeners = new EventTarget();

let bookmarks = [];
let knownTags = new Set();
let apiConfig = { workerBaseUrl: "", apiToken: "" };

export class DuplicateBookmarkError extends Error {
  constructor(url) {
    super(`already registered: ${url}`);
    this.name = "DuplicateBookmarkError";
    this.url = url;
  }
}

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    return (u.origin + u.pathname.replace(/\/+$/, "") + u.search).toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

function emitBookmarksChanged() {
  listeners.dispatchEvent(new Event("bookmarks-changed"));
}

export function onChange(handler) {
  listeners.addEventListener("bookmarks-changed", handler);
  return () => listeners.removeEventListener("bookmarks-changed", handler);
}

export function getBookmarks() {
  return bookmarks.slice();
}

export function findByUrl(url) {
  const normalized = normalizeUrl(url);
  return bookmarks.find((b) => normalizeUrl(b.url) === normalized) || null;
}

export function addBookmark(bookmark) {
  if (findByUrl(bookmark.url)) {
    throw new DuplicateBookmarkError(bookmark.url);
  }
  const entry = {
    id: crypto.randomUUID(),
    tags: [],
    addedAt: new Date().toISOString(),
    ...bookmark,
  };
  bookmarks.unshift(entry);
  entry.tags.forEach((t) => knownTags.add(t));
  emitBookmarksChanged();
  return entry;
}

export function updateBookmark(id, patch) {
  const idx = bookmarks.findIndex((b) => b.id === id);
  if (idx === -1) return;
  bookmarks[idx] = { ...bookmarks[idx], ...patch };
  (patch.tags || []).forEach((t) => knownTags.add(t));
  emitBookmarksChanged();
}

export function removeBookmark(id) {
  bookmarks = bookmarks.filter((b) => b.id !== id);
  emitBookmarksChanged();
}

export function replaceAll(newBookmarks) {
  bookmarks = newBookmarks.map((b) => ({ ...b, id: crypto.randomUUID() }));
  knownTags = new Set();
  bookmarks.forEach((b) => (b.tags || []).forEach((t) => knownTags.add(t)));
  emitBookmarksChanged();
}

export function getKnownTags() {
  return Array.from(knownTags).sort((a, b) => a.localeCompare(b, "ja"));
}

export function getApiConfig() {
  return { ...apiConfig };
}

export function setApiConfig(workerBaseUrl, apiToken) {
  apiConfig = {
    workerBaseUrl: (workerBaseUrl || "").trim().replace(/\/+$/, ""),
    apiToken: (apiToken || "").trim(),
  };
}

export function isApiConfigured() {
  return Boolean(apiConfig.workerBaseUrl && apiConfig.apiToken);
}
