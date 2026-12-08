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

`jams` (with an optional `round_duration_seconds` — see below) →
`musicians` (name + instruments), an `instruments` catalog per jam
(seeded with common ones; anyone signing up can add a new one, which
dedupes by normalized name so it can't fork into typo-variants), and
`role_requirements` (instrument, min, max — "0 to 2 guitarists" etc). Each
`round` has a fixed set of `round_slots` (one per unit of `max` for every
requirement, even if unfilled, so the UI can show "needs a bassist" gaps),
each optionally pointing at a musician.

### Setup → Manage vs. Visualizer

Three pages, the first two meant for the owner, the third for (up to) a
separate device/screen:

- **`/jam/[slug]/setup`** — a one-time step shown right after creating a
  jam: round requirements, an optional round time limit/headcount
  band/stop condition, and "Create the jam." That button does three
  things at once — locks in the roster so far, flips the jam to active,
  and (new) builds its first lineup automatically, so there's no
  separate "now build the lineup" click for the common case. Purely a
  shortcut either way — everything here is also on Manage for later
  edits, and you can skip straight there instead.
- **`/jam/[slug]/manage`** — everything the owner does on an ongoing
  basis: the same round requirements/instrument catalog/add-people/join-QR
  setup, *and* live operation once the jam is active — building the full
  lineup schedule, the current round + countdown timer (if one's
  configured) with Start/End Round, and the whole schedule as an editable
  list. The small QR-icon button next to the title shows a QR for this
  exact page *with the owner token baked in*, so another phone can scan
  it and get the same manage page there — drive it from either device,
  or both at once.
- **`/jam/[slug]/visualizer`** — the projector/iPad screen. Purely
  reactive: it never navigates anywhere on its own, it just reflects
  whatever happens on the manage page, live, over SSE.

### The lineup schedule: finite jams vs. open-ended jams

A jam is **finite** if it has a `maxRounds` cap set (on Setup/Manage's
"Round limits" panel) — its *entire* schedule is generated up front,
exactly `maxRounds` rounds, the moment the jam is created
(`bootstrapScheduleIfPossible` in `jams.go`). The whole thing shows up
as an editable list on Manage, and — since the owner can see the whole
night's plan — on the public jam page too, as a read-only "Tonight's
lineup." Any upcoming (or current) round's slots can be reassigned
right there, including whichever one is "next," so there's no separate
"announce" step to fix a no-show before they're due up.

A jam with no `maxRounds` (and no `endAt`, see below) is **open-ended**:
there's no fixed schedule to show in full, because there isn't one yet.
It bootstraps with just a 2-round head start (`infiniteModeHeadStart`)
instead, and grows one round at a time from there — see "Always one
round ahead" below. This is also what fixed a real bug: a small roster
that only takes a couple of rounds to cycle through fairly used to get
exactly that many rounds generated and then have nothing queued up next
("aborts early"). Reusing the same musicians round after round is
completely fine and expected for an open-ended jam, not something to
avoid.

### Always one round ahead

For an open-ended jam, **Start Round** doesn't just start the next
round in line — if that leaves nothing queued up after it, it also
generates one more round on the spot (`extendScheduleByOne` in
`rounds.go`), using the exact same fairness logic and historical
play-counts as the initial schedule. The effect: by the time a round
is actually current, the room already knows who's up after them — it's
never generated reactively only once that round ends. A finite jam
never does this; its schedule was already complete from the start.

### Round lifecycle: upcoming → current → played

Simpler than it used to be — no more in-between "announced" state. The
**"Start Round"** button (`POST /api/jams/:slug/rounds/start`) always
starts whichever upcoming round is next in line, in schedule order, and
sets `started_at`. **"End Round"** (`POST /api/jams/:slug/rounds/end`)
closes out whatever's current. Between the two — before the jam's first
round, and in the gap after ending one — nothing is current, which is
exactly the signal the visualizer uses to show its NEXT UP screen (see
below). An optional per-jam round timer (set on Setup or Manage) counts
down from `started_at` once a round is current, turning red and
counting negative if it runs long; it's a visual cue only, nothing ends
automatically.

When the round that's current is the *last* one in the schedule (nothing
queued after it), the visualizer's bottom ticker swaps its usual "Next
Up: ..." for a **"Last Set!"** banner instead of a confusing "no one
queued up" — see `lib/lineup.ts`'s `isLastRound`.

### Fairness: a schedule, not just a round

