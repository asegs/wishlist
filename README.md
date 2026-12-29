# Wishlist

A small family wishlist app. You make a list by pasting product links (the name, image and price are fetched for you), then share it. Family members view and reserve gifts **without an account**. You never see what's been reserved.

## How sharing works

Every list has exactly two links, made when the list is created. The **Share** button on a list shows both:

- **Family link** (`/abcd/Christmas-2026`): the one to send around. People with it see what's reserved and can reserve items, without an account.
- **Your private link** (22 random characters): it **never** shows reservations, and it lets you add, edit and remove items on that one list without logging in. After you open it once, the family link is spoiler-free in that browser too. Treat it like a password.

Reservations are always hidden while you're logged in as the owner. The refresh icon next to either link replaces it with a new one, and the old one stops working at once. That's the fix if the private link is ever shared by mistake. Renaming or deleting the list still needs a login.

**"You look familiar!"** If you open your own family link logged out (an incognito window, a different browser), reservations are held back and the page asks whether it's your list. *It's my list* makes that browser spoiler-free, like the private link; *It's not my list* shows reservations and doesn't ask again there. It recognises devices you've used logged in, or with your private link, in the last 90 days: the same device on the same network (IPv4 /24, IPv6 /64), or the same device anywhere when nobody else's device looks the same. "Device" is only basic browser facts: user agent, language, screen size, pixel ratio, time zone, CPU count and touch points. Only keyed hashes are stored (`known_devices`, see `server/familiar.ts`). It's a hint, not a guarantee: a new device or a browser that hides these facts won't be recognised, and someone with the same model of phone on your Wi-Fi may be asked too.

## Reveal and complete

When the gifts are opened, **Settings → Reveal who got what** permanently marks a list as completed. You then see who reserved each item on all your views of it, including your private link. There's no undo. Family links work as before, but nobody can reserve through your private link, and you can't reserve on your own list. Completed lists come first in Roll over.

## Rolling over items

If you have more than one list, the **Roll over** button next to Share (and a prompt on empty lists) copies items **nobody reserved** from your other lists into this one. You tick the lists and the individual items to bring over. Because seeing what's left over can hint at what people got you, it warns first, and only then shows which lists have anything to bring over. Lists where everything was reserved, or whose leftovers are already here, are left out. Items count as already here if they link to the same page (tracking parameters ignored) or, without a link, have the same name. The old lists aren't changed. Logic: `server/rollover.ts`.

## Saved lists

Logged-in users have a **Saved** tab (`/saved`) for other people's lists: paste a link (or just its
code), or open a family link and tap **Save**. Saved entries point at the family link, so resetting
that link also removes it from everyone's Saved tab. A pasted private link is saved as its list's
family link. On iPhone, a home-screen web app can't be chosen to open links (links always open in
Safari), which is why there's a Paste button; Safari and the home-screen app keep separate logins,
but both read the same Saved tab once logged in.

