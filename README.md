# Contributing to CyberOchmistrz

## Prerequisites

Local machine needs:

- **Node.js** (v20+ recommended, matches CI `actions/setup-node@v4` default)
- **npm** (ships with Node)

Model fuzzing and mutation campaigns require **Node.js 22 or newer**. Their
dependencies are development-only; the exported application still needs no server.

No global TypeScript install needed — `tsc` runs via `ts-jest` and `next` from `node_modules`.

## Quick Start

```bash
npm install          # Install dependencies
npm run dev          # Dev server with Turbopack hot reload (localhost:3000)
npm run build        # Production build (static export to out/)
npm start            # Serve production build
npm run lint         # ESLint
npm test             # Jest test suite
```

---

## What the Code Does

**CyberOchmistrz** ("Cyber Steward") is a tool for a ship's second officer (ochmistrz) to prepare provisions for sailing cruises. Core features:

1. **Cookbook** (`/cookbook`) — Import, merge or download XLSX, restore the sample and browse recipes at `/recipes` with ingredients, difficulty ratings, meal types
2. **Cruises** (`/cruises`) — Create cruises (name, days, crew as tagged member list), assign recipes to each day via drag-and-drop with per-recipe portion count and meal slot, add extra supplies
3. **Shopping list generation** — Aggregate all ingredients from assigned recipes (scaled by each recipe's `crewCount`) + additional supplies into a categorized shopping list with CSV export
4. **Diet coverage check** — Per (day, mealSlot) max-flow analysis reports whether each meal feeds every crew member given their diet (omnivore / vegetarian / vegan) and per-member ingredient exclusions
5. **Supplies catalog** (`/supplies`) — Browse ingredients/supplies used in recipes

Edit products and recipes in Excel. Copy the recipe template for new recipes and reimport the file. Cruises persisted in `localStorage`. Deployed as static site to GitHub Pages with PWA support.

## Intended Usage and Platform Requirements

- The application is distributed as a static site. Users must be able to use it without running an application server or backend.
- Supported platforms are PC, iOS, and Android.
- Phones are the primary devices. Design everyday workflows for small screens and touch interaction first.
- Cruise planning is often done on a computer, so its layout and interactions must also work well on desktop. It must remain usable on phones.
- Preserve static-export compatibility when adding functionality. UI changes should be checked on phone layouts; cruise-planning changes should also be checked on desktop.

---

## Directory Structure

```
CyberOchmistrz/
├── .agents/skills/domain-glossary/
│   └── SKILL.md               # Clarify domain terminology and maintain the glossary
├── .cursorignore              # Excludes build artifacts from Cursor indexing
├── .github/workflows/         # PR checks and gh-pages deployment
├── .vscode/                   # Debug launch configs for Next.js
├── docs/                      # Domain documentation and Mermaid entity diagrams
├── public/                    # PWA manifest, static SVGs, sample cookbook.xlsx
├── scripts/
│   ├── model-testing.mjs      # Standalone campaign CLI, supervision, reports and replay
│   └── model-testing.test.mjs # CLI lifecycle and reproducer integration tests
├── src/
│   ├── app/                   # Next.js App Router (routes, layouts, pages)
│   │   ├── layout.tsx         # Root layout: responsive navigation
│   │   ├── page.tsx           # Landing page with hero + links
│   │   ├── [...legacyPath]/  # Static redirects for bookmarks using the original Polish URLs
│   │   ├── cruises/           # Cruise list, detail, provider, and layout
│   │   │   ├── add/, edit/    # Cruise creation and editing pages and forms
│   │   │   ├── forms/         # Crew editor shared by the cruise forms
│   │   │   ├── details/       # Cruise information tab
│   │   │   ├── mealPlan/      # Meal planning and assigned recipe editing
│   │   │   └── supplies/      # Additional supplies and shopping list
│   │   ├── recipes/           # Recipe list and details
│   │   ├── cookbook/          # CookbookProvider, MergePanel and XLSX management page
│   │   └── supplies/          # Supply catalog page and view
│   ├── components/            # Shared UI controls
│   │   ├── AGENTS.md          # Component conventions for AI agents
│   │   ├── IngredientAmountEditor.tsx
│   │   ├── IngredientListEditor.tsx
│   │   └── StarRating.tsx
│   ├── data/                  # Browser persistence and workbook exchange
│   │   ├── cookbookExcel.ts  # On-demand XLSX import, validation and export
│   │   ├── cookbookRepository.ts # Versioned local cookbook storage
│   │   └── cruiseRepository.ts # Cruise storage, JSON validation and file import/export
│   ├── model/                 # Domain logic (no UI)
│   │   ├── AGENTS.md          # Model layer rules for AI agents
│   │   ├── cruise/            # Immutable cruise aggregate and domain operations
│   │   │   ├── index.ts       # Cruise details, child installation, and JSON export
│   │   │   ├── crew.ts            # Immutable crew, member operations by ID, and diet registry
│   │   │   ├── mealPlan/
│   │   │   │   ├── cruiseDietCoverage.ts # Meal and day diet coverage
│   │   │   │   ├── maxFlow.ts # Crew allocation for diet coverage
│   │   │   │   └── index.ts  # Cruise days, recipe assignment snapshots and handles
│   │   │   ├── supplies.ts    # Additional supply amounts, scaling, and grouping
│   │   │   ├── shoppingList.ts # Derived shopping list and CSV generation
│   │   │   └── internals.ts   # Shared immutable copying and ID generation
│   │   ├── cookbook/index.ts        # Immutable cookbook and reference validation
│   │   ├── cookbookMerge.ts   # Conflict decisions and ingredient remapping
│   │   ├── cookbook/productMatching.ts # Optional suggestions with Polish spelling and token comparison
│   │   ├── cookbook/recipe.ts          # Immutable recipe, quantity scaling, and diet checks
│   │   └── cookbook/supply.ts          # Immutable Supply and catalog queries
│   ├── types/                 # TypeScript interfaces and enums
│   │   └── index.ts           # Shared UI types
│   └── utils/
│       ├── markdownExport.ts    # Markdown export for cruise menu (days, slots, recipes)
│       └── polishDeclension.ts  # Polish grammatical number for units
├── test/                      # Jest test suite
│   ├── AGENTS.md              # Test conventions for AI agents
│   ├── fixtures/              # Original migration baseline, test use only
│   │   ├── supplies.json, recipies.json
│   │   └── supplyRepository.ts, recipieRepository.ts
│   ├── modelCampaign/
│   │   ├── properties.ts      # Generators, invariants, command sequences and allocation oracle
│   │   ├── worker.ts          # Isolated fast-check batch and seed/path replay
│   │   ├── fuzz.ts            # Jazzer.js restoration and allocation targets
│   │   └── tsconfig.json      # Compile standalone targets without Next.js
│   ├── modelProperties.test.ts # Deterministic properties shared with mutation testing
│   ├── cookbookExcel.test.ts # Excel workbook tests
│   ├── cookbookUi.test.tsx   # Initialization and replacement safety
│   ├── cookbook.test.ts      # Cookbook edits and persistence
│   ├── cookbookMerge.test.ts # Merge choices and referential integrity
│   ├── cruiseIntentions.test.ts  # Immutable cruise operations
│   ├── cruiseRestoration.test.ts # Serialized cruise restoration
│   ├── legacyRedirect.test.tsx # Bookmark query and fragment preservation
│   └── cruiseUi.test.tsx      # Cruise UI interactions
├── GLOSSARY.md                # Canonical domain definitions and Polish equivalents
├── package.json
├── next.config.ts             # Static export + PWA config
├── jest.config.js
├── jest.model.config.js       # Model test profile excluding cruise UI tests
├── stryker.config.mjs         # Automated model mutations and checkpoint events
└── tsconfig.json
```

---

## Libraries

### Runtime dependencies

- **Zod** — Cookbook data validation
- **ExcelJS** — Loaded on demand for XLSX files

- **Next.js 15.3** — React framework, App Router, static export (`output: 'export'`)
- **React 19** — UI rendering
- **@dnd-kit/core + @dnd-kit/sortable** — Drag-and-drop for assigning/reordering recipes on cruise days
- **next-pwa** — Service worker generation for offline PWA support

### Dev dependencies

- **TypeScript 5** — Type safety
- **Tailwind CSS 4** (via `@tailwindcss/postcss`) — Utility-first styling
- **Jest 30 + ts-jest** — Unit testing
- **jest-theories** — Parameterized test cases
- **Testing Library + jest-environment-jsdom** — DOM interaction tests
- **ESLint 9 + eslint-config-next** — Linting
- **fast-check** — Property tests, generated operation sequences, and counterexample shrinking
- **Jazzer.js** — Coverage-guided fuzzing with persistent input corpora
- **StrykerJS + Jest runner** — Automated mutation testing of the model

---

## Standalone Model Testing

All campaigns run through the CLI without an agent, application server, browser,
or external reporting service. Use Node.js 22+ and install with `npm ci`.
The supervisor caps each Node process heap at 1 GiB. Stryker runs two workers;
allow several GiB of available RAM. Linux is the CI platform; other operating
systems have not been verified for the native Jazzer.js dependency.

```bash
npm run test:model:quick                          # Existing non-UI tests plus bounded properties
npm run test:model -- --engine properties --seconds 60
npm run test:model -- --engine fuzz --seconds 60
npm run test:model -- --engine mutation --seconds 120
npm run test:model -- --seconds 3600               # All three engines, up to one hour EACH
npm run test:model -- --engine mutation --seconds 120 --mutate src/model/cruise/mealPlan/index.ts
npm run test:model -- --replay reports/model-testing/<run>/<finding>.json
npm run test:model:cli                            # Lifecycle, timeout, finding and replay checks
npm run test:model -- --help
```

`--seconds` accepts 1–86400 seconds **per engine**, including engine startup.
Compilation has a separate two-minute limit. Engines run sequentially in the
order properties, fuzz, mutation. Stryker finishes early when all mutants have
been processed. Campaigns and the new property tests are opt-in: `npm test`
excludes them, while `test:model:quick` includes the bounded property tests.
CI runs only the existing test suite and build.

Property campaigns rotate restoration, invalid-input validation, shopping-list
aggregation, allocation, diet coverage, and cruise operation sequences. Each
batch uses a new seed and up to 100 examples. The allocation oracle exhaustively
searches small assignments independently of Dinic's algorithm. Shopping-list
checks use exact bounded integers, so rounding does not create false positives.
Expected validation rejections are caught only at the restoration boundary.

Jazzer.js instruments compiled model code and alternates restoration and
allocation targets in batches of at most 30 seconds. Restoration starts with
valid generated exports and malformed JSON. Its corpus persists under
`.model-testing/corpus/` between campaigns. Findings trigger a new process;
the campaign continues and groups repeated signatures. Fast-check shrinks
failures before reporting. Jazzer crash minimization is attempted for new
findings when the remaining budget permits; otherwise the original input is
retained and `minimized` is false. A saved input is a reproducer, not proof that
it is globally minimal or that every distinct defect has been found.

The CLI prints the report directory. Each run creates:

- `README.md` and `summary.json`: commit, dirty-worktree flag, tool versions,
  parameters, execution counts, statuses, and an index of findings.
- `property-*.json`: seed, shrink path, counterexample, assertion stack, and replay command.
- `fuzz-*.json`, input artifacts, and logs: target, original or minimized input,
  failure signature, and replay command.
- `mutation/mutation.html` and `mutation/mutation.json` after a completed Stryker
  run. `mutation/events/` contains results written during the run, including
  individual mutant locations and statuses, even if the budget expires early.

Replay uses the current checkout and installed dependency versions. Keep the
reported revision and lockfile for reproducibility; a dirty worktree is recorded
but is not archived. Property and fuzz finding JSON files support `--replay`.
To investigate a mutation survivor, use its location from the Stryker report and
rerun mutation testing with `--mutate` set to that source file. Survivors and
uncovered mutants indicate test gaps or equivalent mutations, not confirmed
product defects. Runtime errors and timeouts have separate mutant statuses.

Exit codes: **0** means no findings within the observed budget, **1** means
findings (or a reproduced failure), **2** means infrastructure failure or
interruption. A failed reproduction exits 0 with `not-reproduced`. The report
distinguishes engine completion, budget exhaustion, infrastructure failure,
and interruption. Budget exhaustion does not claim full exploration. Reports
are checkpointed after batches; a supervisor deadline terminates the entire
child process group, including synchronous loops. SIGINT/SIGTERM preserve the
summary; SIGKILL or machine failure can leave only the previous checkpoint.

`--self-test` injects a deliberately false property and a controlled fuzz
exception. Use it with `--engine properties` or `--engine fuzz` to verify finding
capture without changing production code. These synthetic findings exit 1 and
are identified in their reports.

Model campaigns have no GitHub Actions workflow or scheduled CI runs. Run them
locally through the CLI. Generated reports, corpus, compiled targets, and
mutation sandboxes are ignored by Git.

---

## Excel workflow

Open `/cookbook` to download a backup, import a file, restore the sample, append a second book or combine two files for download. Edit the yellow cells in Excel. The product sheet reserves 100 additional validated rows. Copy the template for new recipes, fill in all four meal flags and keep the hidden technical cells intact. Renaming a product may require selecting a replacement for its old name during import. Each selection applies to every occurrence of that name. Import reports the first invalid field. Follow the sheet and cell reference, correct the workbook and try again.

The merge compares products before recipes. Equal identifiers or normalized names trigger a comparison. Identical entries share a key. Other matches require a decision. Similar names with different keys are optional suggestions based on spelling, word order, single edits, a small Polish dictionary and extra words. Skipping suggestions preserves both products. Review units before selecting one definition because quantities are never converted. Keeping both versions requires distinct names. Combining two external files leaves local storage unchanged.

```mermaid
flowchart LR
    Sample[Sample XLSX] --> Import[Validate workbook]
    Excel[User XLSX] --> Import
    Import --> Preview[Preview or merge]
    Preview -->|Confirm| Cookbook
    Cookbook <--> Storage[Browser storage]
    Cookbook --> Export[XLSX download]
    Preview -->|Two files| Export
    Cookbook -->|Copy on use| Cruise[Recipe and product snapshots]
    Cruise --> Shopping[Shopping and diet checks]
    Sample -->|Legacy migration| Cruise
```

For manual acceptance on PC, iOS and Android, download a backup, import it, cancel once and then confirm. Reopen offline and check an existing cruise. In Microsoft Excel, follow the contents links, copy the template and check ingredient choices and unit formulas before reimporting. Custom formatting is discarded on export.

## State Management

No state library (Redux, Zustand, etc.). Pattern:

- **Cookbook:** `CookbookProvider` restores versioned JSON from localStorage. Only a missing book triggers installation of the sample XLSX. Existing cruises lacking products use the sample for migration before the provider exposes the book. ExcelJS loads on demand. A confirmed replacement publishes the validated book after storage succeeds. Export recreates standard formatting.
- **Persistent data:** `cruiseRepository` exposes asynchronous queries and writes. It uses `localStorage` in the browser and restores immutable `Cruise` instances before returning them.
- **Restoration:** file imports and stored data are parsed as `unknown` and validated by `restoreCruise` in the cruise repository before use or persistence. Existing cruise IDs and recipe snapshots are preserved; new cruise IDs are UUIDs.
- **Cruise state:** `Cruise` owns details and installs edits to `MealPlan`, `CruiseSupplies`, and `Crew`. Child operations return their own immutable values. Effective edits share untouched branches, and no-op edits return the original cruise. Forms apply drafts on save. Assignments expose immutable recipe snapshots and use identity handles for edits, moves, and removal. Cruise JSON can include a local products array. Migration resolves missing IDs before writing the entire cruise list in one operation. `shoppingList.aggregate(cruise.catalog)` uses local products, as do dietary checks and Markdown exports. Grouped variants use instructions from the largest assignment. The cruise provider applies changes in order and publishes each changed instance after a successful save.
- **Component state:** React `useState` + `useEffect` handles local state and hydration.

---

## Known Issues and Tech Debt

1. **localStorage only** — No sync between devices, no backend
2. **No individual day add/remove** — Cruise duration can be changed; shortening warns when it removes recipes
3. **Typo in codebase** — "recipie" used consistently instead of "recipe" (in filenames, types, variables) — intentional per `.DotSettings` dictionary

---

## Domain Glossary

Read [GLOSSARY.md](GLOSSARY.md) for domain definitions and Polish equivalents. The repository-local [domain-glossary skill](.agents/skills/domain-glossary/SKILL.md) helps resolve ambiguous terminology and maintain agreed definitions without changing application code or creating ADRs.

See [domain entity diagrams](docs/domain-model.md) for relationships and mappings to code.

---

Live at: https://shadowdancer.github.io/CyberOchmistrz/

Static export means no server-side features — everything runs client-side.
