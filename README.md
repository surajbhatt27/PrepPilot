# PrepPilot

PrepPilot builds a personal study plan for placement preparation. Tell it your goal, level, and free hours. It asks an AI model for a day-by-day roadmap and saves it to your account. When your goals change, regenerate the plan. Each new plan is saved as a new version.

**Live app:** `https://your-app.vercel.app` _(replace with your Vercel link)_
**API:** `https://your-api.onrender.com` _(replace with your Render link)_

## Screenshots

These screenshots use demo data.

| Landing page | Onboarding |
| --- | --- |
| ![Landing page](docs/screenshots/landing.png) | ![Onboarding questionnaire](docs/screenshots/onboarding.png) |

| Plan with progress | Plan history |
| --- | --- |
| ![Plan page with task progress](docs/screenshots/plan.png) | ![Plan history page](docs/screenshots/history.png) |

## Features

- **Sign up and sign in** with email or social login (Google, GitHub) through Neon Auth.
- **Onboarding questionnaire**: target role, coding level, study days, hours per day, focus area, weak topics, learning style.
- **Edit goals**: open **Edit goals** on your plan page to change your answers without doing onboarding again. The form opens with your saved answers. Your current plan stays the same until you regenerate it.
- **AI study plan**: a weekly schedule with tasks, duration, difficulty, and resources, plus overview and strategy.
- **Plan versions**: regenerate to get a new version. The latest version is shown first.
- **Task progress**: tick tasks as you finish them. Each day and the whole plan show a progress bar. Progress is saved for each plan version, so a regenerated plan starts with a fresh checklist.
- **Plan history**: open `/history` to see every saved plan version, newest first. The current version has a badge. Old versions open read-only, with the tasks you finished in that version, so you can compare two versions.
- **Safe sessions**: the API verifies every session token on the server and never trusts a user id from the browser. The client gets a new token when the old one expires, so users stay signed in.
- **Input checks**: profile fields are checked against allowed values and ranges before they are saved.
- **AI output checks**: a plan must have the right shape before it is saved. A bad answer is rejected and the next model is tried.
- **Model fallback and time limits**: if a free AI model fails, times out, or returns bad data, the next model is tried. A busy model (HTTP 429) gets one more try after a short wait. Per-model and overall limits stop the job from hanging.
- **Background generation**: regenerate starts the plan in the background. The page checks the status every 3 seconds and shows the current step, for example "Asking the AI model (option 1 of 4)". You can close the tab; the plan is saved when it is ready.
- **Rate limit**: each user can generate up to 20 plans per hour.
- **Safe versioning**: a database lock stops two parallel requests from saving the same plan version.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, Vite, TypeScript, Tailwind CSS 4, React Router |
| Auth | Neon Auth (`@neondatabase/neon-js`) |
| Backend | Node.js, Express 5, TypeScript |
| Database | PostgreSQL (Neon) with Prisma 7 |
| AI | OpenRouter chat completions API |

## How it works

```
Browser (React app on Vercel)
  ├─ Neon Auth  → sign in, session token
  └─ API (Express on Render)  → verifies the session token
        ├─ Neon Postgres  → user_profiles, prep_plans, task_progress
        └─ OpenRouter     → AI plan generation (background job with fallback models)
```

## Project structure

```
.
├─ src/                  Frontend (React)
│  ├─ pages/             Home, Auth, Onboarding, Profile, History, Account
│  ├─ components/        UI, layout, plan display, profile
│  ├─ context/           AuthContext (session, profile, plan)
│  ├─ lib/               API client, auth client, progress helpers
│  └─ types/             Shared frontend types
├─ server/               Backend (Express)
│  ├─ src/routes/        profile, roadmap
│  ├─ src/lib/           auth, ai, generation jobs, prisma, profile, rate limit
│  ├─ tests/             Vitest unit tests and API tests
│  ├─ prisma/            Schema and migrations
│  └─ types/             Backend types
├─ .github/workflows/    Checks that run on every push
└─ vercel.json           SPA rewrite for Vercel
```

## Run locally

### Requirements

- Node.js 20 or newer
- A PostgreSQL database (Neon)
- A Neon Auth project (same Neon project works)
- An OpenRouter API key

### 1. Install

```bash
git clone <your-repo-url>
cd PrepPilot
npm install
cd server
npm install
```

### 2. Create env files

