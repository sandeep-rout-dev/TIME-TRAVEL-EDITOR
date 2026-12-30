# TTE stage 3: the code editor

Look: [tte-look.html](tte-look.html), with logo A. Tests before code, as in stage 2.

## Where it lives

TTE is built at `/next` and `/next/:id`, with its own page file, styles and fonts, in `apps/web/src/tte`. The finished Rootline app stays at `/app`, with all its tests, until stage 4 gives TTE compare, merge, search through time and the timeline. Then TTE takes over `/app`. Nothing is lost on the way, and the branch can be published at any moment.

## What it does

- **Projects page:** recent projects, new, import (a TTE or Rootline file, single files, a folder), rename, download, delete. Old documents are in the list.
- **Workbench:** top bar, activity bar, side panel, editor area, status bar. Panels can be resized and hidden, with the mouse or the keyboard.
- **Files:** a tree with folders. New, rename, move, delete.
- **Tabs and split view:** two panes side by side. The same file can be open in both and stays the same. Tabs are remembered for each project.
- **Code:** colours, folding, matching brackets, several cursors, find and replace, line and column. A language is loaded when a file needs it.
- **Search in all files** of the current state.
- **Commands and files** in one palette, Ctrl K.
- **Undo** goes through the project's history, so it can step into another file. The file that changed is then shown.
- **Settings:** theme (dark first), text size, line wrapping, pause.
- **Phone:** code first, with Files, Code and Search at the bottom.

## Rules

- A button is there only if it works. Run, the timeline, Compare and Studio come with their stages.
- An edit is recorded in the engine before it is drawn. The editor never holds the truth.
- Only one window writes to a project, across the old app and the new one.

## Tasks

- [x] 1. Engine to page: load in pieces, save batches, one writer
- [x] 2. Page file, colours, fonts, logo, projects page
- [x] 3. Workspace: tabs, panes, undo across files
- [x] 4. Workbench: files, tabs, split, palette, search, settings, phone
- [x] 5. Languages, find, import and download
- [x] 6. Tests in three browsers, accessibility, speed, pictures

## Result

Pictures: [editor](stage3/editor.png), [light theme](stage3/light.png), [phone](stage3/phone.png). To open it: `npm run dev`, then http://127.0.0.1:5173/next.

Measured in Chrome on the development laptop (headless, one run each unless noted), 100 files of 9 KB:

| | TTE | Rootline, measured the same way |
|---|---|---|
| Key to the next drawn frame, median | 17.5 to 18.6 ms (2 runs, small project); 18.4 ms with 100 files | 8.7 to 14.7 ms (2 runs) |
| The same, slowest 5% | 25 to 27 ms (2 runs); 53 ms with 100 files | 19 to 28 ms |
| Opening a file | 34 ms | – |
| Reload to code on screen, 100 files | about 1 s, slowest of 6: 2.6 s | – |
| First download with one language | 294 KB | – |

## Left for later stages

- Typing makes many small steps in the history (a bracket pair is one). The timeline has to group them: stage 4.
- Compare, merge, search through time and the ages of words are still only in the old app: stages 4 and 6.
- Not tested: a real phone and real Safari.
