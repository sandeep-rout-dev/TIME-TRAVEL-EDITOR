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

- [ ] 1. Engine: line differences, grouping, project merge
- [ ] 2. The view of a moment in the workspace, with marks
- [ ] 3. Timeline and playback
- [ ] 4. History panel, snapshots, branches
- [ ] 5. Compare, merge, search through time
- [ ] 6. Tests in three browsers, accessibility, speed (a step of a drag within 16 ms with 100 files), pictures

TTE takes over `/app` together with the new start page in stage 5, so that the name changes everywhere at once.
