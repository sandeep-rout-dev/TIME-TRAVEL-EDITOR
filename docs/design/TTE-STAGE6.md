# TTE stage 6: the Studio

A full-screen place to explore a project's history, and three ways to see that history inside the code. Everything is worked out from the recorded steps. Nothing is guessed, and nothing leaves the browser.

## Where it is

`/app/:id/studio`, opened from the tools at the left, the menu or the command list. It is the same open project, not a second copy: the moment on screen, the tabs and the caret stay as they are on the way in and out. Escape goes back to the editor. The timeline stays at the bottom of every view and moves all of them.

## Layers over the code

In the editor and in the Studio. One at a time, off by default.

| Layer | Shows |
|---|---|
| **Word ages** | A tint for when each word was written, cyan for old and violet for new. The line of the caret says it in words, with a button to go to that moment |
| **Heatmap** | How often each line changed: a number beside it and a tint. Last hour, today, week, month, all time |
| **Deleted lines** | Lines that are gone and were not written again since, faint, where they used to be. "Bring back" puts them in again as a normal change that undo takes back |

## Views of the Studio

| View | Shows |
|---|---|
| **Replay** | The code over the whole screen while the history plays, a mark where each edit happened, and a list of the important moments to jump to |
| **Branches** | Every branch as a graph, newest first, with forks, merges and snapshots. A chosen moment can be looked at, compared or branched from |
| **Code DNA** | One file from its first line to now. Each column is a moment, each strip a line, coloured by when it was last written. Clicking goes to that moment |
| **Versions** | The last versions of one file next to each other, as many as fit |
| **Statistics** | Time spent, characters written per day, hours of the day, files that changed most, and how much of what was written is still there |

## How lines are followed

One pass over a file's points, oldest first. Between two points the line difference gives the places that changed. There, an old and a new line are the same line if they share at least half of their words, in order. What finds no partner was deleted, or is new. This gives the changes of every line, the deleted ones and Code DNA together. It runs in slices, so the page never stops.

Points and not single steps, because half-typed words would count as deleted lines.

## Honest limits

- Following a rewritten line is a rule of thumb. A line that changed completely counts as deleted and new.
- Time spent counts breaks of up to five minutes. The page says so.
- Code DNA shows a whole file, not a single function.
- A merge follows the branch it was made on. Lines from the other one count as new there.

## Tasks

- [x] 1. Engine: following lines, tests first
- [x] 2. Layers over the code
- [x] 3. The Studio: frame, replay, branches, Code DNA, versions, statistics
- [x] 4. Three browsers, phone, accessibility, speed (a drag step within one frame with 100 files and 15,000 steps)
- [x] 5. One independent review, pictures, and then the user decides

## Result

Pictures: [word ages](stage6/ages.png), [deleted lines](stage6/deleted.png), [Code DNA](stage6/dna.png), [branches](stage6/branches.png), [statistics](stage6/statistics.png), [phone](stage6/phone.png). To open it: `npm run dev`, then http://127.0.0.1:5173/app, a project, and Alt S.

Speed: [BENCHMARKS.md](../BENCHMARKS.md#tte-stage-6-the-studio). The review found ten faults, all fixed. The worst: "Bring back" could put lines in another place than they were shown.

Not tested: a real phone and real Safari.
