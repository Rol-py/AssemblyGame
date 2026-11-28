# ASSEMBLY ARENA

A mobile-first Intel 8085 programming game. Write real assembly, execute it in a browser-based 8085 CPU, and beat five progressively unlocked modes. Everything runs locally in the browser — no account, no backend, and no network calls after the app is served.

## Quick start

Requirements: Node.js 20+ and npm.

```powershell
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

Open `http://localhost:5173` on this computer. To play on an Android phone over the same Wi-Fi, find the computer's LAN IPv4 address (for example with `ipconfig`) and open `http://<your-ip>:5173` on the phone. The layout targets a portrait phone viewport around 360–400 CSS px, while desktop is supported and centered.

Production build:

```powershell
npm run build
npm run preview -- --host 0.0.0.0
```

> If npm blocks `esbuild`'s install script, run `npm install-scripts approve esbuild` and rerun `npm install`.

## Game modes

Modes unlock as you clear missions:

| Mode | Unlock | Play loop |
| --- | --- | --- |
| Assembly Arena | Immediate | Core missions covering arithmetic, logic, loops, pairs, flags, and BCD. |
| Memory Heist | 2 clears | Direct/pointer memory reads and writes, pair loads, stack, and indirect access. |
| Instruction Rush | 4 clears | Ten timed trials; solve before the countdown reaches zero, then retry or move on. |
| Survival | 6 clears | Endless generated rounds with three lives; wrong submissions and timeouts cost a life. |
| Boss Battles | 8 clears | Multi-stage assaults with tighter restrictions; clear each stage in order to defeat the boss. |

Progress, best scores, unlocked modes, achievements, hints, and the active run are saved in `localStorage` under `assembly-arena.save.v2`. The lobby's **CONTINUE** button restores the saved mission and program after a reload.

Use the sun/moon control in the lobby, mode list, or mission toolbar to switch between the dark cockpit and a warm light theme. Your choice is remembered in `localStorage` under `assembly-arena.theme.v1`. The music control next to it turns the synthesized background score on or off; the speaker control in the lobby mutes all audio. Music preference is remembered, and playback resumes on your next interaction after a reload because browsers block autoplay until a gesture. All audio is generated in the browser — there are no audio assets or network requests.

## How missions are validated

There is no source-string answer matching. `src/engine/` contains a browser port of the project's validated Django 8085 emulator:

- `specs.js` — opcode variants, operand formats, and instruction metadata.
- `assembler.js` — labels, comments, hex/binary/decimal literals, and two-pass assembly.
- `machine.js` — registers, flags, memory, stack, program counter, I/O, and execution trace.
- `validation.js` — final-state comparison plus mission constraints such as instruction limits, banned instructions, and required memory effects.
- `index.js` — the single `evaluateSubmission()` path used by gameplay and tests.

Numeric values are hex-first: bare `35`, `35H`, and `0x35` all resolve to `35H`. Labels and conditional jumps work (`LOOP:`, `JNZ LOOP`). Supported mnemonics include data transfer (`MOV`, `MVI`, `LXI`, `LDA`, `STA`, `LDAX`, `STAX`, `LHLD`, `SHLD`, `XCHG`), arithmetic (`ADD`, `ADC`, `ADI`, `ACI`, `SUB`, `SBB`, `SUI`, `SBI`, `INR`, `DCR`, `INX`, `DCX`, `DAD`, `DAA`, `CMA`), logic/rotate (`ANA`, `ANI`, `ORA`, `ORI`, `XRA`, `XRI`, `CMP`, `CPI`, `RLC`, `RRC`, `RAL`, `RAR`, `STC`, `CMC`), branches (`JMP`, `JZ`, `JNZ`, `JC`, `JNC`, `CALL`, `RET`, `PCHL`), stack (`PUSH`, `POP`, `XTHL`, `SPHL`), I/O (`IN`, `OUT`), and control (`NOP`, `HLT`, `DI`, `EI`, `RIM`, `SIM`, `RST`).

Each mission in `src/game/missions.js` carries a hidden `solution` field used only by automated playability tests; it is never shown in the UI. Hints, briefings, restrictions, initial state, and expected state are the only mission data rendered for players.

## Project structure

```text
AssemblyGame/
├── backend/                 # Legacy Django source, kept only as a reference for the engine port
└── frontend/
    ├── src/
    │   ├── components/      # Lobby, mode select, mission runner, editor, results, reference sheet
    │   ├── data/            # Canonical instructional JSON content copied from the legacy project
    │   ├── engine/          # Browser 8085 assembler, CPU, validation, and engine tests
    │   ├── game/            # Missions, session routing, progression, and playability tests
    │   ├── state/           # Synthesized audio and theme providers
    │   ├── styles/          # Mobile-first visual system
    │   ├── App.jsx          # Screen flow and reward/persistence wiring
    │   └── main.jsx
    ├── index.html
    └── package.json
```

The Django project under `backend/` is **not used at runtime**. There is no API client, dev proxy, or required Python process. It remains in the repository as the authoritative source that the browser engine was ported from and as a reference for future instruction coverage.

## Tests

Run the engine tests and mission playability tests, then verify the production build:

```powershell
cd frontend
node --test src/engine/engine.test.mjs
node --test src/game/missions.test.mjs
npm run build
```

The engine suite checks assembly, flags, memory/stack behavior, and validation failures. The mission suite executes every reference solution, generated survival rounds, and every boss stage through the same `evaluateSubmission()` path used by gameplay, and verifies that advancing resets timers without losing run state.
