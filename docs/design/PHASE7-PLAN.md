# Phase 7 plan: going live

**Goal:** Rootline is online at a public address, works there as it does on the laptop, and can be shown to someone in two minutes.

**Architecture:** the site stays a set of plain files with no server and no account. Vercel builds it from `main` and serves it. A small test suite runs against the real address, because some things, such as opening without a connection, can only be proved there.

**Stack:** as before. No new dependency. Two more test browsers are downloaded by Playwright, for testing only.

**Design:** [PHASE5.md](PHASE5.md). Offline rules: [PHASE5-PART3-PLAN.md](PHASE5-PART3-PLAN.md).

## What was checked first

- **The site is ready for Vercel's address rules.** The offline tests already use a server that hides `.html` and `index.html` as Vercel does. Only the settings file is missing.
- **Node 26,** the version used here, is Vercel's default for new projects.
- **The free plan is enough:** 100 GB of traffic and 100 deployments a day. The first visit is about 144 KB before the demo loads.
- **Test addresses need a login.** Vercel protects every address except the production one. The real check therefore runs on the production address.
- **Every push to `main` goes live by itself** once Vercel is connected. So the build must refuse to publish something broken.
- **Only Chrome was tested so far.** Visitors will also come with Safari and Firefox.
- **A shared link has no preview picture,** and the README has no licence, picture or live address.

## Rules

- Nothing is sent anywhere: no analytics, no cookies, no accounts. The site says so, so a header enforces it.
- Every number shown comes from `BENCHMARKS.md`. CV numbers come only from *Claims that hold in every run*. The withdrawn ones are not used.
- No change to the engine in `packages/core/src`.
- The CV text and interview sheet are personal. They stay on the laptop, outside the repository.
- Nothing is pushed without approval.

## Easy to miss

Each has a test in the task named.

1. **A tab left open during an update** still asks for files that are gone from the host. It must keep working, and keep the writing (Task 4).
2. **A direct visit to `/app/some-document`,** or a reload there, must open the app and not "page not found" (Tasks 1 and 4).
3. **A browser that blocks storage,** such as a private window, must say so and not lose writing in silence (Task 2).
4. **The security header can block the page's own start-up script,** which sets the theme before the first paint. The page would flash or stay blank (Task 1).
5. **A cached service worker** would keep visitors on an old version for good. It must always be asked for anew (Tasks 1 and 4).

---

## Task 1: Settings for the host

**Files:** create `vercel.json`, `apps/web/build/host.test.ts`; modify `package.json` (`"engines": { "node": "26.x" }`), `apps/web/build/serve.ts`, `apps/web/vite.config.ts` (tests in `build/` are included).

`vercel.json`, at the top of the repository:

| Setting | Value |
|---|---|
| `framework` | `null` |
| `buildCommand` | `npm run typecheck && npm test -w @rootline/web && npm run build` |
| `outputDirectory` | `apps/web/dist` |
| `cleanUrls`, `trailingSlash` | `true`, `false` |
| `rewrites` | `/app/:path*` and `/under-the-hood`, `/under-the-hood/:path*` to `/app` |
| Cache for `/assets/(.*)` | `public, max-age=31536000, immutable` |
| Cache for `/sw.js` | `public, max-age=0, must-revalidate` |
| Every address | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and the policy below |

`Content-Security-Policy`: `default-src 'self'; script-src 'self' 'sha256-…'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. The hash is that of the theme script. `connect-src 'self'` means the browser itself stops the page from sending writing to another site.

`serve.ts` reads the headers from `vercel.json`, so all existing browser tests run under the same policy.

- [ ] **Write failing tests:** the hash in `vercel.json` equals the hash of the inline script in `index.html` and `app.html`; every address in `src/offline/pages.ts` that is the app has a rewrite; `/assets/` is kept for a year and `/sw.js` is not; the local server sends the same headers as the file.
- [ ] **Run them:** `npx vitest run build/host.test.ts` in `apps/web` fails, because `vercel.json` is missing.
- [ ] **Implement.** All browser tests pass, and none reports a blocked script or style.
- [ ] **Commit** `build: settings for the host, with a policy that keeps writing on the device`

## Task 2: Other browsers

**Files:** create `apps/web/e2e/browsers.spec.ts`; modify `apps/web/playwright.config.ts` (projects `firefox` and `webkit`, which run only this file).

- [ ] **Download** Playwright's Firefox and WebKit, the engine of Safari. A few hundred MB, kept outside the project.
- [ ] **Write the tests,** the same in both: the start page and its demo; write, wait for *Saved on this device*, reload, and the text is there; step back, branch, compare, search; export a file and import it; with storage blocked, the page says that it cannot save.
- [ ] **Fix what fails.** If something cannot be fixed simply, the docs page says which browser it concerns.
- [ ] **Update** the limit *Only Chrome was measured* on the docs page: speed was measured in Chrome, the main steps were tested in all three. WebKit on Windows is not quite Safari, and the page says that too.
- [ ] **Commit** `test: the main steps in Firefox and WebKit`

## Task 3: What people see when the link is shared

**Files:** create `apps/web/public/share.png` (1200 × 630, made from the start page by `apps/web/build/share.ts`), `LICENSE`; modify `apps/web/build/site.ts`, `apps/web/src/render.tsx`, `README.md`.

- Every reading page gets `og:title`, `og:description`, `og:image`, `og:url`, `twitter:card` and a canonical address. The address comes from Vercel's `VERCEL_PROJECT_PRODUCTION_URL` at build time; without it, tags that need a full address are left out.
- **README,** in this order: one sentence, the live link, a picture in light and dark, what it does, how it works in five lines, the table with wins and losses, how to run it, the docs.

- [ ] **Write failing tests:** each page has its own title, description and address in the tags; a build without an address has no half-made links; the picture has the right size and is under 300 KB; the start page stays under 150 KB.
- [ ] **Implement, commit** `feat(web): link previews` and `docs: rewrite the README`

**Stop 1: approval to push.** Then you connect Vercel, because the account and the access to GitHub are yours:

1. Sign in at vercel.com with GitHub, on the free Hobby plan.
2. *Add New → Project*, and import `TIME-TRAVEL-EDITOR`. Give Vercel access to this repository only.
3. Choose the project name. It becomes the address, such as `rootline.vercel.app` if that is free. Change no other setting.
4. *Deploy*, and send me the address.

## Task 4: Prove it on the real address

**Files:** create `apps/web/playwright.live.config.ts`, `apps/web/e2e/live.spec.ts`; modify `apps/web/build/lighthouse.ts` (takes an address).

Run with `ROOTLINE_URL=https://… npx playwright test -c playwright.live.config.ts`. The tests write only into their own browser.

