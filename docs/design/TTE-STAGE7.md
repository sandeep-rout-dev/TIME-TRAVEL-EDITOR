# TTE stage 7: run, ask, themes

## 1. Running JavaScript

**What runs.** `.js` and `.mjs` files of the project, as modules. `import` works between files of the project, `.json` files included. Packages, TypeScript, JSX, the DOM and the network do not work, and the message says which of them was the reason. Other languages have colours only, as before.

**When.** As the project is at the moment on screen. Looking at yesterday and pressing Run runs yesterday's code.

**Where.** In a locked box:

```
page ── frame with a sandbox, an address of its own kind ── worker
        policy: nothing from outside,                       runs the code
        no connection to anywhere                           can be ended at any time
```

- The frame has no origin, so the browser gives it none of the site's storage. The code cannot read or delete any project.
- Its policy allows no connection, not even to this site. So the promise that code stays in the browser holds while it runs.
- The code runs in a worker. An endless loop does not freeze the page, and is ended after 5 seconds.
- Output is cut at 2,000 lines or 200,000 characters.
- It works without a connection once the editor has been opened with one.

Tried in Chrome, Firefox and WebKit before anything was built on it.

**The output panel** is under the code: what was printed, errors with a link to their line, the time it took, and the file to run.

## 2. Finding where it broke

Each run at a fixed moment is recorded with the project: when, which file, whether it ended without an error, and the error. The newest 200 are kept, also in a downloaded project. Nothing is recorded that did not run.

Nothing is recorded if the files could not even be put together, for example because a package is missing.

After an error, **Find where it broke** runs earlier points of the timeline until it has two neighbours: one that ended without an error, and the next one that did not. It goes back in growing steps, then halves the distance. The answer names both moments and offers to compare them, look at them, or restore the one that worked.

If it broke more than once in between, this finds one of the places, and not always the first. The text says "here it worked, and in the next step it did not", which is true in any case.

## 3. Ask

A fourth tab beside the history. It understands questions about the history and answers from the recorded steps, in the browser:

- "Show me the version before I deleted the sorting function"
- "What did I write yesterday evening?"
- "All changes to the queue module"
- "When did it last work?", "What did I do in the last hour?", "When was line 12 written?"

It is a small grammar and not a language model. It shows how it understood the question, every answer is a list of real moments to go to, and if it understands nothing it says so, looks for the words in all of time, and gives examples.

## 4. Themes

The eight of the brief. Midnight Violet is today's dark theme and Arctic Light today's light one. New: Deep Space, Cyber Cyan, Carbon Black, Forest Night, Solar Amber, Ocean Depth. Each has one colour for now and another for the past. Every pair of colours that is used for text passes the same contrast test. The settings show each theme in small.

## Honest limits

- Errors of syntax name a line only where the browser or our own parser can tell it.
- Code that needs very much memory can still make the tab slow or end it. Everything typed is saved before a run.
- Two files that import each other cannot be run yet. An `import()` needs its name written out.
- Code counts as ended when no timer, import, or reading of a blob or digest is under way and it has been quiet for 60 ms. Other work of the browser that is silent for longer is cut off.
- If nothing worked among 40 tried moments, the search stops and says how many it tried.

## Tasks

- [x] 1. Engine: recorded runs, stored and checked
- [x] 2. The box, and putting a project's modules together
- [x] 3. Output panel, run button, errors that lead to their line
- [x] 4. Finding where it broke
- [x] 5. Ask
- [x] 6. Themes
- [x] 7. Three browsers, phone, accessibility, offline, policy, speed
- [x] 8. One independent review, pictures, and then the user decides

## Result

Pictures: [running](stage7/run.png), [where it broke](stage7/found.png), [asking](stage7/ask.png), [themes in the settings](stage7/settings.png), [Ocean Depth](stage7/ocean.png), [phone](stage7/phone.png). To open it: `npm run dev`, then http://127.0.0.1:5173/app and Ctrl Enter.

The review tried to get out of the box and did not manage to, in any of the three browsers. It found fourteen other faults, all fixed. The worst: one hostile line could replace the whole page by an error message, through what it printed.

Opening and dragging are as fast as before (100 files, 15,317 steps).

Not tested: a real phone, real Safari, and code that uses up the memory of the computer.
