# Rootline

A text editor where you can revisit, branch and search every moment of your writing, built on a persistent rope written from scratch.

**Status:** Phase 5 of 7, complete. The website works: write, travel through history on the line map, branch, compare any two versions, search through time, see the age of every word, and merge. It has a start page with a live demo, a page that shows how versions share their nodes, docs, and works offline. Phase 6, in review, measures it beside three simpler methods. Deployment (Phase 7) comes next.

**Measured** on a 1 MB text with 10,000 versions, on one laptop:

| | Rootline | List of changes | Changes + copy every 100 |
|---|---:|---:|---:|
| Memory | 26.3 MB | **3.2 MB** | 106 MB |
| Open a random version | **0.37 ms** | 1 s | 10.4 ms |
| Search every version | **36.2 ms** | 2.9 s | 3.2 s |

Full copies would take 10 GB (calculated). For short texts a simpler method is often the better choice: [all results, and when](docs/BENCHMARKS.md#phase-6-beside-simpler-methods).

```
npm install
npm run dev          # the editor, at http://127.0.0.1:5173/app
npm test
npm run typecheck
npm run e2e          # browser tests; needs Google Chrome
npm run bench -w @rootline/core
```

Docs: [Phase 5 design](docs/design/PHASE5.md) · [research](docs/RESEARCH.md) · [learn](docs/LEARN.md) · [decisions](docs/DECISIONS.md) · [benchmarks](docs/BENCHMARKS.md)
