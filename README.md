# Open Jam

Run an open jam night: start a jam, let people sign themselves up with the
instruments they play, define what a "round" should look like (1 drummer,
0–2 guitarists, 1 bassist, ...), auto-generate fair rotating lineups, tweak
them by hand, and throw a projector-friendly visualizer up on the wall that
shows who's playing now and who's up next.

## Stack

- **Backend**: Go (chi router, pgx), Postgres
- **Frontend**: Next.js (App Router, TypeScript, Tailwind)
- **Visualizer**: [Butterchurn](https://github.com/jberg/butterchurn)
  (Milkdrop-style) driven by the browser's microphone input
- **Auth**: no accounts — creating a jam hands you an owner token/link;
  whoever holds it can manage that jam

Everything is dockerized: `db`, `backend`, and `frontend` each have their
own container, wired together by `docker-compose.yml`.

## Running it

```bash
cp .env.example .env   # optional, defaults work out of the box
docker compose up --build
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:8080 (health check at `/api/health`)
- Postgres: localhost:5432 (`openjam` / `openjam` by default)

If any of those ports are already taken on your machine, set
`FRONTEND_PORT` / `BACKEND_PORT` / `DB_PORT` in `.env` to something free —
the containers always talk to each other over their normal internal ports
regardless of what you map them to on the host.

The dev compose file bind-mounts both `backend/` and `frontend/` into their
containers with hot reload (`air` for Go, `next dev` for the frontend) — so
you edit code on the host and see it reload inside the container.

The frontend's `node_modules` lives in its own named volume (so the bind
mount doesn't clobber it), which means `npm install <pkg>` on the host
doesn't reach the running container. After adding a new frontend
dependency, run `docker compose exec frontend npm install && docker compose restart frontend`
(or just `docker compose up --build frontend` to rebuild the image).

### Production-style build

```bash
docker compose -f docker-compose.prod.yml up --build
```

This builds the Go binary and the Next.js standalone output instead of
running dev servers, with no bind mounts. Note that `NEXT_PUBLIC_API_URL`
is inlined into the frontend's JS bundle **at build time** — if you're
deploying somewhere the API isn't at `localhost:8080`, pass the real URL
as a build arg (`docker compose -f docker-compose.prod.yml build --build-arg NEXT_PUBLIC_API_URL=https://api.yourdomain.com frontend`)
before starting the stack, or set it in `.env` before building.

### Running without Docker

Backend (needs Go 1.22+ and a reachable Postgres):

```bash
cd backend
DATABASE_URL=postgres://openjam:openjam@localhost:5432/openjam?sslmode=disable go run ./cmd/server
```

Frontend:

```bash
cd frontend
npm install
NEXT_PUBLIC_API_URL=http://localhost:8080 npm run dev
```

### Testing

Backend tests (`backend/internal/.../*_test.go`) are real integration
tests against Postgres — no mocking the database. They read
`DATABASE_URL` and skip themselves if it's unset, so plain `go test ./...`
locally without a database is a no-op rather than a failure:

```bash
cd backend
DATABASE_URL=postgres://openjam:openjam@localhost:5432/openjam_test?sslmode=disable go test ./...
```

Frontend tests use [Vitest](https://vitest.dev) + React Testing Library,
focused on logic that's worth asserting on directly (instrument
ranking/filtering, the ticker's lineup formatting, owner-token storage)
plus one full component test (`InstrumentPicker`) exercising the
combobox end to end:

```bash
cd frontend
npm run test
```

CI (`.github/workflows/ci-cd.yml`) runs both — the backend job spins up
a throwaway `postgres:16-alpine` service container — on every push/PR to
`main`, before the deploy job gets a chance to run.

## How it works

### Auth model

There are no user accounts. `POST /api/jams` creates a jam and returns an
`ownerToken`. The homepage redirects straight to the manage page with that
token in the URL once; the manage page persists it to `localStorage` and
strips it from the URL. From then on, that browser is "the owner" for that
jam — it sends the token as an `X-Owner-Token` header on every mutating
request. Lose the link and you lose the ability to manage the jam (there's
a "paste your token" fallback on the manage page for that case).

Signing up to play (`POST /api/jams/:slug/musicians`) is intentionally a
public, unauthenticated endpoint — that's the "open" in open jam.

### Data model

`jams` → `musicians` (name + instruments), an `instruments` catalog per
jam (seeded with common ones; anyone signing up can add a new one, which
dedupes by normalized name so it can't fork into typo-variants), and
`role_requirements` (instrument, min, max — "0 to 2 guitarists" etc). Each
`round` has a fixed set of `round_slots` (one per unit of `max` for every
requirement, even if unfilled, so the UI can show "needs a bassist" gaps),
each optionally pointing at a musician.

### Setup → Manage vs. Visualizer

Three pages, the first two meant for the owner, the third for (up to) a
separate device/screen:

- **`/jam/[slug]/setup`** — a one-time step shown right after creating a
  jam: round requirements + "start the jam," so there's something
  structured to do immediately instead of landing on the full dashboard.
  Purely a shortcut — everything here is also on Manage for later edits,
  and you can skip straight there instead.
- **`/jam/[slug]/manage`** — everything the owner does on an ongoing
  basis: the same round requirements/instrument catalog/add-people/join-QR
  setup, *and* live operation once the jam is active (the roster
  view/edit, the current/announced lineup, and the two buttons that
  drive a round forward — see below). The small QR-icon button next to
  the title shows a QR for this exact page *with the owner token baked
  in*, so another phone can scan it and get the same manage page there —
  drive it from either device, or both at once.
- **`/jam/[slug]/visualizer`** — the projector/iPad screen. Purely
  reactive: it never navigates anywhere on its own, it just reflects
  whatever happens on the manage page, live, over SSE.

### Round lifecycle: upcoming → announced → current → played

A round has one more state than you'd expect: `announced` sits between
`upcoming` and `current`. The **"Next round"** button
(`POST /api/jams/:slug/rounds/:id/advance`) moves the next upcoming round
to `announced` — which is what makes the visualizer flash the full-screen
"now taking the stage" takeover with everyone's name in huge text. The
**"Start"** button (`POST /api/jams/:slug/rounds/:id/progress`) then
moves it to `current`, which drops the takeover and returns the
visualizer to its normal ambient view with the small overlay + ticker.
Hitting "Next round" again closes out whatever was `current` to `played`
and announces the following one — around and around.

Outside that flow, any round that isn't `played` yet can still have
individual slots reassigned from a dropdown in the round list (e.g.
someone called up for drums isn't actually there) — auto-assign and
manual-from-the-pool both land in the same place, manual mode just
starts with every slot empty for you to fill in.

### Auto-generated lineups

`POST /api/jams/:slug/rounds/generate` (see
`backend/internal/generator/generator.go`) walks the requirements in
order; for each one it pulls musicians who play that instrument and
haven't already been placed in this round, ranks them by how many times
they've played so far (fewest first, randomized among ties), and takes a
random count between `min` and `max`. That's the whole fairness model —
no persistent "turn order", just least-played-first with enough
randomness that the same pairings don't show up every round.

### Visualizer

`/jam/[slug]/visualizer` is meant for a laptop or iPad plugged into a
projector. It asks for mic access, feeds the stream into Butterchurn
(through a compressor/gain stage, and a scaled-down internal clock, both
tuned to keep the motion calm rather than frantic), and subscribes to the
SSE stream (with a slow polling fallback) to update: the current round's
names/instruments at the top (or the full-screen takeover while a round
is `announced`), and a news-ticker-style marquee along the bottom
scrolling the next round's lineup.

### Live updates (SSE)

`GET /api/jams/:slug/events` is a Server-Sent Events stream — an
in-memory pub/sub (`backend/internal/api/broker.go`) wakes up every
subscriber for a jam whenever anything about it changes. There's no
payload, just an "update" ping; subscribers (manage, the visualizer, and
a musician's own page) just refetch.

### Toasts

Self-signup (`RosterForm`, used by the public page, the join-QR modal,
and the join page itself) reports success/failure via toast notifications
(`components/ToastProvider.tsx`) rather than inline form text — "You're
in! 🎉" or the specific error, bottom of the screen, auto-dismissing.

### Editing instruments

Both the signup form and the roster's inline editor use the same
combobox (`components/InstrumentPicker.tsx`) instead of free text:
click the field to open a dropdown — guitar/bass/drums/vocals/keys
pinned first, then the rest of the jam's catalog ranked by how many of
its musicians already play each one — type to filter, click to
add/remove (selected instruments show as removable tags right in the
field), or type something not listed and hit "+ Add" to create it.
Typed-in instruments go through the same `addInstrument` endpoint as
everywhere else, so they're a real, deduped catalog entry from then on,
not just text stuck on that one person.

### Push notifications

Optional and account-free: a musician's own page can opt into "notify
me when I'm up" via the Web Push API (`components/NotifyMeButton.tsx`,
`public/sw.js`), subscribing against their musician id the same way
everything else there works. The backend (`internal/api/push.go`) stores
the subscription in `push_subscriptions` and fires a push — via
[webpush-go](https://github.com/SherClockHolmes/webpush-go) and a VAPID
keypair — to everyone slotted into a round the moment it's announced.
No `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` set means this silently does
nothing (the button doesn't even render) rather than erroring; see
`.env.example` for how to generate a pair.

### A musician's own page

Signing up (whether through the main signup page or the QR-code join
flow) redirects to `/jam/[slug]/musician/[musicianId]` — a personal page
that needs no owner token, just the musician's own id as the capability.
It live-updates via the SSE stream to show "you're on now," "N rounds
until you're on," or "not scheduled yet," and lets that person edit their
own name/instruments or drop out entirely (`.../musicians/:id/self`,
public endpoints distinct from the owner-only roster routes).

## Known limitations / next steps

- No rate limiting on self-signup, jam creation, or the self-service
  musician endpoints.
- The owner token is a bearer capability, not a real credential — anyone
  who gets the link (or scans the manage page's QR) can manage
  the jam, by design, but there's also no way to revoke/rotate it short of
  editing the database. Same idea for a musician's own page: whoever has
  that link can edit or drop that entry.
- There's no concept of "which device is the projector" — the visualizer
  is just whatever's open at `/jam/[slug]/visualizer`; you point the right
  screen at the right URL yourself.
- Web Push needs a secure context — fine on `localhost`, but a real
  deployment needs HTTPS or the browser won't let a service worker
  register at all. Push sends are fire-and-forget with no retry; a
  subscription that comes back expired just gets deleted.
- No real accounts, so no cross-device/cross-jam memory of a musician's
  name or instruments — every jam is a fresh signup. Google login was
  considered and intentionally deferred (bigger lift: real sessions,
  a users table, OAuth credentials) in favor of shipping push
  notifications on the existing capability-link model first.
