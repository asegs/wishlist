import express from 'express';
import cookieParser from 'cookie-parser';
import { auth } from 'express-openid-connect';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.ts';
import { displayName, getUser, setDisplayName, upsertUser } from './db.ts';
import { ownerRoutes } from './routes/owner.ts';
import { sharedRoutes } from './routes/shared.ts';
import { savedRoutes } from './routes/saved.ts';
import { resumePendingLookups } from './jobs.ts';
import { rememberDevice } from './familiar.ts';
import { getCopy, t, writeTemplate } from './copy.ts';

const app = express();
app.set('trust proxy', true); // behind Caddy/nginx: lets secure cookies work
app.use(express.json());
// Owner links carry edit access in the URL: never leak it to shops/images via the Referer header.
app.use((_req, res, next) => { res.set('Referrer-Policy', 'no-referrer'); next(); });
app.use(cookieParser());

// ---- Auth0: /login, /signup, /logout, /callback ----
app.use(auth({
  authRequired: false,
  auth0Logout: true,
  secret: config.auth0.secret,
  baseURL: config.baseUrl,
  clientID: config.auth0.clientId,
  clientSecret: config.auth0.clientSecret,
  authorizationParams: { response_type: 'code', scope: 'openid profile email' },
  issuerBaseURL: config.auth0.issuerBaseUrl,
  routes: { login: false },
  // Stay logged in (a persistent cookie) for 30 days after the last visit, up to 90 days in all,
  // so family don't need a new email code often. The library default is 1 day / 7 days.
  session: { rolling: true, rollingDuration: 30 * 24 * 60 * 60, absoluteDuration: 90 * 24 * 60 * 60 },
}));
// Only allow relative returnTo paths, so /login can't be used as an open redirect.
const returnTo = (v: unknown) => (typeof v === 'string' && /^\/(?!\/)/.test(v) ? v : '/');
app.get('/login', (req, res) => res.oidc.login({ returnTo: returnTo(req.query.returnTo) }));
app.get('/signup', (req, res) =>
  res.oidc.login({ returnTo: returnTo(req.query.returnTo), authorizationParams: { screen_hint: 'signup' } }));

// Keep a local users row in sync with the Auth0 profile.
app.use((req, res, next) => {
  const u = req.oidc.user;
  if (u?.sub) {
    upsertUser({ id: u.sub, email: u.email ?? null, name: u.given_name ?? u.name ?? u.nickname ?? null });
    res.locals.user = getUser(u.sub);
    rememberDevice(req, u.sub); // for "you look familiar" on their own family link, logged out
  }
  next();
});

// ---- JSON API ----
// Merged text (defaults + server overrides) for the web app. Short cache so edits show up quickly.
app.get('/api/copy', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=10');
  res.json(getCopy());
});
app.get('/api/me', (_req, res) => {
  const u = res.locals.user;
  res.json(u ? { ...u, displayName: displayName(u) } : null);
});
app.patch('/api/me', (req, res) => {
  if (!res.locals.user) return res.status(401).json({ error: t('errors.logInFirst') });
  const name = typeof req.body?.display_name === 'string' ? req.body.display_name.trim().slice(0, 60) : '';
  if (!name) return res.status(400).json({ error: t('errors.nameNeeded') });
  setDisplayName(res.locals.user.id, name);
  const u = getUser(res.locals.user.id)!;
  res.json({ ...u, displayName: displayName(u) });
});
app.use('/api', sharedRoutes);
app.use('/api', ownerRoutes);
app.use('/api', savedRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: t('errors.notFound') }));

// ---- Svelte app (built into web/dist) ----
const dist = fileURLToPath(new URL('../web/dist', import.meta.url));
if (existsSync(dist)) {
  app.use(express.static(dist, { index: false }));
  app.get('/{*path}', (_req, res) => res.sendFile(`${dist}/index.html`)); // client-side routing
} else {
  app.get('/', (_req, res) => res.send('Frontend not built: run `npm run build`, or use the Vite dev server on :5173.'));
}

app.listen(config.port, () => {
  const lookup = [config.lookup.zenrowsApiKey && 'ZenRows', config.lookup.zyteApiKey && 'Zyte'].filter(Boolean).join(' + ') || 'direct fetch only';
  console.log(`Wishlist listening on :${config.port} (${config.baseUrl}); product lookup: ${lookup}`);
  writeTemplate(); // config/copy.json.template: every key with its default
  getCopy(); // log overrides, or problems with them, at startup
  resumePendingLookups();
});
