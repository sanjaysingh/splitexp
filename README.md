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

Each event link uses a short id, lasts up to 30 days, and can store up to 2KB of people and expense data. Expired events are deleted automatically.

## Live site

[splitexp.sanjaysingh.net](https://splitexp.sanjaysingh.net)

## Local development

```bash
npm install
npm run build
npm run db:migrate:local
npm run dev
```

`npm run dev` rebuilds `public/` first, then starts Wrangler. Open the URL printed by Wrangler.

Source lives in `client/`, `server/`, and `shared/`. `public/` is generated at build time and is not committed.

## Tests

```bash
npm test
npm run test:coverage
```

Pull requests must pass the tests and 100% coverage of the settlement logic before they can merge.

## Deploy

Pushes to `main` apply D1 migrations and deploy the Worker to Cloudflare.

GitHub Actions needs these repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

Manual deploy:

```bash
npm run db:migrate:remote
npm run deploy
```

The Worker serves the generated UI and `/api/splits` from the same origin, with split data stored in D1. Migrations live in `server/migrations`.

## Tech stuff

Built with Vue.js 2, Cloudflare Workers, and D1.

---

*Made for those "who paid for dinner?" moments*
