import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface SessionState {
  baseSha?: string;
  blocks: number;
  lastFingerprints: string[];
  updatedAt: string;
}

export interface HookState {
  version: 1;
  sessions: Record<string, SessionState>;
}

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function statePath(gitDir: string): string {
  return path.join(gitDir, 'goodhart', 'claude-state.json');
}

export async function loadState(file: string): Promise<HookState> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8')) as HookState;
    if (parsed && parsed.version === 1 && typeof parsed.sessions === 'object' && parsed.sessions !== null) return parsed;
  } catch {
    // Missing or corrupt state starts fresh.
  }
  return { version: 1, sessions: {} };
}

/** Writes the state atomically (temp file + rename) and drops sessions older than 7 days. */
export async function saveState(file: string, state: HookState, now = new Date()): Promise<void> {
  for (const [id, s] of Object.entries(state.sessions)) {
    if (now.getTime() - Date.parse(s.updatedAt) > MAX_AGE_MS) delete state.sessions[id];
  }
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`);
  await rename(tmp, file);
}

export function session(state: HookState, id: string, now = new Date()): SessionState {
  let s = state.sessions[id];
  if (!s) {
    s = { blocks: 0, lastFingerprints: [], updatedAt: now.toISOString() };
    state.sessions[id] = s;
  }
  return s;
}
