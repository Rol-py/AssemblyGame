# 8085 ASSEMBLY ARENA

A no-account, browser-based Intel 8085 training arena built around two primary games: **GameMode** for constructing real programs from mnemonic tiles, and **Instruction Detective** for investigating processor behaviour. React/Vite provides the interface; Django REST APIs, canonical JSON content, and the shared 8085 assembler/emulator remain the authoritative engine.

## What is included

- **Dashboard** with level, XP, progress, daily challenges, recent attempts, achievements, and prominent cards for both primary games.
- **GameMode** — construct programs by adding mnemonic tiles, configure operands in a modal (including free-form hex/decimal values), reorder/edit/remove tiles with undo/redo/reset, then assemble and verify with the Django emulator.
- **Instruction Detective** — five stages: Instruction Identification, Find the Culprit, Predict the Processor, Execution Detective, and Master Detective. Answers, traces, and explanations stay hidden until a submission is checked by the emulator.
- **Mnemonic Training** — multiple-choice drills with immediate feedback.
- **Challenge Arena** — timed tasks with instruction budgets, restrictions, hints, execution traces, and XP.
- **Execution Lab** — step/run debugger with registers, flags, memory inspector, and sample programs. It remains available as a support tool from the dashboard.
- **Boss Challenges** — harder problems with banned instructions and strict limits.
- **Instruction Library** — searchable reference for 59 instructions across 7 categories.
- **Progress & Practice Calendar** — profile stats, mode progress, streak, achievements, and activity history.
- **Audio** — synthesized background music and interactive sound effects with independent volume sliders, master mute, and gesture-gated playback for mobile browsers. No audio asset files are required.
- **No authentication** — the app opens directly at the dashboard. A random guest profile key is stored in `localStorage` and sent as `X-Profile-Key`.
- **Offline fallback** — if Django is unavailable, the frontend uses the same canonical JSON bundled through Vite and saves progress in the browser only. Success checks that need execution still require the Django API.

## Project structure

```text
AssemblyGame/
├── backend/
│   ├── config/                 # Django settings, root URLs, WSGI/ASGI
│   ├── apps/
│   │   ├── content/            # Instruction, Exercise, Question, Detective, Challenge APIs
│   │   ├── emulator/           # Canonical assembler, machine, specs, validation APIs
│   │   └── progress/           # Guest profiles, attempts, XP, streaks, achievements
│   ├── content_data/           # Canonical JSON content (single source of truth)
│   ├── manage.py
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── api/                # REST client with offline fallback
    │   ├── components/         # Shared UI, layout, and game components
    │   ├── config/             # Navigation and primary dashboard cards
    │   ├── lib/                # Content, progression, and local guest state helpers
    │   ├── pages/              # Route pages for all modes
    │   ├── state/              # App-wide profile and audio contexts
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

Use a different port when another service already occupies port 8000, for example `python manage.py runserver 127.0.0.1:8001`, and set `VITE_API_TARGET` for the frontend accordingly. Optional environment variables are documented in `backend/.env.example`.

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

## Primary games

### GameMode

- Mission instructions come from seeded exercises with `mode: "gamemode"`.
- The mnemonic toolbox is generated from the same instruction content that seeds Django, with backup operand metadata from `/api/emulator/instruction-schemas/`.
- Every tile is edited through an operand modal before it enters the program. Register and pair operands can be chosen from presets or typed as free-form values.
- Program lines are assembled and executed only by the Django emulator APIs. Register state, flags, memory, output, and traces all come from the emulator response.
- Instruction counts, hints, scoring, XP, achievement checks, and progression all use the existing progress services. Replaying a solved mission does not duplicate XP; an explicit score bonus is awarded only on a first completion.

### Instruction Detective

- Cases are seeded in `backend/content_data/detective_cases.json` with `stage` 1–5 and `check_type` values `options`, `culprit`, `prediction`, or `checkpoints`.
- Public case payloads expose only prompts, source, options, and checkpoint questions. `answer`, `correction`, `culprit_line`, `expected_state`, `explanation`, real traces, and processor state are revealed only after submission.
- `/api/content/detective/cases/<slug>/check/` calls the same emulator, assembler, state comparator, and constraint checker used by the rest of the arena.
- Progress is recorded with `content_type: "detective"` and `content_id` equal to the case ID. First completions award XP and optional `bonus_xp`; replays do not.

## API endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health/` | Health check |
| GET | `/api/content/instructions/` | List instruction reference |
| GET | `/api/content/instructions/<code>/` | Instruction detail |
| GET | `/api/content/exercises/?mode=gamemode` | List GameMode missions |
| GET | `/api/content/exercises/<slug>/` | Exercise detail |
| GET | `/api/content/questions/` | List mnemonic-training questions |
| POST | `/api/content/questions/<slug>/check/` | Check a question submission |
| GET | `/api/content/detective/cases/` | List public detective cases (`?stage=`, `?difficulty=`) |
| GET | `/api/content/detective/stages/` | List the five detective stages |
| POST | `/api/content/detective/cases/<slug>/check/` | Check detective findings through the emulator |
| GET | `/api/content/challenges/` | List challenges (`?mode=challenge\|boss`) |
| GET | `/api/content/challenges/<slug>/` | Challenge detail |
| GET | `/api/content/achievements/` | List achievements |
| POST | `/api/emulator/assemble/` | Assemble source into machine bytes |
| POST | `/api/emulator/instruction/` | Validate one instruction line |
| GET | `/api/emulator/instruction-schemas/` | Machine-derived operand metadata for UI tiles |
| POST | `/api/emulator/execute/` | Run a program and return final state, output, and trace |
| POST | `/api/emulator/step/` | Continue a serialized machine |
| POST | `/api/emulator/memory/` | Inspect machine memory |
| POST | `/api/emulator/validate/` | Verify a completed task against expected state and constraints |
| GET | `/api/progress/profile/` | Guest profile |
| PATCH | `/api/progress/profile/` | Update display name |
| GET | `/api/progress/dashboard/` | Aggregated dashboard data |
| POST | `/api/progress/attempts/` | Record an attempt and award XP |

