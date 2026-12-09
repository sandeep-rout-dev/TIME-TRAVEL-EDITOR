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
| 10 | Version ids are consecutive integers, also used as the rope birth stamp | UUIDs, hashes | Array lookup in O(1). Ids increase from parent to child, which the birth-stamp rule for diff needs |
| 11 | Coalesce into an open version that seals on a 1 s pause, a word starting after a space, a caret jump, a paste, typing↔deleting or navigation; at most 100 keystrokes | One version per keystroke; time windows only | Keystroke versions double memory (BENCHMARKS.md). Word-sized versions read like sentences in the history tree, similar to what text editors do for undo. All configurable |
| 12 | A sealed version never changes, and the open version is always the head | Allow later edits to a version | "Nothing is ever lost" holds by construction, and it keeps the birth-stamp rule true |
| 13 | Binary lifting for ancestor and common-ancestor queries | Walk parents, O(depth); Euler tour + sparse table | O(log depth) and simple to explain. Works online as versions are added, which an Euler tour does not. Measured about 20× faster at depth 3,224 |
| 14 | Redo goes to the child you used most recently | Newest child | The same idea as Vim's undo tree; feels natural after you undo |
| 15 | `parents` is a list, but binary lifting uses the first parent only | Separate merge model | Merge versions (Phase 3) will have two parents. Ancestor queries follow the first parent, like `git log --first-parent`. Revisit in Phase 3 |
| 16 | Skip hash-consing | Content-addressed nodes | Approved in Phase 0: it breaks the birth-stamp rule |
