# AGENTS.md

Mandala is a local-first goal chart (Mandala method): one goal in the center, eight pillars around it, eight actions per pillar. Charts stay in `localStorage` and work offline without an account. Signing in through **Convex + Better Auth** turns on real-time sync across devices (`docs/device-sync.md`). Published shares (`/s/[id]`) also live in Convex, carrying only the plan.

**Before touching any UI, read [DESIGN.md](./DESIGN.md).** It is the source of truth for tokens, components, and copy. A new or restyled component also follows **Making a component** there: name the object it is in this app, give it one job, try several versions in the place it will sit, and let arrivals land while departures ease out.

## Stack

- SvelteKit 2 + **Svelte 5 runes only** (`$state`, `$derived`, `$effect`, `$props`, snippets, `{@attach}`). No stores from `svelte/store`, no `export let`, no `on:click`.
- Backend: **Convex** + **Better Auth** (`@convex-dev/better-auth`), lazily loaded on the client when `PUBLIC_CONVEX_URL` is configured.
- TypeScript strict. Package manager and runner: **bun**.
- Styling: tokens, base reset, and pillar utilities live in `src/app.css` (OKLCH custom properties, no component `<style>` blocks). Chart print lives in `src/print.css`, imported from `app.css`. Tailwind v4 utilities everywhere else, preflight off. A raw `<button>` or text field keeps the browser border and gray face unless it is a primitive or sets `border-0` and an explicit background (`DESIGN.md` → Native chrome). Primitives in `src/lib/components/ui/` use `tv` + `cn` and are previewed at `/dev/ui`. Feature screens use those primitives plus layout utilities. They don't restyle a primitive's color, radius, or type.
- Fonts: `@fontsource-variable/source-sans-3` for text and controls, and its serif sibling `@fontsource-variable/source-serif-4` for titles through `--serif` (`font-serif`). Faces are declared in `src/app.css` and preloaded in `src/routes/+layout.svelte`. Do not add another family (no Fraunces, Bricolage Grotesque, or Epilogue).
- PWA: `src/service-worker.ts` + `static/manifest.webmanifest`. Deployed on Vercel.

## Commands

```sh
bun install
bun run dev          # vite dev server
bunx convex dev      # link and run the Convex backend
bun run check        # svelte-kit sync + svelte-check (must be 0 errors, 0 warnings)
bun run test         # vitest
bun run build
bun run gen:icons    # regenerate app icons, static/icon.svg, logo.svg from src/lib/chart/ring.ts
bun run verify:ui    # build, then check / and every /dev/demo situation at desktop and phone, light, dark, reduced motion, and a cold offline launch; shots in .verify-ui/
bun run report:bundle  # bytes per route, eager JS on /, fonts, CSS, precache; fails if a /dev file is precached
```

## Map

