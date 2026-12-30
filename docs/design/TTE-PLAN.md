# TTE: from a writing editor to a code editor with a timeline

Status: approved 2026-12-30, with the suggestions in section 9. Stage 1: the look in [tte-look.html](tte-look.html) is approved with logo A, "Turning back". Stage 2: see [TTE-STAGE2.md](TTE-STAGE2.md).

**Goal:** drag one timeline backward and watch a whole project of code files return to an earlier state.
**Base:** the finished Rootline engine and site (`08c82e6`).

## 1. What exists, and what is missing

| Brief | Today | Work |
|---|---|---|
| Persistent rope, history graph, snapshots of nodes | Done, tested, measured | Keep |
| Branches, compare, merge with conflict preview, restore, bookmarks | Done, for one text | Extend to projects, new design |
| Search all versions, age of every word | Done | Extend to projects |
| Offline, autosave, crash recovery, export and import | Done | Extend to projects |
| Command palette, shortcuts, light and dark themes | Done | New design |
| Timeline | A line map: drag, zoom, branches | New design; add playback, filters, hover card |
| **Many files and folders, one timeline** | **Missing. One document is one text** | **New, and the hardest part** |
| Code editing: colours, folding, find, tabs, split, several cursors | Missing. The editor is for prose | New |
| Running code, output panel | Missing | New, JavaScript only (see 3) |
| Time Machine, replay, heatmap, ghost code, code DNA, analytics | Missing | New, all computed from the real history |
| Assistant | Missing | See 3 |
| Brand, logo, landing page | Rootline's | New |

## 2. The hard part: one history for a whole project

- Each file keeps its own `History`, unchanged. The engine and its measurements stay valid.
- A new **project history** sits above them. Each entry has a parent, a time, and what changed: a file's new version, or a file created, renamed, moved or deleted.
- The project's state at an entry is a persistent map from path to (file, version). Neighbouring entries share almost all of it, the same idea as the rope.
- Going back moves every file at once. Editing there starts a branch of the project. Nothing is overwritten.
- A save writes file versions and project entries in one transaction, so a crash can't separate them.
- **People's existing documents must survive.** The database gets a new version that only adds stores. An old document opens as a project with one file. Tests start from a database written by today's version, and cover an old tab that is still open.

This is built and tested before any screen that depends on it.

## 3. Where this plan differs from the brief, and why

| Brief | Plan | Reason |
|---|---|---|
| Next.js, Monaco, React Flow, D3, Zustand and others ("evaluate first") | Keep Vite, React, CodeMirror 6, Tailwind, Radix, Lucide and our own SVG | The app has no server, so Next.js adds little. CodeMirror is already tied to the engine and works on phones; Monaco does not support mobile browsers |
| Assistant with an AI provider | First a **History assistant** without AI: answers from recorded versions ("when did this line go?", summary of a session). A real AI provider is a separate decision | AI needs a key, costs money and sends code to another company. Today the site promises that nothing leaves the browser, and a policy enforces it |
| Run button | JavaScript, in an isolated worker with a time limit. Others get colours only, and say so | C, C++ and Java need a server. Python is possible later, but is a download of about 14 MB unpacked |
| Terminal | An output panel | A browser has no real terminal |
| Sign in, profile, community, theme marketplace, extensions, system status | Left out | Nothing would be behind them. The brief forbids empty buttons |
| Infinite branching | "Branch as often as you like", with the measured limits beside it | It must be true |
| Piece tables, delta compression | Explain the rope and shared nodes instead | We don't use the others |
| Error introduction markers | Only where a run was recorded: the first run that failed after one that passed | Anything else would be a guess |
| Violet `#8B5CF6` for buttons and small text | Buttons `#7C3AED` with white text (5.7:1). `#A78BFA` for violet text | White on `#8B5CF6` is 4.23:1, and violet text on raised surfaces is 3.85 to 4.19:1. WCAG AA asks for 4.5:1 |
| Border `#282D3A` | Kept for dividing lines. Fields and controls get a lighter one | It is 1.2 to 1.5:1, and controls need 3:1 |
| 20 pages | 5 pages, the rest are panels in the editor | Leaving the code to manage a snapshot breaks the flow |

