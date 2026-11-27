# 8085 ASSEMBLY ARENA — Phase 1

A no-account, browser-based Intel 8085 assembly training arena. Phase 1 includes the complete React/Vite frontend, Django REST API, seeded training content, local guest progression, and a small real 8085 simulator that powers the practice modes.

## What is included

- **Dashboard** with level, XP, progress, daily challenges, recent attempts, achievements, and quick access to every mode.
- **Mnemonic Training** — multiple-choice drills with immediate feedback.
- **Assembly Builder** — guided programming exercises with live execution and objective verification.
- **Challenge Arena** — timed tasks with instruction budgets, restrictions, hints, execution traces, and XP.
- **Execution Lab** — step/run debugger with registers, flags, memory inspector, and sample programs.
- **Boss Challenges** — harder problems with banned instructions and strict limits.
- **Instruction Library** — searchable reference for 59 instructions across 7 categories.
- **Progress** — profile stats, streak, achievements, and activity history.
- **No authentication** — the app opens directly at the dashboard. A random guest profile key is stored in `localStorage` and sent as `X-Profile-Key`.
- **Offline fallback** — if Django is unavailable, the frontend uses the same canonical JSON bundled through Vite and saves progress in the browser only.

## Project structure

```text
AssemblyGame/
├── backend/
│   ├── config/                 # Django settings, root URLs, WSGI/ASGI
│   ├── apps/
│   │   ├── content/            # Instruction, Exercise, Challenge, Achievement APIs
│   │   └── progress/           # Guest profiles, attempts, XP, streaks, achievements
│   ├── content_data/           # Canonical JSON content (single source of truth)
│   ├── manage.py
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api/                # REST client with offline fallback
    │   ├── components/         # Shared UI, layout, and game components
    │   ├── lib/                # 8085 simulator, progression, content helpers
    │   ├── pages/              # Route pages for all modes
    │   ├── state/              # App-wide profile/dashboard context
    │   └── styles/             # Design system and responsive CSS
    ├── index.html
    └── package.json
```

## Requirements

- Python 3.12+ (tested with Python 3.15)
- Node.js 20+ and npm

## Start the backend

From the project root:

```powershell
cd backend
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py seed_content
python manage.py runserver 127.0.0.1:8000
```

The API will be available at `http://127.0.0.1:8000`. Check it with:

```powershell
curl http://127.0.0.1:8000/api/health/
```

Optional environment variables are documented in `backend/.env.example`.

## Start the frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173`.

The dev server proxies `/api` to `http://127.0.0.1:8000` by default. Set `VITE_API_TARGET` if the API runs elsewhere, or set `VITE_API_BASE_URL` to target a deployed API directly.

Production build:

```powershell
npm run build
npm run preview
```

> Note: if your npm installation blocks `esbuild`'s install script, approve it with `npm install-scripts approve esbuild` and rerun `npm install`.

## API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health/` | Health check |
| GET | `/api/content/instructions/` | List instruction reference |
| GET | `/api/content/instructions/<code>/` | Instruction detail |
| GET | `/api/content/exercises/` | List exercises (`?mode=mnemonic\|builder\|execution`) |
| GET | `/api/content/exercises/<slug>/` | Exercise detail |
| GET | `/api/content/challenges/` | List challenges (`?mode=challenge\|boss`) |
| GET | `/api/content/challenges/<slug>/` | Challenge detail |
| GET | `/api/content/achievements/` | List achievements |
| GET | `/api/progress/profile/` | Guest profile |
| PATCH | `/api/progress/profile/` | Update display name |
| GET | `/api/progress/dashboard/` | Aggregated dashboard data |
| POST | `/api/progress/attempts/` | Record an attempt and award XP |

All progress endpoints require a valid `X-Profile-Key` header (or `?key=` query parameter). No account, password, or login is involved.

## Content model

Canonical content lives in `backend/content_data/*.json`:

- `instructions.json` — 59 instructions
- `exercises.json` — 18 mnemonic/builder/execution exercises
- `challenges.json` — 9 challenge/boss problems
- `achievements.json` — 7 achievements

Run `python manage.py seed_content` after editing these files to sync the Django database. The frontend imports the same JSON via the `@content-data` Vite alias for offline use.

## Simulator scope

`frontend/src/lib/simulator.js` implements a real, bounded 8085 subset rather than a fake completion button. Supported instructions include the mnemonics used by seeded content: data transfer (`MOV`, `MVI`, `LXI`, `LDA`, `STA`, `LDAX`, `STAX`, `LHLD`, `SHLD`, `XCHG`), arithmetic (`ADD`, `ADI`, `ADC`, `ACI`, `SUB`, `SBI`, `SBB`, `INR`, `DCR`, `INX`, `DCX`, `DAD`, `DAA`, `CMA`), logical/rotate (`ANA`, `ANI`, `ORA`, `ORI`, `XRA`, `XRI`, `CMP`, `CPI`, `RLC`, `RRC`, `RAL`, `RAR`, `STC`, `CMC`), branching (`JMP`, `JZ`, `JNZ`, `JC`, `JNC`, `CALL`, `RET`, `PCHL`), stack (`PUSH`, `POP`, `SPHL`, `XTHL`), I/O (`IN`, `OUT`), and control (`NOP`, `HLT`, `DI`, `EI`, `RIM`, `SIM`, `RST`). Labels, hex literals, flags, memory, and instruction budgets are handled. Unsupported mnemonics produce an explicit error.

## Phase 2 candidates

- Full 8085 instruction coverage, including all condition codes and interrupt behavior.
- User-authored exercises/challenges and an editor for content authors.
- Richer achievements, league tables, and long-term analytics.
- Guided lessons/story mode and difficulty-adaptive recommendations.
- Server-side profile export/import without accounts.
- Deployment configuration and production database.
