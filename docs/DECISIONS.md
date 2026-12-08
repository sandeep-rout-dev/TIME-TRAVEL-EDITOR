# Decisions

| # | Decision | Alternatives | Reason |
|---|---|---|---|
| 1 | Name: Rootline; own repo outside OneDrive | Subfolder of the existing repo | Approved in Phase 0 |
| 2 | **AVL rope built on one operation, `join`** | **Treap:** simple, but random shape, so benchmarks and bugs are harder to reproduce. **Red-black:** more cases, looser balance. **Weight-balanced:** equally valid, but its balance constants are easy to get wrong and hard to justify aloud. **B-tree** (what Zed uses): better cache behaviour, but split/merge logic is much longer | Deterministic, tight height bound (≤ 1.44 log₂ leaves), and split and concat all reduce to `join` |
| 3 | Text only in leaves | Text in every node | Branches stay small, so copying a path is cheap |
| 4 | Leaf maximum 256 characters | 64–2048 | Measured; see BENCHMARKS.md |
| 5 | Neighbouring leaves are merged whenever both fit in one | Never merge; rebuild occasionally | Guarantees deletions cannot leave thousands of tiny leaves |
| 6 | Each node stores its birth version; each leaf stores origin runs | Add in Phase 3 | Structural diff and time blame need them; adding later means rewriting the rope. Costs memory (BENCHMARKS.md) |
| 7 | Offsets are UTF-16 units; lines end at `\n` | Code points; `\r\n` too | Matches JavaScript strings and CodeMirror, so no conversion. `\r\n` should be normalised when text is imported |
| 8 | npm workspaces (changes the Phase 0 plan of pnpm) | pnpm | Ships with Node; one less tool |
| 9 | Benchmarks and code run as TypeScript directly in Node | Build step, tsx | Modern Node strips types itself |