**Following.** On someone's family link, logged in, **Follow** puts every one of their lists in your
Saved tab, including lists they make later. Nothing is copied: the tab is worked out when it loads, as
your saved lists plus followed people's lists, each shown once. Completed (revealed) lists are hidden
behind a "Show completed" toggle, which the device remembers. Anyone who can open one of your family
links can follow you. The **Followers** button on My lists opens a dialog to see and remove them. A
removed follower could follow again while they still have one of your family links, so reset that
link too. The **Following** button on the Saved tab opens the people you follow, with Unfollow (or
tap Following on their list's page).

## Importing from other wishlist sites

A one-off move from another site. **Import** (next to New list on My lists) and the **From a link** tab in **Roll over** (shown on every list) take a link to a wishlist elsewhere. Like Roll over, it then lists the wishlist's items with checkboxes, all ticked, so you can see what's coming and untick anything before importing. Items come in with name, price, photo and description, into a new or existing list. The fetched wishlist is kept on the server for 30 minutes between the two steps, so approving doesn't fetch it again. The UI doesn't name any site: as you type, the server checks the link against the sites it supports, and anything else shows "Unsupported third party wishlist" in red.

Supported now: mywishlist.online (`/w/<code>/<name>` links). To add a site, write an `ImportSource` in `server/importers/` (see `mywishlist.ts`) and add it to `SOURCES` in `server/importer.ts`.

Items with the same name or link as one already there are skipped. Items reserved on the other site come in unreserved, so they can be reserved again here, and whether they were reserved isn't kept. Shop links are unwrapped from redirects and affiliate wrappers, and tracking tags are removed. Photos still load from the other site's image host. No lookup runs, and Lookup details says where the item was imported from.

## Stack

| Part | What |
|---|---|
| `server/` | Express 5 in TypeScript, run directly by Node ≥ 24 (type stripping, no build step) |
| Database | SQLite through Node's built-in `node:sqlite`: one file, no native modules |
| Auth | Auth0 via `express-openid-connect` (`/login`, `/signup`, `/logout`, `/callback`) |
| Email | Resend. Without `RESEND_API_KEY`, emails are printed to the console |
| Product lookup | ZenRows Extract (gaps filled from the page HTML it returns) and Zyte, raced, or one of them per shop (`server/providers.json`). With no keys, a plain `fetch` + `cheerio`. See `server/lookup.ts` |
| `web/` | Svelte 5 + Vite (no SvelteKit) + shadcn-svelte + Tailwind v4, built to `web/dist` and served by Express |

## Lookup providers per shop

`server/providers.json` says which providers look up each shop's links. By default, ZenRows and Zyte both run, at the same time. The first answer fills in the item, the slower one only fills in what's still missing, and once the name, price and photo are all found the other is stopped. Some shops get a single provider instead: Amazon (`amazon.*`, `amzn.to`, `a.co`) uses only Zyte. A key matches a host and its subdomains; `name.*` matches any ending (`amazon.com`, `amazon.co.uk`). A provider without an API key is left out, and with none at all the app fetches the page itself.

To change this on the server without a rebuild, put a full copy of the file in `config/providers.json` (on the droplet, `/opt/wishlist/config/providers.json`). It replaces the built-in `default` and `sites`, and it's picked up on the next lookup. The lookup details popup on each item shows which providers ran, which rule chose them, and what each one supplied.


Amazon short links (a.co, amzn.to, amzn.eu, amzn.asia) are expanded first: one request that reads the
redirect without following it. The item's link becomes the plain `amazon.…/dp/<ASIN>` link, and that is
what gets looked up. If expanding fails, the short link is looked up as it is.

## Affiliate links (optional)

With `SKIMLINKS_ID` set (the `123456X1234567` part of the Skimlinks script URL), shop links on family views go through `go.skimresources.com`. Skimlinks redirects to the shop's affiliate link if the shop has a program, or straight to the shop if not. No Skimlinks script is loaded, and stored links stay clean. The editor and private link show the plain links, and the family view adds a one-line disclosure under the items (`shared.affiliate` in the copy).

## Auth0 setup

1. Create an application of type **Regular Web Application**. The free plan is plenty.
2. Set these, using your own domain:
   - Allowed Callback URLs: `https://wish.example.com/callback, http://localhost:3000/callback`
   - Allowed Logout URLs: `https://wish.example.com, http://localhost:3000, http://localhost:5173`
3. Copy the Domain, Client ID and Client Secret into `.env`.

## Resend setup

Verify your domain in Resend, create an API key, and set `RESEND_API_KEY` and `EMAIL_FROM` in `.env`. All emails are in `server/notify.ts`, with their text in `copy/en.json` under `email`. They only go to people who gave an email when reserving:

- **Reserved:** confirms the reservation, with a link to cancel it.
- **Item removed:** the item they reserved was deleted from the list.
- **List deleted:** the list holding their reservation was deleted.

The list owner is never told whether anything was reserved.

## Local development

```sh
cp .env.example .env        # fill in Auth0 values; AUTH0_SECRET: openssl rand -hex 32
npm install && npm --prefix web install
npm run dev                 # API + auth on :3000
npm run dev:web             # Svelte dev server on :5173 (proxies /api and the auth routes to :3000)
```

For login to work on the Vite port, set `BASE_URL=http://localhost:5173` while developing. Alternatively, run `npm run build` and use `:3000` only.

`npm run check` type-checks the server and the frontend.

## Deploying on the VPS

### Docker image from GitHub (recommended)

`.github/workflows/docker.yml` builds the image on every push to `main` and pushes it to `ghcr.io/asegs/wishlist`, tagged `latest` and with the commit SHA.

The droplet doesn't need the source code, only two files:

```sh
# on the droplet (Docker installed)
mkdir ~/wishlist && cd ~/wishlist
# copy docker-compose.yml and .env here (scp, or paste them)
# in .env: BASE_URL=https://wish.example.com, WISHLIST_IMAGE=ghcr.io/asegs/wishlist:latest

# GHCR packages are private by default. Either make the package public
# (GitHub → your profile → Packages → wishlist → Package settings), or log in once
# with a personal access token that has the read:packages scope:
echo <TOKEN> | docker login ghcr.io -u <github-user> --password-stdin

docker compose pull && docker compose up -d
```

**Auto-deploy (optional).** The workflow can also SSH into the droplet and run the pull after each build. In the GitHub repo, open Settings → Secrets and variables → Actions and add:

- Variable `DEPLOY_HOST`: the droplet's IP or hostname. The deploy step is skipped until this is set.
- Variable `DEPLOY_USER` (optional, default `root`), and `DEPLOY_PATH` (optional, default `~/wishlist`).
- Secret `DEPLOY_SSH_KEY`: a private key whose public half is in the droplet user's `~/.ssh/authorized_keys`. A dedicated deploy key is best: `ssh-keygen -t ed25519 -f deploy_key -N ""`.

To roll back, set `WISHLIST_IMAGE=ghcr.io/asegs/wishlist:sha-abc1234` and run `docker compose up -d`.

### Behind Pangolin / Traefik (Docker-based proxy)

If the proxy runs in Docker, skip the host port and put the container on the proxy's network.
Add a `docker-compose.override.yml` next to `docker-compose.yml`; Compose merges it in automatically:

```yaml
services:
  wishlist:
    container_name: wishlist
    ports: !reset []
    networks: [proxy]
networks:
  proxy:
    external: true
    name: pangolin_frontend   # `docker network ls` to find yours
```

In Pangolin, add a resource for the subdomain that targets `http://wishlist:3000` through a **Local** site.
Turn off Pangolin's own authentication for that resource: family links must work without any login.
The app reads the visitor's address from `X-Forwarded-For` (Traefik sets it), which "you look familiar" uses.

### Docker, built on the server

```sh
cp .env.example .env        # BASE_URL=https://wish.example.com
docker compose up -d --build
```

The SQLite database lives in the `wishlist-data` volume. The port is bound to `127.0.0.1:3000`, so put a reverse proxy in front for HTTPS (Auth0 needs HTTPS for anything other than localhost). With Caddy, this is the whole `Caddyfile`:

```
wish.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

### Without Docker

Install Node 24 or newer, then run `npm ci && npm --prefix web ci && npm run build && npm start`. Keep it running with systemd or pm2.

## Code map

```
server/
  server.ts          app setup, Auth0, static frontend
  config.ts          env vars
  db.ts              schema migrations + all queries
  scrape.ts          product page → { title, imageUrl, price }
  email.ts           sendEmail() wrapper
  familiar.ts        "you look familiar": hashed device/network hints for spotting the owner logged out
  routes/owner.ts    /api/lists, /api/items, /api/links   (login, or an owner-link code for item edits; never reads reservations)
  routes/shared.ts   /api/shared/:code, /api/reservations/:token   (no account)
  routes/saved.ts    /api/saved   (login; other people's lists in the Saved tab; following)
web/src/
  App.svelte         route table
  lib/api.ts         typed API client
  lib/router.svelte.ts  tiny history router
  pages/             Home, ListEditor, SharedList, Reservation, NotFound
  lib/components/    ItemCard, ItemDialog, ShareLinks, ui/ (shadcn-svelte)
```

### Changing the wording

**On the server (no rebuild):** put the lines you want to change in `config/copy.json` next to `docker-compose.yml` (on the droplet, that's `/opt/wishlist/config/copy.json`). It survives pulls and redeploys. Only include what you change; everything else keeps its default:

```json
{
  "share": { "family": { "title": "Send this to the family" } },
  "errors": { "alreadyReserved": "Too slow, someone got this one!" }
}
```

Changes show up on the next page load, without a restart. Server-side text (error messages, emails) updates too. Every key with its default text is in `config/copy.json.template`, which the app rewrites each time it starts, so it always matches the running version. Copy the sections you want from it into `copy.json`. (The container runs as uid 1000, so the `config` folder must be writable by it: `chown 1000:1000 config`.) Overrides aren't type-checked: unknown keys (usually typos) are listed in `docker compose logs`, and if the file isn't valid JSON the app logs the error and uses the defaults. When an update adds new text, it uses the default until you override it.

**In the repo (the defaults):** `copy/en.json`, grouped by screen. Components use `t('share.family.title')`. `{name}`-style placeholders are filled in, and keys with `one`/`other` children are plurals (`tn('lists.itemCount', 3)`). These keys are type-checked, so a missing or mistyped key fails `npm run check` and the build. Only developer-facing text (console logs, the lookup debug notes) stays in code.

To add a shadcn component: `cd web && npx shadcn-svelte@latest add <name>`.

To change the schema, append a new SQL string to `migrations` in `server/db.ts`. Never edit an old migration once it has been deployed.

## Known gaps / ideas for later passes

- A few shops (Lowe's, Best Buy at times) defeat both ZenRows and Zyte, and Target hides some prices. The item keeps the name from its link and the card says what's missing.
- Scraping fetches any URL a logged-in user gives it. That's fine for family use, but add private-IP blocking before opening sign-ups to strangers.
- No item reordering, quantities, or "bought" versus "reserved" yet.
- Reservers aren't told when an item they reserved is deleted.
- Images are hotlinked from the shop, not stored.

## License

Copyright (C) 2026 Aaron.

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version. See [LICENSE](LICENSE).
