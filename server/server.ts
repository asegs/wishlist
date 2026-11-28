import express from 'express';
import cookieParser from 'cookie-parser';
import { auth } from 'express-openid-connect';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.ts';
import { upsertUser } from './db.ts';
import { ownerRoutes } from './routes/owner.ts';
import { sharedRoutes } from './routes/shared.ts';
import { resumePendingLookups } from './jobs.ts';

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
    res.locals.user = { id: u.sub, email: u.email ?? null, name: u.given_name ?? u.name ?? u.nickname ?? null };
    upsertUser(res.locals.user);
  }
  next();
});

// ---- JSON API ----
app.get('/api/me', (_req, res) => res.json(res.locals.user ?? null));
app.use('/api', sharedRoutes);
app.use('/api', ownerRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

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
  resumePendingLookups();
});
