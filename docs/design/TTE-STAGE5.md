# TTE stage 5: landing page and first release

## 1. History in packs

Reading 112,000 small records takes a browser 3.5 s. The pieces that one save adds to a file are now stored together, at most 500 in a pack. Every piece keeps its own hash and is still checked. Database version 3 adds the store `packs`. Pieces written singly, by Rootline 1.0 or by earlier builds of TTE, are still read. Cleaning up after a visit joins small packs and leaves out pieces that nothing uses, in one transaction.

## 2. A step of a drag under 16 ms, with 100 files and 15,000 steps

## 3. The landing page

As in the approved picture: headline, the editor itself with a recorded sample, the feature sections with real output, how it works, call to action. The code of the demo loads after the page (under 150 KB before that). Bringing back only deleted lines is not built, so the page does not promise it.

## 4. TTE replaces Rootline

- `/app` and `/app/:id` are TTE. `/next` leads there. Old addresses of documents keep working, because a document keeps its id.
- `/under-the-hood` shows a file of a project.
- Names, icons, manifest, shared picture, docs, README, demo script.
- The code and tests of the old app go; tag `rootline-1.0` keeps them. What only it could do: ages of words (stage 6).

## 5. Before publishing

All tests in three browsers, accessibility, Lighthouse, an update from the live Rootline with documents in it, one independent review. Then the user decides.
