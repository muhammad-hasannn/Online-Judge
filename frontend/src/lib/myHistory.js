// "My submissions" and "View my code", kept in this browser only.
// The API has no user accounts and never returns source code, so we remember our own.

const KEY = "oj_my_submissions";
const MAX_ENTRIES = 50;

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return []; // storage unavailable or corrupted
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Probably over the storage quota: keep only the newest few and try once more.
    try {
      localStorage.setItem(KEY, JSON.stringify(list.slice(0, 10)));
    } catch {
      /* give up silently: history is a convenience, not a requirement */
    }
  }
}

/** Newest first: [{ id, problemCode, sourceCode, createdAt }] */
export function getMine() {
  return read();
}

export function addMine({ id, problemCode, sourceCode, createdAt }) {
  const rest = read().filter((e) => e.id !== id);
  write([{ id, problemCode, sourceCode, createdAt }, ...rest].slice(0, MAX_ENTRIES));
}

export function findMine(id) {
  return read().find((e) => e.id === id) || null;
}

export function clearMine() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