```
convex/
  convex.config.ts            registers @convex-dev/better-auth
  auth.config.ts              Better Auth JWT provider config for Convex
  auth.ts                     Better Auth instance (email+password, optional Google/GitHub OAuth), currentUser, authProviders
  http.ts                     registers Better Auth HTTP routes on Convex
  schema.ts                   `charts` (per-user synced charts) and `shares` (public read-only share pages)
  charts.ts                   authenticated `list` query and optimistic `upsert` mutation
  shares.ts                   public `get`, `upsert`, and `remove` mutations for `/s/[id]`
src/
  app.css                     tokens, base reset, pillar utilities; imports print.css; dark block duplicated twice
  print.css                   chart print (@page, forced paper colors, cell type)
  routes/+layout.svelte       fonts, app.css, apple touch icon, manifest
  routes/+page.svelte         mounts ChartApp
  routes/api/auth/[...all]    same-origin proxy to Convex Better Auth HTTP routes
  routes/s/[id]               read-only published share page
  routes/dev/demo             one-click situations for trying every interaction
  lib/chart/
    model.ts                  chart data model, HUES, block/cell indexing, action ids, atomic finish/reopen/leftToday (pure, tested)
    id.ts                     prefixed, sortable ids (TypeID): chart_, action_, tool_, share_
    fixtures.ts               for tests: `A.a0_0`, an id that names its cell, and `slotted` to give a chart those ids
    chart.svelte.ts           ChartStore singleton `chart`: state, persistence, theme, view mode
    ring.ts                   ring geometry (PILLAR_ANGLES, pillarArc, arcPath) + OKLCH→sRGB + BRAND colors
    library.ts                multiple saved charts
    presets/                  starter charts
    draft.ts                  zero-key AI prompt generator (copy / open in chat app) and reply parser
    start.ts                  writing a chart from the center: where it resumes, the next block, what a preset lends (pure, tested)
    morph.ts                  view transitions for view, theme and accent changes
    theme.ts                  theme and accent: read, save, paint (attribute and browser bar), shared by the store and the error page
    contract.ts               where each saved field may travel (shared, yours, device), and every browser storage key
    sync/                     Convex + Better Auth sync and shares (docs/device-sync.md)
      convex.ts               lazy ConvexClient, ConvexHttpClient, Better Auth client, and typed function refs
      plan.ts                 per chart: take, send, or keep the one changed last and a copy of the other; deleted for good wins (pure, tested)
      device.svelte.ts        AccountSync: Better Auth session, real-time Convex subscription, conflict planning
      publish.ts              published shares via Convex (`shares:upsert`, `shares:remove`, `shares:get`)
    tools.ts                  shelves: video ids, order, opened, site icons (pure, tested)
    calendar.ts               month view, weekly progress summary, and 7-day strip across charts (pure, tested)
    demos.ts                  the situations /dev/demo opens (pure, tested)
    export-image.ts           poster export (canvas)
  lib/components/
    ChartApp.svelte           page shell: topbar, hero, results, layout modes, 3-tab dock (Today, Calendar, Chart), toast
    MandalaGrid.svelte        the 9×9 grid
    ChartSkeleton.svelte      the grid's shape while a shared chart loads
    BlockSheet.svelte         a pillar's block in words, opened from the chart on a phone
    SidePanel.svelte          editor for the selected block (Actions and Shelf faces)
    ProgressRing.svelte       8-segment progress ring (spatial angles)
    BrandMark.svelte          logo mark, same geometry as the ring
    CenterOut.svelte          a chart written from the center out: goal, pillars, then each block of actions
    TodayView, FocusPicker    daily check-in, simplified checklist picker, pillar shelves, DaySeal
    CalendarView, WeekStrip   weekly progress summary (ticks, pillars, streak, quiet pillars) + monthly calendar
    Shelf, ShelfSheet, ToolFace, ToolRow, Shelves  links behind each pillar
    SyncDialog.svelte         account sign-in/sign-up (email + password, Google/GitHub OAuth) and live sync status
    SharedPagesDialog.svelte  every page published from a chart here, with its link, and Stop
    ImportDialog.svelte       import JSON/text or copy a prompt to draft a chart in Claude/ChatGPT
    ChartSwitcher, PresetPicker, MethodGuide, Icon, MenuTitle
    ui/                       Tailwind primitives (Button, IconButton, SegmentedControl, Menu, Dialog, Dock, Pages, …). Catalog: /dev/ui
scripts/generate-pwa-icons.ts rasterizes PNG icons, writes static/icon.svg and logo.svg
scripts/precache-skip.ts      tells the service worker which built files only /dev reaches, so they stay out of the precache
```

## Domain rules

