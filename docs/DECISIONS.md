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
| 17 | Every feature is built on one primitive, `ancestorChanges` (birth-stamp walk, then Myers inside each changed region) | Separate algorithms per feature | One well-tested core: diff, merge and search all reuse it |
| 18 | Diff between branches goes through their lowest common ancestor L, lining up L→A and L→B changes in L's coordinates | Compare A and B directly | Both halves are ancestor diffs, where the birth-stamp rule holds. The same regions give the three-way merge for free |
| 19 | Word-level diff by default; character level available | Lines (Git); characters only | Prose has long lines, so lines are too coarse; characters are noisy. Words read naturally. Tokens are words, runs of spaces and single punctuation marks |
| 20 | Myers written from scratch, with prefix/suffix trimming and a cap (default 5,000 edits) | A library; no cap | The project rule forbids diff libraries. Above the cap a region is reported whole rather than taking quadratic time |
| 21 | Merge collapses identical changes made on both sides; changes that overlap or touch and differ are a conflict | Report every overlap as a conflict | Matches Git's three-way merge, which users already know. Inserting at exactly the same point is a conflict, because the order is ambiguous |
| 22 | Conflicts need an explicit resolution each: ours, theirs, both, or new text. Merge versions have parents [ours, theirs] and are sealed | Write conflict markers into the text | Markers would pollute the history and blame. The UI (Phase 5) will offer the choices |
| 23 | Merged text keeps its original origins (`Rope.replaceFrom`) | Stamp copied text with the merge version | Time blame keeps working across merges |
| 24 | Ancestor queries for merges follow the first parent only | Full DAG LCA | Simpler, and correct for one merge between two branches. Limitation: after repeated merges between the same two branches, the base can be older than ideal. Changes already merged then show up again, but as identical changes on both sides, which merge collapses. Revisit if users merge back and forth often |
| 25 | Time search counts overlapping matches, using windows of q−1 characters around each change, and merges windows that overlap | Re-scan every version | Matches that an edit could create or destroy lie entirely inside those windows. Measured about 220–430× faster |
| 26 | Test timeout raised to 30 s | 5 s default | Property tests take about 3 s alone and timed out under a full parallel run (confirmed by forcing a 1.5 s limit). Nothing was wrong with the code |
