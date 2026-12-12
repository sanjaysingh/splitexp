# Split Expenses

A simple web app to split expenses between friends, roommates, or anyone really. Events are stored on Cloudflare, and each event gets a shareable link. There are no accounts: anyone with the link can view and edit that event.

## What it does

- **Add people** to your group
- **Track expenses** - who paid, how much, and who should split it
- **Auto-calculate** who owes what to whom
- **Share a link** so the same event is available from any device

## How to use it

1. Open the site and create an event. Give it a name like Miami Trip or Sean Farewell Dinner. Events created on this device are listed at the bottom of the home page.
2. Add everyone to the "People" tab
3. Record expenses in the "Expenses" tab
4. Check the "Settlements" tab to see who needs to pay whom
5. Copy the page URL to share or bookmark the event

Each event link uses an 8-character id, lasts up to 30 days, and can store up to 2KB of people and expense data. An event can have up to 15 people and 30 expenses. Names and expense descriptions are limited to 50 characters. Expired events are deleted automatically.

## Live site

[splitexp.sanjaysingh.net](https://splitexp.sanjaysingh.net)

## Architecture

The app is one repository and one Cloudflare Worker. The Worker serves the website and the API from the same origin. Event data lives in D1.

```text
Browser
  Vue UI + local recent-event list
        |
        |  GET/POST/PUT /api/splits
        v
Cloudflare Worker
  static assets from public/
  /api/* handled first
        |
        v
D1 database
```

Source is split by responsibility:

- `client/` is the browser app: HTML, CSS, icons, and Vue scripts. The UI talks to `/api/splits` and keeps only theme and recent event links in `localStorage`.
- `server/` is the Worker. `server/index.js` routes `/api/*` to the API, serves the generated site for other paths, and runs an hourly cleanup of expired events. API handlers, D1 access, and migrations live under `server/`.
- `shared/` holds the rules both sides use: limits, request validation, and settlement math. The browser and the Worker import the same money and size rules.
- `scripts/build.js` generates `public/`. It copies the client files and concatenates the shared modules into `public/js/shared.js`. `public/` is build output.
- `tests/` covers shared logic, the Worker API, and client storage/state helpers.

Request flow:

1. Creating an event posts a name to `POST /api/splits`. The Worker returns a short id and a 30-day expiry.
2. The page URL becomes `/?s=<id>`. Opening that link loads the event with `GET /api/splits/:id`.
3. Adding or removing people and expenses saves the whole event with `PUT /api/splits/:id`. The Worker validates the payload against the shared limits before writing D1.
4. Settlements are calculated in the browser from the people and expenses already loaded for that event.

## Local development

```bash
npm install
npm run db:migrate:local
npm run dev
```

`npm run dev` rebuilds `public/` first, then starts Wrangler. Open the URL printed by Wrangler. Run the local migration once so D1 has the event table.

## Tests

```bash
npm test
npm run test:coverage
```

`npm test` runs the suite under `tests/`. `npm run test:coverage` runs the same suite and requires 100% line, branch, and function coverage of `shared/settlements.js`.

Pull requests and pushes to `main` run that coverage command, then a Wrangler dry-run, after `npm run build`.

## Deploy

Pushes to `main` apply D1 migrations from `server/migrations` and deploy the Worker to Cloudflare.

GitHub Actions needs these repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Manual deploy:

```bash
npm run db:migrate:remote
npm run deploy
```

`npm run deploy` rebuilds `public/` and then deploys the Worker. Apply remote migrations before a manual deploy when the schema has changed.

## Tech stuff

Built with Vue 2, Cloudflare Workers, and D1. The client loads Vue from a CDN and otherwise ships as plain browser scripts.

---

*Made for those "who paid for dinner?" moments*