Create `.env` in the project root (frontend):

```env
VITE_API_URL=http://localhost:3001
VITE_NEON_AUTH_URL=https://<your-neon-auth-host>/neondb/auth
```

Create `server/.env` (backend):

```env
PORT=3001
DATABASE_URL=postgresql://<user>:<password>@<host>/<db>?sslmode=require
OPEN_ROUTER_KEY=your_openrouter_key
NEON_AUTH_BASE_URL=https://<your-neon-auth-host>/neondb/auth
CORS_ORIGINS=http://localhost:5173
```

`NEON_AUTH_BASE_URL` and `VITE_NEON_AUTH_URL` must point to the same Neon Auth instance.

### 3. Create tables

```bash
cd server
npx prisma migrate deploy
```

### 4. Start both servers

Backend (port 3001):

```bash
cd server
npm run dev
```

Frontend (port 5173), in a second terminal:

```bash
npm run dev
```

Open `http://localhost:5173`, sign up, and complete onboarding.

### Useful checks

```bash
npm run lint                      # frontend lint
npm run build                     # frontend type check and build
cd server && npm run typecheck    # backend type check
cd server && npm run build        # generate Prisma client and compile backend
cd server && npm test             # backend unit tests, plus API tests when TEST_DATABASE_URL is set
```

### Tests

Server tests use Vitest. The unit tests (AI plan checks, session checks, rate limit) need no network and no database:

```bash
cd server
npm test
```

API tests save profiles and plans in a separate PostgreSQL database. They are skipped when `TEST_DATABASE_URL` is not set. To run them locally, create an empty test database and apply the migrations:

```bash
cd server
DATABASE_URL=postgresql://<user>:<password>@<host>/preppilot_test npx prisma migrate deploy
TEST_DATABASE_URL=postgresql://<user>:<password>@<host>/preppilot_test npm test
```

Never point `TEST_DATABASE_URL` at your real database. The API tests delete the rows they create, but a separate database keeps real data safe.

### Checks that run on every push

`.github/workflows/checks.yml` runs on every push:

- frontend lint and build
- backend type check
- backend tests against a temporary PostgreSQL service

If any step fails, the check on GitHub fails and blocks the pull request.

## Environment variables

### Backend host (Render)

| Name | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string |
| `OPEN_ROUTER_KEY` | Yes | OpenRouter API key |
| `NEON_AUTH_BASE_URL` | Yes | Neon Auth instance URL. The server stops at startup if this is missing |
| `CORS_ORIGINS` | Yes (in production) | Comma-separated list or JSON array of allowed browser origins. Set it to your Vercel URL. The name `CORS` also works |
| `BASE_URL` | No | Sent to OpenRouter as the referer. Defaults to `http://localhost:3001` |
| `OPEN_ROUTER_MODELS` | No | Comma-separated model list that replaces the default list |
| `OPEN_ROUTER_MODEL` | No | First model to try. The default models stay as fallback |
| `OPEN_ROUTER_TIMEOUT_MS` | No | Time limit per model in milliseconds. Default `360000` (6 minutes) |
| `OPEN_ROUTER_TOTAL_TIMEOUT_MS` | No | Time limit for all models together in milliseconds. Default `600000` (10 minutes) |
| `PORT` | Set by host | Port to listen on. Local default is `3001` |

Do not set `PORT` yourself on Render. Render sets it for you.

### Frontend host (Vercel)