## 4. Sitemap

```
/                 landing page with the live demo and playground
/docs             guide, shortcuts, how it works, limits, changelog
/app              projects: recent, new, import, backup
/app/:id          the editor
/app/:id/studio   Timeline Studio, full screen: replay, branches, heatmap, code DNA, analytics
/under-the-hood   the real data structures (kept)
```

## 5. Layout

Desktop follows the layout in the brief. Phones get their own:

```
┌───────────────────────┐   ┌───────────────────────┐
│ ◷ main.js ▾      ⋯    │   │ ◷ main.js ▾      ⋯    │
├───────────────────────┤   ├───────────────────────┤
│                       │   │ ⟲ Viewing 10:45       │
│  code                 │   │  code at that moment  │
│                       │   │  green / rose changes │
│                       │   ├───────────────────────┤
│                       │   │ Restore Compare Branch│
├───────────────────────┤   ├───────────────────────┤
│ ◀ ──●───◆───●──◉ LIVE │   │ ◀ ──●───◉───●──○ LIVE │
├───────────────────────┤   ├───────────────────────┤
│ Files Code Time Search│   │ Files Code Time Search│
└───────────────────────┘   └───────────────────────┘
```

Components: `Workbench` (TopBar, ActivityBar, SidePanel, EditorArea with Tabs and Panes, RightPanel, OutputPanel, Timeline, StatusBar). `Timeline` (Ruler, Tracks, Playhead, HoverCard, Transport, Filters) is drawn by the same code on the landing page, in the editor and in the Studio.

## 6. Stages

Each stage ends with tests, screenshots, an open list, and your look at it. Everything stays on `tte-redesign`. The live site does not change until you approve a release.

| Stage | Content | Brief's phases |
|---|---|---|
| **1. Look** | Study of the listed products' public pages. Three logo directions to choose from. Colours, type, spacing and motion as tokens, dark and light. One polished picture of the editor and of the landing page. **You approve the look before it is built** | 1 |
| **2. Project history** | Section 2, with property tests, migration of old documents, and measurements for projects with many files | – |
| **3. Editor** | Workbench, explorer, tabs, split, code languages, find, resizable panels, projects page | 3, 4 |
| **4. Timeline** | The signature: scrubbing the whole project, playback, snapshots, branches, hover card, restore, compare, branch from here | 5, 6, 7 |
| **5. Landing page** | Hero with the working demo, features shown with the real product, playground, how it works | 2 |
| **First release** | Full tests, speed and accessibility checks, one independent review, your approval | 10, 11, 12 |
| **6. Studio** | Replay, branch graph, heatmap, ghost code, code DNA, side-by-side versions, analytics | 6, 9 |
| **7. Run and assistant** | JavaScript runs, first failing run, History assistant, more themes | 7, 8 |
| **Second release** | As the first | 10, 11, 12 |

The editor comes before the landing page, because the page must show the real product.

## 7. Limits to hold

- Scrubbing a project of 100 files answers within one frame (16 ms) on this laptop.
- The landing page stays under 150 KB before the demo loads. Languages load when a file needs them.
- WCAG 2.2 AA, checked for every colour pair in both themes. Keyboard for everything. Reduced motion respected.
- Chrome, Firefox and WebKit, at desktop, tablet and phone sizes.
- No invented numbers, quotes, users or history.

## 8. Risks

- **Size.** This is larger than everything built so far. That is why there are two releases.
- **CV text.** Today's numbers describe the engine for one text and stay true. Claims about projects need their own measurements.
- **Losing Rootline.** The finished version is tagged `rootline-1.0` first, so it can always be brought back.

## 9. Decisions

| Question | Suggestion |
|---|---|
| Replace Rootline, or a second product? | **Replace**, same repository and address, after the first release is approved. Two half-kept products are worth less than one |
| Name | **TTE, Time-Travel Editor**, as in the brief |
| AI provider | **Not now.** Decide after the second release |
| Languages that run | **JavaScript first.** Python after the second release if wanted |
