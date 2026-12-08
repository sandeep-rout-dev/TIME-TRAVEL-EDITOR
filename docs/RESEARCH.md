# Phase 0: Research and gap analysis

Research date: 8–9 December 2026. No code has been written yet.

**How to read the evidence.** Statements with a link come from that page. Statements marked † are general knowledge that I did not confirm in this research. Statements marked *estimate* are calculations to be replaced by Phase 6 benchmarks. "Not found" means one search session did not find it; it does not prove that nothing exists.

---

## 1. The main conclusion

**No single idea on our list is new.** In particular:

- [CodeCap](https://github.com/mhuebert/CodeCap) (2014) is a *web* editor experiment that saves every keystroke, shows a visual undo tree, branches automatically when you edit the past, previews on hover and has named snapshots. That was our headline differentiator.
- [Rewrite](https://boogdan.com/apps/rewrite/) (iOS/iPadOS) already has automatic branching from old checkpoints, a branch map, sentence-level three-way merge and search across the text of every version.
- [Ink & Switch Patchwork](https://www.inkandswitch.com/patchwork/notebook/2024-version-control/03/) auto-saves every character, with branches and diffs, on top of Automerge.

**What we did not find is the combination**: fine-grained automatic history, unlimited branching, merge, appear/disappear search and per-character origin, in one no-account web editor, over an engine whose sharing you can *see and measure*.

So the safe positioning is:

> Not "the first branching editor", but "a local-first branching editor built on a from-scratch persistent rope, with measured costs and a visualiser that shows why it works".

That is stronger in an interview, because an interviewer who knows undo trees cannot knock it down.

---

## 2. Competitor teardown

### Mainstream tools

| Tool | Storage | Granularity and retention | Branch / merge | Main weakness for our purpose |
|---|---|---|---|---|
| **Google Docs** | Server-side revision log† | Automatic, but revisions ["may occasionally be merged"](https://support.google.com/docs/answer/190843?hl=en); 40 named versions per document | Linear; no merge† | History needs edit permission and a separate view; old detail can be lost. [Draftback](https://chrome.google.com/webstore/detail/draftback/nnajoiemfpldioamchanognpjmocgkbg) exists as an extension because replay is not built in |
| **Microsoft Word** | File versions in the cloud | Per save or AutoSave; [OneDrive or SharePoint only](https://support.microsoft.com/help/5c1e076f-a9c9-41b8-8ace-f77b9642e2c2). Personal OneDrive reportedly keeps [25 versions](https://learn.microsoft.com/en-us/answers/a/11951692) | Linear; Compare/Combine for two files† | No history for a local file; Track Changes is a separate system |
| **Git** | Content-addressed snapshots, delta-packed ([default chain depth 50](https://git-scm.com/docs/git-pack-objects)) | Manual commit, kept indefinitely† | Full DAG and three-way merge† | Work between commits is invisible; line-based, so poor on prose. [`log -S`](https://git-scm.com/docs/git-log) is exactly "when did this appear?", but expert-only |
| **Vim + undotree** | Change records | Per undo block; [1000 undo levels by default on Unix](https://blog.openreplay.com/persistent-undo-vim-save-restore-history/); [`undofile` needed to survive closing](https://neovim.io/doc/user/undo.html) | Branches, no merge† | [A visual tree](https://github.com/mbbill/undotree), but a terminal plugin |
| **Emacs undo-tree / vundo** | Change list; size-capped by [`undo-limit`](https://elpa.gnu.org/devel/undo-tree.html) | Per command group | Branches, no merge† | [vundo](https://elpa.gnu.org/devel/vundo.html) can diff two nodes. Users [report undo-tree corruption](https://github.com/jackkamm/undo-propose.el) (anecdotal) |
| **VS Code Local History** | Full-file copies† | Per save; defaults in [source](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/workbench.contribution.ts): 50 entries, files ≤ 256 KB, saves within 10 s merged | Linear | Silently skips large files and discards old entries |
| **JetBrains Local History** | Local revisions | [5 working days by default](https://www.jetbrains.com/help/idea/local-history.html), "not guaranteed to persist" | Linear | Same class as VS Code |
| **Notion** | Server snapshots† | [Every 10 minutes of editing; 7 / 30 / 90 days on Free / Plus / Business](https://www.notion.com/help/duplicate-delete-and-restore-content) | Linear | Coarse; retention is paywalled |
| **Obsidian File Recovery** | [Complete snapshots](https://obsidian.md/help/plugins/file-recovery) | ≥ 5 minutes apart, kept 7 days | Linear | Coarse, short-lived, not synced |
| **Figma** | Checkpoints | [Every 30 minutes; 30 days on Starter](https://help.figma.com/hc/en-us/articles/360038006754) | Branches and merge on [Organization/Enterprise](https://help.figma.com/hc/en-us/articles/360063144053) | Conflicts are pick-a-side; not a text tool |

### Close competitors (these matter most)

| Tool | What it already does | What we did not find there |
|---|---|---|
| **[CodeCap](https://github.com/mhuebert/CodeCap)** (web, 2014; last push 2019) | Every keystroke, auto-branching, hover scrub, named snapshots | Merge, diff, search, blame; unmaintained experiment |
| **[Rewrite](https://boogdan.com/apps/rewrite/)** (iOS/iPadOS) | Auto-branch, branch map, three-way sentence merge, search all versions | Web version; unlimited history (keeps the newest 100 per branch plus any a branch or merge needs); blame |
| **[Patchwork](https://www.inkandswitch.com/patchwork/notebook/2024-version-control/06/)** (research) | Per-character history, branches, diffs | Branches from branches (the simple-branching prototype excluded them); public product |
| **[Quillium](https://quillium.bryanhu.com/)** (desktop beta) | Nested sentence-level alternatives, offline, SQLite | Whole-document time travel; a web version |
| **[Ampdraft](https://ampdraft.com/)** (web) | Snapshots, variants, word diff between any two | Automatic capture (snapshots on save); needs sign-in |
| **[Zed DeltaDB](https://zed.dev/blog/introducing-deltadb)** (waitlist when announced) | Captures every operation between commits with a stable identity | A prose or general web editor; it targets code and agents |

Engines: [Zed's rope](https://zed.dev/blog/zed-decoded-rope-sumtree) is a copy-on-write B+ tree (chunks ≤ 128 characters). [Loro](https://github.com/loro-dev/loro) offers time travel through a CRDT. [sparkles PR 701](https://github.com/PetarKirov/sparkles/pull/701) (D language) pairs persistent text with a branching undo tree. [CodeMirror 6's own `Text`](https://github.com/codemirror/state/blob/main/src/text.ts) is already an immutable tree. Our engine is an educational from-scratch build, not an invention.

---

## 3. Gap matrix

✅ yes · 🟡 partial or limited · ❌ no · ? not verified. Cells without a source above are †. The last column is a *plan*, not a result.

| Feature | Docs | Word | Git | Vim undotree | Emacs vundo | VS Code | Notion | Obsidian | Figma | CodeCap | Rewrite | Patchwork | **Ours (plan)** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Automatic, finer than a save | ✅ | 🟡 | ❌ | ✅ | ✅ | ❌ | 🟡 | 🟡 | 🟡 | ✅ | 🟡 | ✅ | ✅ |
| No fixed cap or expiry | 🟡 | ❌ | ✅ | 🟡 | 🟡 | ❌ | 🟡 | ❌ | 🟡 | ? | 🟡 | ✅ | ✅ |
| Auto-branch when editing the past | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Visual history tree | ❌ | ❌ | 🟡 | ✅ | ✅ | ❌ | ❌ | ❌ | 🟡 | ✅ | ✅ | 🟡 | ✅ |
| Continuous scrubbing | ❌ | ❌ | ❌ | 🟡 | 🟡 | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | 🟡 | ✅ |
| Diff any two versions | 🟡 | ✅ | ✅ | 🟡 | ✅ | 🟡 | ❌ | 🟡 | 🟡 | ❌ | 🟡 | ✅ | ✅ |
| Three-way merge | ❌ | 🟡 | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | 🟡 | ❌ | ✅ | ✅ | ✅ |
| Find when text appeared/disappeared | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | 🟡 | ? | ✅ |
| Origin of a given character | 🟡 | 🟡 | 🟡 line | ❌ | ❌ | 🟡 line | ❌ | ❌ | ❌ | ❌ | ❌ | ? | ✅ |
| Web, offline, no account | ❌ | ❌ | ❌ | ❌ | ❌ | 🟡 | ❌ | ❌ | ❌ | ✅ | ❌ | ? | ✅ |
| Shows its own data structure | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

**Where the field is weak:** mainstream tools are coarse, expiring and linear; undo trees are in expert tools and rarely merge or search; Git has the best queries but only on what you remembered to commit.

---

## 4. Technical checks that change the plan

**4.1 "Memory stays tiny" is only half true.** Path copying costs roughly a leaf plus about log n nodes per version: on the order of 1–2 KB on a 1 MB document (*estimate*). Over 10,000 versions that is 10–20 MB, against 10 GB for full snapshots. But a **delta log needs only tens of bytes per edit and will beat us on memory.** Its weakness is replay time when jumping. Our honest claim is the trade-off: near-snapshot jump speed at a tiny fraction of snapshot memory. Phase 6 must show deltas winning on memory.

**4.2 O(1) jumps apply to the engine, not the screen.** Swapping a root is O(1), but CodeMirror must still receive the text. We should send it only the structural diff; 60 fps is a target to test.

**4.3 Structural diff has a subtlety.** After an insertion, shared subtrees sit at *different offsets*, so comparing both trees position by position fails. Proposed solution, **birth stamps**: every node stores the version that created it. Going from ancestor A to descendant B, a node reachable from B and not created after A must have come from A. So:

1. Walk B, stopping at each shared node and adding it to a set S.
2. Walk A, stopping at any node in S. What remains in A was removed; what was new in B was added.
3. Run Myers only inside those changed regions.

This visits about O(k log n) nodes for k scattered edits between related versions. For two branches, go through their lowest common ancestor (LCA). It degrades to O(n) when everything changed.

**4.4 Hash-consing conflicts with 4.3 and gains less than it seems.** It can reintroduce an old node that was *not* in A, which breaks the birth-stamp rule. Also, balanced-tree shape depends on edit order, so equal text often has different subtrees and does not deduplicate; fixing that needs content-defined chunking, as in [prolly trees](https://dolthub.com/blog/2020-06-16-efficient-diff-on-prolly-trees). Path copying already gives us the sharing that matters.

**4.5 Blame must be decided before Phase 1.** It needs each leaf to store runs of `(origin version, length)`. Adding it later means rewriting the rope.

**4.6 "Nothing is ever lost" contradicts garbage collection.** Deletion must be explicit and user-triggered.

**4.7 Expected interview question: "CodeMirror's text is already persistent, so why build one?"** Answer: ours adds birth stamps, per-character origin and node-level disk storage. To stay honest, we should benchmark against *keeping CodeMirror `Text` versions* as a fourth baseline.

---

## 5. Differentiator shortlist

Difficulty and CV value are out of 5.

| # | Differentiator | Verdict on novelty | Difficulty | CV value | Depends on | Scope |
|---|---|---|---|---|---|---|
| 1 | Persistent rope with branching history | Exists elsewhere; the foundation | 4 | 5 | none | **Core** |
| 2 | Structural diff with birth stamps | Pruning is known from Merkle/prolly trees; not found in a consumer writing tool | 4 | 5 | 1 | **Core** |
| 3 | Time search: when text appeared or vanished | Git has it; not found automatic in an editor. Only new leaves and their edges are scanned per version | 3 | 5 | 1, 2 | **Core** |
| 4 | Time blame per character | Not found with branch origin in a web editor | 3 | 4 | leaf format in 1 | **Core** |
| 5 | Version tree and scrubber | CodeCap did it; we compete on polish and scale | 4 | 4 | 1, 2 | **Core** |
| 6 | Under-the-hood sharing visualiser | Not found in any tool reviewed; the most memorable demo | 3 | 5 | 1 | **Core** |
| 7 | Three-way merge and conflict UI | Rewrite and Git have it; expected once you can branch | 4 | 4 | 2 | **Core**, last in Phase 3 |
| 8 | Read-only replay link | Useful demo for recruiters; URL size limits it to small documents | 2 | 3 | Phase 4 | **Stretch** |
| 9 | Delete branch and reclaim space (mark-sweep) | Standard technique | 3 | 3 | Phase 4 | **Stretch** |
| 10 | Hash-consing | See 4.4 | 4 | 2 | conflicts with 2 | **Skip** |

Also skip: real-time collaboration, rich text, accounts, AI features.

**Cut order if time runs short:** 9, 8, then 7's conflict UI. Never cut 1, 2 or 6.

---

## 6. Tech stack review

Keep the suggested stack. Choices and additions:

- **Vite, not Next.js.** The app is client-only; the landing page can be prerendered.
- **pnpm workspaces** for the monorepo.
- **Real benchmark data:** [josephg/editing-traces](https://github.com/josephg/editing-traces) has real recorded keystrokes, which is better evidence than simulated typing. Positions there are Unicode code points while JavaScript uses UTF-16, so use its ASCII variants. Check its licence before bundling data.

**Setup problems found on this machine:**

- Node.js is not on the PATH or in its default folder. It is needed for Phase 1.
- This folder is inside OneDrive, which will try to sync many thousands of `node_modules` files. A folder outside OneDrive is safer.

---

## 7. Names and pitch

Screening was one light web search covering Everdraft and Rootline only (no same-named editor surfaced). Check domains and trademarks before committing.

1. **Rootline** (recommended): every version *is* a root pointer, and history is a line of roots. The name explains the data structure.
2. **Everdraft**: every draft, forever. The friendliest to non-technical people.
3. **Heartwood**: the old rings a tree keeps inside it.
4. **Offshoot**: puts branching first.
5. **Pastward**: travelling toward the past.

**Pitch:** *Rootline is a text editor where you can revisit, branch and search every moment of your writing.*

---

## 8. Limits of this research

- Products were assessed from documentation and marketing pages, not hands-on use.
- Closed-source storage designs (Google, Microsoft, Notion) are not publicly confirmed here.
- Speed and memory of competitors on large documents were not measured, so we make no speed claim against any named product.
