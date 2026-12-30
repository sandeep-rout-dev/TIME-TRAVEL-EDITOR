# Demo: two minutes

Open [time-travel-editor.vercel.app](https://time-travel-editor.vercel.app) once before you start, so that everything is loaded. It then works even if the internet fails. A test plays these steps, so they work as written: `apps/web/e2e/demo.spec.ts`.

| Time | Do this | Say this |
|---|---|---|
| 0:00 | On the start page, drag the timeline of the editor slowly to the left. | "This is a code editor, and this is its timeline. The whole project goes back in time, all files together. Red is what was deleted." |
| 0:20 | Click **Launch editor**, then **New project**. Type `const ship = 'left'` and wait two seconds. Then type ` // everyone waved`. | "I just write. There is no commit. Each word and each pause becomes a step by itself." |
| 0:35 | Press **Ctrl+Z** until the comment is gone. Type ` // nobody came`. | "In a normal editor, the first comment would now be lost." |
| 0:45 | On the right, choose **Branches**, then **main**. | "Here it still is. Going back and writing makes a branch, like in Git, but without any commands." |
| 0:55 | Go back to the projects and open **job-queue**. Press **Ctrl+Shift+F**, type `get size()` and choose **All of time**. Click **Went**. | "This method is not in the code any more. I can still find it, see when it came and when it went, and jump there." |
| 1:15 | Press **Escape**. Click **Merge a branch** on the left, **Keep both**, then **Merge**. | "Two branches changed the same place, so it asks me. Everything else it joins by itself." |
| 1:30 | Open `/under-the-hood` and choose `src/queue.js`. Point at the sentence under the picture. | "A file is a tree of small pieces. A new version makes a few new ones and shares the rest. This file is short, so it is shown in extra small pieces." |
| 1:45 | Open `/docs/benchmarks#comparison`. | "I measured it against three simpler methods. It needs far less memory than full copies. A plain list of changes needs even less, and the page says so." |
| 1:55 | Stop. | "The engine is written from scratch in TypeScript. What would you like to look at?" |

## Thirty seconds

1. On the start page, drag the timeline to the left: "The whole project goes back in time."
2. Click **Branch from here** and type: "I can try something else, and what came after stays."
3. **All of time**, `get size()`: "I can even find code I deleted."

## If something goes wrong

- **No internet:** carry on. After one visit the site works without it.
- **The sample was changed or deleted:** open the site in a private window. It is there again.
- **A question you can't answer:** "I don't know. I would find out by measuring it." The benchmarks page shows that you mean it.
