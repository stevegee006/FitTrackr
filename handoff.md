# HANDOFF — FitTrackr

_Last updated: 2026-12-19 — **UX Round 4** on `ux/round-4`: see "Round 4"
below and #161–#164. Round 3 (merged, PR #4): "Round 3" and #160. Round 2 (merged, PR #3): "Round 2" and #155–#159. Before that, 2026-12-18 (through the Liquid Glass redesign, `39ce994` →
`0035da5`). **The whole web app was reorganised and restyled** from
`FITTRACKR_UX_REDESIGN.md` (seven phases, all shipped): five tabs (Today · Plan ·
Start · Progress · Me), a glass design system, a logger with no blocking
modals, Me as one autosaving list, and the native watch / Live Activity /
complication on the same palette (Swift **not yet compiled** — see the
"Redesign" section below, then #148–#154). Before that, through `599f63d`:
**Two things to read first if you
are picking this up cold.** (1) The 09-12 QOL batch shipped: per-exercise
remembered rest, a rest timer that survives leaving the page, bulk set apply,
an applyable AI suggestion, and today's unfinished session at the top of the
dashboard. Migration `0012` is applied. (2) **The native iOS app does not
currently launch** — the iOS 27 SDK kills a non-UIScene app at startup (#141),
the build machine has moved to an Apple-silicon Mac because the Intel one can
never build for a watchOS 27 watch again, and the UIScene migration is written
up but not yet run. Start at the 09-21 → 09-24 log entry, then #141–#144.
Previously, through `5c182b1` — a **native iOS app** exists:
a Capacitor shell around the deployed web app, with a session Live Activity, a
runtime-configurable server, and an **Apple Watch app that records the workout
as a real `HKWorkoutSession`**, whose heart rate and active energy are read
back into the session summary. The watch also shows the rest countdown
full-screen, offers it as a **face complication**, and pauses with the phone
in **either direction**. Also this batch: the tutorial no longer dies partway,
screenshot import works on real screenshots, and the exercise library and
training goals are reachable at all. On 09-07: HealthKit workouts recorded
elsewhere are imported automatically, and a whole class of bug was cleared out
— **planned workouts were being counted as work already done** everywhere from
the dashboard rings to program adherence to personal records. Late on 09-07:
the rest timer grew alerts on both devices — including a chime that survives
the ring/silent switch — wrist controls for skip and ±10s, and a Live Activity
that reverts itself when rest ends. On 09-09: a planned session can be moved
to another day from the calendar. Previously (2026-09-04, `6242178`): AI
answers persist in Redis, workout-type icons, exercise notes, coach reviews,
the next-week plan written into real workouts, five new muscle groups, Finish
finalising a workout, optimistic set updates, and the service worker that had
been strangling every API GET. Written as a handoff for the
next engineer (or AI session) picking this up. The user-facing feature list and
setup instructions live in [README.md](README.md); **this file is about intent,
state, and sharp edges** — the things you would otherwise have to rediscover by
breaking something._

> **iOS/watchOS work starts at #110.** The whole native app was built and
> shipped to a device in two sittings, and nearly every hour lost went to
> something that failed *silently*: plugins that never registered, files Xcode
> compiled from a copy, five separate install gates that all report as the same
> sentence, and a splash screen that was working correctly and looked broken.
> #113–#121 and #126–#129 are that story. Read them before touching
> `apps/ios`.
>
> **Read sharp edges #56–#113 before touching iOS layout, asset generation, AI
> prompts, summaries/PRs/awards, the auth/refresh path, persisted timer state,
> cardio/bodyweight handling, muscle-group enums and labels, the finish/reopen
> flow, what counts as a performed set, or trusting any `git`/`gh`/preview command in
> this workspace.** Those cost the most time to learn. If you only read three:
> **#77** (a hook below an early return took the whole workout page down in
> production), **#64a/#64b** (a scoped `git add` plus a stale `shared/dist`
> break CI while your local build stays green) and **#74** (filtering on
> `weightKg` deletes cardio and bodyweight work — it has now shipped three
> times). Then **#95**, if anything reports a network error in the deployed
> app.
>
> **Four test suites, 201 assertions:** `pnpm --filter @fittrackr/api test`.
> There is still no frontend test runner, and this batch is a fresh argument
> for one: the tutorial dead-ending, the orphaned pages, and the cramped rings
> were all found by a human looking at a screen.

## Round 4 (2026-12-19) — smooth motion, appearance, calendar forward

Spec `FITTRACKR_UX_ROUND4.md` (deck slides 25–27), branch `ux/round-4`.

**J — motion, iOS first.**
- Ambient background: ONE static viewport-sized layer (`.ft-ambient`, radial
  gradients from `--ambient-1..3`). The three 90vmax drifting blobs with
  `will-change` are gone. `data-motion="subtle"` (opt-in) crossfades an
  `::after` layer's opacity only, paused on `[data-sheets]`, `[data-focus]`,
  `[data-scrolling]`, `[data-hidden]` (set by `components/layout/MotionState`,
  which also sets `data-ios`).
- Start glow: `.ft-breathe::after`, opacity + scale (`ft-glow`); no
  box-shadow animation anywhere.
- Page behind a sheet: scale only (no radius transition); none on iOS.
- Blur budget: in-flow `glass` has NO backdrop-filter (tint + sheen only).
  Blur is on `glass-chrome` (tab bar, dock), `glass-sheet` and the `.ft-scrim`
  (not on iOS). `--glass-radius: 20px` on iOS.
- Motion scale: `--dur-tap` 120, `--dur-ui` 180, `--dur-sheet` 300,
  `--ease-ios` cubic-bezier(.32,.72,0,1). Button presses: transform + opacity.
- Sheet drag and SwipeRow: offsets live in refs and are written to the DOM in
  a rAF; React state changes only on release / side / armed.
- `Sheet keepMounted`: the Start sheet warms its queries on
  `requestIdleCallback` and stays mounted (visibility hidden, inert) — the
  first open measured 11 ms, no long tasks.
- Haptics: `haptic()` in `lib/native.ts` → Capacitor Haptics in the shell
  (`@capacitor/haptics` added to apps/ios — needs `cap sync ios` + rebuild),
  `navigator.vibrate` elsewhere. Light on set complete, success on finish.
- Reduced motion: sheets fade. dvh, `touch-action: manipulation`, no tap
  highlight, passive listeners.

**K — Appearance (Me → Appearance).** `lib/appearance.ts`,
`components/me/AppearanceSheet.tsx`, `providers/ThemeProvider.tsx`
(`AppearanceSync`). `<html data-bg data-accent data-glass data-motion>` +
`.dark`. The `gray-*`, `indigo-*`, `emerald-*`, `rose-*` ramps in `@theme`
resolve through variables, so every class retints. Generated, contrast-checked
token blocks in globals.css ("Appearance tokens" — regenerate, don't hand-edit;
the generator lived in the session scratchpad, 7,203 checks, 0 failures).
`--on-accent` for text on accent (dark text on amber/green/teal/orange in
dark mode); a rule maps legacy `bg-indigo-* text-white` to it. Stored in
`user_settings.appearance` (migration 0019), mirrored to localStorage
(`fittrackr-appearance`), applied by an inline boot script in `<head>`;
theme-color meta is managed by that script (Next's `viewport.themeColor`
removed). Default indigo moved to #6366E6 to pass 4.5:1.

**L — calendar forward.** Plan = **Schedule · Program · Targets**; `/plan`
is Schedule, the list moved to `/plan/program` (redirects for
`/plan/calendar`, `/plan?next=`, `/programs`, `/workouts`). Model in
`lib/calendar-plan.ts`, data/move hooks in `lib/use-calendar.ts`, UI in
`ScheduleGrid`, `ScheduleDaySheet`, `ScheduleAgenda`, `CalendarSheet`,
`WeekStrip`. Planned = dashed chips, logged = dots, missed = dimmed ×,
legend, All/Strength/Cardio/Logged filter (`?show=logged`), week/month,
agenda (next 7 program days). Move a session: "Move to…" or hold-and-drag a
chip → program-edit op `moveDay` (swaps if occupied; Undo by snapshot).
Today's strip swipes weeks and opens the calendar sheet (half = week, full =
month). Drag is untested on a real phone.

**M — leftovers.**
- Stale Hack Squat cue on Leg Press: migration `0020_clear_stale_swap_cues`
  (programs + unfinished workouts; finished ones keep theirs).
- Starting load: `resolveExercise` prefers an exact name (own exercise first);
  `last-session?performed=1` falls back to the latest EARLIER-day session with
  weights, ticked or not.
- Borrowed weight explained in the workout: `exercisePlan[id].loadNote`
  ("From RDL 170 lb × 11"), shown until a working set is done.
- Mouse drags dismiss sheets (header via window listeners, body via pointer
  events). "Last week" card says "No strength sessions last week · N cardio".
  Watch reminder toast once a day.

## Round 3 (2026-12-19) — sheets that fit the hand, program notes in the workout

Spec `FITTRACKR_UX_ROUND3.md` (deck slides 23–24), branch `ux/round-3`.

- **Sheet sizing** (`components/ui/Sheet`). New default detent `fit`: as tall
  as the content, capped at 62dvh. `half` 62, `full` 92 (was 94). **No sheet
  opens at full**: `detents={['full']}` behaves as `['half','full']` and an
  `initial="full"` opens at the detent below. A sheet grows when its list is
  scrolled, when a field in it is focused, or when dragged up. Use
  `['fit','full']` for "short until it needs more" (History, Swap, calendar
  day). Menus, confirms and pickers pass no detents.
- **Swipe down from anywhere** (#160). The whole header (handle + title, 56px
  min) drags; on touch the body drags once its list is at the top. Closes past
  30% of the height or on a flick > 0.5 px/ms; a pull from a raised detent
  drops one level first. Every sheet has a visible ×. Sheet chrome is
  `user-select: none` (`.ft-sheet-chrome`); inputs and `.select-text` keep
  selection. Mark anything in a sheet that drags vertically on its own with
  `data-no-sheet-drag`.
- **Thumb zone.** Search fields sit at the bottom of search sheets
  (`ExerciseSearchForm`, `searchAtBottom` default on) with results stacking up;
  Swap shows 4–6 alternatives (same muscle, same equipment first) before you
  type (`alternativesFor`). Rest: ring in the middle, every control in the
  footer. Menus: `components/ui/MenuRow` (52px rows, 16px text) inside a
  `data-menu` list, which moves the destructive row to the TOP above a divider.
  The workout ••• is also in the focus dock and on a long-press of the title.
- **Resting keeps the dock.** The rest bar stacks above a 52px workout dock
  (`--rest-bottom`, `--focus-dock-h`, set by CSS `:has([data-focus-dock])`).
- **Undo window and volume.** `GET /workouts/volume?exclude=id,id` drops
  workouts still inside their Undo window; `excludePending()` from
  `lib/use-delete-workout` appends them, so a deleted session stops counting
  in the muscle bars at once.
- **Program days before the program existed are blank**, on Plan and Today:
  `programFirstDay(p)` = the chosen start date, else the creation date.
- **Program notes carry into the workout** (Phase H, migration `0018`). The
  cue stays in `workouts.exercise_notes` (exerciseId → cue) — which was
  **never written before**: create/update ignored the field, so every program
  cue was silently dropped. New `exercise_plan` JSONB (exerciseId →
  `{ repMin, repMax, rpe, name }`, `name` being the program's spelling so
  "Save to program" can find it) and `session_note` (the week note). The
  logger shows the cue with a "Plan" tag (`components/workout/PlanCue`; edit,
  Save, Save to program → `setExerciseFields` with `dayOfWeek`, current week
  to the end, with Undo), the plan's range and RPE on the rep chip (editing it
  writes the workout's plan, not the global preference), and the week note as
  a banner (`SessionNoteBanner`, one line after the first ticked set). Swap or
  remove clears the cue. Summary and History show the cue in effect.
- **One starting load** (`fetchStartingLoad` in `lib/workout-draft`): the top
  working set of the last PERFORMED session, used by both the preview and the
  created sets (they used to disagree: 50 lb vs 65 lb). No history → 90% of
  the closest related lift (`api/src/services/related-lift.ts`,
  `GET /exercises/:id/suggested-load`), labelled "Suggested from …", else
  "Set a starting weight".
- **Workout preview** (G.4): rows read-only until Edit; muscles most-worked
  first, capped at 3 (+N), and "N/T this week" only where the session adds
  2+ sets to a muscle under target; Start and "Not today" pinned at the bottom.
- Smaller: full type names on day cells ("Upper", not "Uppe"), the week row
  scrolls to the current week with faded edges, Highlights align with the
  column (`scroll-padding`), the coach card shows the window it read
  ("Nov 20 – Dec 19"), Add exercise's Recent is filtered to the session's
  muscles.

## Round 2 (2026-12-19) — smooth flow, real glass

Spec `FITTRACKR_UX_ROUND2.md` (deck slides 15–22), branch `ux/round-2`.