`backend/internal/generator/generator.go` builds one round at a time the
way it always has — rank eligible, not-yet-placed musicians by how many
times they've played (fewest first, shuffled among ties), pick a random
count within the requirement's min/max band. The new part
(`GenerateSchedule`) just calls that in a loop for the whole schedule,
feeding each round's picks forward into the next round's play-count
tally. The net effect: a role with more willing players than slots
cycles through everyone before it repeats anyone; a role with exactly
enough players to fill it (the one drummer who's required every round)
simply repeats every time, because there's no fairer option.
`SuggestRoundCount` (still used for the *suggested* count shown on
Manage's "Build the lineup" fallback panel) works out one fair cycle
through the roster. The jam's actual schedule length is simpler than
that now, though: `maxRounds` exactly, if set (a finite jam — see
above), or just a 2-round head start otherwise (an open-ended jam,
which then grows one round at a time via "Always one round ahead").

Two more optional, jam-wide knobs sit on top of each requirement's own
min/max, set from Setup/Manage's "Round limits" panel
(`PUT /api/jams/:slug/round-limits`):

- **Min/max members per round** — a total-headcount band regardless of
  instrument mix. `generator.balanceHeadcount` tops a round up (pulling
  in whoever's least-played and still eligible) or trims it down
  (removing whoever's most-played first) to fit the band — but a
  requirement's own min/max always wins if the two constraints can't
  both be satisfied (e.g. a max lower than the sum of every
  requirement's own minimum).
- **Max rounds, or an end time** — mutually exclusive (the API rejects
  setting both). `maxRounds` is what actually makes a jam "finite" (see
  above) — it's generated as the schedule's exact length. `endAt` alone
  doesn't predict a round count, so a jam with only an end time still
  generates/grows like an open-ended one; either way, the real stop is
  enforced where it matters, at **Start Round**: starting is rejected
  (409) once the next round's number would exceed `maxRounds`, or once
  starting now (plus the round duration, if one's set) would run past
  `endAt`. `endAt` is stored as an absolute instant — the frontend's
  datetime picker captures it in whatever timezone the operator's own
  device is in, "local system time" in the literal sense of the room's
  actual clock.

### Dropping out mid-schedule

If a musician leaves — their own "drop out," or the owner removing them
— any *upcoming* round they were slotted into gets a replacement pulled
from the same fairness pool (least-played, not already booked elsewhere
in that round) rather than just going silently empty.
`current`/`played` rounds are left alone (the round already happened, or
is happening); a slot with no one left to fill it stays an open gap,
same as any other unfilled slot.

### Visualizer

`/jam/[slug]/visualizer` is meant for a laptop or iPad plugged into a
projector. It asks for mic access, feeds the stream into Butterchurn
(through a compressor/gain stage, and a scaled-down internal clock, both
tuned to keep the motion calm rather than frantic), and subscribes to the
SSE stream (with a slow polling fallback) to update: the current round's
title/names/instruments at the top — sized to actually read from across
a room (large title, large name chips, not the compact text that's fine
on a phone) — and a news-ticker-style marquee along the bottom scrolling
the next round's lineup. Whenever nothing's current, a NEXT UP screen
fades in over the (paused, not torn down — no re-prompting for mic
access) canvas with the next round's names, and fades back out the
moment Manage starts one.

### Casing

Musician names and instruments are stored exactly as typed (instruments
additionally get lowercased for dedup — see "Editing instruments"
below), and normalized only for *display*, everywhere, by the same two
small helpers: `lib/textCase.ts`'s `properCase()` for names (handles
sloppy/`ALL CAPS` input by title-casing each word) and Tailwind's
`capitalize` class for instruments (safe since they're already
lowercase in storage, so there's no inner capital to accidentally
clobber). `lib/lineup.ts`'s `lineupEntries()` applies `properCase()` to
names once, centrally, so every lineup display (Manage, the ticker, the
visualizer, the NEXT UP screen) gets consistent casing for free.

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
keypair — the moment Start Round makes the *following* round "next": by
then that round's musicians are the ones who need the heads-up.
No `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` set means this silently does
nothing (the button doesn't even render) rather than erroring; see
`.env.example` for how to generate a pair.

### A musician's own page

Signing up (whether through the main signup page or the QR-code join
flow) redirects to `/jam/[slug]/musician/[musicianId]` — a personal page
that needs no owner token, just the musician's own id as the capability.
It live-updates via the SSE stream to show "You're on now! 🎤," "You're
up next!" (with a live countdown of the current round's remaining time,
if the jam has a timer configured, so they know roughly how long they've
got), "N rounds until you're on," or "not scheduled yet" — and lets that
person edit their own name/instruments or drop out entirely (with a
confirm-first modal) via `.../musicians/:id/self`, public endpoints
distinct from the owner-only roster routes.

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
- Fairness across a generated schedule is "as even as the random count
  within each requirement's min/max band allows," not a hard guarantee —
  a role with a wide band (e.g. 0–2 guitarists) can land on 0 for a
  given round by chance, so on a short schedule someone eligible might
  not get picked at all. Widening the band's floor or generating more
  rounds makes that less likely; it's never fixed by special-casing who
  "deserves" a slot.
- Min/max members per round is the same kind of best-effort: max only
  ever trims, min only ever tops up — neither forces an exact headcount
  unless set to the same value, and both yield to a requirement's own
  min/max if the two genuinely conflict (e.g. a max lower than the sum
  of every requirement's own minimum).
- The schedule is generated once; there's currently no "regenerate" if
  the owner wants a do-over after rounds already exist (create a new
  jam, or edit the generated schedule by hand from Manage instead).
