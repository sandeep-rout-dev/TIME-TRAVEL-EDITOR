# Demo: two minutes

Open [time-travel-editor.vercel.app](https://time-travel-editor.vercel.app) once before you start, so that everything is loaded. It then works even if the internet fails. A test plays these steps, so they work as written: `apps/web/e2e/demo.spec.ts`.

| Time | Do this | Say this |
|---|---|---|
| 0:00 | On the start page, move the mouse slowly along the line under the headline, from right to left. | "Most editors forget your drafts. This one keeps every version. Even this headline can go back in time." |
| 0:15 | **Open the app**, then **New document**. Type `The ship left at dawn.` Wait two seconds, then type ` Everyone waved.` | "I just write. There is no save button, and each pause or word becomes a version by itself." |
| 0:30 | Press **Ctrl+Z** until ` Everyone waved.` is gone. Type ` Nobody came.` | "In a normal editor, the first ending would now be lost." |
| 0:40 | On the map below, click the last stop of the **first line**. | "Here it is still there. Going back and writing makes a new branch, like in Git, but without any commands." |
| 0:50 | Go back to the documents and open **Harbour, late**. Click **Search time** and type `slowly`. Click the first result. | "This word is not in the text any more. I can still find it, see when it appeared and when it went, and jump there." |
| 1:10 | Press **Escape**, then **Back to latest**. Click **Merge a branch**, **Keep both**, **Merge**. | "Two branches changed the same place, so it asks me. Everything else it joins by itself." |
| 1:25 | Open `/under-the-hood`. Point at the line above the picture: *Version 13 shares 47 of its 55 nodes with version 12.* | "A text is a tree of small pieces. A new version makes only a few new ones and shares the rest. This text is short, so it is shown in extra small pieces. In a long text, almost everything is shared." |
| 1:40 | Open `/docs/benchmarks#comparison`. | "I measured it against three simpler methods. It needs far less memory than full copies. A plain list of changes needs even less, and the page says so." |
| 1:55 | Stop. | "The engine is written from scratch in TypeScript. What would you like to look at?" |

## Thirty seconds

1. Move along the headline: "Every draft is still here."
2. Open **Harbour, late** and drag along the map: "Every version of this text, with its branches."
3. **Search time**, `slowly`: "I can even find words I deleted."

## If something goes wrong

- **No internet:** carry on. After one visit the site works without it.
- **The sample was changed or deleted:** open the site in a private window. It is there again.
- **A question you can't answer:** "I don't know. I would find out by measuring it." The benchmarks page shows that you mean it.