- **Glass actually blurs in production now** — it never did (#155). One layer
  stack (#157); sheets hide the tab bar and recede the page; the logger of the
  running session is a **focus mode** (no tab bar; dock = `+ Exercise` and
  `Finish · 12:34`).
- **Sheets** (`components/ui/Sheet`, detents peek 38 / half 62 / full 94 dvh,
  pushed steps with a back chevron). Everything that was an inline panel, a
  page jump or a fixed modal is one: Start → preview, Add exercise, History,
  Swap, plate calc, rest, exercise detail, Log weight, measurements, Me
  pickers (`components/ui/OptionSheet`), new program / targets, calendar day,
  coach review, awards, recap, admin confirms.
- **Pre-start preview** (`components/start/WorkoutPreview`, `lib/workout-draft`)
  on every start path: Up Next, Start sheet rows, AI generate, screenshot
  import, calendar, `/workouts/new`. Nothing is written until Start / "Add to
  <day>". Starting from Up Next is therefore **two taps** (Round 1 had one) —
  the newer spec wins. A start on a day the program has a session of the same
  type is linked to that program day.
- **Swipes** (`components/ui/SwipeRow`): set rows (right = done, left =
  delete), exercise header (Swap · Remove), workout rows everywhere
  (`components/workout/WorkoutRow`: Copy · Move · Delete), measurement rows,
  program and target cards (Archive · Delete), rest bar (left = skip, up =
  expand), calendar month, the Progress week card, segment pagers on Plan and
  Progress (`components/layout/SegmentPager`, `progress/ProgressShell`), and
  left-edge back on pushed pages (`components/layout/EdgeSwipeBack`). Every
  swipe has a visible tap equivalent. Anything that swipes on its own carries
  `data-swipe-row` or `data-no-pager`.
- **One delete pattern** (#158).
- **Progress** is three segments, Summary · Lifts · Body. Recap, awards and
  coach are sheets from Summary (their routes still work as deep links).
  `GET /personal-records/lifts` feeds the Lifts rows in one request.
- **Strength vs cardio** (`api/src/services/session-kind.ts`): every workout
  row carries `kind` (strength / cardio / none); imported 0-set "Strength
  Training" counts as neither; duplicate imports are dropped on insert and on
  read. Me › Training › "Cardio counts toward training days" (migration
  `0016`, default off). Over target reads "5 of 5 · +1".
- **Programs**: a chosen start date (migration `0017`, "Today" / "Next
  Monday"), `PATCH /programs/:id` (rename, archive, restart, restore), a
  `setDay` edit op for manual day editing, swap clears the old cue, Undo by
  snapshot (#159), units in the generation prompt, weekday names in Ask AI.
  Day strip shows done / missed / today; deload weeks say so.
- **Library**: `POST /exercises/:id/merge { intoId }` moves the caller's sets,
  notes, preference and PRs; deletes the source if it was their own unused
  custom exercise. Edit / Delete for your own custom exercises.
- Not done: the preview's "Update program" toggle (edits are today-only);
  reorder is arrow buttons, not drag; the "empty rest ring" could not be
  reproduced. The spec's desktop dialog / rail items are skipped — phone
  layout only.

## Redesign (2026-12-18) — what moved where

The spec is `FITTRACKR_UX_REDESIGN.md` (kept outside the repo, with a UX review
doc and a deck). Commits: `0082cf8` native palette, `39ce994` design system +
nav + Today, `d6aa2cb` logger, `0147ab2` Me + Progress, `0035da5` polish.

**Routes.** Old URLs 308-redirect (`next.config.ts`), so bookmarks keep working.

| Tab | Route | Contents |
|---|---|---|
| Today | `/dashboard` | Greeting + streak chip, **Up Next** hero (today's program session with Start, Resume, Done today, Program complete, or rest day), week strip, volume vs target, last 3 sessions |
| Plan | `/plan`, `/plan/calendar`, `/plan/goals` | Programs (`components/plan/ProgramsView`), calendar (`CalendarView`), set targets (`GoalsView`). `/exercises` and `/exercises/:id` light this tab |
| Start | centre button → `StartSheet` | Today's plan, repeat last, templates, AI generate / import. Mid-session it is **Resume** with a live ring |
| Progress | `/progress`, `/recap`, `/lifts`, `/body`, `/awards`, `/coach` (all under `/progress/`) | Overview with Week/4wk/12wk/Program/Year, the weekly recap, PRs, body + quick weight log, awards, the AI coach |
| Me | `/profile`, `/profile/{settings,security,photos}` | One grouped list. Training and Body fields **autosave** |

`/workouts/new?type=|from=|date=` is a **draft**: it writes nothing until
Start. `/workouts/:id?start=1` opens the logger with the clock already running
— that is how Today's Start is one tap. Old → new: `/programs`→`/plan`,
`/workouts`→`/plan/calendar`, `/training-goals`→`/plan/goals`,
`/trends`→`/progress`, `/recap`→`/progress/recap`, `/coach`→`/progress/coach`.

**Design system** (`app/globals.css`). The `gray-*` and `indigo-*` scales are
*redefined* in `@theme` (ink ramp; indigo rebuilt on the accent `#6E73F5`), so
existing classes retinted without touching 17k lines. `emerald` is untouched
and means **done** only. Utilities: `glass` (in-flow), `glass-chrome` (for
`position: fixed` — blur on a pseudo-element child, see #149), `surface`,
`accent-glow`. Primitives: `components/ui/Sheet`, `providers/FeedbackProvider`
(`toast` with Undo, `confirm` as a sheet — never `alert()`/`confirm()`),
`components/layout/PageHeader` (+ `Segmented`, `SegmentedNav`). Reduced motion
and reduced transparency are honoured in CSS.

**Desktop: there is none, on purpose.** Every screen size gets the phone
layout: one `max-w-lg` column, centred, with the floating tab bar. The redesign
briefly added a glass side rail and two-column Today/Progress at ≥1024px; the
owner removed it the same day ("it should all just look like the mobile
browser"), the second time that call has been made (`38ff3a7` was the first).
Do not reintroduce `lg:` layout. The one `lg:hidden` left is the status-bar
scrim, which exists for the iPhone notch.

**Data.** Migration `0015` adds `workouts.accepted_suggestions` (JSONB): Apply
on an overload suggestion stores it, and the session coach now gets the rep
range, the last 8 sessions and that accepted suggestion (spec 3.8). Programs
gained derived `startDate`/`endDate` (#151).

**Native.** `apps/ios/native/watch/WatchWorkoutView.swift`,
`WorkoutLiveActivity.swift` and `complication/RestComplication.swift` use the
same palette; real Liquid Glass only behind `#available(watchOS 26.0, *)`.
**Written on Windows and not compiled** — build on the Mac before trusting it;
`apps/ios/README.md` "Liquid Glass on the native surfaces" lists the one
signature to fall back on.

**Local stack used to build this** (first time the UI was driven in a real
browser during development): Postgres 17 and Redis 7 in Docker
(`fittrackr-dev-pg` on 127.0.0.1:55433, `fittrackr-dev-redis` on :56380),
env in `.env.dev.local` (gitignored), `.claude/launch.json` for the two dev
servers, and `packages/api/prisma/seed-demo.ts` for a demo lifter with ten
weeks of history and a running program — see #154.

## Goal

A self-hosted, privacy-first workout & training tracker for Steve Gee, run as
an installable PWA against his own Docker stack. Sibling project to
MacroTracker (same author, same stack choices, same server) — the two apps
are deliberately separate deployments that happen to share a parent domain,
which is the source of one of the sharper edges below (passkeys).

Design stance: real production app, not a toy — Postgres + Redis + JWT auth +
multi-user + admin panel. But it has **one real user**, so throughput and
horizontal scaling have never been a design constraint, and several places
assume a single API replica (noted below). AI features are **bring-your-own-key**
per user; no vendor key is ever baked in.

The primary use case that drives UX decisions: **logging a workout on a phone,
mid-set, one-handed, in a gym.** That is why the workout detail page has grown
collapsible exercises, oversized tap targets, a persistent timer, and
auto-collapse on completion. Anything that adds a tap to that flow is a
regression.

## How to run

```bash
cd D:\dev\FitTrackr
pnpm install
pnpm dev              # turbo: api on :4000, web on :3000
```

Requires a reachable Postgres + Redis (`DATABASE_URL`, `REDIS_URL`). For a
full local stack:

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

| Command | Does |
|---|---|
| `pnpm dev` | turbo dev, all packages, hot reload |
| `pnpm build` | turbo build (api → dist, web → .next) |
| `pnpm db:migrate` | `prisma migrate dev` — **interactive, prompts for a name** |
| `pnpm db:push` | `prisma db push` — schema sync without a migration |
| `pnpm db:seed` | seed the exercise library |
| `pnpm db:studio` | Prisma Studio |

**Migration gotcha:** `pnpm db:migrate` is `migrate dev` and will sit there
asking for a migration name — it is for authoring migrations, not applying
them. To apply existing migrations to a deployed DB use
`cd packages/api && npx prisma migrate deploy`. In practice you rarely need
to: see "Deployment" below, the container migrates itself on boot.

## Deployment

Docker Hub images built by GitHub Actions (`.github/workflows/docker-publish.yml`)
on every push to `main`: `geaves006/fittrackr-api` and
`geaves006/fittrackr-web`, tags `latest` + branch + sha + semver on `v*` tags.
Build matrix targets the `production` stage of each Dockerfile, GHA layer cache.

Runs as a **Portainer stack** — db, redis, api, web. "Pull and redeploy" in
Portainer is the entire update procedure.

**The live stack was NOT deployed from `docker-compose.portainer.yml`.** That
file sets `container_name: fittrackr-api` etc., but the running containers are
named `fittrackr-api-1` / `fittrackr-web-1` / `fittrackr-db-1` /
`fittrackr-redis-1` — the Compose-generated `<project>-<service>-<n>` form,
i.e. it came from the README's compose block. This matters the moment you go
looking for logs: `docker logs fittrackr-api` returns
`No such container`, and if you pipe it through `grep 2>&1` the daemon's error
gets swallowed and it looks like an empty log rather than a wrong name. Always
confirm the name first:

```bash
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}' | grep -i fit
```

Logs are raw JSON pino in production (`pino-pretty` only outside production),
so errors are `"level":50`:

```bash
docker logs fittrackr-api-1 --since 30m 2>&1 | grep '"level":50' | tail -20
```

### The reverse proxy in front of the API has a read timeout — and it matters

**There is a proxy in front of `fittrackr-api.geehive.com`** (Fastify is built
with `trustProxy: true`, and request logs carry the forwarded client IP). Its
read timeout was **~20 seconds**, which is shorter than an AI request takes,
and it **closes the connection rather than returning a 504**. The symptom is
a `fetch` rejection in the browser — "Could not reach the server" — which
looks like a connectivity or application bug and is neither. See sharp edges
#95–#97 for the full trail; the short version is that this cost two wrong
diagnoses before anyone measured the elapsed time.

**Any endpoint that calls an AI provider needs that ceiling above ~120 s**, to
match the provider client timeouts in `ai-provider.service.ts` (120 s, 180 s
for PDF). For Nginx Proxy Manager that is the host's Advanced tab:

```
proxy_read_timeout 180s;
proxy_send_timeout 180s;
```

Traefik: `entryPoints.<name>.transport.respondingTimeouts.readTimeout`.

**How to tell this is happening again**: the client error reports how long the
request ran before it failed, and the API log shows an `incoming request` line
with **no matching completion line** for that `reqId`. If the server does log
a completion — with a `responseTime` longer than the client survived — the cut
is definitively downstream of Fastify.

**`packages/api/docker-entrypoint.sh` runs the migrations itself on every
container start** (`prisma migrate deploy`), so a redeploy applies pending
migrations with no manual step. See sharp edge #1 — its failure handling is
dangerous and you should know about it before you trust it.

## Architecture

pnpm 10 workspaces (`packages/*` and `apps/*`) + Turborepo. ESM throughout on the API side (`"type":
"module"`, so **relative imports must carry a `.js` extension** even in
TypeScript source).

| Package | Role |
|---|---|
| `packages/shared` (`@fittrackr/shared`) | Types, Zod schemas, constants. Imported by both api and web — **the contract**. Changing a schema here changes validation on the server and types on the client at once. |
| `packages/api` (`@fittrackr/api`) | Fastify 5 + Prisma 6, port 4000, prefix `/api/v1`. |
| `packages/web` (`@fittrackr/web`) | Next.js 15 App Router + React 19 + Tailwind 4 + TanStack Query v5, port 3000. |

### API layout — `packages/api/src`

`index.ts` → `buildApp()` in `app.ts` → `seedExercisesIfEmpty()` → listen on
`0.0.0.0:API_PORT`. Fastify is created with `trustProxy: true`.

Registration order in `app.ts`: cors → cookie → helmet
(`contentSecurityPolicy: false`, "CSP managed by Next.js") → rate-limit
(global 100/min) → prisma → redis → auth. Then every route inside one
encapsulated plugin at prefix `/api/v1`. Unprefixed: `GET /health`,
`GET /health/ready` (pings Postgres + Redis).

**Error handler** (`app.ts:50`) is the single funnel: `AppError` subclasses →
their own status + `{error:{code,message,details}}`; `ZodError` → **422**
`VALIDATION_ERROR` with `flatten().fieldErrors`; anything else → 500
`INTERNAL_ERROR`. Throw typed errors from `utils/errors.ts`
(`ValidationError` / `UnauthorizedError` / `ForbiddenError` / `NotFoundError` /
`ConflictError`) and the shape takes care of itself.

**Plugins** (all `fastify-plugin`-wrapped): `prisma.ts` (module-level
singleton client), `redis.ts` (ioredis), `auth.ts` (`@fastify/jwt` HS256,
**15 min** access tokens, decorates `fastify.authenticate`).

Routes: `auth/{index,oauth,passkey,sso}`, `users`, `exercises/{index,preferences}`,
`workouts/{index,import}`, `workout-templates`, `programs`, `training-goals`,
`personal-records`, `measurements`, `progress-photos`, `admin`.

Services (`src/services/`) hold the business logic; routes are thin. Notable
ones: `ai-provider.service.ts` (provider-agnostic AI façade),
`passkey.service.ts` (WebAuthn), `workout.service.ts` (sets, ordering, volume
aggregates), `personal-record.service.ts` (1RM + PR upserts),
`csv-import.service.ts`, `seed.service.ts`, `wger.service.ts` (exercise
lookup with 24 h Redis cache, fails soft).

The AI/coach side: `coach.service.ts` (30-day review, next-week plan),
`coach-reviews.service.ts` (the week and single-session reviews),
`weekly-recap.service.ts` (one calendar week's facts, no AI),
`plan-apply.service.ts` (writes a plan into real workouts) and
`ai-cache.ts` (**every** AI answer goes through this — see #107).

**Note the `*.service.ts` / plain-`.ts` split.** A file named `*.service.ts`
may import `logger`, Prisma and Fastify; the plain sibling holds the pure
logic and imports none of them. That is not stylistic: `logger` pulls in
`config/env`, which `process.exit(1)`s at import time when `DATABASE_URL` is
absent, so **a test importing a `*.service.ts` dies before its first
assertion.** The pairs are `workout-summary.ts` / `workout.service.ts`,
`program-expand.ts` / `program.service.ts`, `awards-rules.ts`, and
`plan-apply.ts` / `plan-apply.service.ts`. Anything you want to unit-test goes
in the plain file.

### Data model — `packages/api/prisma/schema.prisma`

Postgres, all PKs `uuid @db.Uuid`, snake_case via `@map`/`@@map`. Models:
`User` (+ `UserProfile`, `UserSettings` 1-1), `Passkey`, `BodyMeasurement`,
`ProgressPhoto`, `Exercise`, `Workout`, `WorkoutSet`, `WorkoutTemplate`,
`Program`, `TrainingGoal`, `PersonalRecord`, `SsoProvider`, `AppConfig`,
`ExercisePreference`.

Key invariants — the non-obvious ones:

- **`Workout.completedAt` is the only record that a session is finished**, and
  it is set exclusively by `POST /workouts/:id/finish` using **server** time —
  a client clock has already written nonsense into this table once (#72).
  NULL means open, so **every workout logged before migration `0009` reads as
  open.** That was deliberate: back-filling from `durationMin IS NOT NULL`
  would also have stamped the sessions whose duration was only ever typed in
  with the pencil, and nothing distinguishes those after the fact.
- **`Workout.exerciseOrder` is a denormalized `String[]` of exercise IDs**,
  maintained in application code only. `addSet` appends an ID if absent;
  **nothing ever removes one**, so the array drifts and can name exercises
  with zero remaining sets. The frontend defends against this by intersecting
  the saved order with the exercises that actually have sets, then appending
  any unlisted ones — keep that defence if you touch the ordering code.
- **`WorkoutSet.supersetGroupId` is a bare UUID with no FK** — it is a
  grouping token, not a relation. "All members belong to the same workout" is
  enforced only by the route handler.
- **`PersonalRecord` is unique on `(userId, exerciseId, recordType)`** — one
  row per record type, overwritten in place. **There is no PR history.**
  `setId` is another FK-less UUID and dangles once the source set is deleted;
  PRs are never recomputed on set update/delete.
- **`WorkoutSet.exerciseId` and `PersonalRecord.exerciseId` do NOT cascade** —
  an exercise referenced by any set cannot be deleted. That is why the admin
  panel got a *rename* rather than a delete-and-recreate flow for fixing
  typos in manually-added exercises.
- **`ProgressPhoto.filePath` stores ciphertext**, not a path — so it is not
  queryable or sortable, and it is unrecoverable if `ENCRYPTION_KEY` changes.
- **`WorkoutTemplate` has no FK/relation to `User`** at all — just a plain
  `userId` column. Scoping is manual `where: { userId }` in every query, and
  templates are *not* cascade-deleted with the user.
- `Exercise.createdBy` is `SetNull`, so custom exercises survive user deletion
  as `isCustom: true, createdByUserId: null`.
- **`Passkey.counter` is `BigInt`** — convert at every boundary; it is not
  JSON-serializable by default.
- `AppConfig` is a generic KV table keyed by `key` (the PK is the string).

### Migrations

Manually numbered, **not** Prisma's timestamp convention:

| Migration | Does |
|---|---|
| `0001_init` | Baseline: 13 enums, 15 tables, all indexes and FKs |
| `0002_exercise_preferences` | `exercise_preferences` table (rep ranges, target sets per user+exercise) |
| `0003_superset_group_id` | `workout_sets.superset_group_id UUID` nullable, no FK |
| `0004_set_is_completed` | `workout_sets.is_completed BOOLEAN NOT NULL DEFAULT false` |
| `0005_workout_exercise_order` | `workouts.exercise_order TEXT[] NOT NULL DEFAULT '{}'` |
| `0006_workout_program_link` | `workouts.program_id` (FK, **SET NULL**) + `program_week` / `program_day` |
| `0007_exercise_pref_cardio` | `exercise_preferences.is_cardio BOOLEAN` (nullable = infer) |
| `0008_muscle_groups` | `ALTER TYPE "MuscleGroup" ADD VALUE` ×5: `LATS`, `TRAPS`, `ADDUCTORS`, `ABDUCTORS`, `OBLIQUES` |
| `0009_workout_completed_at` | `workouts.completed_at TIMESTAMP(3)` nullable — NULL = still open |

**Adding a muscle group** (or any enum value) is `ALTER TYPE … ADD VALUE`, and
it is **additive only** — you cannot remove or rename a value while any row
references it, which is why `FULL_BODY` was fixed by rendering a *label* rather
than renaming the enum member. The TypeScript side has one source of truth,
`muscleGroupValues` in `packages/shared/src/validation/exercise.schema.ts`: the
`MuscleGroup` union is derived from it, `MUSCLE_GROUP_LABELS` /
`MUSCLE_GROUP_COLORS` are `Record<MuscleGroup, …>` so the build fails until a
new value has both, and the three AI prompts interpolate the array instead of
listing it. **The one place still manual is the Prisma enum** — schema.prisma
plus a migration. Keep the appended order identical in both, since
`ADD VALUE` appends to the Postgres type's sort order.

Because the names are hand-numbered, **any migration you create with
`prisma migrate dev` will get a timestamp name and sort after all of these** —
the convention breaks the moment you use the tool normally. Decide
deliberately: either keep hand-numbering (`0006_…`) or accept the mix.

### Auth

Three separate mechanisms, all landing on the same `User` row.

**Access tokens** — `@fastify/jwt`, HS256, `JWT_SECRET`, **15 minutes**,
payload `{ sub, email, isAdmin }`. `fastify.authenticate` verifies.

**Refresh tokens are NOT JWTs.** `auth.service.ts` mints
`crypto.randomBytes(48).toString('hex')`, SHA-256 hashes it, and stores
`refresh:<sha256> → userId` in Redis with a **7-day** TTL (**30 days** with
`rememberMe`). Refresh **rotates**: the old key is deleted and a new pair
issued. Logout deletes the key. Passwords are bcrypt cost 12.
Consequence: **`JWT_REFRESH_SECRET` is required by config validation but is
never read by any code** (sharp edge #23).

**Redirect-flow handoff** — Google OAuth and SSO never put tokens in the URL.
`createAuthCode` stores `authcode:<hex> → {accessToken, refreshToken}` in
Redis for **60 s, single use**, redirects to
`${FRONTEND_URL}/oauth-callback?code=…`, and the SPA calls
`POST /auth/exchange-code`.

**First-user-is-admin**, plus a **retroactive promotion**: if no admin exists
at all, the oldest user by `createdAt` is promoted — this logic is
copy-pasted in both `loginUser` and `refreshTokens`. Deleting your last admin
silently hands admin to whoever registered first.

**Signup gating** via `AppConfig.signups_enabled`, but SAML and OIDC logins
are **deliberately exempt** ("authenticated by a trusted identity provider").

**Passkeys / WebAuthn** — `@simplewebauthn/server` v13,
`services/passkey.service.ts`. `residentKey: 'preferred'`,
`userVerification: 'preferred'`, `attestationType: 'none'`, registration
passes `excludeCredentials`. The client origin is stored next to the challenge
in Redis so verification recomputes an identical rpID/origin.

**rpID is the FULL hostname** (`new URL(origin).hostname`), deliberately —
see the incident in sharp edges. `getClientOrigin(request)` derives it from
the `Origin` header with a `Referer` fallback.

**Redis keys** (Redis is the only ephemeral store — no session store, no
distributed rate limiter):

| Key | TTL | Purpose |
|---|---|---|
| `refresh:<sha256>` | 7 d / 30 d | refresh token → userId |
| `authcode:<hex>` | 60 s | OAuth/SSO token handoff |
| `webauthn:reg:<userId>` | 300 s | passkey registration challenge + origin |
| `webauthn:auth:<challenge>` | 300 s | passkey auth challenge + origin |
| `sso:state:<state>` | 300 s | OIDC state + nonce |
| `wger:search:v1:*`, `wger:exercise:v1:*` | 24 h | wger.de response cache |

### AI

Three providers, chosen **per user** (`UserSettings.aiProvider`): OpenAI,
Anthropic, Gemini. Keys are per-user, encrypted at rest, never global. SDKs
are **dynamically `import()`ed inside each call**, so a missing SDK is a 502
at request time rather than a boot failure.

`services/ai-provider.service.ts` is the only place that talks to a provider.
It resolves + decrypts the key for the user's chosen provider, maps a **tier**
to a concrete model, and normalizes errors.

| tier | OPENAI | ANTHROPIC | GEMINI |
|---|---|---|---|
| `light` | `gpt-4o-mini` | `claude-haiku-4-5-20251001` | `gemini-2.0-flash` |
| `heavy` | `gpt-4o` | `claude-sonnet-4-6` | `gemini-2.5-pro` |
| `vision` | `gpt-4o` | `claude-sonnet-4-6` | `gemini-2.0-flash` |

Entry points: `aiChatCompletion` (default `light`), `aiVisionCompletion`
(default `vision`), `aiPdfCompletion` (**Anthropic-only**, hardcoded to
Anthropic `heavy`, maxTokens 32000, throws 400 `PDF_NOT_SUPPORTED` otherwise).
JSON is forced per-provider (OpenAI `response_format`, Gemini
`responseMimeType`, Anthropic by appending a "respond ONLY with valid JSON"
instruction), then everything passes through `stripCodeFences()`. Timeouts
120 s / 180 s for PDF.

Tier call sites: `light` — exercise ai-suggest, training-goal generation.
`heavy` — workout ai-generate, program generation. `vision` — workout
ai-import (screenshots), exercise ingest.

**Encryption** — `utils/encryption.ts`: AES-256-GCM, key =
`Buffer.from(ENCRYPTION_KEY, 'hex')` (hence the 64-hex-char validation),
random 16-byte IV, format `base64(iv):base64(tag):base64(ciphertext)`. The
same primitive protects user API keys, SSO secrets, and progress-photo paths —
**one key, three blast radii.**

### Environment variables

Validated by Zod in `packages/api/src/config/env.ts`, which logs field errors
and `process.exit(1)` **at import time** if anything is missing.

| Var | Required | Notes |
|---|---|---|
| `DATABASE_URL` | **yes** | |
| `JWT_SECRET` | **yes** | min 32 chars |
| `JWT_REFRESH_SECRET` | **yes** | min 32 chars — **validated, never used** |
| `ENCRYPTION_KEY` | **yes** | min 64 chars (32-byte hex) |
| `NODE_ENV` | no | def `development` |
| `API_PORT` | no | def 4000 |
| `REDIS_URL` | no | def `redis://localhost:6379` |
| `FRONTEND_URL` | no | def `http://localhost:3000`; drives CORS + OAuth redirects |
| `API_BASE_URL` | no | def `http://localhost:4000`; drives OAuth/SSO callback URLs |
| `GOOGLE_CLIENT_ID` / `_SECRET` | no | both required together or the whole OAuth plugin no-ops |
| `USDA_FDC_API_KEY` | no | **MacroTracker leftover — no consumer in this repo** |

**`DATA_DIR` bypasses the schema entirely** — read straight from
`process.env` in `progress-photo.service.ts` with a `'./data'` fallback, and
it is in neither `env.ts` nor `.env.example`. A typo silently writes progress
photos to a relative directory that is lost on container restart unless
volume-mounted. Frontend uses `NEXT_PUBLIC_API_URL`.

### Web layout — `packages/web/src`

> **Superseded in part by the 2026-12-18 redesign** — the route table below
> predates it. See "Redesign" near the top for the current tabs and routes.

Next.js 15 App Router, `output: 'standalone'`, path alias `@/*` → `./src/*`,
`transpilePackages` for `@fittrackr/shared`. **Practically the entire app is
`'use client'`** — only `Card.tsx` and the `(auth)` layout are server
components, so none of the RSC/streaming benefits of the App Router are in
play. Treat it as an SPA that happens to be built with Next.

Provider nesting in `app/layout.tsx`: `ThemeProvider > QueryProvider >
AuthProvider`.

| URL | Purpose |
|---|---|
| `/` | Client redirect gate → `/dashboard` or `/login` |
| `/login`, `/register`, `/change-password` | Auth. Login fetches `GET /auth/providers` unauthenticated to decide which methods to offer |
| `/oauth-callback` | Exchanges `?code` for tokens (see auth-code handoff above). `Suspense`-wrapped for `useSearchParams`; a `processed` ref guards double-run |
| `/dashboard` | Volume rings, streak, undertrained muscles (<50% of weekly target), this-week list |
| `/workouts` | Month calendar + list, quick-start by type, AI generate, AI import |
| `/workouts/[id]` | **The workout logger** — the heart of the app, see below |
| `/trends` | Hand-rolled SVG charts; week-vs-prev volume, 30 d body measurements |
| `/programs` | AI program CRUD + materialize a program day into a real workout |
| `/profile` | 4 tabs: Bio, Photos, Security, Settings. **1956 lines** — largest file in the repo |
| `/admin` | Admin-only, 5 tabs: stats, users, exercises (+ AI ingest), SSO, settings |
| `/recap` | Weekly recap + the AI next-week plan. One entry point: the dashboard's "This Week" header |
| `/exercises`, `/training-goals`, `/import` | **Orphan routes — no nav entry.** Reachable only by URL or a tutorial `router.push` |
| `/api/config` | The only route handler. Returns `{ apiUrl }`. **Unused** — `api-client` derives the URL itself |

Nav is driven from one source of truth, `components/layout/nav-items.ts`
(Workouts, Trends, Home, Programs, Profile) — `BottomNav` renders the middle
item as a raised FAB; `SidebarNav` is the `lg+` counterpart.

### Frontend auth & networking — the part to read first

`src/lib/api-client.ts` is the entire networking layer. No generated client,
no response validation (`zod` is a declared dependency and **unused**).

- **The access token lives in a module-level `let accessToken` variable** —
  never persisted, so it is lost on every reload.
- **The refresh token lives in `localStorage['refreshToken']`** — XSS-exposed;
  there is no httpOnly-cookie option.
- On mount `AuthProvider` reads the stored refresh token, calls
  `POST /auth/refresh`, sets both, then `GET /users/me`. **A cold PWA launch
  therefore always requires network before anything renders.**
- Refresh is **reactive only** — on mount, or on a 401. No scheduled refresh.
- `apiFetch` sets `Content-Type: application/json` **only when a body
  exists** — deliberate, to avoid Fastify empty-body JSON parse errors. Don't
  "clean that up".
- `deriveApiUrl()` order: `NEXT_PUBLIC_API_URL` → a hostname heuristic
  (`fit.geehive.com` → `fit-api.geehive.com`) → `http://localhost:4000/api/v1`.
  `NEXT_PUBLIC_*` is **inlined at build time**, so changing it at runtime in
  the container does nothing — which is presumably why the unused
  `/api/config` route exists.
- On 401 with an access token present it refreshes and **retries once.**
  Three sharp edges live here — see #33–35.

### The workout logger — `app/(dashboard)/workouts/[id]/page.tsx`

854 lines and the most-iterated screen in the app. Everything here exists
because the author hit it in a gym.

- Data is one `useQuery(['workout', id])` returning a flat `sets[]`; the page
  groups it client-side into a `byExercise` Map (warmups first, then
  `setNumber`).
- **Supersets/circuits**: sets carry `supersetGroupId`; the page derives
  `supersetGroupMap`/`exerciseToGroup` and renders ordered `Slot`s
  (`single` | `group`). "Link mode" (`linkingExerciseId`) pairs two exercises.
  Badge color is a hash of `groupId` over a 4-color palette.
- **Ordering** reads server-persisted `workout.exerciseOrder`, intersected
  with exercises that actually have sets, then appends any unlisted ones (the
  defence against the append-only drift noted above). `moveSlot` ↑/↓ →
  `PATCH /workouts/:id/exercise-order`.
- **Auto-collapse is three-state**: `isKeyCollapsed` = explicit
  `collapsedKeys` ∪ (all working sets complete) − `userExpandedKeys`. Two Sets
  are needed so a manual gesture always beats the auto-detection, in both
  directions. Don't collapse this into one boolean.
- **Add-set prefill** reuses the previous set's weight/reps, else
  `GET /exercises/:id/last-set?excludeWorkoutId=`. The warmup ladder
  (40%×8, 60%×5, 75%×3) fires **three sequential POSTs with no batching and
  no rollback on partial failure.**
- **Cardio is inferred client-side**, not stored: the `cardioExercises` Set is
  populated when any set already has `durationSec`/`distanceM`, and it only
  recomputes on `workout?.id` change — so **a brand-new cardio exercise
  renders strength inputs until reload.** Known limitation; the honest fix is
  a flag on `Exercise` or reading `category === 'CARDIO'`.
- **The stopwatch** is wall-clock-anchored (`startAnchorRef`) and persisted to
  `localStorage['fittrackr:timer:<workoutId>']` as
  `{ anchor, isRunning, pausedElapsed }` so it survives navigation,
  backgrounding, and reload. `elapsed = (Date.now() - anchor)/1000`. Finish
  and Delete both clear it.
- Rest-timer auto-start uses a monotonically incrementing `restTimerTrigger`
  counter passed as a prop (trigger-by-value-change).

**`components/workout/SetRow.tsx`** — each field is a local controlled string,
`useEffect`-synced from props, committed **on blur** via
`PATCH /workouts/:id/sets/:setId`. kg is canonical; imperial is display-only
conversion. Completing a set commits every field and *then* fires a separate
`isCompleted: true` PATCH — **one tap can issue 3–4 sequential PATCHes, each
invalidating `['workout', id]`.**

**There are no optimistic updates anywhere in the app** — zero `onMutate` /
`setQueryData` / `cancelQueries`. Every mutation is fire-then-
`invalidateQueries`, so the logger visibly round-trips on every commit and
every checkbox. On a phone on gym wifi this is the single biggest UX problem
in the product.

### Other frontend notes

**PWA** — `withSerwistInit` in `next.config.ts`, `src/sw.ts` uses
`defaultCache` **behind a `NetworkOnly` bypass for `/api/`, which must stay
first in `runtimeCaching`** (sharp edge #95 — without it every API GET is
capped at 10 seconds and cached for an hour). `skipWaiting`, `clientsClaim`,
`navigationPreload`.
**Disabled in development.** No custom API caching, no background sync, no
offline fallback page, no query persistence, no mutation queue, no
`navigator.onLine` handling. Combined with the memory-only access token,
**"works offline" in the README means "assets are precached", nothing more.**

Icons and the 14 portrait iOS splash screens are generated by
**`generate-icons.mjs` at the repo root, run by hand** (`node generate-icons.mjs`)
— it is wired into no npm script and hardcodes a machine-specific sharp
fallback path. The splash design deliberately paints the barbell directly on
`#030712` with **no rounded-rect container** (matching MacroTracker's style,
commit `fbc5ec1`). `apple-mobile-web-app-capable` is hand-written in `<head>`
because Next only emits the modern `mobile-web-app-capable`.

**Tailwind 4 is configured entirely in CSS** — there is **no
`tailwind.config.*`**. `src/app/globals.css` (39 lines) is the whole theme
layer: `@import "tailwindcss"`, `@custom-variant dark (&:where(.dark, .dark *))`
(class-based dark, which is what `ThemeProvider` drives), five safe-area
`@utility` helpers, and a `max-width: 639px` rule forcing
`input/select/textarea { font-size: 16px !important }` to stop iOS Safari's
focus-zoom. **There is no `@theme` block and no design tokens** — every color
is a stock Tailwind palette name hardcoded per component, plus raw hex in the
SVG components.

**localStorage keys** (complete):

| Key | Contents |
|---|---|
| `refreshToken` | Raw refresh token, rotated on every refresh |
| `fittrackr-dark-mode` | `"true"`/`"false"` |
| `fittrackr_rest_seconds` | Default rest duration |
| `fittrackr_plate_config` | `PlateConfig` JSON (bars, plates per unit) |
| `FitTrackr-tutorial-complete` | `"true"` once the 13-step tour is done |
| `fittrackr:timer:<workoutId>` | `{ anchor, isRunning, pausedElapsed }` |

Note the four inconsistent naming conventions, and that **`logout()` clears
only `refreshToken`** — theme, plate config, tutorial flag and every
per-workout timer key survive an account switch on a shared device. Timer keys
are never GC'd (only cleared on that workout's finish/delete).

**Tutorial** — `hooks/useTutorial.ts` + `components/tutorial/`. 13 declarative
steps across dashboard → workouts → exercises → trends → programs →
training-goals → profile. Pages opt in by tagging elements
`data-tutorial="key"` (the first visible match wins; there is no desktop variant any more). It
auto-starts 600 ms after mount unless the completion flag is set, navigates to
`step.route`, then `requestAnimationFrame`-polls up to 3 s for the target.
**If you rename or remove a `data-tutorial` attribute, the tour silently
stalls on that step.**



## Things that failed / sharp edges (learn from these)

Ordered roughly by how much damage ignoring them causes. A literal grep for
`TODO|FIXME|HACK|XXX` across the repo returns **nothing** real (the only hits
are the exercise "Hack Squat") — none of this is annotated in the code, which
is exactly why it is written down here.

### Deployment

1. **`docker-entrypoint.sh` swallows migration failures.** If
   `prisma migrate deploy` fails it falls back to
   `prisma db push --skip-generate`; if *that* fails it prints
   `WARNING: db push also failed, starting anyway` and boots regardless.
   `db push` can silently drift or destructively reshape the schema, and the
   last branch runs the API against an unmigrated DB. **If something is
   mysteriously broken after a redeploy, read the container's startup log
   before anything else.** Consider making this fail hard.
2. **`seedExercisesIfEmpty` runs on every boot before `listen()`** with no
   locking — concurrent replicas can double-seed.
3. **The exercise seed list is duplicated** in `prisma/seed.ts` and
   `services/seed.service.ts`. Two sources of truth for the same catalogue.

### Passkeys — the cross-app leakage incident (2026-08-26)

4. **rpId was being stripped to eTLD+1.** `passkey.service.ts` had a
   `getRegistrableDomain()` helper that reduced `fit.geehive.com` →
   `geehive.com`. FitTrackr and MacroTracker are separate apps on separate
   subdomains of the same parent domain, so they ended up sharing one rpId —
   and the authenticator offered MacroTracker's passkeys when signing in to
   FitTrackr. Fixed by using `url.hostname` directly (commit `8cf1540`).
   **Passkeys registered under the old rpId are dead and must be deleted and
   re-registered.** Do not "simplify" this back to a registrable-domain
   helper; the subdomain scoping is the point.
5. **rpID/origin are derived from client-controlled headers** (`Origin`, with
   a `Referer` fallback) and there is **no allowlist** checking the derived
   hostname is one this deployment actually serves. The design intent is
   sound; the missing allowlist is a real gap, and the `Referer` fallback is
   the weaker path.

### Security

6. **The CORS suffix match is too loose.** `config/cors.ts` computes
   `baseDomain = frontendHost.split('.').slice(-2).join('.')` and accepts any
   origin whose host `endsWith(baseDomain)` — with no leading-dot boundary.
   With `FRONTEND_URL=https://fit.geehive.com`, an attacker's
   `https://evilgeehive.com` passes. Partly mitigated by `credentials: false`
   + bearer auth, but it should be a proper boundary check.
6b. ~~**The superset routes had no ownership check.**~~ **FIXED** — both
    `POST /workouts/:id/superset` and `DELETE /workouts/:id/superset/:groupId`
    write with a raw `prisma.workoutSet.updateMany({ where: { workoutId } })`
    and neither verified who owns the workout, so being authenticated as
    anybody was enough to regroup or ungroup another user's sets. They call
    `workoutService.assertWorkoutOwner` now. **Any route that reaches for
    `prisma` directly instead of a service function needs that call** — every
    service function does the check itself, which is exactly why these two
    slipped through.
7. **`isAdmin` is baked into the 15-minute access token** and the admin hook
   reads it from the token, never the DB. Revoking admin leaves a working
   admin token for up to 15 minutes.
8. **Retroactive admin promotion** (duplicated in `loginUser` and
   `refreshTokens`) promotes the oldest user whenever no admin exists.
9. **`ENCRYPTION_KEY` rotation is unimplemented and destructive.** Rotating
   it orphans every user API key, every SSO cert/secret, and every
   `ProgressPhoto.filePath` — the photo files become both unreachable *and*
   undeletable through the API.
10. **Rate limiting is in-process, not Redis-backed**, despite Redis being
    right there. Global 100/min and auth 10/min multiply by replica count.
11. **`decrypt()` does no format validation** — a malformed value throws a raw
    crypto error into the generic 500 handler instead of a typed error.
12. **Progress-photo files are never GC'd on user deletion.** `deleteUser` is
    a plain `prisma.user.delete`; the rows cascade but
    `DATA_DIR/progress-photos/<userId>/` stays on disk forever.

### Correctness / data

13. **`Workout.exerciseOrder` is append-only** (see invariants) — except in
    `deleteWorkoutExercise`, which is the one path that knows an exercise is
    gone for good and prunes it. `deleteSet` still doesn't, so stale IDs still
    accumulate when you empty an exercise set-by-set, and the frontend still
    filters them out defensively.
14. **`RecordType.MAX_VOLUME` is dead** — present in the enum, the migration,
    and the shared types, but `checkAndUpdatePersonalRecords` only ever writes
    `MAX_WEIGHT`, `MAX_REPS`, `MAX_1RM`.
15. **PR `achievedAt` uses server "today"**, not the workout's `logDate`. So
    back-dated workouts and CSV imports stamp PRs with the import date, in
    UTC, ignoring `UserSettings.timezone`.
16. **1RM is Epley with no rep cap** — a 30-rep set computes to ~2× the
    working weight and will beat any genuine heavy single.
17. **`getWeeklyVolume` counts *sets*, not volume**, for `volumeByMuscle`
    (`+= 1` per set) while `totalWeightKg` is real tonnage. It also
    attributes everything to `primaryMuscle` and ignores `secondaryMuscles`.
    The dashboard "volume rings" are therefore set-count rings.
18. **`isCompleted` cannot be set at set-creation time.** Migration `0004`
    added the column and `addSetSchema` accepts it, but `addSet`'s Prisma
    `create` payload omits it — new sets are always `false` and only
    `updateSet` can flip them. This exact class of bug already bit once:
    `updateSet` mapped every field *except* `isCompleted`, so the completion
    checkbox silently did nothing (fixed in `a5296a1`). **When you add a
    field to a set, check all three places: the Zod schema, `addSet`'s
    create, and `updateSet`'s conditional spread.**
19. **`csv-import.service.ts` parses with naive `split(',')`** — no quoted
    fields, rows with <11 columns silently skipped, `parseFloat(...) || 0`
    coerces bad data to 0 rather than reporting it. Hardcoded to one specific
    third-party export layout.
20. **`ingestImportSchema` is `z.array(z.any())`** and `bulkImportExercises`
    takes `any[]` — admin-supplied AI output flows into `Exercise` creation
    with no validation. (`PATCH /admin/exercises/:id` was the same
    `request.body as any` until the editor needed it; it parses
    `updateExerciseSchema` now, so a bad muscle group is a 422 naming the
    field instead of a raw Postgres enum cast error surfacing as a 500. Note
    `updateExerciseSchema` is `createExerciseSchema.partial()` and the
    `.default()`s do **not** leak through the `.partial()` — verified, because
    if they did, renaming an exercise would silently wipe its
    `secondaryMuscles` and reset `equipment` to `BODYWEIGHT`.)
21. **`routes/auth/sso.ts` displayName precedence bug**:
    `(profile.displayName ?? profile.firstName) ? \`${firstName} ${lastName}\` : null`
    — `??` binds tighter than `?:`, so when only `displayName` is present the
    name is still built from first/last, producing empty or `"undefined"`-ish
    strings.
22. **`GET /auth/providers` advertises `PASSKEY` on a global
    `passkey.count()`**, not per-user — the login UI offers passkey auth to
    users who have none as soon as any single user registers one.

### Dead / vestigial

23. **`JWT_REFRESH_SECRET` is required but unused** (refresh tokens are opaque
    random bytes in Redis). Deployments must set a secret that does nothing.
24. **`USDA_FDC_API_KEY` and the whole `getUsdaApiKey`/`usdaApiKeySet`/
    `usdaApiKeyMasked` path** in `app-config.service.ts` is MacroTracker
    carryover with no consumer — yet it is still surfaced by
    `GET /admin/settings` and writable via `PUT`.
25. **`UserSettings.exerciseApiKey` is write-only dead storage** — encrypted
    on write, reported as `hasExerciseApiKey`, never decrypted;
    `wger.service.ts` calls wger.de unauthenticated.
26. **`wger.service.ts` `CATEGORY_MAP` is unreferenced**, and its values
    (`'ARMS'`, `'LEGS'`) are members of neither `MuscleGroup` nor
    `ExerciseCategory`.
27. **`@fastify/auth` and `@fastify/cookie` are registered but effectively
    unused** — auth is pure bearer JWT and no cookie is ever set.

### Consistency traps

28. **Three different ways of applying auth coexist**: scope-wide `onRequest`
    hook (users, measurements, progress-photos, admin), per-route
    `preHandler: [fastify.authenticate]` (exercises, workouts, programs), and
    **in-handler `await fastify.authenticate(request, reply)`**
    (change-password, all four passkey register/list/delete routes). The
    in-handler form **does not stop execution** — `authenticate` calls
    `reply.code(401).send(...)` but the handler body keeps running and relies
    on Fastify ignoring the second send. Prefer `preHandler`.
29. **Response envelopes are inconsistent** — most routes return `{ data }`,
    `listPhotos` returns `{ data, meta: { page, totalPages } }`, admin lists
    return `{ data, pagination: { page, limit, total, totalPages } }`.
30. **AI route errors get flattened to 503 `AI_UNAVAILABLE`** in
    `routes/workouts/index.ts` (both ai-generate and ai-import catch
    everything), discarding the carefully-typed 400/429/502 codes
    `handleProviderError` produced — including "invalid API key". If the user
    reports a useless AI error message, this is why.
31. **`plugins/prisma.ts` instantiates `PrismaClient` at module scope**, so
    it is shared across `buildApp()` calls and `onClose` disconnects the
    singleton — a hazard for integration tests that build multiple apps.
32. **`admin/index.ts` accepts `type: 'csv'`** in `ingestParseSchema`, but
    `exercise-ingest.service.ts` only exports `parsePdfIngest` and
    `parseImagesIngest`. Verify the CSV branch is actually wired before
    telling anyone it works.

### Frontend

33. ~~**Token refresh has no in-flight dedupe.**~~ **FIXED** — this was the
    cause of the reported random logouts. N concurrent 401s each fired their
    own refresh with the same token; the server rotates (deletes the presented
    token and issues a new pair), so the first won and the rest were rejected
    and **wiped the refresh token the winner had just stored**. Next mount:
    logged out. `refreshAccessToken()` is now single-flight via a shared
    `refreshPromise`, and a request whose token changed while it was in flight
    retries with the current token instead of refreshing again. **Do not add
    another refresh call path without going through it.**
34. ~~**Refresh failure doesn't notify `AuthProvider`.**~~ **FIXED** — this was
    the cause of the reported "app is unresponsive until I back out and go
    back in". The app stayed nominally logged in with a dead token: every
    request 401'd, every mutation failed, and `SetRow` had no `onError`, so a
    tapped checkbox simply did nothing. `setAuthFailureHandler` now lets
    `AuthProvider` drop the user so the guard redirects to login. Note the
    corollary fix: refresh and `refreshUser` only clear tokens on **401/403**.
    They previously cleared on *any* non-2xx, so a single 500 or dropped
    connection ended the session.
35. ~~**The 401 retry reuses the same `AbortSignal`.**~~ **FIXED** — each
    attempt now builds its own signal.
36. ~~**No optimistic updates anywhere**~~ **PARTLY FIXED** — the set
    `PATCH` and `DELETE` in `SetRow` now patch the `['workout', id]` cache in
    `onMutate` and roll back from a snapshot in `onError`, so a blur commit and
    a completion tap land instantly. Two things to preserve if you touch it:
    the `onError` rollback (without it a rejected patch stays on screen, which
    is *worse* than the old silent failure), and `invalidateIfLast` — only the
    last set mutation still running may invalidate, because otherwise an
    earlier request's refetch returns data predating a later request's
    optimistic patch and the row flickers back. **The page's own mutations
    (add set, add warmup, delete exercise, reorder) still invalidate
    unconditionally**, so one of those completing while a set patch is in
    flight can still flicker that row. Not seen in practice — those taps
    aren't concurrent with a field blur — but that is the residual.
37. **Dark-mode FOUC.** `ThemeProvider` applies `.dark` in a mount effect
    with no blocking inline script, so the first paint is always light.
    `suppressHydrationWarning` is set but nothing pre-applies the class.
38. **Dark mode has two sources of truth** — `localStorage` (client) and the
    user's server-side setting, mutated separately from `/profile`. The
    provider **never reads the server value**, so they can silently diverge
    across devices.
39. ~~**Cardio inputs need a reload to appear on a fresh exercise.**~~
    **FIXED** (`3a72dcf`) — migration `0007` added
    `exercise_preferences.is_cardio`, and the mode now resolves as: the saved
    preference → the exercise's own `CARDIO` category → the old set-shape
    inference. NULL preserves the previous behaviour for existing rows, and an
    explicit "no" beats the inference so one duration logged against a barbell
    lift can't flip its mode.
40. **The warmup ladder is three unbatched POSTs with no rollback** — a
    partial failure leaves a half-built ladder.
41. **`RestTimer` fires `new Notification(...)` but nothing ever calls
    `Notification.requestPermission()`** — the rest-timer notification is
    dead code unless permission happened to be granted elsewhere.
42. ~~**`inferExerciseDetails(name, workoutType)` is duplicated**~~ **FIXED** —
    and it had already drifted exactly as predicted: the `programs/page.tsx`
    copy knew about pushdowns, leg curls, forearms, trap-bar deadlifts,
    resistance bands and olympic lifts while the `workouts/page.tsx` copy did
    not, so the same AI response hydrated differently depending on which screen
    produced it. Now one module, `lib/infer-exercise.ts`. **Its rule ORDER is
    load-bearing** — every rule is a substring test, so a broader pattern
    placed earlier swallows a narrower one: `' ab'` (abs) matches "hip
    ABductor", `'lat'` matches "LATeral raise", `'trap'` matches "TRAP bar
    deadlift", and `'curl'` matches both "leg curl" and "wrist curl". Each of
    those has a negative assertion in the harness. **The AI-output →
    real-exercise hydration loop around it is still duplicated.**
43. **8 `eslint-disable react-hooks/exhaustive-deps` suppressions**, several
    load-bearing (the timer callbacks close over `timerKey`). Genuine
    stale-closure risk if you refactor those hooks casually.
44. **`next lint` is scripted but there is no eslint config in the package**,
    so linting does nothing.
45. **No error boundaries and no `error.tsx` / `not-found.tsx` /
    `loading.tsx` anywhere** in `src/app` — an unhandled render error blanks
    the screen.
46. **Unused declared dependencies**: `html5-qrcode`, `zustand`, `zod`.
    Nothing imports them — notably there is **no Zustand store** despite the
    dep; all state is React-local + TanStack Query.
47. **`SidebarNav.TUTORIAL_KEYS` references `/log` and `/nutrition`** —
    routes that don't exist. MacroTracker leftovers.
48. **Theme color disagrees three ways**: `#4f46e5` (`viewport.themeColor`),
    `#6366f1` (`manifest.json`), and both in the icon generator. Accent color
    is also split — `Button` primary / `Spinner` / `Input` focus are
    **emerald**, while nav and most page chrome are **indigo**.
49. **`cn()` is clsx only — no `tailwind-merge`**, so conflicting utility
    classes don't dedupe and the winner is decided by **stylesheet order, not
    class order**. This was not theoretical: `SetRow` passed `w-20`/`w-16`/
    `w-14` into `MathInput`, which puts `className` on an `<input>` that
    already carries `w-full`. `.w-full` appears later in the compiled CSS, so
    it won and those widths were **silently dead** for months — the fields had
    been flexing all along. Confirmed by grepping the built stylesheet for the
    rule offsets. If a width looks ignored, check the compiled CSS before
    assuming your class is wrong.
50. **`evalMathExpr` uses `new Function` on user input** (regex-allowlisted
    to `+ - * / ( )` and digits, rejecting non-finite/negative results).
    Defensible, but flag it in any security review.
51. **Tab state is local `useState` everywhere** (profile, admin, trends) —
    not URL-addressable, lost on reload, can't be linked to.
52. **`tsconfig.tsbuildinfo` (189 KB) is committed** in `packages/web`.

### Enums and labels

83. **Never render an enum value as a label.** `WorkoutCard` printed
    `primaryMuscle` straight, so the muscle chips read "FULL_BODY", and the
    admin exercise list read "GLUTES · machine · MANUAL". Fixing this by
    renaming the enum member would have been a destructive Postgres migration
    for a display bug. `MUSCLE_GROUP_LABELS` already existed; the render sites
    just weren't using it. `muscleGroupLabel()` / `equipmentLabel()` /
    `exerciseCategoryLabel()` in shared take a loose `string` (which is how API
    rows are typed in several places) and fall back to the raw value, so a
    group the deployed database has but this build's constants do not renders
    as itself rather than `undefined`.
84. **Hand-written copies of an enum drift silently.** There were FIVE lists of
    the exercise enums in the web package alone — `MUSCLE_OPTIONS`,
    `CATEGORY_OPTIONS` and `EQUIPMENT_OPTIONS` in `exercises/page.tsx`, plus
    `EQUIPMENT_LABELS`, `CATEGORY_LABELS` and `ALL_MUSCLES` in
    `ExerciseSearchForm.tsx`. The equipment one **was missing `KETTLEBELL`**,
    so a kettlebell exercise could not be created from that screen at all, and
    nothing failed — the option simply wasn't there. All of them now derive
    from `ALL_MUSCLE_GROUPS` / `ALL_EQUIPMENT` / `ALL_EXERCISE_CATEGORIES`.
    Same reasoning for the AI prompts: a muscle group the model is never told
    about is one it can never return.

### Units

53. **Unit conversion is scattered per-component with no shared display
    helper.** `kgToLbs`/`lbsToKg` are redefined or re-derived in the profile
    page, `SetRow`, and `PlateCalculator`, each deciding independently when to
    convert. This has now caused three separate bugs: `c07f77a` (weight showed
    the wrong unit when settings loaded after workout data), and the plate
    config editing raw kg while the user was set to Imperial. **Any new
    weight-bearing UI needs a deliberate decision about which unit it is
    holding.** kg is canonical in storage; imperial is display-only.
54. **Display rounding makes unit round-trips lossy.** `kgToLbs` rounds to 1
    decimal, so kg → lbs → kg drifts (15 kg → 33.1 lb → 15.01 kg). Any field
    that edits a converted value must no-op when the displayed value hasn't
    changed, or it corrupts the stored number just by being focused. See
    `handleBarWeightCommit` in the profile page for the guard.

### Local build

55. **`pnpm build` cannot complete on Windows.** Next's
    `output: 'standalone'` needs to create symlinks, which fails with `EPERM`
    unless the shell has symlink privilege (Developer Mode / admin). The
    compile and page generation succeed — only the standalone trace copy
    fails. **This is not a real breakage**; the Linux Docker build in CI is
    unaffected. To check a web change locally, read for
    `✓ Compiled successfully` and ignore the trailing EPERM.

### iOS / PWA

56. **`position: fixed` + `backdrop-filter` breaks on iOS Safari.** A fixed
    element carrying `backdrop-blur-*` gets detached from the viewport during
    scroll and drifts up the page. This is what made `BottomNav` float in the
    middle of the screen mid-scroll, and it is very likely the same root cause
    as the delete modal appearing off-screen (which was "fixed" back then by
    raising `z-index`, i.e. never actually diagnosed). **Do not put
    `backdrop-blur` on a fixed element.** The nav is now opaque with
    `transform: translateZ(0)` to force its own compositing layer. Other
    `Card`s keep `dark:backdrop-blur-sm` safely because they are not fixed.
57. **`pt-safe*` does not protect scrolled content.** With
    `viewportFit: 'cover'` the page paints into the status-bar inset; padding
    only sets the *initial* offset, so anything scrolled up collides with the
    clock/signal/battery. That needs a fixed scrim sized to
    `env(safe-area-inset-top)` — there is one in the dashboard layout.
58. **iOS caches `apple-touch-startup-image` against the installed app.** A
    redeploy does not update the splash screen, and neither does a hard
    refresh. The home-screen icon must be **deleted and re-added**. This cost
    a long round of "it's still wrong" while the server was already serving
    the correct file — verify with
    `curl -s <host>/splash/v2-iPhone_16.png | wc -c` against the committed
    byte count before believing a splash bug is in the code.
59. **The splash wordmark's font is baked in at generation time.** It is
    whatever the machine running `generate-icons.mjs` resolves (Segoe UI on
    the author's Windows box), while the login page renders live and uses SF
    Pro on iOS. They match on desktop and are close-but-not-identical on
    iPhone. To make them truly identical the wordmark would have to be drawn
    as vector paths.
60. **librsvg does not resolve `system-ui`** — and sharp uses librsvg to
    rasterise SVG. A `font-family` of `system-ui,-apple-system,…` silently
    fell back to a **monospace** default, which is why the splash looked like
    code for a long time. Verified by rendering `system-ui` and a deliberately
    nonexistent font side by side: byte-for-byte identical output. **Name real
    font families in anything sharp will rasterise.** Quoting is not the
    issue; `Segoe UI` unquoted resolves fine.

### AI prompting

61. **A prompt that supplies data but no rules will invent the rules.** The
    exercise ai-suggest endpoint was handed a rep range and a set history with
    no statement of how they relate, and concluded that *exceeding* the range
    (10 reps against a 6–8 target) meant drifting off-plan — recommending a
    deload from 155 lb to 145 lb, i.e. undoing earned progress. Beating a rep
    range is the signal to *add load*. The prompt now states double
    progression explicitly, and the last-session-vs-range comparison is
    computed in `preferences.ts` and passed in as an `ANALYSIS` line rather
    than inferred. **When a decision is a rule, compute it; don't ask a
    light-tier model to derive it.**
62. **RPE progression plateaus rather than ramps.** `clampRpe` caps upward
    movement at `RPE_CEILING` (9) and at `MAX_RPE_RISE` (+2) over the
    template, which stops the "every exercise at RPE 10" bug. But if the
    model returns a saturating `rpeDelta` curve (+0,+1,+2,+2,+2…) the result
    is a flat 9 for the back half of the program. The ceiling is enforced;
    the *shape* is still the model's call. The real fix, if it matters, is to
    have the model emit an absolute per-week RPE or an explicit deload
    cadence instead of a monotonic delta.

### Summaries and PRs

65. **Program adherence only works forward from migration `0006`.** Sessions
    are matched to a program through `Workout.programId`, stamped when you
    press Start Workout on a program day. Any workout logged before that
    column existed, or started from the Workouts tab, has no `programId` and
    is invisible to the program summary. The summary's empty state says so
    explicitly rather than showing a bare 0% — **do not "fix" it by falling
    back to a date-range match**, which would silently attribute unrelated
    sessions to a program.
66. **PRs were only checked when a set was created, never when edited.** Sets
    are created carrying the previous session's weight and corrected
    afterwards, so a genuine PR typed into an existing row was silently
    dropped. `updateSet` now re-checks whenever weight, reps, or the warmup
    flag change. If you add another way to mutate a set, it needs the same
    call.
67. **`MAX_1RM` is not recorded above 12 reps** (`MAX_1RM_REPS`). Epley
    inflates badly past that, and an uncapped estimate from a high-rep set
    would beat every genuine heavy single and then sit there permanently,
    because PRs are stored one-row-per-type with no history (#3). Declining
    to estimate is deliberate.
68. **The workout summary compares per EXERCISE, not per workout.** "Last
    time" for bench press is the most recent previous session containing bench
    press, which may be several workouts ago. Same-day duplicate workouts
    resolve arbitrarily. First-time exercises are flagged rather than shown as
    an infinite improvement.
69. **Volume needs both weight and reps.** `tally` counts a set toward `sets`
    and `totalReps` but contributes no volume when either is null, so
    bodyweight and cardio work does not read as zero-weight strength work.
    "Best set" means highest volume, not heaviest weight — a 1x100 single does
    not outrank 10x50. Both behaviours are pinned by tests.

### Request volume

70. **The global rate limit was 100/min and a normal session exceeded it.**
    Completing a set used to fire **four** PATCHes (weight, reps, RPE, then
    the completion flag), each invalidating `['workout', id]` and triggering a
    refetch — roughly eight requests per checkbox tap. Twelve sets was ~100
    requests, so a dense session hit the limit, and the resulting 429 showed
    up as a save that silently did nothing. Two changes: completion now sends
    **one** PATCH carrying every field, and the limit is 600/min.
    **Keying is per-IP and cannot be per-user** — the rate-limit hook runs
    before `authPlugin`, so `request.user` is not populated yet. Don't "fix"
    that with a `keyGenerator` reading `request.user`; it silently falls back
    to IP for every request.
71. **Mutations in the logger had no `onError`.** Every failure — 429, 401,
    network — was invisible: the checkbox just didn't tick. `SetRow` now shows
    the message inline. Any new mutation on the logging path needs the same,
    or it will reproduce the "app is frozen" report.

### Persisted state and input

72. **Anything read back from `localStorage` here needs range validation.**
    The workout clock has now produced three separate bugs from trusting it.
    The worst: `finishMutation` called `clearTimerState()` and *then*
    `pauseClock()`, which persists — so finishing re-created the key it had
    just deleted, with `anchor` still `0`. That restored as
    `Date.now()/1000` ≈ **496627 hours**, and Finish wrote it to the workout
    as ~29.8 million minutes. Restore now rejects a non-finite/zero/negative
    anchor and any elapsed beyond 24 h, `durationMin` is clamped client-side,
    and `createWorkoutSchema` caps it at 1440. **Validate on read; a writer
    you didn't expect will eventually put junk in there.**
73. **`inputMode="numeric"` has no decimal point.** A phone keypad in numeric
    mode cannot type `1.5`, so the cardio distance field was unusable for any
    fractional distance. Use `inputMode="decimal"` for anything fractional —
    and pair it with `step="any"`, because `type="number"` defaults to
    `step=1`, which *also* marks fractional values invalid. `MathInput`
    already defaults to `decimal`; raw `<input type="number">` does not.

### Cardio and bodyweight are not "missing data"

74. **Filtering on `weightKg != null` silently deletes real work.** This has
    now shipped twice. In the AI-suggest history builder it meant pull-ups
    produced "(no working sets)" and the model had nothing to reason about;
    in the summary `tally()` it meant a 9-minute walk read as "1 set, 1 rep"
    because duration and distance were never accumulated. **A set is real if
    it has reps OR duration OR distance** — weight is one dimension of it, not
    a precondition. Both paths now branch on what the set actually contains,
    and the AI prompt has an explicit bodyweight rule (progress by reps, then
    added load or a harder variation, `targetWeight` null).
75. **Rest starts after a ROUND, not after a set.** In a superset/circuit you
    move straight to the next exercise, so firing the timer per set fired it
    mid-round. `handleSetLogged(exerciseId, roundNumber)` waits until every
    group member's set at that round is complete. Two details that are easy to
    get wrong: the set that just fired the callback still reads incomplete in
    the cache (its refetch is in flight, so treat it as done), and a member
    with **no** set at that round must be skipped or an uneven group never
    triggers the timer at all.
76. **Multi-POST actions can partly succeed.** Adding an exercise replays the
    last session by POSTing one set per historical set; the warmup ladder
    POSTs three. Neither is transactional, so a mid-sequence failure leaves
    real sets behind. Both surface the error rather than closing as though
    they worked, but the honest fix is a bulk-create endpoint.

### React and rendering

77. **Every hook must sit ABOVE the component's early returns.** This shipped a
    production crash (`4daa7a7`): a `useMutation` was added next to the
    function that used it, which happened to be below
    `if (isLoading) return …` / `if (!workout) return null`. The loading pass
    registered N hooks, the loaded pass N+1, and React threw **error #310**
    ("rendered more hooks than during the previous render") — every workout
    detail page died with a blank client-side exception. **A green typecheck
    and build prove nothing about hook order**; the only check is rendering
    the page. `workouts/[id]/page.tsx` has ~20 hooks and two early returns
    around line 567: put new hooks with the other hooks, not next to their
    consumer.
78. **SVG gradient ids must be unique per instance.** The Awards tab renders
    ~23 `<Medal>` components, each defining its own `linearGradient`.
    Hard-coded ids would make every medal render in the *first* medal's metal,
    because ids are document-global. `Medal.tsx` suffixes them from the tier,
    label and earned state.
79. **Build calendar dates with `new Date(y, m, n)`, never millisecond
    arithmetic.** Adding `i * 86400000` to a start date shifts by an hour
    across a DST transition and eventually skips or repeats a day. The
    workouts calendar relies on `new Date(viewYear, viewMonth, 1 - pad + i)`,
    which handles both month/year rollover and DST. A test asserting
    contiguity via epoch deltas *falsely fails* on all 14 US transitions —
    compare calendar dates in UTC instead.
139. **A value that ticks does not belong in a context other things read.**
    Every consumer of a context re-renders when its value changes, so folding
    the rest countdown's `remaining` into `RestTimerValue` re-rendered the
    whole workout logger **four times a second** — for a number the logger does
    not display. Split into a second context (`RestTickContext`) that only the
    dock and the modal subscribe to (`599f63d`).

    The general rule: a context's value should change at the rate its *widest*
    consumer cares about. Anything faster needs its own context, however
    natural it feels to keep the state together.
140. **A provider that owns a value must own its SIDE EFFECTS too, or they die
    on navigation.** Moving the rest countdown into `RestTimerProvider` was
    only half the fix: the end-of-rest alert has to fire whether or not
    anything is on screen, and `syncWatchRest` has to keep the wrist in step
    even when the page that used to call it has unmounted. A rest skipped from
    the dock on another screen left the watch counting down a rest that no
    longer existed.

    So the interval, the completion handling and the watch subscription all sit
    in the provider. The Live Activity is deliberately still fed by the page —
    a different sink, from the same `rest` object — which keeps the rule that
    mattered: ONE owner per sink, not one owner for everything.

    The watch listener subscribes once for the app's lifetime and reads through
    refs rather than re-subscribing per rest. That is #137's lesson applied
    before it could bite again.

### Finishing a workout

85. **"Finish" recorded nothing but a duration.** There was no completion flag
    at all, so re-opening a finished session showed it exactly as it had looked
    before it was ever started: a full-width **"Start Workout"** banner above a
    card of completed sets, and a Finish button below it. `completedAt`
    (migration `0009`) is what the page now branches on.
86. **Finish must not overwrite a duration it did not measure.** The old
    handler always sent `max(1, elapsed/60)`, which was safe only because
    Finish was unreachable except at the end of a live session. Now that a
    finished workout can be reopened and finished again — and that an old
    workout can be finished for the first time — a clock that never ran in
    *this browser* reads 0, and that would have written **1 minute** over a
    real recorded duration. `durationMin` is optional on
    `POST /workouts/:id/finish` and the client omits it unless
    `workoutStarted && elapsed > 0`; the service only writes it when
    `!= null`, so an explicit `null` is also a no-op.
87. **Finishing is reversible on purpose.** `POST /workouts/:id/reopen` clears
    `completedAt` and **deliberately leaves `durationMin` alone** — reopening
    is not "unfinishing", and the recorded time stays the truth until Finish
    measures a new one. A finished workout also stays **editable**: the set
    rows and the duration pencil are the repair path for a wrong number, and
    PRs recompute on set edit (#66), so locking the page would remove the only
    way to fix a session after the fact.
88. **The summary was reachable only by finishing.** `finishMutation` did a
    `router.replace` to `/workouts/[id]/summary` and nothing else linked there,
    so navigating away from it meant it was gone. Three entry points now: a
    chart icon in the workout header (any workout), a "View Summary" button
    replacing Finish on a completed one, and a chart icon on each finished row
    in the workouts list. **That last one is a SIBLING of the row's `Link`,
    not nested inside it** — nested anchors are invalid HTML and the inner one
    is dropped. The delete button beside it uses the same trick, which is why
    the row's padding widens to `pr-16` when both are present.

### What counts as a set you actually did

89. **A logged set is not a performed set.** Adding an exercise REPLAYS the last
    session, so a workout routinely holds rows pre-filled with last week's
    weight and reps that were never done. Every tally counted them: an
    untouched superset read "3 sets · 24 reps · 2,400 lbs" on the recap while
    every checkbox in it was still empty, and the dashboard rings could report
    a muscle at target on work that never happened.
    `performedSets()` in `workout-summary.ts` is the single rule, and it is
    applied in the session summary, `getWeeklyVolume` (rings + trends), the
    coach window, the program summary and the weekly recap.
90. **The performed-vs-prefilled rule is per WORKOUT, and has to be.**
    Filtering on `isCompleted` alone is not safe: the column arrived in
    migration `0004` with `DEFAULT false`, so every set logged before
    2026-05-09 reads as incomplete, and a session where the boxes simply were
    never ticked is indistinguishable from one where nothing was done. Either
    would make a past workout tally to zero and its "last time" comparison
    vanish. So: **if anything in the workout was ticked, only ticked sets
    count; if nothing was, count everything.** Legacy sessions keep the
    numbers they always showed and no back-fill is needed.
    Evaluating it **per exercise** instead reintroduces the original bug —
    an exercise nobody ticked inside an otherwise-ticked session falls back
    and counts all of its sets again. There is a test pinning exactly that.
    Sets excluded this way are reported as `skippedSets` rather than silently
    dropped, so the recap can say why it shows fewer sets than the logger.
91. **Only a GENERATED workout may write a rep-range preference.** The AI
    generate and AI import flows share one `populateMutation`, and it was
    PATCHing `repRangeMin`/`repRangeMax` from whatever the model returned in
    both. A generated workout is a plan, so prescribing 8–10 reps is the
    point; an **import is a transcript of a session already done**, so
    importing one back-off day permanently retargeted the exercise — and the
    AI-suggest analysis (#61) then reasoned against the wrong range.
    Historical data must never overwrite a deliberate setting.

### Weekly recap

92. **The week boundary is the CLIENT's.** `getWeeklyRecap` takes a
    `weekStart` Monday as a parameter instead of computing one, because
    `lib/streak.ts` already derives the user's local week for the streak and
    the consistency badges. A second, server-side notion of "this week" would
    disagree with those for anyone not on UTC. `logDate` is a Postgres `date`,
    so the range comparison is date-only and no timezone maths is involved.
93. **The recap costs nothing; the plan costs one AI call.** The facts render
    with no provider configured at all, and `/coach/next-week-plan` is only
    fetched when the button is pressed — never on load — then held for the
    session (`staleTime: Infinity`) with an explicit refresh, the same
    arrangement `/coach` uses. An empty week is refused with
    `NO_TRAINING_DATA` before spending a call.
94. **A muscle with a target and zero sets cannot come from `setsByMuscle`**,
    which only holds muscles that were trained. Both the page and the plan
    prompt derive the "no work at all" list by walking the *targets* — without
    that the model cannot see what is missing, which is the most useful thing
    in the data.

### The service worker was breaking the API

95. **The API is CROSS-ORIGIN, and `defaultCache` routes cross-origin GETs
    through `NetworkFirst` with `networkTimeoutSeconds: 10`.** This is the
    single worst thing found so far and it had been live the whole time. The
    app is on `fittrackr.geehive.com`, the API on
    `fittrackr-api.geehive.com`, so **every API GET** matched serwist's
    catch-all cross-origin rule, which meant:
    - **Any API GET slower than 10 seconds failed outright.** NetworkFirst
      falls back to the cache on timeout; a one-off authenticated request has
      no cache entry; the fetch rejects. It surfaces as api-client's
      `NETWORK_ERROR` — *"Could not reach the server. Check your connection
      and try again."* — which reads like a connectivity problem and is not
      one. That is every AI call made over GET: the next-week plan, and the
      whole of `/coach`. **This is almost certainly why `/coach` was never
      seen working.**
    - **Authenticated API responses were being cached for an hour**, so
      workout data could be served stale from the Cache API.

    `src/sw.ts` now puts a `NetworkOnly()` rule matching `/api/` **first** in
    `runtimeCaching`, and deletes the orphaned `cross-origin` and `apis`
    caches on activate. Verified at the source rather than by grepping the
    bundle: `Serwist.findMatchingRoute` iterates the per-method route array
    and returns on the FIRST match, routes are registered in `runtimeCaching`
    order, and an entry with no `method` defaults to GET. So order in that
    array is the whole mechanism — **keep the API rule first.**

    Two consequences worth internalising:
    - **The service worker is disabled in development**, so nothing in this
      class of bug can be reproduced with `pnpm dev`. It only exists in a
      built or deployed app, which is why it survived so long.
    - **A slow endpoint should not be a GET** unless you have checked the
      service worker will not intercept it. `/coach/review` and
      `/coach/next-week-plan` are GETs deliberately, so the client can hold
      the result and not re-spend an AI call — that is still right, but it is
      only safe because of the bypass above.
96. **`NETWORK_ERROR` does not mean the network failed.** `apiFetch` throws it
    whenever `fetch` REJECTS, which covers a service-worker strategy giving
    up, a CORS failure and a severed connection — everything except an actual
    HTTP response. A timeout has its own message (`TIMEOUT`), so seeing
    "Could not reach the server" specifically rules the client-side timeout
    out. When it appears, check the service worker before the server: a
    401/404/500 would all have produced typed errors instead — **including a
    gateway 504**, which is a Response and so cannot be the cause of this
    message.

    **The message now carries how long the request ran before rejecting, and
    that number is the diagnosis.** ~10 s points straight at the service
    worker (#95 — `NetworkFirst`'s `networkTimeoutSeconds`); ~0 s is CORS or
    DNS; 30–60 s is something severing a slow connection. Do not theorise
    without it. The first attempt at #95 was diagnosed from a plausible story
    rather than a measurement, and the story was incomplete.
97. **`NetworkFirst` failing over to a CACHED response hides the failure.**
    This is what made #95 look half-fixed: `/coach/review` appeared to work
    while `/coach/next-week-plan` did not, which seemed to rule the service
    worker out because both are slow cross-origin AI GETs. But on timeout
    NetworkFirst *serves the cache*, and the review had been fetched before,
    so it returned an hour-old response and looked healthy. The plan had no
    cache entry, so it rejected. **An endpoint that appears to work under a
    caching strategy may be serving you a stale answer, not a fresh one** —
    which is the second reason the `/api/` bypass matters, beyond the
    failures.

### Coach reviews and applying a plan

98. **Three coach reviews, one answer shape, one renderer.** The 30-day block
    review, the weekly review and the single-session review ask different
    questions of different windows but return identical JSON, so
    `CoachReviewCard` renders all three and `parseReview` maps all three. Each
    is built from the facts the page it sits on already displays — the coach
    window, the weekly recap, the workout summary — so the advice can never
    cite a number that disagrees with what is on screen. **Every one is
    opt-in**: nothing is fetched until the button is pressed, because each
    fetch spends one of the user's own AI credits, and each is then held for
    the session with an explicit refresh.
99. **A plan is only applied with exercises that already exist.**
    `applyNextWeekPlan` matches each planned exercise against the library by
    name (case-insensitively) and **reports** what it could not match instead
    of creating it. Auto-creating would let a model invent "Incline Cable
    Chest Fly (Slight Angle)" and permanently pollute the library — and since
    `WorkoutSet.exerciseId` does not cascade, a junk exercise that gets used
    once can never be deleted. The prompt asks for the athlete's exact names
    for this reason.
100. **Applied sets are written UNTICKED.** They carry the prescribed reps and
    load, exactly like the last-session replay, and because unticked sets do
    not count as performed (#89/#90) a planned week that never happens cannot
    inflate any tally. Deliberately not transactional across days either: a
    partial application leaves real usable workouts behind and the caller is
    told what was created, which beats rolling back Wednesday because Friday
    failed.
101. **Model output that decides a DATE needs a fallback, not a guess.**
    `dayOffsetFromLabel` is asked for "Mon" and will sometimes get "Day 3",
    "Monday", "Session A" or nothing. A day name wins over any number in the
    same string ("Mon (day 4)" is Monday), a number is 1-indexed, and anything
    else falls back to the plan's own running order **capped at Sunday** —
    an uncapped offset writes silently into the week after next. Rep ranges
    take the LOW end, because the top is what you progress toward. Both are
    pinned by tests, and both live in `plan-apply.ts` rather than
    `plan-apply.service.ts`: **importing the service pulls in `logger` →
    `config/env`, which `process.exit(1)`s at import time when DATABASE_URL is
    absent, so a test importing it dies before its first assertion.** That is
    the reason for every pure/service split in this directory.

102. **The AI-suggest analysis has to cover SETS, not just reps.** The
    server-computed ANALYSIS line (the thing that exists so a light-tier model
    does not derive the rules itself, #61) compared reps to the target range
    and said nothing about set count — so a session that fell from 4 sets to 3
    while reps rose read as pure progress, and the advice was "add weight"
    while total volume had actually dropped. There is a `SETS:` line now
    alongside `ANALYSIS:`, computing sets-vs-target and sets-vs-previous, plus
    an `increase_sets` strategy so "get back to 4 sets at this load" is
    something the coach can actually say. The history lines state the set
    count rather than leaving it to be counted off a list of identical sets.
103. **A superset's member order was not persisted anywhere.**
    `supersetGroupMap` was built by iterating `workout.sets`, so a group's
    internal order was whatever order the sets came back in — unchangeable,
    and not necessarily the order you alternate in. Members are now sorted by
    their position in `exerciseOrder`, and each has its own up/down control.
    **Group members need NOT be contiguous in that flat array**: the group
    renders at its first member's position regardless, so `moveInGroup` writes
    the reordered members back into the exact positions they already occupy
    and leaves every other entry alone.

104. **The review and the plan were independent opinions on the same numbers.**
    The weekly review said "add a second dedicated leg day" while the plan for
    the same week kept last week's Push/Pull/Legs/Push/Pull split. Two causes,
    both fixed: the plan prompt had **no rule permitting the split to change**
    — it said "plan exactly the number of sessions", so the model mirrored what
    it saw — and the muscle shortfall was left to be spotted by comparing a
    list of targets by eye. The shortfall is now **computed and ranked**
    (`QUADS: 7 of 16 sets, 9 short`), the prompt states that session COUNT is
    fixed while session TYPES are the planner's to allocate, and the review's
    `focusNextWeek` is forwarded to the planner as a `focus` param when one has
    been generated. Same principle as #61 and #102: when a decision is a rule,
    compute it.
105. **Two planned days can land on one date without any duplicate labels.**
    `dayOffsetFromLabel` falls back to a day's running index when it cannot
    read the label, so `["Tue", "Session B"]` puts day 0 on offset 1 and day 1
    on fallback index 1 — both Tuesday, and one session silently lost.
    `claimOffset` takes the first free day at or after the preferred one,
    wraps **backwards** at the end of the week (offset 7 would write into the
    week after next), and returns null when all seven are taken so the caller
    skips rather than doubling up. It is called only once a day is definitely
    being created, so a day skipped for having no matching exercises does not
    consume a slot a later day could use.

106. **Exercise notes live on `ExercisePreference`, and the column already
    existed.** The note is a cue that follows the exercise from session to
    session — seat height, grip, a niggle — so it belongs to (user, exercise),
    not to a workout. `exercise_preferences.notes` has been in the schema and
    in migration `0002` since the table was created and was never wired to
    anything, so this needed **no migration**: only the GET/PATCH on
    `/exercises/:id/preference` and the UI. Worth checking for other
    already-migrated columns before reaching for `0011`.
    Note this is NOT the same field as `WorkoutSet.notes`, which is per set and
    still unused by any UI, or a per-session note, which does not exist. An
    empty string clears the note to NULL rather than storing `''`.

107. **AI answers are cached in REDIS, not just in the query client.** Every
    coach feature spends one of the user's own API credits, and the results
    were held only in TanStack Query's memory — so a reload, an hour of
    `gcTime`, or opening the app on another device threw them away and the next
    look cost another call. `cachedAi()` stores them for **30 days**, and the
    endpoints take two independent flags:
    - `generate=false` (the default, i.e. a bare GET) returns a cached answer
      or nothing, and costs nothing. Pages issue this on load, so a stored
      review appears by itself instead of hiding behind a button already
      pressed once.
    - `refresh=1` bypasses and overwrites. It is the ONLY thing that re-spends
      a credit on an answer that already exists.

    The long TTL is the point — an answer stays until asked to change — and the
    trade is that a review of an in-progress week keeps showing what was true
    when it was generated, which is why every card carries a refresh control.
108. **The generate/refresh intent lives in a REF, not the query key.** Putting
    it in the key means a remount can replay it: react-query refetches the key
    it is given, so a key containing `refresh` would re-spend a credit on its
    own. The ref is read inside `queryFn` and reset to `'peek'` as it is read,
    so intent applies exactly once and every later fetch is free.

### The native iOS shell

109. **The shell loads the DEPLOYED SITE; it does not bundle the web app.**
    (Superseded — builds now ship NO default; see the 09-06 log.)
    `apps/ios/capacitor.config.ts` used to set `server.url` to
    `https://fittrackr.geehive.com`, so the webview's origin is the real https
    origin rather than `capacitor://localhost`. That single decision is what
    keeps the port cheap: **passkeys keep working** (rpID is the hostname, #4),
    **CORS keeps working** (#6 matches on the frontend domain),
    `deriveApiUrl()`'s hostname heuristic still resolves, Next stays on
    `output: 'standalone'` with no `generateStaticParams` for the `[id]`
    routes, and the PWA stays a genuine fallback rather than a second frontend
    to keep in step. Bundling instead breaks all four at once.
111. **ONE Live Activity for the session, not one per feature.** iOS shows a
    single Live Activity in the Dynamic Island at a time, so a session clock
    and a rest countdown as separate activities fight over it and the athlete
    gets whichever started last. `WorkoutActivityAttributes` covers the whole
    session and changes PHASE — `restEndsAt` non-nil means it is showing the
    countdown. Everything that moves lives in `ContentState`; only the workout
    name and id are static attributes, because the attributes type is baked
    into a running activity and cannot be migrated.

    On the web side ONE effect owns it, driven by state rather than by calls in
    the start/pause/finish handlers, so it cannot drift from what the page
    shows. `elapsed` is deliberately NOT a dependency: it changes every second
    and the widget counts on its own, so only real changes cross the bridge.
    `RestTimerModal` reports its countdown upward rather than calling the
    bridge — two writers on one activity would race.
112. **The server URL is a RUNTIME setting, not the compiled `server.url`.**
    `ServerConfig` keeps it in `UserDefaults` and
    `MainViewController.instanceDescriptor()` feeds it to Capacitor before the
    webview loads, so it is still an ordinary `server.url` and the plugins are
    unaffected — that is the whole trick. Without it a friend self-hosting
    would have to edit the config and rebuild.

    Two things worth preserving: the **native** prompt on first launch and on
    an unreachable host (a typo'd host means there is no web app left to render
    the settings screen, so the recovery path cannot be web), and the refusal
    of plain `http` for anything but localhost and private-network addresses
    (passkeys, service workers and `crypto.subtle` all need a secure context,
    and a plain-http host yields a half-broken app that is very hard to
    diagnose from the symptoms).
110. **The Live Activity needs no push, no background execution and no paid
    Apple account.** SwiftUI's `Text(timerInterval:)` and
    `ProgressView(timerInterval:)` count down **in the widget process
    unaided** — the app hands over an end date once and never touches it
    again. So every call from the app is a real change (a new end time from
    ±10s, or the next set), never a tick. Do not "fix" this by adding a timer
    that pushes updates; it would need APNs, an entitlement, and a paid
    account, to achieve exactly what it already does.

    Two things that bite in Xcode: `RestTimerAttributes.swift` must belong to
    **both** the app and widget targets (it surfaces as "cannot find type" in
    whichever is missing it), and `RestTimerPlugin.m` is **not optional** —
    Capacitor discovers plugins through the Objective-C runtime, so without it
    `Capacitor.Plugins.RestTimer` is silently undefined in JavaScript with no
    error anywhere.

    The web side detects Capacitor's injected `window.Capacitor` global rather
    than importing `@capacitor/core`, so the web bundle gains no dependency and
    every call is a no-op that resolves in Safari and in the PWA.

113. **Three ways a Capacitor plugin fails SILENTLY, all hit in one sitting.**
    Every one produces an app that builds, launches and runs normally while the
    plugin simply does not exist — no error in Xcode, none in the JS console:
    - the source file not being in the **App target** (it was added to the
      widget extension, which does not link Capacitor);
    - registering via a `CAP_PLUGIN` macro in a `.m` file, which is the
      Capacitor 5-era approach and registers nothing in 7 — plugins conform to
      **`CAPBridgedPlugin`** and declare `identifier`, `jsName`,
      `pluginMethods`;
    - and, even with that correct, **Capacitor 6+ no longer discovers plugins
      by scanning the Objective-C runtime.** It instantiates the classes named
      in `packageClassList` in the generated `capacitor.config.json`, which the
      CLI builds from installed **npm packages** — so an app-local plugin is
      never in it. Those must be registered by hand in
      `MainViewController.capacitorDidLoad()`, which survives `cap sync`.
      **Anything added to `apps/ios/native/` needs a line there.**

    The check that distinguishes all three, in Safari's inspector attached to
    the app (Develop → Simulator → the page):

    ```js
    Object.keys(Capacitor.Plugins)
    ```

    A stock project lists four built-ins; ours must also show
    `WorkoutActivity` and `ServerConfig`. Run this BEFORE testing a feature —
    inferring from "the Live Activity didn't appear" cost three rounds of
    looking at the wrong layer.
114. **Xcode compiles COPIES if "Copy items if needed" is ticked.** The sources
    live in `apps/ios/native/`, but adding them with that box ticked duplicates
    them into `ios/App/` and those copies are what build — so editing the repo
    and rebuilding changes nothing, silently. Either untick it when adding, or
    remember to `cp native/*.swift ios/App/` after every pull.
115. **`xcodebuild -runFirstLaunch` can silently install NOTHING.** Symptom:
    the phone is listed in Xcode as *Unavailable* with "The developer disk
    image could not be mounted", and `xcrun devicectl list preferredDDI`
    reports no DDI for **any** platform — iOS, macOS, tvOS, watchOS,
    visionOS. That "all five" detail is the tell: an iOS-version mismatch
    would leave the other four intact, so it is a wholesale install failure,
    not a version problem.

    `-runFirstLaunch` returns instantly, exit 0, no output, and installs
    nothing — package receipts claim the payloads are present while the files
    are not. `xcodebuild -downloadPlatform iOS` also reports success for the
    same reason. Both are lying. The fix is to apply Xcode's own embedded
    packages by hand, which ignores receipts:

    ```
    for p in /Applications/Xcode.app/Contents/Resources/Packages/*.pkg; do
      sudo installer -pkg "$p" -target /
    done
    ```

    `CoreTypes.pkg` (~287 MB) is the one carrying the disk images; they land
    in `/Library/Developer/DeveloperDiskImages/`. Quit Xcode fully and replug
    the phone afterwards.

    Two false leads this cost an hour of: Xcode.app was 4.8 GB, which looks
    like a truncated download but is normal now that platforms are separate
    payloads; and `find ... -iname "*DDI*"` appears to find matches that are
    really `NSFoo+BarAdditions.h` — "a-DDI-tions". Search for `*.dmg`.

    **Why it stayed hidden for weeks:** simulator builds never mount a DDI.
    Everything — the Live Activity included — was verified in the simulator,
    so the broken Xcode install only surfaced the first time a physical device
116. **The watch and complication targets' files are COPIES too, in their own
    locations.** #114
    said `cp native/*.swift ios/App/App/`; the watch target adds
    `cp native/watch/*.swift "ios/App/FitTrackrWatch Watch App/"`. Adding
    files by dragging copies them whatever the intent — the giveaway is a
    compiler error whose path starts `ios/App/` citing a line already fixed
    in `native/`, so a `git pull` appears to do nothing. Note the space in
    the directory name; it must be quoted.

    Four destinations now, and `SharedRest.swift` goes to two of them: a
    synchronized folder group maps one file to one target, so a file shared by
    the watch app and its complication has to exist twice. Both copies come
    from `native/watch/SharedRest.swift`, which is what keeps them identical.
    The full command is in `apps/ios/README.md`.

    Dragging into a group whose folder IS the source folder is worse than
    useless: Xcode copies the files onto themselves as `Foo 2.swift`, and
    renaming them back fails because the originals are still there. Use
    **File → Add Files** and set Action to **Reference files in place**
    (Xcode 26 replaced the "Copy items if needed" checkbox with that
    dropdown).
117. **`ObservableObject` and `@Published` are Combine, not Foundation.** A
    SwiftUI *view* file gets Combine transitively and compiles fine; a plain
    model file with `import Foundation` does not. Symptom is two errors that
    look unrelated — "does not conform to protocol 'ObservableObject'" plus
    one "init(wrappedValue:) is not available due to missing import of
    defining module 'Combine'" per `@Published`.
118. **Capacitor scaffolds the App target at iOS 14.0.** Anything newer fails
    to compile there with "is only available in iOS 15.0 or newer" — hit by
    `requestAuthorization(toShare:read:)` and `HKQuantityType(.heartRate)`.
    Raised to 17.0. The floor was fictional either way: the Live Activity
    needs 16.1, so the app could never have run on the versions the setting
119. **Getting onto an Apple Watch has FIVE separate gates, each with its own
    unhelpful message.** In the order they bite:

    - *"App could not be installed at this time"* (from the Watch app on the
      iPhone) — **Developer Mode on the WATCH**, which is separate from the
      phone's. Settings -> Privacy & Security -> Developer Mode, restart, then
      confirm the prompt again after the reboot.
    - *"Cannot be installed because its integrity could not be verified"* —
      the developer certificate needs trusting **on the watch too**: Settings
      -> General -> VPN & Device Management. This is also what a lapsed 7-day
      free profile looks like later, when the fix is just rebuilding.
    - *Crash on launch, `NSHealthUpdateUsageDescription must be set`* — a
      missing usage string does not deny permission, it **terminates the
      process**. It names only the write key; add that alone and it crashes
      again on the read key.
    - *`Missing com.apple.developer.healthkit entitlement`* — the HealthKit
      **capability** is per-target and was on App, not the watch. Usage
      strings and the entitlement are different mechanisms; both required.
    - *`Build input file cannot be found: ...-Info.plist`* — the target's
      `INFOPLIST_FILE` survived the file being deleted from disk. Xcode still
      renders its keys in the Info tab from the project file, so it looks
      present right up until `Command Ld failed`.

    Install to the watch from **Xcode** rather than the iPhone's Watch app:
120. **A LaunchScreen storyboard does not cover a REMOTE web app.** iOS
    dismisses it when the *app* finishes launching, not when its content
    appears. This shell's content is a website, so the storyboard was gone in
    a fraction of a second and the next second or two was an empty webview.

    What made it unfalsifiable: the storyboard background and the webview
    background are both `#030712`, so "launch screen" and "nothing" look
    identical. Every check passed — `UILaunchStoryboardName` set,
    `LaunchScreen.storyboardc` present in the built `.app`, imageset
    installed, app deleted to clear the launch snapshot cache — and the screen
    still looked blank, because it *was* working and finishing early.

    Fixed with an overlay `MainViewController` owns, removed on
    `webView(_:didFinish:)`. It is drawn to match the storyboard exactly —
    same colour, same 200pt logo, same position — so the handover is
    invisible. Two guards: a 15s failsafe, because a host that connects and
    never finishes would otherwise leave the logo up forever with no route to
    the server setting; and no hiding on `NSURLErrorCancelled` (-999), which
    is routine when one load replaces another.
121. **Running the WATCH scheme installs the phone app too.** The watch app is
    embedded in the iOS bundle, so Xcode builds the App target as a
    dependency and installs the container before the watch app. Switching
    schemes is only needed to attach the debugger to the phone — for native
    console output — not to get a current build onto it.
122. **Ending a Live Activity is not enough — something has to stop it being
    recreated.** `endWorkoutActivity()` was called correctly on finish, and
    the activity came straight back: `finishMutation` calls
    `setClockRunning(false)`, `clockRunning` is a dependency of the sync
    effect, so the effect re-ran in the same tick and started a fresh, paused
    activity. What the user sees is a frozen timer that has to be swiped away,
    which looks exactly like a failure to end it.

    The latch is a **ref, not state** — it has to hold for the render that
    `setClockRunning` itself triggers, and a state update would not have
    applied yet. Released again by reopening or starting a clock.

    Separately, `end()` must sweep `Activity.activities` rather than the one
    it remembered: a static property is empty after a relaunch, so an activity
    started by a previous process was unstoppable from inside the app.
123. **A tutorial step whose target is conditionally rendered is a dead end,
    and it took three passes to see why.** In order:

    1. The step after AI Coach pointed at `start-workout`, which only exists
       inside the dashboard's `workouts.length === 0` empty state. With a
       `targetKey` set, the tooltip was positioned from `tooltipPos`, which
       stays null when nothing is found — so it rendered unpositioned and
       invisible. A dark overlay with no card and no way forward, which reads
       as "the tutorial stopped".
    2. Making a missing target fall back to a centred card fixed the dead end
       but introduced a flicker, because the tooltip was still being rendered
       *while* the retry loop searched. Steps that navigate are the common
       case: the target mounts only after its query resolves.
    3. The real cause on Programs and Training Goals: both targets live inside
       `{showGenerator && ...}` and exist only AFTER the user clicks Generate.
       They were never coming, so no amount of retrying could help. Both steps
       now point at the Generate BUTTON, which is always present.

    The general lesson: `resolving` and `missing` are different states and
    want opposite treatment — wait quietly, versus fall back. Collapsing them
    into one boolean is what produced two rounds of wrong fixes. And before
    adding a tutorial step, check its target is not behind a condition; a
    quick audit found `workout-quick-start` had NO matching element anywhere.
124. **Fastify's own errors were being reported as crashes.** The error
    handler checked `AppError` and `ZodError`, then fell through to a 500 with
    a random ref for everything else — so a 413 body-too-large, a 429, or a
    malformed-JSON 400 all became "an unexpected error occurred (ref abc123)"
    and were logged as unhandled. Precise, correct rejections were
    undiagnosable from either end.

    Found via screenshot import, which was sending full-resolution base64: a
    phone screenshot is 1-3MB and base64 adds a third, against Fastify's
    **1MiB default `bodyLimit`**. The request was rejected before the route
    handler ran, so the route's own error handling never applied. The client
    downscales to 1536px now — which is what the vision model works from
    anyway — and the limit is 20MB of headroom rather than the mechanism.
125. **Pages with no route into them.** `/exercises` and `/training-goals`
    both worked and neither was linked from anywhere: the bottom nav has five
    fixed slots and neither was among them. The onboarding tour navigated to
    both by route, so it was showing new users two screens they could never
    reach again. Worth an occasional audit — grep the `(dashboard)` routes
    against `nav-items.ts` and any `<Link href>`.
126. **A LaunchScreen-style trap for Live Activities: watchOS needs an
    OPT-IN.** An iPhone Live Activity appears at the top of the watch face —
    but only if the `ActivityConfiguration` declares
    `.supplementalActivityFamilies([.small])`. Without it the system
    substitutes a generic grey placeholder that still opens the app when
    tapped, which reads as a missing app ICON rather than a missing opt-in.

    Two afternoons went into asset catalogues before that landed. The watch
    app icon, the iPhone app icon and a full sixteen-size watchOS set were all
    verified correct, and none of them was ever involved. Needs the widget
    extension at iOS 18.0+; the API does not exist below it.

    An activity's presentation is fixed when it is REQUESTED, so a running
    activity keeps the old configuration — start a fresh workout before
    concluding a change did nothing.
127. **The watch's ongoing-session indicator is not ours, and neither is the
    Smart Stack card.** watchOS draws both for a running `HKWorkoutSession`:
    the card shows session elapsed with a pause button, the indicator sits at
    the top of the face. Our Live Activity does not surface there while the
    watch has its own session, because the system's card takes the slot.

    The grey disc in that indicator was never fixed. Everything we control
    renders correctly, so it is not reading our asset; the likeliest cause is
    that a development-signed app skips the App Store processing that
    populates paired-device metadata. **Do not spend another afternoon on it**
    — a sixteen-size icon set was written, tested, and reverted for nothing.
128. **Pause has to be TWO-WAY, and only pause does.** The link was
    deliberately phone→watch only, on the grounds that the phone knows
    everything first. Pause breaks that: watchOS puts a pause button on its own
    Smart Stack card, so the wrist can change state the phone did not ask for
    — and the phone's elapsed time is what Finish writes as the duration. One
    way meant the number that mattered ignored the pause.

    Three things make it hold together:

    - The published state is written by `HKWorkoutSessionDelegate`, not the
      call site, so a pause from the system card behaves exactly like one from
      our button. Two writers would give a UI disagreeing with its session.
    - `isRunning` stays TRUE while paused — it means "in a session", not "not
      paused". The obvious `isRunning = (toState == .running)` renders a
      paused workout as "start a workout on your iPhone".
    - The counting text is anchored to a separate `timerAnchor`, moved to
      `now - builder.elapsedTime` on resume. `elapsedTime` already discounts
      the pause; `startedAt` stays the true beginning, which is what HealthKit
      records.

    Pausing is not cosmetic either: a running session keeps sampling heart
    rate and accruing active energy, so a workout paused for five minutes was
    saved longer and hotter than the one that happened — and the dashboard's
    calorie ring inherited it.
129. **A control that cannot report back is a control that lies.** The watch
    had Start and End. "Start here" began an `HKWorkoutSession` with no
    FitTrackr workout behind it — heart rate recorded against nothing. "End"
    stopped the wrist while the phone kept counting, so the workout still
    finished with a duration covering everything after the press. Both
    removed; pause survived precisely because it reports back.

    Accepted cost: only the phone can end a session now, so a dead phone
    mid-workout leaves the wrist running until watchOS reclaims it, never
    reaching `finishWorkout()`, saving nothing.
130. **A planned workout is indistinguishable from a legacy one, and that
    made plans count as training.** `performedSets` applies a per-WORKOUT rule:
    if anything was ticked only ticked sets count, and if nothing was, count
    everything. That fallback exists because `is_completed` arrived in
    migration 0004 with `DEFAULT false`, so legacy sessions would otherwise
    tally to zero.

    The AI planner writes next week as real workouts full of pre-filled rows
    with nothing ticked — which is exactly what a legacy session looks like. So
    the dashboard ring read "5 workouts" on a Monday with one session done, the
    plan's tonnage joined the week's total, the recap reported the weekly goal
    met, the coach was shown next week's plan as last week's training and asked
    to advise on it, and **program adherence counted the plan as evidence the
    plan had been followed**.

    `performedSets(sets, { isFinished })` withholds the fallback for an
    unfinished workout. Omitting the option keeps the generous reading, on
    purpose: any caller reaching back past migration 0009 has no honest way to
    tell a legacy session from an unfinished one.

    **The workout ring and the streak must change together.** The streak is
    defined as weeks that met the frequency goal, so counting a planned day for
    one and not the other has the ring say a week was missed while the streak
    says it was met.
131. **Personal records were awarded to sets nobody had lifted.** PR detection
    skipped warmups and nothing else, so every pre-filled row set a record the
    instant it was written — from the exercise replay and from the planner. A
    planned "185 x 12" earned a Heaviest and an estimated 1RM, and the recap
    congratulated the athlete for thirteen PRs in a week they had not trained.

    The fix needed BOTH halves, and either alone is broken:

    - Stop awarding on set CREATE, since sets are created untouched.
    - Add `isCompleted` to `updateSet`'s recompute trigger. It was absent, so
      without this a genuine PR would never be awarded again — ticking a set
      is now the only thing that earns one.

    `recomputePersonalRecords` groups by workout and applies `performedSets`,
    so a rebuild shares one definition of "performed" and still protects
    legacy. Bogus records are cleared with the **Recalculate** button on
    Profile → Bio → PRs (`POST /personal-records/recompute`), which retracts
    anything no performed set supports. Expect some records to vanish and
    others to fall back to an older, lower value — that is correct, though it
    reads like a regression.
132. **`space-y-*` does nothing to a list of `<Link>`s.** Tailwind spaces
    siblings with `margin-top`, which has no effect on a non-replaced inline
    element — and `<Link>` renders a bare `<a>`. The dashboard's session list
    had no gaps at all, and raising `space-y-2` to `space-y-3` changed nothing
    because neither value was ever applied. `className="block"` on the Link is
    the fix. The workouts tab looked right only because its cards sit inside a
    wrapper `<div>`.
133. **A CI failure in BOTH matrix jobs, one of them in a setup step, is
    infrastructure.** The Docker Hub workflow failed with `Error response from
    daemon: received unexpected HTTP status: 500` at "Set up Docker Buildx" —
    before anything was compiled — and the api job then showed as failed only
    because the matrix is fail-fast and got cancelled mid-build. `gh run rerun
    <id> --failed` passed unchanged. Check WHICH STEP failed before reading a
    red run as a code problem.

    Standing warning in those logs, not yet urgent: every action targets
    Node 20, which GitHub has deprecated and now force-runs on Node 24.
134. **The Live Activity could not be fixed from the app, because the app is
    asleep.** The rest countdown lives in JavaScript, and iOS suspends the
    webview seconds after the phone locks — exactly when rest is running and
    the phone is in a pocket. Nothing ever arrived to say rest had ended, so
    the activity sat at 0:00 with the session clock hidden behind a stopped
    timer until the phone was unlocked.

    `ActivityContent(state:staleDate:)` is the system's own answer: set the
    stale date to the finish line and iOS re-renders there with
    `context.isStale`. The views then fall back to
    `ContentState.withoutRest()`. No push, no background execution, nothing of
    ours running. Set the stale date ONLY while resting — on the working phase
    it would mark a perfectly current activity as out of date.
135. **The ring/silent switch suppresses every notification sound, and nothing
    in the notification API overrides it.** Not `.default`, not a custom
    sound, not `interruptionLevel = .timeSensitive`. Only Apple's Critical
    Alerts entitlement, which needs their approval. A phone that lives on
    silent — most phones in a gym — gets a banner and nothing else.

    `RestAudio` plays the chime itself through an `AVAudioSession` set to
    `.playback`, which ignores the switch by design, with `.mixWithOthers` and
    `.duckOthers` so a podcast dips rather than stopping.

    The silent loop is the load-bearing oddity: playing audio needs the app
    RUNNING, and Background Audio keeps an app alive only while it is actually
    playing something — so a one-second file of silence loops for the length of
    the workout. It costs battery for as long as the clock runs, which is why
    it was worth asking about rather than assuming. Needs **Background Modes →
    Audio**; without it everything still builds and the chime simply never
    fires.

    Also note iOS suppresses a local notification while its own app is
    foregrounded. A `UNUserNotificationCenterDelegate` returning
    `[.banner, .sound, .list]` is what makes it alert anyway, which matters
    mid-set when the phone is awake but not being looked at.
136. **A Capacitor plugin call runs on a BACKGROUND queue, so
    `Timer.scheduledTimer` never fires.** It attaches to the current thread's
    run loop, and a dispatch queue thread has none running. The timer is
    created, retained, reports no error, and does nothing — the only symptom
    was an absent log line.

    Hop to `DispatchQueue.main` and add the timer in `.common` mode. Anything
    time-based started from a plugin method needs the same treatment.
137. **An effect that depends on a per-second callback re-subscribes every
    second.** The Xcode log showed `addListener`/`removeListener` for
    `pauseChanged` cycling endlessly: the effect depended on `resumeClock`,
    which closes over `elapsed`. Route such callbacks through refs and give
    the effect an empty dependency list — the same pattern the rest modal uses
    for its own watch listener.

    Native bridge churn is visible in the Xcode console in a way that pure
    React churn is not, which is the only reason this was caught. Worth
    scanning that log for repetition whenever a native listener is added.
138. **`.duckOthers` lasts as long as the SESSION, not as long as the sound.**
    Set once on the long-lived audio session from #135, it dimmed the user's
    music the moment the workout clock started and kept it dimmed for the
    whole hour. The keep-alive must run `.mixWithOthers` only; ducking is
    raised for the chime's duration and lowered again.

    The revert is on a delay rather than an `AVAudioPlayer` delegate callback,
    deliberately: one code path whether or not the file plays, because a failed
    chime that left ducking on would dim the music silently for the rest of the
    session — a worse bug than the one being fixed. It also checks a workout is
    still running before lowering, so it cannot undo `endSession`.
141. **The iOS 27 SDK KILLS an app that has not adopted the UIScene lifecycle,
    and it looks exactly like a network problem.** Not a deprecation warning —
    the process is terminated at launch with `UIScene life cycle is required
    for apps built with this SDK`, before the webview is pointed anywhere.

    What you see on the device is the splash never going away. Per #120 the
    splash and an empty webview are both `#030712`, so a dead process is
    pixel-identical to a hanging load — and the shell loads a remote site, so
    "the server must be down" is the natural conclusion. Hours went into
    checking a server that was fine. **The Xcode console is the only place that
    says what happened**, which is the same lesson as #136 and #137.

    Capacitor 7 has no scene support; Capacitor 8 ships `CAPSceneDelegateProxy`
    and an automated `npx cap migrate`. That is why `apps/ios/package.json` is
    on `^8`.

    The watch app is NOT affected — watchOS uses the SwiftUI `App` lifecycle —
    but it idles waiting for the phone, so it looks broken at the same time.
    Do not chase it as a second bug.
142. **Capacitor's stock `SceneDelegate` throws away a custom root view
    controller.** The template writes
    `window?.rootViewController = CAPBridgeViewController()`, which discards
    `MainViewController` and takes the server URL, the splash, the first-run
    prompt and the `WKNavigationDelegate` with it. The result launches cleanly
    to nothing, with no route to the server setting.

    It fails silently because `CAPBridgeViewController` is a perfectly working
    controller — it is just not ours. And `MainViewController` is wired through
    the storyboard's Identity Inspector rather than in code, so there is
    nothing to grep for.

    `native/SceneDelegate.swift` keeps the window UIKit built from
    `Main.storyboard` instead, because the migration's manifest sets
    `UISceneStoryboardFile` to "Main".
143. **`cap migrate` does nothing from a PARTIAL state, and resets the
    Podfile.** It checks three signals — the scene manifest,
    `SceneDelegate.swift`, `configurationForConnecting` in `AppDelegate` — and
    if some but not all are present it logs a warning and skips every step. So
    do not hand-place `SceneDelegate.swift` first; let it write the stock one
    and copy ours over afterwards (same filename, so its pbxproj wiring holds).

    **It resets the deployment target on EVERY target, not just the Podfile.**
    Capacitor 8 sets iOS 15, which silently undid App 17.6 and widget 18.6
    (#126) — 24 build errors, and the one that matters is
    `'activityFamily' is only available in iOS 18.0 or newer`, i.e.
    `supplementalActivityFamilies`, without which the watch-face Live Activity
    goes back to the grey placeholder. Restore both after migrating, and check
    the watch app and complication too.

    Most of those errors were in Xcode's generated widget boilerplate that had
    never been deleted — `FitTrackrWidget.swift`, `FitTrackrWidgetControl.swift`
    and `FitTrackrWidgetLiveActivity.swift` are unreferenced
    (`FitTrackrWidgetBundle` registers only `WorkoutLiveActivity()`) and were
    removed from the target. They had compiled only because the deployment
    target happened to be high enough.

    It also rewrites the `Podfile` back to `platform :ios, '14.0'`, which
    **Xcode 27 rejects outright** — the supported range is now 15.0 to 27.0.x.
    Raise it to 17.0 and re-run `pod install`. This is #118 again, one level
    down: #118 was the App target, this is the Pods project, and the Podfile
    regenerates so the fix has to go in the Podfile itself.
144. **Getting onto an Apple Watch from a NEW Mac is a sixth gate, and it fires
    BEFORE all five in #119.** Signing, Developer Mode and cert trust are
    irrelevant until CoreDevice can reach the watch at all, and the failures
    there are generic timeouts (`enablePersonalizedDDI`, `RemotePairingError
    1001`) that name nothing.

    Four things learned the slow way:

    - **You never pair a watch directly.** Xcode's "Pair Nearby Device" offers
      iPhone/iPad, Apple TV and Vision Pro — no watch. It is enrolled through
      the paired iPhone and only then becomes a network device with its own
      tunnel.
    - **The watch is reachable only over Wi-Fi**, and it drops Wi-Fi whenever
      its phone is in Bluetooth range. Turning the PHONE's Bluetooth off forces
      it back on, which is what finally made it appear.
    - **Check "same network" FIRST, not last.** A Mac on the iPhone's Personal
      Hotspot presents identically to one on the house Wi-Fi, right down to the
      menu-bar icon.
    - **`.coredevice.local` hostnames are per-HOST**, created by a pairing
      relationship. Resolving one proves nothing on a Mac that has never
      paired, so it is useless as a discriminator there. `dns-sd -B
      _remotepairing._tcp` is the test that works, and `dns-sd -L <uuid>`
      names which device each advertiser actually is.

    `xcrun devicectl list devices` is the honest status: `available (paired)`
    is the healthy resting state — CoreDevice raises the tunnel on demand — and
    `connected (no DDI)` means reachable but not yet prepped.
145. **`HKHealthStore.startWatchApp` can hang forever — neither succeeding nor
    throwing.** Observed 2026-09-24 after the Capacitor 8 / UIScene migration:
    `WatchWorkout.start` resolved in NEITHER branch, so the JavaScript promise
    stayed pending and the workout clock ran against a reply that never came.

    `PhoneWatchConnector.swift` now races it against a 20s timeout. This is
    exactly the hazard the comment above `waitUntilActivated` already
    describes — "a stranded continuation leaves the JavaScript promise pending
    forever" — and the lesson is that it applies to **every** awaited system
    call in that file, not just the one thought about first. A HealthKit
    completion handler is not contractually guaranteed to fire.

    How it was narrowed, which is the reusable part: `status()` resolving
    cleared `waitUntilActivated`, `externalWorkouts()` resolving cleared
    `requestAuthorization`, and that left exactly one awaited line. Both are
    reachable from Safari's inspector against the device, so a hung plugin can
    be bisected from JavaScript without a native debugger.

    Note Safari's console hides plugin results: `await` prints `< undefined`
    and the real value arrives on a later `[Info]` line, top-level `await`
    cannot be nested inside a call, and an object result expands its whole
    prototype chain. Use
    `p.then(r => console.log('X ' + JSON.stringify(r)))`.

    **The root cause is still unknown.** The timeout makes the failure honest;
    it does not fix the handover. UIScene is the prime suspect, since the app's
    lifecycle is what changed that day, but that is a hypothesis and the phone's
    Xcode console has not yet been read while the call hangs. The handover
    started working again once the watch app had been launched once on the
    wrist, which fits "nothing to hand off to" but does not prove it.
146. **Only the WATCH ever wrote to HealthKit, so a phone-only session reached
    Health not at all.** Found 2026-09-24 by noticing three finished FitTrackr
    sessions — 17, 16 and 12 sets — missing from the Fitness app entirely,
    while an older watch-recorded one was there.

    The reasoning behind it was sound and the conclusion was not: a workout
    with no heart rate and no active energy "earns no honest Move-ring credit",
    which is true, so nothing was written. But that loses the session whenever
    the wrist is asleep, off, flat, or the app is broken — which was every
    session for five days that week.

    `saveToHealth` is now a FALLBACK, not a second writer. Duration only, no
    invented energy, so Fitness shows the session without inflating the rings.

    The load-bearing detail: **the native side decides whether to write**, by
    asking `workoutSummary` what HealthKit already holds for that window. The
    web app knows only whether it ASKED the watch to record, which is a
    different question from whether it did — `start` can time out (#145).
    Checking the store rather than trusting the caller makes a double write
    structurally impossible instead of merely unlikely.

    Not re-imported as a duplicate: `externalWorkouts()` filters to sources
    that are not this app, which is what `0011_workout_source` exists for.

    **The first version double-wrote, and the reason was already documented.**
    `workoutSummary`'s own comment says a nil right after finishing is "the
    normal case for the first few seconds… the caller is expected to retry
    rather than treat it as 'no data'." The guard checked once, found nothing
    because the wrist's save had not yet reached the phone's store, and wrote a
    second entry — one session, two rows in Fitness. It now polls for up to 20s
    before concluding, and skips the wait entirely when no watch is paired or
    the app is not installed. **A single HealthKit read is never evidence of
    absence.**
147. **The 7-day free-team expiry is a recurring tax, and it does not announce
    itself.** It took out a working session on 09-19 and another on 10-01,
    exactly seven days after each preceding build. It presents as "integrity
    could not be verified" or a silent refusal to launch — never as anything
    mentioning expiry — so it reads as a broken build every time.

    **The project moved to a paid Apple Developer Program membership on
    2026-10-01, and the reason is the 12-month development profile, not
    TestFlight.** TestFlight is deliberately NOT used day-to-day: a TestFlight
    build cannot be driven by the Xcode debugger, and the Xcode console is how
    every native bug here was actually found (#136, #137, #141, #145). Paying
    removes the weekly expiry while keeping the one diagnostic that works.

    Switching teams touches **all four targets**. Miss one and that target
    alone fails to install, which reads as a corrupt build. The App Group
    `group.com.geehive.fittrackr` is registered per-team and has to exist on
    the new one — three targets share it, and without it the complication
    silently shows nothing.

    `0xe8008012` ("this provisioning profile cannot be installed on this
    device") is a CACHED profile, not an expired one, and rebuilding will not
    clear it: `rm -rf ~/Library/MobileDevice/"Provisioning Profiles"`, then
    clean and let automatic signing refetch. Full procedure in
    `apps/ios/README.md` under "The paid team, and why".

### Awards and benchmarks

80. **Benchmark matching is deliberately strict, and must stay that way.**
    `classifyLift` in `awards-rules.ts` refuses incline/decline/dumbbell/
    Smith/close-grip presses as a bench, front/goblet/hack squats as a squat,
    and RDL/stiff-leg as a deadlift. The author's own log contains "Barbell
    Incline Bench Press" and "Dumbbell Bench Press" — a loose matcher would
    hand out a "225 lb bench" medal that was never earned, which makes the
    entire tab worthless. Widen the include lists only with a matching
    exclusion test.
81. **Absolute thresholds are compared in POUNDS, not kg.** The plate-club
    numbers (135/225/315/405) are plate math. Storage is kg, and a kg
    round-trip can leave a genuine 225 lb lift a hair short of the threshold —
    there is a test pinning exactly that. Relative tiers compare in kg, since
    they are a ratio against bodyweight.
82. **"Unknown" is not "zero".** A relative award with no bodyweight on file
    reports `progress: null`, not `0` — a row of empty progress bars would
    claim the athlete has made no progress when the app simply cannot tell.
    The UI branches on null.

### Tooling hazards in this workspace

63. **The primary working directory is `D:\dev\MacroTracker`, not FitTrackr.**
    This bites constantly and in ways that look like real bugs:
    - The Bash cwd resets to MacroTracker between calls, so bare `git status`
      can silently report the **wrong repository** (it once showed "behind 1,
      nothing to push" against `MacroTrackr.git`). Use `git -C /d/dev/FitTrackr`
      or `cd` first, and sanity-check `git remote -v`.
    - `gh` resolves the wrong repo for the same reason. Pass
      `-R stevegee006/FitTrackr` explicitly.
    - `preview_start` resolves `.claude/launch.json` from the primary working
      directory, so it boots **MacroTrackr's** dev server on :3000. A browser
      check run that way is measuring the wrong app entirely.
64a. **NEVER scope `git add` to a subset of packages.** A commit staged with
    `git add -A packages/api packages/web` silently dropped `packages/shared`,
    so the API built in CI against a shared package missing the fields it
    used — three `TS2339`s on `CreateWorkoutInput`. `packages/shared` is the
    contract between the other two; stage the whole tree or explicit full
    paths, and read `git status` before committing.
64b. **A green local build proves nothing when `packages/shared/dist` is
    stale.** The commit above passed locally precisely *because* `dist` had
    already been rebuilt with the change — `tsc` happily resolved fields that
    existed only on disk. For anything touching `packages/shared`:
    `rm -rf packages/shared/dist && pnpm --filter @fittrackr/shared build`
    before believing a typecheck.
64. **Runtime-injected Tailwind classes prove nothing.** Tailwind only
    generates utilities it finds in *source*, so testing a class by creating
    an element in the page console and reading `getComputedStyle` reports
    "not applied" for classes that work fine in the real build. For one-off
    values prefer an inline `style` — an arbitrary class that fails to
    generate fails *silently*. Both the safe-area scrim height and the nav's
    `translateZ(0)` are inline for this reason, as is the settings toggle knob
    offset.


148. **`next build` while `next dev` is running breaks the dev server.** Both
    write `packages/web/.next`; the build replaces the dev chunks and the dev
    server then serves 404s for its own JavaScript — the page sits on a
    spinner forever with nothing useful in the server log. Stop the dev
    server, `rm -rf packages/web/.next`, start it again. (The build's trailing
    `EPERM ... symlink` on Windows is the known standalone-copy failure and is
    harmless; "Compiled successfully" + all pages generated is the real check.)

149. **Fixed glass is the #56 hazard again.** `position: fixed` plus
    `backdrop-filter` drifts and repaints badly on iOS Safari. The tab bar,
    rest dock and toasts therefore use `glass-chrome`, which puts the blur on a
    `::before` child, and the fixed wrapper carries `transform: translateZ(0)`.
    **Unverified on a device.** If it misbehaves, the fallback is one line in
    `globals.css`: give `glass-chrome::before` `background: var(--glass-solid)`
    and no filter.

150. **`gray-*` and `indigo-*` are not Tailwind's colours any more.** They are
    redefined in `@theme`: `gray-950` is the ink background, `gray-900` the
    solid surface, `indigo-500` the accent. A new component written "the
    usual way" therefore matches automatically — but do not reach for
    `emerald`/`green` for an action: green means done. And `cn` is plain
    `clsx` (no tailwind-merge), so two width classes on one element resolve by
    stylesheet order, not by which you wrote last — pass sizes separately.

151. **A program has no start-date column.** `startDate`/`endDate` are derived
    in `program.service.ts` (`withDates`): the Monday of the first workout
    logged against the program, else the Monday of its creation week; end is
    start + duration. Status (upcoming / active / completed) and the current
    week are computed on the client from local today
    (`lib/program-schedule.ts`). A program generated but not started for two
    weeks therefore reads as week 3 — deliberate, since nothing records an
    intended start. Add a column if that starts to matter.

152. **Delete with Undo is a deferred request, not a soft delete.** The logger
    leaves for Today at once and fires `DELETE /workouts/:id` 6.2 s later
    unless Undo was tapped. Close the app inside that window and the workout
    survives — the safe failure. Anything that lists workouts may show the
    doomed one for those seconds.

153. **React events bubble through portals along the component tree.** A
    `Sheet` opened from inside a clickable card (the exercise header collapses
    on click) delivered every click inside the sheet to the card as well. The
    Sheet root now stops propagation; keep it that way.

154. **The demo seed deletes and recreates its user.** `seed-demo.ts` refuses
    to run unless `DATABASE_URL` points at localhost, then rebuilds
    `demo@fittrackr.test` from scratch (credentials are in the file) — which
    invalidates any browser session logged in as it. Log in again after every
    reseed. Rebuilding `packages/shared` (#63/#64) also crashes a running API
    `tsx watch` with `ERR_MODULE_NOT_FOUND`; restart it.

155. **lightningcss drops `backdrop-filter` when the prefixed form follows it.**
    Tailwind v4's production minifier (lightningcss 1.31) turns
    `backdrop-filter: X; -webkit-backdrop-filter: X;` into ONLY
    `-webkit-backdrop-filter`, which Chrome ignores — so production had no
    blur at all while dev (unminified) looked right. Write **only** the
    standard property (a `var()` is fine); lightningcss adds the prefix
    itself. Check with `getComputedStyle(el).backdropFilter` on the deployed
    site, not on dev.

156. **An animation with fill-mode `both` that ends at `transform: none` still
    leaves a transform.** The computed value is an identity matrix, which makes
    the element the containing block for every `position: fixed` descendant —
    the logger's focus dock rendered 1,500px down the page inside `<main>`.
    `.ft-page-in` uses `backwards`; anything fixed that lives under `<main>`
    is portalled to `body` anyway. Animations also outrank normal
    declarations, which is why the page recede behind a sheet uses the
    separate `scale` property, not `transform`.

157. **One layer stack, in CSS variables.** `--z-chrome` 40 (tab bar, dock,
    rest bar), `--z-scrim` 80, `--z-sheet` 90, `--z-toast` 100. Nothing else
    picks a z-index. `<html data-sheets>` (open-sheet count, set by `Sheet`)
    slides the chrome away and scales the page; `data-focus` (the live
    session's logger is on screen) hides the tab bar; `data-docked` (rest bar
    or session pill showing) moves `--dock-bottom` / `--toast-bottom`.

158. **One delete pattern.** `useFeedback().undoable({ message, onCommit,
    onUndo })`: the caller hides the thing at once, the real DELETE runs when
    the 6 s toast closes without Undo. Workouts go through
    `lib/use-delete-workout`, which also strips the id from every cached
    workout list while pending (Today used to refetch and show a deleted
    workout as "Done today"). The only confirm left is deleting a whole
    program, a sheet that says the logged sessions stay.

159. **Program edits are undone by snapshot, not by a reverse edit.**
    `lib/use-program-edit` keeps `programData` from before the edit and
    `PATCH /programs/:id { programData }` puts it back. A reverse
    `replaceExercise` (Y → X) would also rename any Y that was already in the
    plan. `replaceExercise` now clears the old exercise's cue.

160. **An animated property beats an inline one — the Round 2 sheet never
    moved under the finger.** `.ft-sheet-in` animates `transform` with fill
    `both`, so the inline `transform: translateY(drag)` set while dragging was
    overridden for the life of the sheet: the handle "worked" only on
    release. Drag offsets now use the separate `translate` property and the
    entry animation uses fill `backwards`. Same rule as #156: never fight an
    animation for `transform`; use `translate` / `scale` / `rotate`.

161. **A drag handler on a small element must follow the pointer at window
    level.** The sheet header (56px) listened for its own pointermove; a quick
    mouse drag leaves it before the first move event, every move then targets
    the body, and the header never claims — the sheet sat still on desktop.
    Pointer capture on pointerdown would fix that but retargets the click off
    the × button. Add window `pointermove`/`pointerup` listeners on press and
    remove them on release.
162. **A kept-mounted sheet must hide with visibility only.** Parking it at
    `translate: 0 100%` plus a translate transition meant opening ran the
    transition AND `ft-sheet-in` at once — a double offset. `.ft-sheet-in` is
    added only while open so the animation restarts on each open.
163. **`[role=dialog]` is no longer unique.** The Start sheet stays mounted
    (hidden) after idle; page scripts and tests that take the first dialog get
    it. Select by title or by visibility.
164. **Background tabs freeze CSS animations and throttle rAF to ~1 Hz.**
    Frame timing or a sheet's position measured in a non-fronted browser tab
    is meaningless (the panel reads as off-screen at `currentTime 0`). Use
    `longtask` observers there, or front the tab.

## Recent work log (2026-08-26 → 2026-09-09)

Batches in the order they shipped, newest sections at the end. Recorded because
the *reasons* are not in the diffs — the what is in `git log`.

Six changes to begin with, all driven by the author using the app in a gym.

- **Splash screens redesigned** (`fbc5ec1`) — `makeSplashSvg()` in
  `generate-icons.mjs` now draws the barbell directly on `#030712` with **no
  rounded-rect container**, to match MacroTracker. All 14 splash PNGs + 3
  icons regenerated. The delete-modal fix in the same commit raised modals to
  `z-[200]` and always centers them.
- **Passkey rpId scoped to full hostname** (`8cf1540`) — the cross-app leakage
  incident, sharp edge #4. `getRegistrableDomain()` was deleted.
- **Set completion toggle + persistent timer** (`3c80f81`) — migration `0004`
  added `is_completed`; the checkbox became a real toggle rather than a
  one-shot save, and the stopwatch moved to localStorage so navigating away
  no longer resets it.
- **`isCompleted` actually written to the DB** (`a5296a1`) — the checkbox
  looked broken because `updateSet` mapped every field *except* `isCompleted`.
  See sharp edge #18; this is the canonical example of the three-places rule.
- **Collapsible exercises, bigger buttons, cardio fields** (`79bf051`) —
  three-state collapse (superset/circuit aware), rep-range confirm became
  labeled `px-3 py-1.5` buttons because the icon buttons were unhittable on a
  phone, and `SetRow` gained min:sec + distance inputs for cardio.
- **Exercise reordering + admin rename** (`cbfe6c7`) — migration `0005` added
  `exercise_order TEXT[]`. Ordering was made an explicit persisted array
  rather than inferred from set timestamps. Admin got *rename* rather than
  delete-and-recreate because `WorkoutSet.exerciseId` doesn't cascade, so a
  referenced exercise can't be deleted.

Then, same day, a second batch:

- **Plate config respects the unit setting** — the editor was labelled and
  edited in raw kg regardless of preference, so an Imperial user saw their
  45 lb bar as "20.41 kg". Bar weights now display/edit in the user's unit
  (storage stays kg), typing goes through a draft so conversion can't mangle
  keystrokes, an unchanged blur is a no-op (edge #54), and the Available
  Plates list shows only the active unit — it previously rendered both a
  Metric and an Imperial row while the calculator only ever read one.
- **AI errors became diagnosable** — three unguarded spots all produced the
  bare 500 "An unexpected error occurred": a plain `throw new Error` on
  JSON-parse failure, `decrypt()` sitting outside `resolveProviderAndKey`'s
  try/catch, and no truncation detection at all. All three now throw typed
  errors, and 500s carry a short ref id matching the log line.
- **Program generation stopped truncating** — this was a real reported bug.
  The prompt asked the model to write out **every week longhand**, which does
  not scale: measured at ~101 output tok/s, 8 weeks x 4 days needs ~13k tokens
  (129 s — past the 120 s client timeout) and the UI's maximum 24 x 7 needs
  ~67k (past every model's output cap, ~11 min). It now asks for **one week
  plus a compact per-week progression** and expands that server-side into the
  same stored `weeks[]` shape, so the frontend was untouched and output is
  ~2k tokens at any duration. Progressive overload is now deterministic
  arithmetic rather than the model doing 8 weeks of mental math. Expansion
  logic is isolated in `program-expand.ts` with 33 tests.
- **Start-your-watch reminder** — non-blocking banner on workout start
  (deliberately not a modal; see the Goal section). Auto-dismisses after 12 s.
  "Don't remind me again" writes `fittrackr_watch_reminder=off`, and there is
  a toggle in Profile → Settings so it isn't a one-way door.
- **Plate calculator bar is one piece** — it was three divs (two `rounded-sm`
  collars either side of a `rounded-full` shaft) that read as separate shapes.
  Now a single square-ended rect.
- **Single-sided (sled) bar support** — bars carry `perSide?: boolean`. When
  `false` the target is not halved, plates render as one stack, and the label
  reads "Load:" not "Each side:". Absent means `true`, so configs saved before
  this keep working. A `2 sides` / `1 side` toggle sits on each bar row in
  settings, and a Sled preset is in the defaults.
- **Logo refined** — one continuous bar, knurling dropped (5px marks merged
  into a smudge at favicon size). `logo.svg`/`favicon.svg` had never been
  updated from the pre-rename **blue** palette and still carried grip
  notches; both now match the icon geometry in mid-tone indigo (they render on
  transparent backgrounds, so the icon's pale tints would be invisible).
  `logo-flame.svg` was an identically-blue copy, still referenced by
  `SidebarNav` despite not having been a flame for a long time — deleted, and
  the reference repointed at `logo.svg`. All 3 icons + 14 splashes regenerated.
  **Note the geometry is duplicated in three places** — `ICON_SVG` and
  `makeSplashSvg` in `generate-icons.mjs`, plus `logo.svg`/`favicon.svg` — and
  must be kept in sync by hand.

And a third batch, after the author deployed and used it:

- **AI suggest recommended a deload for beating the rep range** (`a2ed81c`) —
  the headline bug of the session, see sharp edge #61. Fixed by stating double
  progression in the prompt and computing the range comparison server-side.
  Confirmed working on the real deployment: the same exercise now returns
  "Increase Weight … add 5–10 lbs to move to 160–165 lbs".
- **RPE progression capped** (`ff459c2`) — an 8-week program came back with
  every exercise at RPE 10. See #62 for the residual plateau.
- **First tests in the project** (`ff459c2`) —
  `packages/api/test/program-expand.test.mjs`, 48 assertions. An earlier
  commit message had referred to tests that only existed in a scratchpad and
  were never committed; this makes that claim true.
- **Splash wordmark font** (`a997701`) — see #60 for the librsvg cause and #58
  for why it then *looked* unfixed for another hour.
- **Watch reminder became blocking** (`4ff56b8`) — first shipped as a
  non-blocking auto-dismissing banner on the reasoning in the Goal section
  (never add a tap to the logging flow). The author asked for a modal that
  gates the clock, which is right: it fires once, *before* logging starts, and
  the point is that the watch and the clock start together. The
  no-modals principle still holds for everything during set logging.
- **Settings toggle knob rendered outside its track** (`4ff56b8`) — an
  absolutely positioned span with no `left` resolves against its static
  position. Now a padded flex child with an inline offset.
- **Programs: week selector moved above the day strip** (`4ff56b8`) — days
  were on top with weeks appearing below them only once expanded, which read
  backwards.
- **Plate calculator remembers the last bar per exercise** (`4ff56b8`), keyed
  by bar *name* — indices shift when bars are added, removed, or reordered.
- **Bottom nav pinned, status-bar scrim added** (`e47c397`) — see #56 and #57.
  **Not device-verified.**

And a fourth batch — summaries and PR tracking:

- **Workout summary** (`0ea66a7`) — `GET /workouts/:id/summary`, page at
  `/workouts/[id]/summary`. Finishing lands there instead of the list. Session
  totals, per-exercise comparison against the last session containing that
  exercise (#68), and PRs earned. Tally arithmetic lives in
  `workout-summary.ts` with 28 assertions (#69).
- **PR tracking made trustworthy** (`0ea66a7`) — a PRs sub-tab under
  Profile → Bio, plus three fixes needed before the numbers were worth
  showing: PRs are re-checked on set *edit* (#66), `achievedAt` uses the
  workout's `logDate` instead of the server's today, and `MAX_1RM` is no
  longer estimated above 12 reps (#67).
- **Program summary** (`a4a21bb`) — migration `0006` links a workout to the
  program day it came from (`program_id` SET NULL, plus week/day).
  `GET /programs/:id/summary` reports adherence, totals, per-exercise
  first→last top weight, sets per muscle, and PRs in the window. Reachable
  from the chart icon on each program card. **Only measures forward from this
  migration** (#65).

And a fifth batch — polish, then two real bug reports:

- **PRs list search** (`fca28e4`) — client-side filter over the already-fetched
  list.
- **Corrupt workout clock** (`585c960`) — see #72. Duration is now editable
  (pencil in the workout header and on the summary), which is also the repair
  path for workouts already carrying a bad value.
- **Duration in hours and minutes** (`cd8fb66`) — separate H/M fields, and
  `formatDuration`/`splitDuration` in `lib/utils` now feed **every** display
  (workout summary, program summary, workouts list, `WorkoutCard`). Four sites
  had four different formats before.
- **Finish celebration** (`8dfcb5c`) — `CelebrationBurst`, CSS keyframes, no
  dependency. `pointer-events-none`, particles generated in an effect (not
  during render, which would mismatch hydration), self-unmounting, and
  disabled under `prefers-reduced-motion`. Fires once per finish via a
  `sessionStorage` flag cleared as it's read.
- **Random logouts + the frozen app** (`0d53807`) — the big one; see #33–35
  and #70–71. Both symptoms were the refresh path.
- **Decimal keypads, cardio summaries, superset rest timing, bodyweight AI**
  (`cf7679d`) — see #73–75 and #74.
- **Adding an exercise replays the last session** (`a9c8b57`) — new
  `GET /exercises/:id/last-session`; recreates the same set count with reps,
  weight, RPE and any time/distance. Falls back to the rep-range preference
  (`targetSets` clamped 1–10), then one blank set. Adding an exercise already
  in the workout still appends a single set. See #76.

And a sixth batch — coaching, awards, and one self-inflicted outage:

- **Calendar fills its edges** (`628cc9a`) — leading/trailing days from the
  adjacent months, dimmed and non-selectable. The workouts query widened to the
  visible grid so those days still show real dots. See #79 for the DST trap.
- **AI Coach** (`d0f8892`) — button in the dashboard header → `/coach`.
  `GET /coach/review?days=30` gathers the window with no AI first (sessions,
  sets per muscle vs goal, tonnage, top 12 exercises first→last top weight,
  PRs), then asks for structured advice. Cached for the session so revisiting
  doesn't re-spend a call; an empty window returns `NO_TRAINING_DATA` rather
  than paying to be told there's nothing there.
- **Streak is weekly, not daily** (`2c5b8fd`) — consecutive weeks meeting
  `UserProfile.weeklyFrequency` (now editable in Profile → Bio; it existed in
  the schema with no UI). The in-progress week doesn't break a run, only
  extends it — otherwise the streak collapsed every Monday. Range query went
  30 → 190 days. Logic in `lib/streak.ts`.
- **Consistency badges** (`cfc14d4`) — 2/4/8/12/26/52 weeks, one array in
  `lib/streak.ts`. Highest earned shows, next as a nudge.
- **PRs can be corrected downward** (`18759b8`) — see #3. A mistyped rep count
  had stranded "Most reps 35" permanently.
- **Set-row column headers** (`bed5566`) — and the discovery behind #49: the
  `w-20`/`w-16`/`w-14` widths had been dead all along.
- **Cardio mode remembered + RPE dropped from cardio rows** (`3a72dcf`) —
  migration `0007`, see #39.
- **Workout page crashed with React error #310** (`4daa7a7`) — self-inflicted
  by `3a72dcf`, see #77. Every workout detail page was blank until the fix
  deployed.
- **Awards tab** (`c10aba8`) — `GET /awards`, Profile → Bio → Awards. Plate
  Club (absolute) + Relative Strength families, locked medals with progress,
  and streak history (best run with dates, current, total weeks at goal).
  `Medal.tsx` draws real struck medals in SVG — ribbon, milled rim, metal
  gradient, engraved value, five metals, distinct locked state. See #78, #80,
  #81, #82.

And a seventh batch — the logger stops round-tripping:

- **Optimistic set updates** — `SetRow`'s PATCH and DELETE now write the
  `['workout', id]` cache in `onMutate`, roll back from a snapshot in
  `onError`, and invalidate only when no sibling set mutation is still in
  flight. This was next-step #1 for good reason: every field commit and every
  checkbox tap previously waited for a PATCH *and* its refetch before the UI
  moved, which on gym wifi is the delay you actually feel mid-set. See #36 for
  the two invariants to preserve and the residual (the page's own mutations
  still invalidate unconditionally). Verified with a 27-assertion harness
  against a real `QueryClient`; **not yet rendered in the app** — the local
  stack needs Postgres and Redis, which weren't up.

And an eighth batch — the exercise library got editable:

- **Five new muscle groups** (migration `0008`) — `LATS`, `TRAPS`,
  `ADDUCTORS`, `ABDUCTORS`, `OBLIQUES`. The trigger was a machine hip adductor
  that had to be filed under HAMSTRINGS and a hip abductor under GLUTES, so
  their volume was being attributed to the wrong leg muscle. Chosen over a
  dynamic `muscle_groups` table with admin CRUD, deliberately: that would turn
  the compile-time `MuscleGroup` union into `string` across ~30 files and move
  labels and colours behind a query, to buy a capability with one user who
  controls the deploy. **Adding a group is still a code change** — see the
  Migrations section for the four places, one of which the compiler enforces.
- **Full exercise editor in admin** (`components/admin/ExerciseEditForm.tsx`) —
  name, category, primary muscle, secondary muscles and equipment. The panel
  previously offered only a *rename*, which was the right fix for a typo and
  no help at all for a mistagged muscle. The API already accepted every field;
  it was the UI that only ever sent `name`. In its own file rather than added
  to `admin/page.tsx`, which is already ~1,270 lines.
- **Delete a whole exercise from a workout** — `DELETE
  /workouts/:id/exercises/:exerciseId`, trash icon in the exercise header with
  an in-page confirm. One request instead of one per set, and the server also
  prunes `exerciseOrder` (#13) and dissolves a superset group left with one
  member. Optimistic, matching the set mutations.
- **Enum values stopped being rendered as labels** (#83) and **five
  hand-written copies of the exercise enums were deleted** (#84) — including
  the one that had lost `KETTLEBELL`.
- **`inferExerciseDetails` de-duplicated** into `lib/infer-exercise.ts` (#42),
  with keyword rules for the new groups and 44 assertions pinning the
  substring-ordering traps.
- **Calves appear on the trends chart.** `PRIMARY_MUSCLE_GROUPS` was a curated
  list and calves weren't on it, so a trained muscle simply didn't show. The
  chart's row set is now that list PLUS anything with sets this week or a
  target, so no future group needs adding here to become visible.
- **Superset routes got their missing ownership check** (#6b), noticed while
  adding the sibling endpoint.

And a ninth batch — finishing a workout actually finishes it:

- **`completedAt`** (migration `0009`) plus `POST /workouts/:id/finish` and
  `POST /workouts/:id/reopen`. Finishing wrote only a duration, so a finished
  session re-opened as though it had never been started — "Start Workout"
  above a card of completed sets. See #85–#87 for the three things that had to
  be handled: the duration Finish must not overwrite, why reopening keeps the
  duration, and why a finished workout stays editable.
- **Three ways to reach the summary** (#88), which previously had exactly one:
  finishing, and only in that moment.

And a tenth batch — what counts as a set, and a weekly recap:

- **Unperformed sets stopped counting** (#89, #90) — reported as "these are not
  marked complete on the workout, but showing done on the summary". Replayed
  prefill was being tallied as work everywhere. One rule, `performedSets()`,
  now applied in the session summary, the weekly volume behind the dashboard
  rings and trends, the coach window, the program summary and the new recap.
  **This changes numbers that were previously shown**, deliberately: the old
  ones counted sets nobody did. 10 new assertions in the API suite.
- **Importing a screenshot no longer rewrites your rep ranges** (#91).
- **Weekly recap** — `GET /workouts/weekly-recap?weekStart=`, page at `/recap`,
  reachable from the dashboard's "This Week" header. Week navigation, totals
  with week-over-week deltas, training days vs goal, sets per muscle vs
  target, the sessions with links to each session summary, PRs, and per
  exercise first→last top weight.
- **AI plan for next week** — `GET /coach/next-week-plan?weekStart=`, a button
  inside the recap. Built from the recap's own numbers so the plan cites
  exactly what the page above it shows, and it is handed the configured rep
  ranges so double progression is stated rather than derived (#61). See #93
  for the cost arrangement.

And an eleventh batch — two bugs found by using the recap:

- **The service worker had been strangling the API** (#95, #96, #97) — reported
  as "Could not reach the server" on the next-week plan. Not a connectivity
  problem: serwist's `defaultCache` was routing every cross-origin API GET
  through `NetworkFirst` with a 10-second network timeout, so any AI call over
  GET failed, and every API response was being cached for an hour. The worst
  find in the project so far, and it had been shipping since the PWA was set
  up. `/api/` now bypasses the cache entirely.
- **`NETWORK_ERROR` now reports how long the request ran** before rejecting
  (#96), because the two candidate causes are indistinguishable without it and
  guessing between them wasted a round trip.
- **The plan's response budget tuned** — ten exercises in the prompt instead of
  fourteen and short strings requested, both of which stand on their own (it is
  read on a phone). `maxTokens` went 2000 → 1200 → **1800**: the round trip
  through 1200 was chasing latency, which turned out to be the proxy timeout
  above, not the model. 1800 is set for **truncation** headroom instead — a
  cut-off response is invalid JSON, and unlike the program generator's
  truncated *array* there is no repairing a half-written object.
- **Coach spinner was left-aligned** — `Spinner` renders a block-level div
  with a fixed width, so the `text-center` on its Card could never centre it.
  It needs a flex parent; every other call site already used one.
- **Coach reviews on the week and on a session** (#98) — `/coach/week-review`
  and `/coach/session-review/:workoutId`, rendered by a shared
  `CoachReviewCard` alongside the existing 30-day review.
- **The next-week plan can be applied** (#99–#101) — the plan's exercises
  became structured (`sets`, `reps`, `load`) instead of a prescription string,
  so `POST /coach/next-week-plan/apply` can write it into real workouts on next
  week's dates.
- **Exercise header split into two rows** — a long name ("Cable Rope Hammer
  Curls") used to squeeze the single flex line until the name wrapped to four
  lines, the rep-range pill wrapped mid-word to "8-12 / reps", and the set
  count vanished behind the trash. The name owns the title row; the controls
  wrap below it.
- **The session summary's back arrow returns where you came from** rather than
  always the workouts list — `router.back()`, falling back to the list when
  there is no history (a deep link or fresh tab), where it would otherwise
  leave the app.
- **A native iOS shell with a session Live Activity** (#109–#114) — a thin
  Capacitor app in `apps/ios/` that loads the deployed site, plus a widget
  extension showing elapsed workout time, sets done, and the rest countdown
  with its exercise and set, on the Lock Screen and in the Dynamic Island. One
  activity for the whole session rather than one per timer. The server it
  points at is configurable in-app (Profile → Settings → Server, plus a native
  prompt), so it works for anyone self-hosting. The Xcode target creation is a
  GUI step and is written up in `apps/ios/README.md`; everything else is in
  the repo.
- **AI answers persist across reloads** (#107, #108) — cached server-side in
  Redis for 30 days, shown automatically when one exists, and only regenerated
  by the refresh control.
- **Workout-type icons replaced the emoji** — `WorkoutTypeIcon`, built from the
  same barbell mark as `logo.svg` and differentiated by direction (push presses
  up, pull pulls down, legs hang beneath the bar). Emoji rendered in the
  platform's own colour, so they ignored the workout-type colour beside them
  and looked different on every device. Verified by rasterising the set with
  sharp and looking at it, per the icon lesson in #60 — not by reading the
  paths.
- **Exercise notes** (#106) — a cue attached to the exercise, shown inline on
  the exercise card in the logger rather than hidden behind the icon, because a
  cue you have to go looking for is one you will not read mid-set.
- **The coach's review and the plan now agree** (#104) — the review recommended
  a second leg day while the plan kept the old split, off identical data.
- **Two planned days can no longer collapse onto one date** (#105).
- **AI progressive overload now weighs sets** (#102) and **superset members
  can be reordered** (#103).
- **Cardio read as "bodyweight" in the recap** — a treadmill walk showed
  "1 sets · bodyweight" because the per-exercise cell only knew about load.
  Sharp edge #74 predicted this exact mistake and it went straight into brand
  new code: time and distance are now checked *first*, both on the page and in
  the plan prompt, and a recorded 0 kg reads as no load rather than "0 lbs".

### 2026-09-05 → 09-06 — the native iOS app, on real hardware

Two sittings. The first got a Capacitor shell running in the simulator with a
Live Activity; the second got it onto a phone, added an Apple Watch app, and
fixed everything that only breaks on a device.

**What the shell is.** `apps/ios` is a Capacitor project that does NOT bundle
the web app — it loads the deployed site. That keeps passkeys working (rpID is
the hostname), keeps CORS working, keeps Next on `output: 'standalone'`, and
means every web deploy reaches the app on next launch with no rebuild. The PWA
remains a fully working fallback rather than a second thing to keep in step.

- **Live Activity** (`d1cafc9`, `f4843ae`, `730c236`) — one activity for the
  whole session, not one per feature, updated through a single idempotent
  `sync` call so the web side never tracks whether one exists. It counts on
  its own via `Text(timerInterval:)`, so there is no push, no APNs and no paid
  entitlement. Ending it needed a latch (#122): `endWorkoutActivity()` was
  being called correctly and then immediately undone by the sync effect.
- **The server is a runtime setting** (`f4843ae`, `7fb045b`, `730c236`,
  `77f043e`) — stored in `UserDefaults`, fed to Capacitor's instance
  descriptor before the webview loads, so it is still an ordinary
  `server.url`. Builds ship with NO default: baking one in meant every install
  pointed at the author's instance, staring at a login for an account the user
  does not have, with the in-app setting behind that login.
- **The Apple Watch app** (`a7bb263`, `84aeb34`, `223b7ec`) — the reason it is
  a watch app rather than an `HKWorkout` write is that only an
  `HKWorkoutSession` **on the wrist** samples heart rate and derives active
  energy from it. A workout written from the phone lands in Fitness with
  neither and earns no honest Move-ring credit.
  `HKHealthStore.startWatchApp(toHandle:)` is the only way an iPhone can start
  a watch app at all; that constraint is what makes "press Start on the phone
  and the watch begins recording" possible.
- **Heart rate and calories in the summary** (`4b5436e`, migration `0010`) —
  read back from HealthKit AFTER the fact, because the values do not exist
  when Finish is pressed. Matched by time *and* activity type; without the
  type filter the newest workout in the window can be an Outdoor Walk the
  watch logged by itself. NULL means "never measured", not zero, everywhere.
- **Icon and splash** (`730c236`, `a68f9a9`, `b7fe470`) — generated from the
  PWA's own assets by `scripts/install-icons.sh`, which exists because
  `apps/ios/ios` is gitignored and hand-placed assets vanish on regeneration.

**The watch, second pass** — everything after the first device build:

- **The rest countdown on the wrist** (`a47eeec`) — full-screen while resting,
  because it is the one number wanted between sets and it is read at arm's
  length. Sent as an **absolute end instant**, never remaining seconds: that
  is what lets `Text(timerInterval:)` count down by itself and what keeps it
  correct after a screen sleep or a queued transfer. `endsAt: null` clears it,
  as the same message rather than a separate event, so a lost clear cannot
  leave a countdown running.
- **A face complication** (`70c5d9b`) — reads the same App Group store, so the
  face and the app cannot disagree. Nothing ticks and nothing polls: the
  timeline is ONE entry with `.after(endsAt)`, and the watch app calls
  `reloadAllTimelines()` on rest start and end, which it can do freely because
  it is already awake holding the session. That is what keeps
  `transferCurrentComplicationUserInfo` and its ~50/day budget out of it — a
  20-set session would exhaust that.

  **App Groups DO provision on a free personal team**, contrary to what I
  expected. That is the only reason the complication was possible without
  paying $99.
- **Two-way pause** (`59274bd`, `7c907f0`) and **Start/End removed**
  (`4658792`) — see #128 and #129.
- **The Live Activity opted into the watch** (`096edd9`) — see #126, which is
  the most expensive wrong assumption in this batch.

**Web fixes found by using the app on a phone**, all in the same batch:

- **The tutorial died after the AI Coach step** (`8cbafb8`, `b37fc1d`,
  `44e5180`) — three separate causes, see #123. Worth reading as a set: the
  first fix was right but incomplete, the second addressed a symptom of the
  first, and only the third found that two steps pointed at forms that render
  only after a button is clicked.
- **Screenshot import failed on any real screenshot** (`489cbb0`) — full-res
  base64 over Fastify's 1MiB default body limit, reported as a 500 because the
  error handler discarded `error.statusCode`. See #124; the handler fix
  matters more than the import one.
- **The exercise library and training goals were unreachable** (`efd689c`) —
  both pages worked, nothing linked to either, and the tour navigated to them
  by route. It was showing new users two screens they could never find again.
- **Training goals can be deactivated** (`cdf7c55`) — and the ring target
  moved outside the circle, which only became a problem once a goal existed
  and every ring gained a second line at once.

### 2026-09-07 — plans were being counted as training

One root cause, found by looking at a dashboard on a Monday morning: the ring
said **5 workouts** for a week with nothing done, the recap claimed the weekly
goal was met, and the trophy list offered **thirteen personal records** for
sessions that had not happened.

The AI planner writes next week as real workouts with real rows, and almost
every counting path treated an untouched row as work. Fixed in three layers:

- **`performedSets` gained `isFinished`** (`6509d47`) — its fallback existed to
  protect legacy sessions and could not tell one from a plan. See #130.
- **Extended to every caller** (`dfe9c87`) — the recap, the 30-day coach
  window, and program adherence, which was the worst of them: it counted the
  plan as evidence the plan had been followed.
- **Personal records** (`be174c2`) — detection ignored `isCompleted`
  altogether. See #131, which is the more interesting of the two.

Alongside, from using the app: **workouts recorded elsewhere are imported from
HealthKit** (`c061afd`, migration `0011`) — start an Outdoor Walk on the watch
and it appears in FitTrackr; **a shared `formatDistance`** (`6bb0958`), the
first move on #53's seven-deep duplication; and the dashboard's session list
finally has gaps (`ae4447f`, #132).

### 2026-09-07, later — the rest timer, on both wrists and through AirPods

- **Alerts on both devices** (`ecb6c00`, `6ca72bf`) — the watch buzzes from its
  own timer, the phone schedules a local notification. An earlier version
  suppressed the phone's while a wrist session ran, to avoid a double buzz;
  reversed, because the phone only knew that `startWatchApp` had SUCCEEDED, not
  that the watch was still on an arm. A duplicate buzz beats a missed rest.
- **A chime that survives the silent switch** (`16b9d6a`, `6691778`) — see
  #135, which is the one to read. The mechanism is not a notification at all.
- **Skip / +10 / −10 on the wrist** (`ecb6c00`) — each ASKS the phone rather
  than adjusting locally, since the web app owns the finish line that four
  surfaces render.
- **The Live Activity reverts itself** (`ecb6c00`) — see #134.

Two bugs of mine surfaced by the Xcode log rather than by testing: the chime
timer scheduled on a queue with no run loop (#136), and a native listener
re-subscribing once a second (#137).

### 2026-09-09 — moving a planned session

`5c182b1`, web only. A calendar button on each card in the selected-day panel
opens a small modal — quick chips (Today, Tomorrow, ±1 day, +1 week) over a
native date input — and PATCHes `logDate`.

Three things worth knowing before touching it:

- **The API needed nothing.** A "scheduled" workout is not a separate kind of
  record; it is a `Workout` with a future `logDate` and a null `completedAt`,
  and `updateWorkoutSchema` is `createWorkoutSchema.partial()`, so
  `PATCH /workouts/:id` already accepted a date. Reach for the existing partial
  update before adding a `/reschedule` route.
- **Only unfinished, non-HealthKit sessions offer the button.** A finished
  workout is history and an import is a recording with a real timestamp —
  moving either rewrites what happened rather than changing a plan. That
  condition is also what keeps the card's right-hand slot unambiguous: the move
  button and the summary link share `right-10`, and they are mutually
  exclusive.
- **It invalidates `workout-volume` too**, even though a move adds no training.
  The rings are per-week, so a session dragged across a Sunday leaves one week
  and joins another.

After a move the page follows the workout — selected date AND month offset —
because staying on a day that just went empty reads as if the move deleted it.

### 2026-09-12 — the QOL batch: rest that follows you, one request instead of five

`2dc1b4c` (api) then `0123094`, `fa197d5`, `1a977f0`, `599f63d` (web). All
shipped, all green, all in daily use.

**Migration `0012` adds `exercise_preferences.rest_seconds`**, so the rest
timer remembers a duration per exercise rather than one global value. NULL
means "no preference", which is every pre-existing row — the timer then falls
back to the single localStorage value, i.e. the old behaviour.

**`PATCH /workouts/:id/exercises/:exerciseId/sets`** writes a weight and/or rep
count across every not-yet-completed WORKING set of one exercise in a single
request. Two deliberate exclusions, both load-bearing:

- **warmups**, because a warmup's lighter load is the point of it, and carrying
  the working weight down onto it silently undoes a ladder;
- **completed sets**, because a completed set is a record of what happened, not
  a plan. Same rule the rings and the streak already use (#105).

It exists because the logger already trips the rate limit during a dense
session, and a five-set exercise turned one blur into five more PATCHes.

**The rest timer now outlives the page** (`1a977f0`), which is the largest
change in the batch. It used to be state on the workout page, so tapping away
unmounted the modal and silently cancelled the rest — the only safe thing to do
during a rest was stare at it. It now lives in `RestTimerProvider`, mounted in
the dashboard layout above the routed page, and `SessionDock` draws it: full
screen expanded, a floating pill with Skip when minimised, and a workout-clock
pill when a session is open with no rest running.

The provider owns the **ticking**, not just the value, and that is the part
that matters — see #140.

Also in the batch: the rest timer opens at the duration this exercise last used
(±10s and presets both count as a choice, flushed once on close rather than per
tap); typing a weight or reps on an unticked working set spreads it to the
other unticked working sets in one request; the AI suggestion can be applied,
writing its weight and the BOTTOM of its rep range to the remaining sets and
saving its set count as the exercise's target; and today's unfinished session
gets its own block above the dashboard rings, since everything else on that
screen reports on what already happened while this one is asking to be acted
on. HealthKit imports are excluded from that block — they arrive finished, so
an unfinished one is a failed recording rather than a plan.

### 2026-09-21 → 09-24 — the Intel Mac ran out of road

No FitTrackr code changed for two days. Recorded because the next person will
hit the same wall, and because almost every hour went to something that
reported itself as a different problem.

**What happened.** The 7-day personal-team build expired. Rebuilding failed on
the Intel Mac with `enablePersonalizedDDI` timing out, then — once that was
chased down — with "the developer disk image could not be mounted". The watch
had updated itself to watchOS 27.0; Xcode 26.5 only had watchOS 26.5 platform
support, and there is no watchOS 27 download for it. **An Apple Watch cannot be
downgraded, and an Intel Mac cannot run Xcode 27**, so that machine is
permanently unable to build for this watch. The phone was fine — it was still
on a 26-series prep — which is exactly why the failure looked local.

The project moved to an Apple-silicon Mac. Everything after that was setup cost
for a tree that is gitignored: no CocoaPods, no Homebrew, a stale `Pods/`
copied from the old machine, a Podfile at `platform :ios, '14.0'` that Xcode 27
rejects, and finally the one that actually mattered — **the iOS 27 SDK kills a
non-UIScene app at launch** (#141).

Two days, and the only durable output is this section, `native/SceneDelegate.swift`
and the UIScene section of `apps/ios/README.md`. Next step #0 has been the top
of the list since 09-07; this is what it costs.

## Current state

Deployed and in daily real use by the author against real workout data. The
Docker Hub images track `main` automatically; the Portainer stack is updated
by hand with "Pull and redeploy". Live host is `fittrackr.geehive.com` with
the API on `fittrackr-api.geehive.com`.

**All migrations `0001`–`0012` are applied and confirmed in production**,
including `0010_workout_health_metrics` (verified by a real session's heart
rate reaching the summary), `0011_workout_source` (verified by an Outdoor
Walk recorded on the watch appearing in FitTrackr, with no duplicate of any
FitTrackr session), and `0012_exercise_pref_rest_seconds` (the per-exercise
rest timer is in daily use).

The five new muscle groups exist and are in use (the coach's own output shows
Adductors and Abductors chips, so the two hip machines were re-tagged), and
Finish stamps `completed_at`.

**The reverse proxy read timeout has been raised to 180 s** for the API host
(Nginx Proxy Manager → the host's Advanced tab), which is what finally let the
AI endpoints answer. See the Deployment section — that ceiling is a standing
constraint on anything that calls a provider.

**Confirmed working against real data**: the weekly recap, the coach's 30-day
review, the coach's review of a week, the next-week plan, the awards tab,
program and workout summaries, cardio mode, finish/reopen, and the muscle
group labels.

**Confirmed working on real hardware (iPhone 16 Pro + Apple Watch Series 11)**:
the shell, the first-run server prompt, the Live Activity in the Dynamic
Island, the splash, the app icon, and — end to end — pressing Start on the
phone waking the watch into a recording `HKWorkoutSession`, then Finish
stopping and saving it, with its **average heart rate and active energy read
back into the session summary**. Also the wrist rest countdown, the face
complication, and pause from either device.

**The one thing not working, and not worth more effort:** the grey disc in the
watch's ongoing-session indicator at the top of the face. See #127.

**Rest alerts confirmed** on a real device: the wrist haptic, the phone
notification, the wrist Skip/+10/−10 controls, the chime playing with the phone
on silent, and music staying at full volume for the workout while dipping only
for the chime.

**Not yet confirmed:** the chime with the phone LOCKED — which is the entire
reason for the silent loop and Background Audio, and the case most likely to
disappoint — and the Live Activity reverting to the session clock after a rest
elapses while locked. Both need a real session with the phone pocketed.

**The iOS app moved to a PAID team on 2026-10-01, so builds now last 12 months
rather than seven days** (#147). Before that it was a free personal-team build
that expired weekly — it took out a session on 09-19 and another on 10-01, and
it presents as "integrity could not be verified" or a silent refusal to open,
never as anything mentioning expiry. If that symptom returns, check the team on
all four targets before assuming the build is broken.

TestFlight is deliberately not used day-to-day: it cannot be debugged from
Xcode, and the console is the only diagnostic that has ever worked here.

**Nothing in the iOS or watch feature is now unverified.** If the heart-rate
row ever stops appearing,
`await Capacitor.Plugins.WatchWorkout.summary({startedAt: Date.now() - 3600000})`
in Safari's inspector separates "HealthKit has nothing" — the activity-type
filter or the time window — from "the web side is not storing it".

**The whole web/API side is deployed and in use through `599f63d`**, including
the 09-12 QOL batch. What has been *confirmed by eye* is the rest timer
surviving navigation, the per-exercise remembered duration, the spread of a
weight across unticked sets, and today's session at the top of the dashboard.

Four older items shipped in images that have since been redeployed several
times, so they are live, but were never explicitly looked at: superset member
reordering and the AI-suggest set-count weighting (`3babadc`), the review and
the plan agreeing on the split (`f85ebce`), exercise notes (`586761e`), and AI
answers persisting in Redis (`6242178`). If one of them misbehaves, it has
simply never been exercised — not a regression.

Redeploy is Portainer → Stacks → the stack → **Update** with **"Re-pull image
and redeploy" ON** — without that toggle it recreates the containers from the
cached image and nothing changes.

**The native iOS app is mid-migration and NOT currently working.** See the
09-21 → 09-24 log entry. The build machine has moved to an Apple-silicon Mac;
the Intel Mac can never build for this watch again (#144, and the watchOS 27
wall in that entry). Capacitor has been bumped to `^8` and
`native/SceneDelegate.swift` written, but `npx cap migrate` has not yet been
run on the Mac and no build has launched successfully since the 7-day
expiry on 09-19. The phone app installs and is killed at launch (#141);
the watch app installs and idles, which is correct behaviour rather than a
second fault.

Known outstanding user-facing items:

- **Any passkey registered before commit `8cf1540` is dead** (old eTLD+1 rpId)
  and must be deleted and re-registered.
- **The splash screen will keep looking wrong until the PWA is reinstalled**
  (#58). The server is serving the correct file; this is purely iOS cache.
- **A workout may still carry a corrupt `durationMin`** from before `585c960`
  (the author had one reading ~29.8 million minutes). The validation stops it
  recurring but does not repair stored values — fix each with the duration
  pencil.
- **Workouts logged before `0009` read as unfinished** (#85 — the back-fill was
  deliberately not done). They keep offering Start/Finish until each is
  finished once. Nothing is broken by leaving them; the only visible effect is
  no "Finished" chip and no `View Summary` button.
- The program summary shows its empty state for every program that predates
  `0006` (#65). Correct, not broken.
- Program generation's RPE curve plateaus rather than ramps (#62).
- **`GET /health/slow` is a diagnostic left in deliberately** (see Deployment).
  It sleeps up to 60 s and answers, so the ceiling in front of the API can be
  measured rather than guessed at. Unauthenticated and rate-limited. Remove it
  once the proxy configuration is settled for good.
- **Nothing in this codebase has ever been driven in a browser from the
  development machine.** There is no local Postgres or Redis here, so every
  frontend change is verified by `tsc`, `next build`, and unit tests over the
  pure logic — then by the author using the deployed app. Two production
  outages came from that gap (#77, and the service worker in #95), so treat a
  green build as necessary and not sufficient.

## Next steps (not built, roughly by value)

0. **Get the iOS project into version control, or accept it is disposable.**
   This is no longer a risk — **it has now happened twice**, and cost two days
   (see the 09-21 → 09-24 entry). Moving to a new Mac meant rebuilding
   CocoaPods, Homebrew, signing, the Podfile platform and the UIScene
   migration by hand, none of which the repo carried. Every fix made on the
   old machine was lost, and the Podfile edit made on the new one will be lost
   again the next time `cap migrate` or `cap sync` runs.
   `apps/ios/ios` is gitignored, so the whole Xcode project exists on exactly
   one Mac. What is now only there:

   - four targets — App, the widget extension, the watch app, the complication
     — with their bundle identifiers and companion relationships;
   - HealthKit on App and the watch, **App Groups** on three targets,
     **Background Modes → Audio** on App, **Background Modes →
     workout-processing** on the watch;
   - the deployment targets (App 17.6, widget 18.6 — the widget's is required
     by `supplementalActivityFamilies`, #126);
   - `WKBackgroundModes`, the HealthKit usage strings, and the watch's
     recreated `Info.plist` (#119);
   - target membership for a dozen hand-added Swift files plus two `.wav`
     resources in Copy Bundle Resources.

   The README documents all of it and is accurate — it was written from the
   build that actually worked — so this is recoverable rather than lost. But
   it is now several hours of GUI work, every step of which fails silently if
   missed. #116's FOUR copy destinations are a symptom of the same
   rootlessness. Either commit the `.xcodeproj` or express the whole thing as
   an `xcodegen`/`tuist` spec.
1. **Verify the two unverified rest-alert paths** — see Current state. The
   locked-phone chime is the entire justification for holding an audio session
   through the workout (#135); if iOS suspends the app anyway, that battery
   cost is being paid for nothing and the honest move is to drop back to the
   app-running-only version.
2. **A frontend test runner.** Still the gap that has actually hurt, and this
   batch made the case again: the tutorial dead-ending (#123), the orphaned
   pages (#125) and the cramped rings were all found by a human looking at a
   screen, on top of the React #310 crash (#77) and the service worker capping
   every API GET (#95). Every one would have been caught by *any* render test;
   none was caught by a green build. `lib/streak.ts`, the duration helpers, `lib/infer-exercise.ts`
   and the api-client refresh logic are covered only by throwaway harnesses in
   a scratchpad. This is worth more than any feature below it.
3. **Finish the optimistic updates** (#36). Done for the set PATCH/DELETE and
   the whole-exercise delete; what is left is the page's own mutations — add
   set, add warmup, the warmup ladder, reorder. Add-set is the fiddliest: it
   needs a temp-id placeholder row, and `SetRow` must not be able to PATCH a
   temp id if the user types into it before the POST returns. Doing the bulk
   set-create endpoint below first makes the ladder case tractable.
4. **A bulk set-CREATE endpoint** (#76) so exercise replay and the warmup
   ladder are one request instead of N, and cannot partly succeed. Note the
   09-12 batch added bulk set *apply* —
   `PATCH /workouts/:id/exercises/:exerciseId/sets`, which writes across sets
   that already exist. Create is still one POST per set, so #76 stands
   unchanged; the apply endpoint is the pattern to copy.
5. **Finish the shared unit-display helper** (#53). `formatDistance` now
   exists in `lib/utils` alongside `formatDuration`, and the workouts page
   uses it — six other call sites still divide metres themselves, and weight
   has no shared helper at all. Three unit bugs have shipped from
   each component deciding conversion for itself, and the duplication is now
   SEVEN deep — every new page (summaries, coach, recap, awards) has
   re-declared `LB_PER_KG` and its own converter. `formatDuration` in
   `lib/utils` is the pattern that worked for time: do the same for weight and
   distance, `formatWeight(kg, units)` plus a `useUnits()` hook.
6. **Make `docker-entrypoint.sh` fail hard** instead of falling through to
   `db push` and then starting anyway (#1). Highest damage-per-effort item on
   the backend.
7. **Bump the GitHub Actions versions** (#133). Every action targets Node 20,
   which GitHub has deprecated and now force-runs on Node 24. It works today
   and will stop without warning; `actions/checkout@v5` and the current docker
   action majors clear it.
8. **Fix the CORS boundary check** (#6) — a one-line change to require a
   leading dot or an exact match — and **add an rpID allowlist** (#5).
9. **Reach the exercise editor from the logger.** It exists only in the admin
   panel, so noticing a mistagged exercise mid-workout means remembering to fix
   it later. `ExerciseEditForm` is standalone but the route is admin-only, so
   this needs either a non-admin `PATCH /exercises/:id` scoped to custom
   exercises or an admin-gated shortcut — decide which before building it.
10. **Store cardio as a property, not an inference** (#39) — read
   `Exercise.category === 'CARDIO'` (or add a flag) so the time/distance
   inputs appear without a reload.
11. **Kill the dark-mode FOUC** (#37) with a blocking inline script, and pick
   one source of truth for the preference (#38).
12. **Prune `exerciseOrder` in `deleteSet`** (#13) so the array stops drifting,
    and drop the frontend's defensive filter once it does.
    `deleteWorkoutExercise` already prunes; `deleteSet` does not.
13. **Cap Epley reps** (#16) and **make `volumeByMuscle` actual volume** (#17),
    or rename it `setsByMuscle` and stop calling the dashboard rings "volume".
14. **Delete the MacroTracker carryover** — `USDA_FDC_API_KEY` and its admin
    settings surface (#24), `exerciseApiKey` (#25), `CATEGORY_MAP` (#26),
    `JWT_REFRESH_SECRET` (#23), the stale `TUTORIAL_KEYS` (#47), the unused
    deps (#46). Cheap, and each is a future "why is this here?".
15. **Re-check admin from the DB** in the admin hook (#7) rather than trusting
    the token claim.
16. **Add an eslint config** so `next lint` stops being a no-op (#44), and
    **add `error.tsx`** so a render error doesn't blank the screen (#45).
17. **Split the two giant page files** — `profile/page.tsx` is past 2,100 lines
    holding ~14 components, `admin/page.tsx` ~1,270. `AwardsTab` and
    `ExerciseEditForm` were each put in their own file rather than added; do
    that for the rest.
18. **Remove `GET /health/slow`** once the proxy configuration is settled — it
    exists to measure the ceiling in front of the API (see Deployment) and is
    not meant to be permanent.
19. **An `@theme` token layer in `globals.css`** if the design system is ever
    formalized, which would also resolve the emerald/indigo accent split and
    the three-way theme-color disagreement (#48).
20. **Redis-backed rate limiting** (#10) — only matters if a second replica
    ever exists.
21. **Have the AI emit absolute per-week RPE** instead of a monotonic delta
    (#62), so programs ramp and deload rather than plateauing at the cap.
22. **Draw the splash wordmark as vector paths** (#59) if the Segoe-UI-vs-SF-Pro
    difference on iOS ever matters. Would also make the splash independent of
    whatever fonts the generating machine happens to have.
23. **More award families.** The medal machinery is generic — only the tier
    tables in `awards-rules.ts` decide what exists. Obvious additions: a
    bodyweight pull-up/dip family (reps rather than load), total-volume
    milestones, "logged N workouts". Each is one array entry plus a matcher
    test.
24. **Retire `emoji` from the award tiers.** It predates `Medal.tsx` and is now
    a fallback nothing renders — check nothing reads it off the API response
    first.

## Testing pattern used throughout

There is **no test framework and no working linter**. The API has a small
suite of plain node scripts; the frontend has nothing that runs in CI:

```bash
pnpm --filter @fittrackr/api test    # tsc, then each test/*.test.mjs
```

Four files, 196 assertions, plain node scripts with exit codes — no
framework, matching the project's zero-dependency habit:

- `test/program-expand.test.mjs` (48) — the AI program expander: rep-range
  shifting, RPE capping, deloads, malformed model output.
- `test/workout-summary.test.mjs` (55) — summary tallies: volume needing both
  weight and reps, cardio time/distance, bodyweight sets,
  best-set-by-volume, deltas, and `performedSets`' per-workout rule
  (#89/#90) including the "untouched exercise inside a ticked session" case
  that a per-exercise rule would get wrong.
- `test/awards-rules.test.mjs` (53) — benchmark matching (every variation that
  must NOT count), absolute vs relative tiers, the pounds comparison, and
  streak history.
- `test/plan-apply.test.mjs` (40) — turning an AI plan into dates and sets:
  day labels the model was not asked for ("Day 3", "Monday", "Session A"),
  rep ranges, and the out-of-range values that must fall back rather than
  land in the wrong week.

Note the frontend has no suite at all: `lib/streak.ts`, `lib/utils.ts`'s
duration helpers and the api-client refresh logic are all verified with
throwaway harnesses (below) rather than anything that runs in CI. Moving those
into a real runner is the single biggest testing gap.

Both were written after a bug shipped in the code they cover. If you add pure
logic worth protecting, extend these or add a sibling file rather than
reaching for a framework — and remember to add it to the `test` script, which
chains the files explicitly.

**Frontend logic is verified with throwaway harnesses**, since none of it is
in a test runner. The pattern that has worked repeatedly: copy the pure part
of the logic into a scratchpad `.mjs`, model the thing it talks to, and assert
against the reported failure *plus* the cases that must still work. Recent
examples worth imitating rather than re-deriving:

- the rotating-refresh-token server, to prove 4 concurrent 401s refresh once
  and don't log out — while a genuinely dead token still does;
- `inferExerciseDetails` (#42), where the rules are ordered substring tests:
  the harness strips the TypeScript annotations off the real source and eval's
  it rather than copying the rules, so it tests the actual order, and every
  trap ("hip abductor" must not be core, "trap bar" must not be traps,
  "lateral raise" must not be lats) is an explicit negative assertion;
- the optimistic set mutations (#36), run against a **real** `QueryClient`
  imported from `node_modules` with a fake API whose latency and failures are
  controlled. Worth imitating: the uncertainty being tested was query-core's
  own semantics (does `isMutating` count the mutation that is settling?), not
  arithmetic, so modelling the library would have proved nothing. 27
  assertions, including that a slow patch's optimistic value survives a fast
  patch settling underneath it;
- the superset round gating (1-of-2 and 2-of-3 must NOT fire, uneven groups
  must not stall);
- corrupt persisted timer states, including the exact `496627:55:15` payload;
- the add-exercise fallback chain.

A guard that rejects everything, or a timer that never fires, passes a
one-sided test — always assert the negative case too.

**For anything DRAWN, rasterise it and look at it.** SVG path data cannot be
reviewed by reading it, which is the lesson of #60 (a font that silently fell
back to monospace) and of the icon set added later. `sharp` is not a workspace
dependency — resolve it the way `generate-icons.mjs` does, from the global npm
directory — compose the shapes into one SVG, write a PNG, and open it. The
same trick shows a set of icons at their real 20px size next to the large
version, which is where legibility problems actually appear. Note the Browser
pane cannot screenshot a local `file://`, so a PNG is the route, not HTML.

Everything else is manual: build (`pnpm build` catches the TypeScript
strict-mode errors, which have broken CI more than once — see commits
`c387af7`, `31ec8d5`, `c64a332`, `dc6cbcf`, `273dfae`), then drive the real UI,
usually on a phone, against the deployed stack.

Practical consequences worth internalizing:

- **The API build is the only real gate.** TS strict mode is the safety net;
  do not `any`-cast past it, because nothing downstream will catch you.
- **Schema changes touch three packages**: `prisma/schema.prisma` (+ a
  migration), `packages/shared/src/types/*` and `validation/*.schema.ts`, and
  then the service's create/update payloads. Missing the service layer is the
  bug that shipped twice (#18).
- **Test against the real deployment for anything mobile-shaped.** Every
  workout-logging UX problem — off-screen delete modal, tap targets too small
  to hit, the timer resetting on navigation, the completion checkbox not
  checking — was found by the author using the app in a gym, not by
  inspection. The dev server on a desktop browser will not surface them.
- **The service worker is disabled in development**, so anything PWA-shaped
  (install, splash, offline, iOS status bar) can only be tested against a
  built/deployed instance.
- `generate-icons.mjs` is run by hand from the repo root after any icon or
  splash change; nothing runs it for you. **Look at the rendered PNG
  afterwards** — a font that fails to resolve (#60) or a sliver of bar showing
  between plates are both invisible in the source and obvious in the output.
- **When a fix "doesn't work", check what is actually deployed before
  changing more code.** Two long detours this session came from not doing
  that: an empty log grep that was really a wrong container name, and a
  splash "bug" that was iOS cache over a correct file. `curl` the asset,
  compare the byte count to the committed file, and check
  `gh run list -R stevegee006/FitTrackr` for the build.
- Beware the workspace tooling hazards in #63 — bare `git`, `gh`, and
  `preview_start` can all silently address the *MacroTracker* project instead.
