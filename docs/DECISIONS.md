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
| 24 | ~~Ancestor queries for merges follow the first parent only~~ Replaced by decision 38 | Full DAG LCA | This entry claimed that repeated merges would only show already-merged changes as identical ones. That was wrong: if our side had since edited the merged text, merging again gave a false conflict |
| 25 | Time search counts overlapping matches, using windows of q−1 characters around each change, and merges windows that overlap | Re-scan every version | Matches that an edit could create or destroy lie entirely inside those windows. Measured about 220–430× faster |
| 26 | Test timeout raised to 30 s | 5 s default | Property tests take about 3 s alone and timed out under a full parallel run (confirmed by forcing a 1.5 s limit). Nothing was wrong with the code |
| 27 | Store each rope node once as a record (children by id); versions store their root's id | Store text per version; store edit logs | Sharing carries to disk, so a save writes only new nodes. Measured 12.6 MB for 7,619 versions of 1 MB |
| 28 | Two-step save: `collect()` a batch, write it in one IndexedDB transaction, then `confirm()` | Mark nodes saved as they are collected | A failed or aborted write leaves nothing marked, so the next save retries everything. Tested with failures both mid-write and at commit |
| 29 | Merkle hash on every record (leaf: its content; branch: its children's hashes) plus each version's root hash, checked on load | Structural checks only; one checksum per version | Fuzzing found that a child pointer swapped to another valid node passes every structural check and silently gives wrong text. Hashes catch that at O(new nodes) cost per save. This is for integrity, not sharing: hash-consing stays skipped (decision 16) |
| 30 | Hash function: 53-bit cyrb53-style multiply-xorshift, written from scratch | SHA-256 via WebCrypto | Synchronous and fast, and fits a JavaScript number exactly. Detects accidents, not attackers |
| 31 | On damage, keep the longest valid run of versions from 0 and report the rest | Skip just the bad version | Ids are birth stamps and cannot be renumbered; a later version's parent chain needs every earlier one |
| 32 | After a damaged load, move dropped version records to a `quarantine` store, then delete them | Leave them; delete silently | Leaving them made old versions reappear under wrong parents (found by a test). Deleting silently would destroy user data, so it is kept aside to download |
| 33 | Writers are keyed by the History object, not the document id | One writer per document id | A test found that loading a second copy made `save` write the wrong object. One live History per document is still expected |
| 34 | Follow-up IndexedDB requests are issued from success callbacks, never after `await` | Await inside transactions | Some browsers (notably older Safari) commit a transaction when control returns to the event loop |
| 35 | Export as JSON, optionally gzipped with the built-in CompressionStream; plain text with `history.text(id)` | A custom binary format | gzip already shrinks 13.3 MB to 2.3 MB with no extra code. A binary format is possible later if needed |
| 36 | `fake-indexeddb` as a dev dependency for Node tests | Testing only in a browser | Runs the store's tests in Vitest in seconds. Not shipped to users |
| 37 | Read-only replay link not built | Build it | Optional in the spec, which says to ask first. Not asked for yet |
| 38 | Merge base follows **every** parent: the newest version both sides include (`mergeBase`), found by scanning ids downwards. `contains` refuses merging a branch with nothing new | First parents only (decision 24); reuse `lca` | A second merge must start from the first one. O(V) is fine for a rare user action. `lca` still follows first parents, because birth stamps are only valid there; a base reached through a merge uses the general diff. If two branches merged each other in turn, several bases can be equally good; we take the newest, where Git's default strategy combines them |
| 39 | A save reads the document's title inside the same transaction that writes it | Read first, then write in a second transaction | With two transactions, a rename during an autosave was lost and a removed document came back |
| 40 | Word diff treats combining marks and zero-width joiners as part of the word | Letters and digits only | Hindi vowel signs are marks, so words such as हिंदी were split in the middle |
| 41 | The ancestor diff throws if the two versions do not share nodes in the same order | Trust the caller | Misuse looped forever, which would freeze a browser tab |
| 42 | One user action is one version: `History.apply` takes several changes at once, and all updates of a word composed with an input method join one version | Record each change the browser reports | One Hindi word made 5 versions, and undoing a replace-all restored only one match |
| 43 | "One keystroke" means one visible character (`Intl.Segmenter`) | One UTF-16 unit | An emoji is several units, so each was treated as a paste |
| 44 | A line (branch) is named by its first version: a version's first child continues the line, later children start new ones | Name branches by their newest version, as Git does | The identity never changes as the document grows, so names and colours stay put |
| 45 | The live history stays on the page; a worker owns storage and validation | Everything in the worker; everything on the page | Typing and scrubbing need answers within a frame. Validating a long document takes seconds and must not block the page |
| 46 | The page trusts records from the worker and rebuilds the history in slices of 8 ms | Validate again; send one finished object | Validation is the slow part, and receiving a finished history in one message took about 0.46 s in one step |
| 47 | Web Locks allow one writing window per document; others are read-only and can take over later | Last writer wins; merge the windows | Version ids are consecutive, so two writers would overwrite each other's versions |
| 48 | CodeMirror's own undo is not loaded. Edits go to the engine, and versions come back as diffs | Keep both histories in step | Two sources of truth drift apart. A property test checks that the texts are always equal |
| 49 | Stops closer than 10 px merge into one, in fixed blocks whose size is a power of two | Group by distance on screen | Panning never regroups them, so the map doesn't flicker |
| 50 | While dragging, distance down counts four times as much as distance across | Nearest stop | The pointer stays on its line instead of jumping to a neighbour |
| 51 | Failed saves are retried after 2, 4, 8 … 60 s, with everything still unsaved included | Retry at once; give up | Safe with a full disk, and recovers by itself |
| 52 | Interface controls are written by hand in the shadcn/ui style on Radix | Generate them with its command-line tool | The tool adds its own colour system beside ours |
| 53 | Leaving a document with unsaved writing keeps its session alive: it holds the lock, keeps retrying, and the document list says so with a way back | Ask before leaving | A dialog can't cover the browser's Back button, where writing was lost without a word |
| 54 | Recovering from damage corrects the document's summary in the same transaction | Remove the bad records only | The summary still pointed at a removed version, so the document opened once and never again |
| 55 | The next node id is stored and never goes down | Highest stored id + 1 | After clean-up the highest ids could be gone, be used again, and then be deleted by a late clean-up |
| 56 | A worker that stops 3 times without answering is not restarted until the next request | Always restart | A missing script caused hundreds of restarts in seconds |
| 57 | A pure insertion or removal is placed as far right as it fits, and neighbouring regions from different branches are compared together | Keep whichever placement the diff finds first | Two branches described the same place differently, so a merge could ask about shared text and write it twice |
| 58 | Screens show a tidied diff (`readable`); merging and the editor use the exact one | One diff for everything | Unrelated sentences share their spaces, which reads as a word salad. Joining changes for a merge would create conflicts that aren't there |
| 59 | Search runs on the page in slices of 4 ms. Replaces part of the approved design; agreed with the part 2 plan | A second copy of the history in the worker | One version takes at most 0.3 ms. No second copy to keep in step, and unsaved writing is included |
| 60 | Case is folded one character at a time | `toLowerCase()` on the whole text | Some capitals get longer in lower case (İ), which would shift every later match |
| 61 | Compare shows changed paragraphs in a grid, with one unchanged paragraph around them and the rest folded | Two full editors side by side | Paragraphs line up without measuring, and a 1 MB document draws only what matters |
| 62 | Edits are recorded in the engine before CodeMirror draws them | Record them afterwards | Word ages are drawn from the engine's version, so they would lag one key press behind |
| 63 | Preview and merge share one list of steps (`mergeSteps`) | Build the preview separately | They cannot disagree |
| 64 | The branch one is on is never offered for merging | Offer its newest version | Merging a line into its own past only copies it; *Back to latest* does that better |
| 65 | While comparing, the map appears even if it is kept hidden | Ask the user to open it | Versions are picked on the map, and on phones it starts hidden |
| 66 | *Keep both* joins the two texts as they are and shows the result in the conflict | Add a space between words | The preview stays exact, and the writer sees a glued word and can write their own |
| 67 | A page that fails to draw is replaced by a message with a way back | Let React remove it | A blank page looks like lost writing, though saving continues |
| 68 | Two entry points: reading pages are drawn to HTML by the build, the app loads separately | One application for everything | The start page shows at once and works without JavaScript. It no longer loads the editor |
| 69 | Our own small build step for these pages | A static site framework | Four pages don't need a second router and build system |
| 70 | CSS instead of an animation library; `motion` removed | Framer Motion, as first suggested | One timer and one animation. It would have added to every first visit |
| 71 | The live demo is the real editor and engine, kept in memory until *Keep this* | A recorded or simplified demo | What the visitor tries is what they get |
| 72 | Under the hood shows real nodes, and a *magnified* rebuild for short texts, always labelled | A made-up example tree | A short text is a single node, so there would be nothing to see; but an example would not be true |
| 73 | The tree folds until it fits, hiding shared parts before new ones | A fixed depth; scrolling | The new path is the point of the picture |
| 74 | Reading a document does not need its lock (`readDocument`) | Open it like the editor does | Looking under the hood must not stop another tab from writing |
| 75 | Service worker written by hand: pages from the network first, built files from the store | A library | About 60 lines, and its rules are plain functions with tests |
| 76 | An update waits for the writer, saves first, and is refused while something is unsaved | Take over at once | Nothing may cost writing |
| 77 | The files of the previous build are kept until the next update | Delete them at once | Another open tab may still need them |
| 78 | A build is downloaded completely before anything is stored, and pages are fetched by their public address | `cache.addAll` with file names | Many hosts redirect `.html` addresses, and one refused file would have switched offline support off without a sign |
| 79 | Work that is in no history yet (a half-finished merge) blocks an update, and leaving the page asks first | Only check that everything is saved | Saving knows nothing about choices that were not merged yet |
| 80 | Rootline is compared with three simpler methods, and every result is published, whoever wins | Compare only with full copies | A list of changes needs less memory than Rootline. Leaving it out would be the first thing an interviewer asks about |
| 81 | One measurement per process, in shuffled order, five times per cell | All in one program | Memory left over from one method, or code optimised for it, changes the next result |
| 82 | A measurement waits for a quiet machine, and is thrown away if the machine is busy when it ends | Run at once and take the median | Five runs next to another heavy program agree with each other and are all wrong |
| 83 | Tests check that the simple methods are in their best form | Trust the review | Planted bugs that slowed the other methods down passed every test for right answers |
| 84 | The tables in the docs and the charts on the site are both made from one results file | Copy the numbers | Copied numbers drift apart |
| 85 | Charts are our own SVG, with a table under each and a marker shape per method | A chart library | Three kinds of drawing don't need one, and the pages stay small |
| 86 | The docs pages load apart from the start page | One bundle for all reading pages | The charts pushed the start page over its limit of 150 KB |
| 87 | Every memory reading must be at least what the method has to hold, or the run stops | Trust the reading | Two full runs had readings that were too low. Only the ones below zero looked wrong |
| 88 | The simple methods get plain text, quick copies and a search that counts only around each change | Leave them as first written | All three flattered Rootline. The comparison is only worth something if they are at their best |
| 89 | The start page shows the space Chrome really uses | The size of our own records | People see what their browser uses, which is two and a half times as much |
| 90 | The list of changes is an undo log that edits one text in place (a gap buffer) | Build a new text for each step | The slow version made Rootline look a thousand times faster. The real difference is about 3 to 16 times at 1 MB and 10,000 versions |
| 91 | Rootline's memory includes its starting text | Count only what the versions add | The other methods were charged for theirs |
| 92 | Compressed sizes are given with gzip and with brotli remembering 16 MB | Gzip only | Gzip cannot see repeats more than 32 KB apart, which makes full copies look far too big |
| 93 | Claims are taken from the least favourable run of both kinds of writing | Use the medians, or the best case | A claim should still hold when someone repeats the measurement |
| 94 | The host runs the type check and the tests of the engine and the site before it builds | Run them only on the laptop | Every push to `main` goes live by itself |
| 95 | A policy lets pages connect only to their own address | Only promise it in the text | A bad library can't quietly send writing away in the background. It is a second lock: links to other pages are not covered |
| 96 | The host's settings live in code, and `vercel.json` is made from them | Write the file by hand | The tests and the test server use the same settings as the real site |
| 97 | Only a service worker that follows another one is an update | Any installed worker while the page is controlled | Safari's engine can report the very first worker as waiting |
| 98 | Missing files of the offline copy are asked for again when nothing at all arrived for 15 s, up to three times | A time limit for each file | About 3 in 200 requests to the live site were never answered. On a slow line, a limit per file punishes those that only wait their turn |
| 99 | A word counts as pointed at after the mouse rests on it for 0.1 s, and stays when the mouse leaves | Follow every movement | Otherwise the word changes on the way to its button |
| 100 | The code has the MIT licence | No licence | Without one, nobody may legally reuse it |
| 101 | TTE keeps Rootline's engine for each file and puts a project history above it | One text that holds all files; Git in the browser | The engine and its measurements stay valid, and a file keeps its own versions, ages and merges |
| 102 | A file is known by a number, not by its path | A map from path to version, as first planned | A new name is then one small change, and the file is still the same file |
| 103 | Looking at a moment never moves the project. The past is read-only, and "Restore" and "Branch from here" are buttons | Typing in the past starts a branch by itself, as in Rootline | With many files, a stray key would move the whole project without anyone noticing |
| 104 | Typing is drawn as one point for each file and stretch of work, but dragging goes through every step | One point for each step; fewer steps | A day of work makes thousands of steps. Fewer steps would lose what the tool is for |
| 105 | Code is merged and compared by whole lines | By words, as prose | Half a line from each side is rarely valid code |
| 106 | A deleted file that the other side changed, and two different new names, are questions. Two new files with one name are both kept | Let one side win | Nothing may disappear without a word |
| 107 | Snapshots only, no bookmarks beside them | Both, as in the first pictures | Both would be a name on a moment |
| 108 | The nodes of one save are stored together, at most 500 in a record | One record for each node | Reading 112,000 small records took 3.5 s. Opening went from 5.8 s to 1.5 s |
| 109 | If an older version of the site is open in another tab, the page says so and stops | Wait until that tab is closed | Waiting looks like a broken page, and only the first tab that asks is told by the browser |
| 110 | On phones the live editor of the start page loads at the first touch or scroll. Its code is there as text before | Load it at once | It kept a slow phone busy for 0.6 s just when the page appeared |
| 111 | The Studio is another view of the open project, not a page of its own | A second page that loads the project again | Nothing is loaded twice, and the moment, the tabs and the caret stay |
| 112 | Lines are followed from point to point of the timeline | From step to step | Half-typed words would count as deleted lines |
| 113 | A changed line stays the same line if it shares half of its words, in order | Always pair lines by their place; never pair them | By place, a new line would inherit the history of the one it pushed away. Without pairs, every small change would be a deletion |
| 114 | Whether a deleted block is back is judged for the whole block | For each line | A closing bracket is nearly always found somewhere else, so blocks would lose their end |
| 115 | Ages are coloured by order and not by the clock | By time | One night would use up most of the colours |
| 116 | Statistics count breaks of up to five minutes as work, and say so | Only time spent typing; the time the page was open | Thinking is work, lunch is not. No limit is right for everybody, so it is named beside the number |
| 117 | Written and deleted are blue and orange in the statistics | Green and red, as in the code | Tested for colour blindness, green and red were too close. In the code, their place and a word tell them apart |
| 118 | Code runs in a frame without an origin, in a worker | A worker of the page with the dangerous parts removed; `eval` in the page | A worker of the page could reach the saved projects through anything that was forgotten. Without an origin there is nothing to forget |
| 119 | The frame is a page of its own with its own policy | Loosen the policy of the site | The site's promise that nothing leaves the browser stays in force while code runs |
| 120 | Its address has a hash and is cached for good | Leave it to the service worker | Chrome and WebKit do not ask a service worker for frames without an origin |
| 121 | Imports are found with the editor's own parser, and only their names are replaced | Regular expressions; a bundler | Text that looks like an import, in a comment for example, is left alone, and line numbers stay right |
| 122 | Files that import each other in a circle are refused | Turn modules into functions | The browser's own modules keep their exact meaning. Circles are rare in small projects |
| 123 | Runs are stored beside the line endings, not in a store of their own | A new version of the database | An open tab with the version before keeps working |
| 124 | The search for the break goes back in growing steps, then halves | Try every step; halve from the start | The break is usually recent, and a run takes time |
| 125 | Questions are understood by a small grammar | A language model | It works without a key, a network or sending code anywhere, and never makes something up. It understands much less, so it shows what it understood |
| 126 | Each theme has its own colours for now and for the past | Violet and cyan in every theme | The two must be told apart in each theme, and the words “Live” and “Viewing” always say it too |