- 9 blocks × 9 cells. Block 4 / cell 4 is the goal. Pillar `k` (0–7) is row-major around the center: TL, T, TR, L, R, BL, B, BR. Convert with the helpers in `model.ts`; don't re-derive indices inline.
- Pillar `k` owns hue `HUES[k]`. Anything that shows a pillar uses that hue, and nothing else does.
- Anything arranged in a circle (ring, mark, icon) places pillar `k` at `PILLAR_ANGLES[k]`, so it matches the grid spatially.
- All state goes through `chart` (`chart.svelte.ts`). Components call its methods (`chart.setText`, `chart.select`, `chart.say(message)` for toasts); they don't write to `localStorage` themselves. The store never writes over another tab: it merges what storage holds first (`reconcile` in `library.ts`) and follows `storage` events.
- A link is a tool on a pillar's shelf (`data.tools.p{k}`), never an action. Today lists a pillar's shelf under its actions, the one opened last first.
- Saved things have ids from `id.ts`: `chart_`, `action_`, `tool_`, `share_`, then a sortable UUIDv7. A new kind of saved thing gets its own prefix there. `meta`, day logs, and cleared lines point at an action by its id (`ActionId`), never by its cell; `a{k}_{j}` is only a place on the grid. Convert with `idAt`, `slotOf`, `keyOf`, and `idOfKey` in `model.ts`. A cleared line gets a new id (`setByKey`), and a copy gets new ids for all (`withNewIds`). Tests name actions with `A.a0_0` from `fixtures.ts`.
- Saved data has a place in the sync contract (`contract.ts`, `docs/sync.md`). A new field on a saved type fails `bun run check` until it is placed, and a new `localStorage` key fails `contract.test.ts` until `BROWSER_KEYS` lists it. Decide where it goes, and whether it is `plan` or `history`, in the same change. History is never `shared`: another person gets the plan, not your days. `forSharing` and `withoutHistory` read the contract, so they follow it.
- Saved charts carry a `version` (`CHART_VERSION` in `model.ts`), stamped by `parseChart`, which every chart passes through on load, import, share, and sync. There are no users yet, so there is no upgrade or legacy code: change the shape of saved data freely, and don't add a fallback for an old shape. Write upgrades in `parseChart` once people have data to keep.
- Done is one record across Today, the editor, and the calendar: the action's `done`/`doneAt` and the day's tick are written together. Finish or reopen with `chart.finish` / `chart.reopen`, never by writing one of them alone. Ask `finishedOn` in `model.ts` whether something was finished on a day.

## Conventions

- Reuse `src/lib/components/ui/` (`Button`, `IconButton`, `SegmentedControl`, `Menu`, `Dialog`, `Dock`, `Toast`, `Notice`, `Eyebrow`). Layout that has no primitive goes on the feature component as utilities. Don't add a global class for a one-off.
- Only standard HTML elements and components that exist in this repo. No animation libraries. Icons come from `Icon.svelte`; add a path there if one is missing.
- Colors only through tokens. New token = add a light value and a dark value in **both** dark blocks.
- New animations use `motion-safe:` so reduced motion skips them.
- Icon-only buttons need `aria-label`. Toggles use `aria-pressed`, tabs `aria-selected`, menus `aria-expanded`.
- Copy: sentence case, short, warm, no emoji, toasts in past tense ("Copied as text").
- Nothing on the device guesses meaning from English words. People write charts in any language, so normalize with `\p{L}\p{N}` and break text with `Intl.Segmenter`.
- Don't edit generated files (`static/icon.svg`, `static/icon-*.png`, `static/apple-touch-icon.png`, `src/lib/assets/logo.svg`). Change `scripts/generate-pwa-icons.ts` or `ring.ts` and run `bun run gen:icons`.
- Comments only for constraints the code can't show: a why, a browser or platform quirk, where a magic number comes from. No comment that restates the code, names the element, or repeats the commit message. When in doubt, leave it out.

## Done means

1. `bun run check` passes with 0 errors and 0 warnings.
2. `bun run test` passes (add tests beside `model.ts` / `library.ts` / `draft.ts` when you change them).
3. UI changes are looked at, not assumed: light and dark theme, desktop (split mode) and a ≤900px mobile width, keyboard focus visible. Use the browser tools to screenshot if you have them. A new interaction gets a card on `/dev/demo`.
4. The change passes the checklist in `.cursor/skills/mandala-ui-review/SKILL.md`.

## Skills

Read the matching file in `.cursor/skills/` before the work. Tools other than Cursor don't load them on their own.

- `mandala-component/SKILL.md`: adding or changing a component, screen or style.
- `mandala-delight/SKILL.md`: a screen that feels flat, a finished moment, or a tactile interaction.
- `mandala-method/SKILL.md`: chart content, method copy or the draft prompt.
- `mandala-ui-review/SKILL.md`: reviewing a design, or before calling a UI change done.

## Git

- Name a branch for the work: `<type>/<short-topic>`, lowercase, words joined by hyphens. Types: `feat`, `fix`, `refactor`, `docs`, `chore`, `test`.
- A session that starts on a generated branch (`claude/<word>-<word>-<id>`) renames it with `git branch -m <new-name>` before the first push.
- Everything asked for in one session goes on that session's branch, docs and AGENTS.md included. Don't split it onto a second branch.
- No pull request unless asked.
- A PR description says what changed for the person using the app, and why. It never lists a change the diff does not contain.