All progress endpoints require a valid `X-Profile-Key` header (or `?key=` query parameter). No account, password, or login is involved.

## Content model

Canonical content lives in `backend/content_data/*.json`:

- `instructions.json` — 59 instructions
- `exercises.json` — 18 exercises using modes `mnemonic`, `gamemode`, and `execution`
- `questions.json` — 15 mnemonic-training questions
- `detective_cases.json` — 16 detective cases across five stages
- `challenges.json` — 18 challenge/boss problems
- `achievements.json` — 9 achievements

Run `python manage.py seed_content` after editing these files to sync the Django database. The frontend imports the same JSON via the `@content-data` Vite alias for offline use; detective secrets are stripped from the bundled fallback.

## Emulator scope

`backend/apps/emulator/` is the single authoritative 8085 engine. `specs.py` defines opcode variants and operand schemas, `assembler.py` assembles labels and literals, `machine.py` executes and serializes state, and `validation.py` compares predictions and validates task constraints. The frontend sends source and submissions to these APIs and never decides success locally.

Supported instructions include the mnemonics used by seeded content: data transfer (`MOV`, `MVI`, `LXI`, `LDA`, `STA`, `LDAX`, `STAX`, `LHLD`, `SHLD`, `XCHG`), arithmetic (`ADD`, `ADI`, `ADC`, `ACI`, `SUB`, `SBI`, `SBB`, `INR`, `DCR`, `INX`, `DCX`, `DAD`, `DAA`, `CMA`), logical/rotate (`ANA`, `ANI`, `ORA`, `ORI`, `XRA`, `XRI`, `CMP`, `CPI`, `RLC`, `RRC`, `RAL`, `RAR`, `STC`, `CMC`), branching (`JMP`, `JZ`, `JNZ`, `JC`, `JNC`, `CALL`, `RET`, `PCHL`), stack (`PUSH`, `POP`, `SPHL`, `XTHL`), I/O (`IN`, `OUT`), and control (`NOP`, `HLT`, `DI`, `EI`, `RIM`, `SIM`, `RST`). Labels, hex literals, flags, memory, and instruction budgets are handled. Unsupported mnemonics produce an explicit error.

## Future candidates

- Full 8085 interrupt timing and cycle-accurate peripheral behaviour.
- User-authored missions and detective cases with an authoring editor.
- Richer achievements, league tables, and long-term analytics.
- Guided lessons/story mode and difficulty-adaptive recommendations.
- Server-side profile export/import without accounts.
- Deployment configuration and production database.
