# Learn

## Phase 1: the persistent rope

### The idea in simple words

A normal string is one long block. To keep every old version you would copy the whole block each time.

A **rope** cuts the text into small pieces (leaves) and hangs them on a binary tree. Each branch remembers how many characters are below it, so to find character 700 you ask at each step: "is it in the left part or the right part?"

**Persistent** means an edit never modifies a node. It makes new copies of just the nodes from the edited leaf up to the root. This is **path copying**.

### Example

Version 1 is `Hello big world`. We change `big ` to `bigger `:

```mermaid
graph TD
  R1["root v1"] --> A["A"]
  R1 --> B["B"]
  A --> L1["'Hell'"]
  A --> L2["'o '"]
  B --> L3["'big '"]
  B --> L4["'world'"]
  R2["root v2 (new)"] --> A
  R2 --> B2["B' (new)"]
  B2 --> L3b["'bigger ' (new)"]
  B2 --> L4
```

Seven nodes exist in v1. The edit made **three** new ones. `A` and everything under it, plus `'world'`, are shared. To open v1, use root v1. Nothing is undone or replayed. (Leaves here are tiny for the picture; real ones hold up to 256 characters.)

### How the code works

Everything is in `packages/core/src/rope.ts`.

1. **`join(l, r)`** glues two balanced trees. If one is taller, walk down its near edge until the heights match, attach there, and rotate on the way up. Cost: the difference in heights.
2. **`split(at)`** walks down to the position, cuts that leaf, and joins the leftover pieces on each side.
3. **`insert` (general)** = split, then join left + new text + right.
4. **`delete` (general)** = split twice, drop the middle, join.
5. **Fast path:** if the edit fits inside one leaf, as normal typing does, skip all that and just path-copy.

**Why AVL rotations?** Without them, always inserting at the front makes a tall, thin tree, and O(log n) becomes O(n).

**Birth stamps and origin runs.** Each node records which version made it. Each leaf records who wrote its characters, such as `[v1 × 4, v7 × 2]`. Phase 3 uses these for diff and blame.

### Complexity

n = characters, M = leaf maximum (256), k = characters inserted or read. The tree has O(n / M) leaves.

| Operation | Time | New memory | Why |
|---|---|---|---|
| `insert` | O(log n + M + k) | O(log n + M + k) | One root-to-leaf path, one or two leaves rewritten, plus the new text |
| `delete` | O(log n + M) | O(log n + M) | Same; deleted subtrees are dropped whole, never visited |
| `split`, `concat` | O(log n + M) | O(log n + M) | `join` costs add up like h₁−h₂, then h₂−h₃ and so on, which totals O(log n), not O(log² n) |
| `charAt` | O(log n) | O(1) | Walk down |
| `originAt` | O(log n + M) | O(1) | Walk down, then scan the leaf's runs |
| `positionAt`, `offsetAt` | O(log n + M) | O(1)* | Branches also store newline counts; scan one leaf. *Small temporary slice |
| `slice` | O(log n + M + k) | O(k) | Skips subtrees outside the range |
| `toString` | O(n) | O(n) | Visits every leaf |
| `length`, `lineCount` | O(1) | O(1) | Stored at the root |
| Open an old version | O(1) | O(1) | It is just another root |

Since M is a constant, people usually say "O(log n)".

### 5 interview questions

**1. Why not just store a string for every version?**
1 MB × 10,000 versions is about 10 GB. Path copying stores only what changed: I measured about 2.2 KB per word-level version on a 1 MB document.

**2. Why not store only the changes, like an undo log?**
A log uses *less* memory than mine. But opening version 5,000 means replaying edits from the nearest snapshot. With mine, every version is a root pointer. I trade some memory for instant access to any version.

**3. How do you know old versions are safe?**
By construction: fields are `readonly` and no function writes to an existing node. By testing: fast-check generates random edit sequences, and after all edits and an extra branch, every earlier version must still equal its saved string.

**4. Why this leaf size?**
Every edit rewrites a whole leaf, so big leaves waste memory per version. Small leaves mean more nodes, a taller tree and slower full reads. I measured 64 to 2048 and chose 256.

**5. How do you know your tests are any good?**
I planted bugs on purpose (mutation testing). At first three survived. One reason was that `fc.double` was generating positions almost always at 0, so I fixed the generator. The last survivor exposed code that could never matter, so I deleted it.

### Trade-offs we rejected

- **Treap, red-black, B-tree:** see DECISIONS.md, number 2.
- **Gap buffer** (one array with a hole at the cursor): excellent for typing, but mutable, so each version needs a full copy.
- **Piece table** (VS Code's approach): very memory-efficient, and can be made persistent with a tree. A rope has text directly in its nodes, which makes the diff and the visualiser simpler.
- **Leaving out origin data:** would save a lot of memory, but it is what makes time blame possible.
