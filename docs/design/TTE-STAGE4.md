# TTE stage 4: the timeline

Look: [tte-look.html](tte-look.html). Violet is now, cyan is the past. Tests before code.

## Looking at the past

- The timeline moves a **view**. The project itself does not move, so nothing can be lost by dragging. The code is read-only then, and a cyan bar says which moment is shown.
- From there: **Restore** (the project becomes as it was, as a new step), **Branch from here** (work goes on from that moment), **Compare**, **Back to live**.
- The editor follows the file that changed and marks added and removed lines. Clicking a file or a tab stays with that file. Tabs that were open come back unchanged.
- **Live** is where work goes on. After undo, or on a branch, that is not the newest step.

## The timeline

- Typing makes a step for every word or two. Steps in one file with short pauses are drawn as **one point**. Dragging still goes through every step.
- One row for each branch. Long breaks are shortened. Ticks show how much was added and removed.
- Drag, wheel and zoom; arrow keys (Shift for single steps), Home, End, up and down for branches; a card on hover.
- Play in both directions, at four speeds. A long history is played in about a minute at normal speed.
- Can be limited to the open file.

## History panel

Changes, snapshots and branches. The pictures had snapshots and bookmarks. Both would be a name on a moment, so there is only one: **snapshot**. Bookmarks from Rootline are shown as snapshots.

## Compare

Two moments, one list of files, lines side by side or in one column, unchanged parts folded. The timeline moves the chosen end. A single file can be brought back from there.

## Merge

Each file is compared with the newest moment both branches include. Changed on one side: that side. Changed on both: the text is merged, and conflicts are shown to choose. Deleted on one side and changed on the other, or renamed differently: a choice. Two new files with one name: both are kept, theirs with the branch's name added.

## Search through time

The search panel gets "Now" and "All of time": when a text came and went, in every file.

## Tasks

- [x] 1. Engine: line differences, grouping, project merge
- [x] 2. The view of a moment in the workspace, with marks
- [x] 3. Timeline and playback
- [x] 4. History panel, snapshots, branches
- [x] 5. Compare, merge, search through time
- [x] 6. Tests in three browsers, accessibility, speed (a step of a drag within 16 ms with 100 files), pictures

TTE takes over `/app` together with the new start page in stage 5, so that the name changes everywhere at once.

## Result

Pictures: [the past](stage4/past.png), [compare](stage4/compare.png), [phone](stage4/phone.png). To open it: `npm run dev`, then http://127.0.0.1:5173/next.

Measured in Chrome (headless, development laptop) with 100 files and 15,317 steps, a simulated project:

| | Result | Limit |
|---|---|---|
| One moment of a drag, drawn. Median of 3 runs | 17.3 to 21.2 ms | 16 ms: **missed by a little** |
| The same, slowest 5% | 28 to 48 ms | – |
| Key to the next frame, timeline open, median of 3 runs | 18.9 to 22.6 ms | – |
| Opening the project | 5.7 to 5.9 s (2 runs) | – |

## Before the first release

- **Opening large projects.** Reading 112,000 small records takes the browser about 3.5 s. Storing pieces in packs would need a change of the saved format, so it has to happen before the release.
- **A drag step under 16 ms** with a history this long.
- The ages of words are still only in the old app (stage 6). Decide whether they are needed before the old app goes.
- Not tested: a real phone and real Safari.
