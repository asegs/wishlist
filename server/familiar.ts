// "You look familiar": spots a list's owner opening their own family link while logged out
// (an incognito window, another browser), so reservations aren't spoiled by accident.
//
// Deliberately basic: the browser's user agent and language, plus a few things the web app
// reports in the X-Device header (screen size, pixel ratio, time zone, CPU count, touch points),
// and the network (IPv4 /24, IPv6 /64). Only keyed hashes are stored, never the values.
// It's a hint, not a security check: a match only asks "is this your list?".
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { Request } from 'express';
import { config } from './config.ts';
import * as db from './db.ts';

const hash = (kind: string, value: string) =>
  createHmac('sha256', config.auth0.secret).update(`${kind}\n${value}`).digest('base64url').slice(0, 22);

/** The network part of an address: IPv4 /24, IPv6 /64 (phones change the rest often). */
export function networkOf(ip: string | undefined): string | null {
  if (!ip) return null;
  const v4 = ip.replace(/^::ffff:/, '');
  if (isIP(v4) === 4) return v4.split('.').slice(0, 3).join('.');
  if (isIP(ip) !== 6) return null;
  // Expand "::" so the first four groups are the /64.
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':');
}

function signals(req: Request) {
  const hint = req.get('x-device');
  const net = networkOf(req.ip);
  if (!hint || !net) return null; // only the web app sends X-Device
  const device = [req.get('user-agent') ?? '', req.get('accept-language') ?? '', hint.slice(0, 200)].join('\n');
  return { device: hash('device', device), network: hash('network', net) };
}

// Write at most once an hour per user/device/network, not on every request.
const lastWrite = new Map<string, number>();
export function rememberDevice(req: Request, userId: string) {
  const s = signals(req);
  if (!s) return;
  const key = `${userId}\n${s.device}\n${s.network}`;
  if (Date.now() - (lastWrite.get(key) ?? 0) < 3600_000) return;
  lastWrite.set(key, Date.now());
  try { db.rememberDevice(userId, s.device, s.network); }
  catch (err) { console.error('rememberDevice failed:', err); } // a hint: never fail the request over it
}

/**
 * Whether this visitor looks like ownerId: the same device on the same network, or the same
 * device anywhere when nobody else has a device that looks like it.
 */
export function looksLike(req: Request, ownerId: string): boolean {
  const s = signals(req);
  if (!s) return false;
  const m = db.deviceMatch(ownerId, s.device, s.network);
  return m.exact || (m.device && !m.shared);
}
