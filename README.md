# Rootline

A text editor where you can revisit, branch and search every moment of your writing, built on a persistent rope written from scratch.

**Status:** Phase 5 of 7, complete. The website works: write, travel through history on the line map, branch, compare any two versions, search through time, see the age of every word, and merge. It has a start page with a live demo, a page that shows how versions share their nodes, docs, and works offline. Benchmarks against other methods (Phase 6) and deployment (Phase 7) come next.

```
npm install
npm run dev          # the editor, at http://127.0.0.1:5173/app
npm test
npm run typecheck
npm run e2e          # browser tests; needs Google Chrome
npm run bench -w @rootline/core
```

Docs: [Phase 5 design](docs/design/PHASE5.md) · [research](docs/RESEARCH.md) · [learn](docs/LEARN.md) · [decisions](docs/DECISIONS.md) · [benchmarks](docs/BENCHMARKS.md)
