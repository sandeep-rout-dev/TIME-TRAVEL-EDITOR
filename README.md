# Rootline

A text editor where you can revisit, branch and search every moment of your writing, built on a persistent rope written from scratch.

**Status:** Phase 5 of 7, complete. The website works: write, travel through history on the line map, branch, compare any two versions, search through time, see the age of every word, and merge. It has a start page with a live demo, a page that shows how versions share their nodes, docs, and works offline. Phase 6, in review, measures it beside three simpler methods. Deployment (Phase 7) comes next.

**Measured** on a 1 MB text with 10,000 versions, on one laptop:

| | Rootline | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|
| Memory | 27.5 MB | **3.3 MB** | 106 MB |
| Open a random version | 0.39 ms | 1.2 ms | **0.33 ms** |
| Compare two random versions | **12.1 ms** | 17.4 ms | 14.9 ms |
| Search every version | 42.5 ms | **13.1 ms** | 13.4 ms |

Full copies would take 10 GB (calculated). Rootline opens old versions about as fast as a list with regular copies, in a quarter of the memory. A plain list of changes is far smaller still, and for many editors it is the better choice: [all results, and when](docs/BENCHMARKS.md#phase-6-beside-simpler-methods).

```
npm install
npm run dev          # the editor, at http://127.0.0.1:5173/app
npm test
npm run typecheck
npm run e2e          # browser tests; needs Google Chrome
npm run bench -w @rootline/core
```

Docs: [Phase 5 design](docs/design/PHASE5.md) · [research](docs/RESEARCH.md) · [learn](docs/LEARN.md) · [decisions](docs/DECISIONS.md) · [benchmarks](docs/BENCHMARKS.md)
