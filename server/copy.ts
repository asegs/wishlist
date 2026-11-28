// Server-side text (error messages, emails) comes from the same copy/en.json as the web app.
import copy from '../copy/en.json' with { type: 'json' };

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>
}[keyof T & string];
export type CopyKey = Leaves<typeof copy>;

export function t(key: CopyKey, vars?: Record<string, string | number>): string {
  const text = key.split('.').reduce<any>((o, k) => o?.[k], copy);
  if (typeof text !== 'string') return key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}
