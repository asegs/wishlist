// All user-facing text. Defaults come from copy/en.json (built into the image); an optional
// overrides file (COPY_OVERRIDES, /config/copy.json in Docker) is merged on top. The overrides
// file is re-read when it changes, so edits show up on the next page load, without a restart.
// The web app gets the merged text from GET /api/copy.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import defaults from '../copy/en.json' with { type: 'json' };

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>
}[keyof T & string];
export type CopyKey = Leaves<typeof defaults>;
type Tree = { [key: string]: string | Tree };

const overridesPath = process.env.COPY_OVERRIDES ?? './config/copy.json';

let merged: Tree = defaults;
let loadedMtime = -1;
let lastCheck = 0;

/** The current text: defaults plus overrides. Checks the overrides file at most every 2 s. */
export function getCopy(): Tree {
  const now = Date.now();
  if (now - lastCheck < 2000) return merged;
  lastCheck = now;

  let mtime = 0;
  try { mtime = statSync(overridesPath).mtimeMs; } catch { /* no overrides file: defaults only */ }
  if (mtime === loadedMtime) return merged;
  loadedMtime = mtime;

  if (!mtime) {
    merged = defaults;
    return merged;
  }
  try {
    const overrides = JSON.parse(readFileSync(overridesPath, 'utf8'));
    const unknown: string[] = [];
    merged = mergeTree(defaults, overrides, '', unknown);
    console.log(`[copy] loaded ${countLeaves(overrides)} override(s) from ${overridesPath}`);
    // Overrides aren't type-checked, so call out keys that don't exist (usually a typo).
    if (unknown.length) console.warn(`[copy] ignored unknown keys in ${overridesPath}: ${unknown.join(', ')}`);
  } catch (err) {
    console.error(`[copy] couldn't read ${overridesPath}, using the defaults: ${err}`);
    merged = defaults;
  }
  return merged;
}

/**
 * Write every key with its default text to copy.json.template next to the overrides file, so
 * there's always an up-to-date list to copy from. Runs at startup, so it matches this version.
 */
export function writeTemplate() {
  const path = join(dirname(overridesPath), 'copy.json.template');
  try {
    writeFileSync(path, JSON.stringify(defaults, null, 2) + '\n');
    console.log(`[copy] wrote every key and its default text to ${path}`);
  } catch (err) {
    console.warn(`[copy] couldn't write ${path} (${(err as NodeJS.ErrnoException).code ?? err}); the defaults are in copy/en.json`);
  }
}

/** Copy `over` onto `base`. Only keys that exist in base are taken, and only strings for strings. */
function mergeTree(base: Tree, over: unknown, path: string, unknown: string[]): Tree {
  if (!over || typeof over !== 'object' || Array.isArray(over)) return base;
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const here = path ? `${path}.${key}` : key;
    const current = base[key];
    if (current === undefined) unknown.push(here);
    else if (typeof current === 'string') {
      if (typeof value === 'string') out[key] = value;
      else unknown.push(`${here} (should be text)`);
    } else out[key] = mergeTree(current, value, here, unknown);
  }
  return out;
}

const countLeaves = (o: unknown): number =>
  o && typeof o === 'object' ? Object.values(o).reduce((n: number, v) => n + countLeaves(v), 0) : 1;

export function t(key: CopyKey, vars?: Record<string, string | number>): string {
  const text = key.split('.').reduce<any>((o, k) => o?.[k], getCopy());
  if (typeof text !== 'string') return key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}
