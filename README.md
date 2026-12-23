# Rootline

**A text editor that remembers every draft.** Go back to any moment of your writing, start again from there without losing anything, and search through text you deleted long ago.

**[Try it: time-travel-editor.vercel.app](https://time-travel-editor.vercel.app)** No account needed.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dark.png">
  <img src="docs/images/editor-light.png" alt="The Rootline editor: a short text above a map of its versions, which split into three lines and join again.">
</picture>

## What it does

- **Travel through time.** Drag along the map, and the text follows.
- **Branch.** Write at an old version and it becomes a new line. The old text stays.
- **Compare and merge** any two versions, word by word.
- **Search every version,** and see when a phrase appeared and when it went.
- **See the age of every word,** and which version wrote it.
- **Private and offline.** Your writing stays in your browser. There is no account and no server, and it works without a connection.

## How it works

1. The text is kept in a balanced tree of small pieces, a *persistent rope*. A node never changes once it is made.
2. An edit makes only the few nodes on the way to the change. Everything else is shared with the version before.
3. Versions form a graph, like commits in Git, but they are made while you write.
4. Every node knows which version made it, so comparing and searching can skip whatever two versions share.
5. Saving writes only new nodes. Each has a checksum, so damage is noticed when a document is opened.

The rope, the history, the comparison, the merge, the search and the storage are written from scratch in TypeScript, without libraries: [packages/core](packages/core). The website uses React, and CodeMirror for typing.

## Is it better than simpler methods?

Sometimes. Measured on a 1 MB text with 10,000 versions, on one laptop:

| | Rootline | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|
| Memory | 27.5 MB | **3.3 MB** | 106 MB |
| Open a random version | 0.39 ms | 1.2 ms | **0.33 ms** |
| Compare two random versions | **12.1 ms** | 17.4 ms | 14.9 ms |
| Search every version | 42.5 ms | **13.1 ms** | 13.4 ms |

Full copies would take 10 GB (calculated). Rootline opens old versions about as fast as a list with regular copies, in a quarter of the memory. A plain list of changes is far smaller still, and for many editors it is the better choice: [all results, and when](docs/BENCHMARKS.md#phase-6-beside-simpler-methods).

## Run it

Needs Node 26.

```
npm install
npm run dev          # the editor, at http://127.0.0.1:5173/app
npm test             # unit and property tests
npm run typecheck
npm run e2e          # browser tests, in Google Chrome
```

The main steps are also tested in Firefox and in WebKit, the engine of Safari: `npm run e2e:browsers -w @rootline/web`. The benchmarks: `npm run compare -w @rootline/core`.

## Read more

- [How each part works, with examples and interview questions](docs/LEARN.md)
- [Every decision, and what was rejected](docs/DECISIONS.md)
- [All measurements](docs/BENCHMARKS.md)
- [What exists already, and what is new here](docs/RESEARCH.md)

**Status:** complete, all 7 phases. How to show it in two minutes: [demo script](docs/DEMO.md).

[MIT licence](LICENSE)