| Name | Required | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Full URL of the backend, for example `https://your-api.onrender.com` |
| `VITE_NEON_AUTH_URL` | Yes | Neon Auth instance URL (same value as the backend's `NEON_AUTH_BASE_URL`) |

## API routes

Base URL in production: `https://your-api.onrender.com/api`

Most routes need a session token in the header:

```
Authorization: Bearer <session token>
```

The browser gets this token from Neon Auth after sign in. The server checks the token signature, issuer, audience, and expiry. The user id always comes from the token, never from the request body or query string.

| Method | Path | Auth | Body / query | Success | Notes |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/health` | No | None | `200 { "status": "ok" }` | For uptime checks and Render health checks |
| `GET` | `/api/profile` | Yes | None | `200` with `targetRole`, `codingLevel`, `studyDays`, `hoursPerDay`, `focusArea`, `weakTopics`, `learningStyle`, `updatedAt` | The signed-in user's saved onboarding answers, used to prefill the edit form. `404` if the user has no profile yet |
| `POST` | `/api/profile` | Yes | `targetRole`, `codingLevel`, `studyDays` (1–7), `hoursPerDay` (1–24), `focusArea`, `learningStyle`, `weakTopics` (optional) | `200 { "succeed": true }` | Saves or updates the signed-in user's onboarding answers. Bad values return `400` |
| `GET` | `/api/roadmap/current` | Yes | None | `200` with `id`, `userId`, `roadmapJson`, `roadmapText`, `version`, `createdAt`, `completedTasks` | Latest plan by version, plus finished tasks as `[{ dayIndex, taskIndex, completedAt }]`. `404` if the user has no plan |
| `GET` | `/api/roadmap/versions` | Yes | None | `200 { "versions": [{ "id", "version", "createdAt" }] }` | All saved plan versions of the signed-in user, newest first. The list is empty if the user has no plan |
| `GET` | `/api/roadmap/versions/:version` | Yes | None | `200` with the same shape as `/api/roadmap/current` | One saved plan version with the tasks finished in it. `400` if `version` is not a positive whole number. `404` if the version does not exist or belongs to another user |
| `POST` | `/api/roadmap/generate` | Yes | Empty body `{}` | `202 { "status": "pending", "step": "..." }` | Needs a saved profile (`400` if missing). Starts a new plan version in the background. If a generation for the user is already running, returns that job. Limited to 20 calls per user per hour (`429` with `Retry-After`) |
| `GET` | `/api/roadmap/generate/status` | Yes | None | `200 { "status": "pending", "step" }`, `{ "status": "done" }`, `{ "status": "failed", "error" }`, or `{ "status": "idle" }` | Step text and state of the background generation. The app polls this route every 3 seconds, then loads the current plan when the state is `done`. Finished jobs are kept for 15 minutes |
| `PUT` | `/api/roadmap/current/tasks/:dayIndex/:taskIndex` | Yes | None | `200 { "completed": true, "dayIndex", "taskIndex", "completedAt" }` | Marks a task in the latest plan as done. Indices start at 0. Safe to call twice. An index outside the plan returns `400` |
| `DELETE` | `/api/roadmap/current/tasks/:dayIndex/:taskIndex` | Yes | None | `200 { "completed": false, "dayIndex", "taskIndex" }` | Marks a task in the latest plan as not done. Safe to call twice |

Errors always return JSON in the form `{ "error": "message" }`. Unknown routes return `404` JSON.

Common status codes:

| Code | Meaning |
| --- | --- |
| `202` | Plan generation started in the background |
| `400` | Missing or invalid input, or no profile yet |
| `401` | No token, or the token is invalid or expired |
| `404` | Not found, or no plan yet |
| `429` | Generation rate limit reached |
| `500` | AI generation or save failed. Try again |
| `503` | Auth service could not be reached to verify the token |

## Deploy

### Backend on Render

Create a Web Service from the repo with these settings:

| Setting | Value |
| --- | --- |
| Root directory | `server` |
| Build command | `npm install && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Add the backend environment variables listed above. Set `CORS_ORIGINS` to your Vercel URL.

The `task_progress` table comes from migration `20261224070631_task_progress`. Run `npx prisma migrate deploy` against the production `DATABASE_URL` before deploying this version. Do the same after any later migration change. Plan history uses the existing `prep_plans` and `task_progress` tables, goal editing uses the existing `user_profiles` table, and background generation jobs live in server memory, so they need no new migration.

### Frontend on Vercel

| Setting | Value |
| --- | --- |
| Root directory | project root |
| Build command | `npm run build` |
| Output directory | `dist` |

Add `VITE_API_URL` and `VITE_NEON_AUTH_URL`. The included `vercel.json` rewrites all paths to `index.html`, so routes like `/profile`, `/history`, and `/onboarding` load directly.

## Notes and limits

- Free OpenRouter models are slow and often unavailable. A plan can take about 5 minutes on a free model, and the server tries fallback models up to the overall time limit (10 minutes by default).
- The generation rate limit and the background generation jobs are kept in memory per server process. A restart clears the rate limit and stops any pending job (no plan is saved for it). They do not apply across several server instances.
- Plan generation runs as a background job, so HTTP requests return at once and do not hit host request timeouts. If the host stops the server process while a job is pending, the job stops and the plan is not saved.
