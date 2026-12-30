# TTE stage 2: one history for a whole project

Engine and storage only. No screen changes. Tests are written before the code.

## The model

- A **file** has a number that never changes and its own `History`. Renaming or moving it keeps its history.
- An **entry** is one moment of the project: parents, times, a kind, what changed, and the state of every file.
- The **state** is a persistent tree from file number to (path, version). It is keyed by number and not by path, as the plan first said, so a rename is one small change and the file stays the same file.
- Typing joins an entry as long as it joins the file's version. Touching another file, or creating, renaming, deleting, restoring or going back, closes it. A closed entry never changes.
- **Restoring** adds an entry that points at the old versions. No text is copied and nothing is lost.
- `History` and `Project` share one version graph: branches, undo and redo, names, bookmarks, common ancestors.

## Storage

- Database version 2 only adds stores: `projects`, `files`, `entries`. Text stays in `nodes` and `versions`.
- One save is one transaction: text, versions, entries and the summary together.
- An entry stores what changed. The states are rebuilt when loading.
- **Old documents** open as a project with one file, one entry per version, with the same branches, names and bookmarks. Opening changes nothing on disk. The first save adds the project's records and removes the old summary. Text records are not touched.
- **Damage:** a bad entry ends the history before it, as today. A damaged file loses only its own later versions; the other files keep everything. Whatever is dropped is set aside first.
- **An old tab still open** blocks the upgrade. The app then says so, instead of waiting without an end.

## Not in this stage

- Merging project branches, with the branch screens in stage 4. The saved format already allows two parents.
- Connecting it to the screens (stage 3).

## Tasks

- [x] 1. Shared version graph, with today's tests unchanged
- [x] 2. File tree and `Project`, checked against a simple model with random actions
- [x] 3. Saved format: round trip, small saves, damage
- [x] 4. Store: transactions, old documents, blocked upgrade, export and import
- [x] 5. Measurements with 100 files
- [x] 6. All tests
