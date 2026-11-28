// All user-facing text lives in copy/en.json at the repo root (shared with the server), and can
// be overridden on the server (see server/copy.ts). Use t('share.family.title') in components.
// Keys are type-checked: a typo or a missing entry is a build error, so new copy can't ship
// without text. {name} placeholders are filled from the second argument.
import defaults from '../../../copy/en.json';

/** The text in use: the built-in defaults until loadCopy() fetches the server's merged copy. */
let copy: unknown = defaults;

/** Fetch the server's text (defaults + overrides). Falls back to the built-in text on failure. */
export async function loadCopy() {
  try {
    const res = await fetch('/api/copy', { signal: AbortSignal.timeout(3000) });
    if (res.ok) copy = await res.json();
  } catch { /* offline or slow: keep the defaults */ }
}

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>
}[keyof T & string];

export type CopyKey = Leaves<typeof defaults>;
/** Keys with { one, other } children, for tn(). */
type PluralKey = CopyKey extends infer K ? (K extends `${infer P}.other` ? P : never) : never;
type Vars = Record<string, string | number>;

const lookup = (key: string): unknown => key.split('.').reduce<any>((o, k) => o?.[k], copy);
const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;

export function t(key: CopyKey, vars?: Vars): string {
  const text = lookup(key);
  return typeof text === 'string' ? fill(text, vars) : key;
}

const plurals = new Intl.PluralRules('en');
/** tn('lists.itemCount', 3) -> "3 items", using the key's "one" / "other" entries. */
export function tn(key: PluralKey, count: number, vars?: Vars): string {
  const form = plurals.select(count) === 'one' ? 'one' : 'other';
  return t(`${key}.${form}` as CopyKey, { count, ...vars });
}