- [ ] **Addresses:** every page answers 200, an unknown one 404 with our page; `/docs/` and `/docs/index.html` lead to `/docs`; `/app/anything` opens the app, also after a reload.
- [ ] **Headers:** as in `vercel.json`; assets are kept, `/sw.js` is not; no page reports a blocked script or style.
- [ ] **Nothing leaves:** a whole session of writing, saving and searching sends no request to another site.
- [ ] **Offline:** visit the start page once, cut the connection, then open the docs, the app and the sample, write, and reload. The writing is there.
- [ ] **An update:** with a document open and unsaved work, the next real deployment is noticed, the notice appears, and after switching the writing is there. A tab that does not switch keeps working.
- [ ] **Speed:** Lighthouse, 5 runs each for phone and computer, and the time until the first text. These go into `BENCHMARKS.md` as measurements of the live site.
- [ ] **By hand,** on your own phone: open the link, write a sentence, drag through its history, close and open it again.
- [ ] **Fix, commit** `test: check the live site`

## Task 5: Showing it

**Files:** create `docs/DEMO.md`; create `private/CV.md` and `private/INTERVIEW.md`; modify `.gitignore` (`private/`), `docs/LEARN.md`, `docs/DECISIONS.md`.

- **`DEMO.md`,** a script of two minutes, with what to click and what to say, and a version of 30 seconds:

| Time | Shown | Point |
|---|---|---|
| 0:00 | Drag through the headline on the start page | What it is, without explaining |
| 0:20 | Write in the app, go back, write something else | Nothing is lost: the old text stays as a branch |
| 0:50 | Search for a deleted phrase, and jump to it | Search through time |
| 1:10 | Compare the branches, and merge | A real merge, with a choice |
| 1:30 | Under the hood | Two versions share almost all their nodes |
| 1:45 | The benchmark chart | Where it wins, and where a simpler method wins |

- **`CV.md`:** three bullets, each with one of your chosen numbers and what it is compared with, plus a one-line and a two-line version for a profile.
- **`INTERVIEW.md`:** the project in 30 seconds and in 2 minutes; the 15 most likely questions with short answers in plain words, chosen from `LEARN.md`; the hard ones, answered honestly: *Why not a list of changes? What was wrong with your first benchmark? What would you do differently?*
- **`LEARN.md`,** Phase 7: how a site goes live, caching, the security policy, 5 interview questions.

- [ ] **Check:** the demo script is played through on the live site by a test, step by step, so it cannot fail in front of someone. Every number in all files is in `BENCHMARKS.md`.
- [ ] **Commit** `docs: a demo script, and what going live taught`

## Task 6: Finish

- [ ] **Planted bugs:** at least 8, in settings, headers, addresses, link previews and the update. Every one must be caught.
- [ ] **One independent review** of the whole branch, asked especially about visitors' first minute and lost writing.
- [ ] **All tests** again, on the laptop and on the live site.
- [ ] **Set the live address** on the GitHub page of the project, and mark Phase 7 as complete.
- [ ] **Stop 2:** show the results for approval, then merge and push.

## Left out on purpose

- **Your own domain:** costs money each year, and can be added later without changing anything.
- **Analytics:** the site promises that nothing is sent.
- **Accounts and sync:** a different project.
- **A video:** the demo script is the text for one, if you want to record it.

## For you to decide

1. **The three CV numbers.** Suggested: 1, 2 and 4 of the list in `BENCHMARKS.md`.
2. **The licence.** Suggested: MIT, which lets anyone read and use the code as long as your name stays. Without one, nobody may legally reuse it.
3. **CV text and interview sheet on the laptop only.** Suggested: yes. The repository is public, and an interviewer may read it.
