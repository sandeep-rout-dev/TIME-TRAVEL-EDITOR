# TTE, the Time-Travel Editor

**Your code. Every moment. Reversible.** A code editor where a whole project can go back to any moment. Try another idea from there without losing the first, and find code you deleted long ago.

**[Try it: time-travel-editor.vercel.app](https://time-travel-editor.vercel.app)** No account needed.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/editor-light.png">
  <img src="docs/images/editor-dark.png" alt="The editor looking at an earlier moment: removed lines in red, the list of changes on the right, and the timeline with a branch below.">
</picture>

## What it does

- **Travel through time.** Drag the timeline, and every file goes back together. Or play it like a film.
- **Branch.** Go on from an earlier moment. What came after stays.
- **Compare and merge.** Any two moments, file by file and line by line. If both sides changed the same lines, you decide.
- **Search all of time,** and see when a piece of code came and when it went.
- **See the history in the code:** how old each word is, which lines change most, and deleted lines where they used to be, ready to bring back.
- **Run JavaScript** of any moment, in a locked frame without a network. After an error, TTE finds the step that broke it.
- **Ask the history** in your own words: “What did I delete yesterday evening?” The answers are recorded steps, looked up in the browser.
- **Explore it in the Studio:** replay, a graph of all branches, the life of every line of a file, versions side by side, and statistics.
- **Edit in comfort.** Tabs, split view, find and replace, several cursors, colours for ten languages, and eight themes.
- **Private and offline.** Your code stays in your browser. There is no account and no server, and it works without a connection.

Only JavaScript can be run, and it is made for one person on one device.

## How it works

1. Each file is kept in a balanced tree of small pieces, a *persistent rope*. A node never changes once it is made.
2. An edit makes only the few nodes on the way to the change. Everything else is shared with the version before.
3. The project's history sits above the files. Each step knows the path and the version of every file, in a tree that neighbouring steps share as well.
4. Every node knows which version made it, so comparing and searching can skip whatever two versions share.
5. Saving writes only what is new, in one transaction. Each piece has a checksum, so damage is noticed when a project is opened.

The rope, the history, the comparison, the merge, the search and the storage are written from scratch in TypeScript, without libraries: [packages/core](packages/core). The website uses React, and CodeMirror for typing.

## Is it better than simpler methods?

Sometimes. Measured on a 1 MB text with 10,000 versions, on one laptop:

| | TTE | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|
| Memory | 27.5 MB | **3.3 MB** | 106 MB |
| Open a random version | 0.39 ms | 1.2 ms | **0.33 ms** |
| Compare two random versions | **12.1 ms** | 17.4 ms | 14.9 ms |
| Search every version | 42.5 ms | **13.1 ms** | 13.4 ms |

Full copies would take 10 GB (calculated). TTE opens old versions about as fast as a list with regular copies, in a quarter of the memory. A plain list of changes is far smaller still, and for many editors it is the better choice: [all results, and when](docs/BENCHMARKS.md#phase-6-beside-simpler-methods).

## Run it

Needs Node 26.

```
npm install
npm run dev          # the editor, at http://127.0.0.1:5173/app
npm test             # unit and property tests
npm run typecheck
npm run e2e          # browser tests, in Google Chrome
```

The browser tests also run in Firefox and in WebKit, the engine of Safari: `npm run e2e:browsers -w @rootline/web`. The benchmarks: `npm run compare -w @rootline/core`.

## Read more

- [How each part works, with examples and interview questions](docs/LEARN.md)
- [Every decision, and what was rejected](docs/DECISIONS.md)
- [All measurements](docs/BENCHMARKS.md)
- [What exists already, and what is new here](docs/RESEARCH.md)
- [Demo script, two minutes](docs/DEMO.md)

It began as **Rootline**, an editor for prose. That version is kept under the tag `rootline-1.0`, and its documents open in TTE with their whole history. Some names in the code still come from it.

[MIT licence](LICENSE)
