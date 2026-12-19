# Account sync and shares (Convex + Better Auth)

Mandala stays local-first: charts live in `localStorage` first, and the app works offline with no account. Signing in turns on real-time cloud sync across devices via **Convex** and **Better Auth** (`@convex-dev/better-auth`). Published share links (`/s/[id]`) also live in Convex.

## Architecture

- **Backend (`convex/`):**
  - `convex/convex.config.ts` registers `@convex-dev/better-auth`.
  - `convex/auth.ts` configures Better Auth with Email + Password, plus Google and GitHub OAuth whenever their client credentials are set in Convex env vars.
  - `convex/http.ts` registers Better Auth HTTP routes on the Convex deployment.
  - `convex/schema.ts` defines `charts` (keyed by `userId` + `chartId` with optimistic `serverAt` versioning) and `shares` (public plan-only snapshots).
  - `convex/charts.ts` exposes authenticated `list` (real-time subscription) and `upsert` (optimistic conflict check).
  - `convex/shares.ts` exposes public `get`, `upsert`, and `remove`.
- **Auth proxy (`src/routes/api/auth/[...all]/+server.ts`):**
  - Forwards same-origin `/api/auth/*` requests to `PUBLIC_CONVEX_SITE_URL` (automatically derived from `PUBLIC_CONVEX_URL` by swapping `.convex.cloud` → `.convex.site` when unset).
- **Client (`src/lib/chart/sync/`):**
  - `convex.ts` lazily imports `convex/browser` and `better-auth/client` only when `PUBLIC_CONVEX_URL` is configured, keeping anonymous `/` loads lean.
  - `device.svelte.ts` (`AccountSync`) subscribes to `charts:list` in real time when signed in and reconciles changes via `plan.ts`.
  - `plan.ts` keeps one rule per chart: changed on one side goes to the other; changed on both, the newer side wins and the other is kept as a separate copy. Deleted-for-good wins over an edit (keeping the local edit as a copy).

## Setup

1. Link to your Convex team:
   ```sh
   bunx convex dev
   ```
   This writes `PUBLIC_CONVEX_URL` into `.env.local` and generates `convex/_generated/`.
2. Set Better Auth secrets on your Convex deployment:
   ```sh
   bunx convex env set BETTER_AUTH_SECRET="$(openssl rand -base64 32)"
   bunx convex env set SITE_URL="http://localhost:5173"
   ```
3. Optional OAuth providers (buttons appear automatically in `SyncDialog.svelte` once configured):
   ```sh
   bunx convex env set GOOGLE_CLIENT_ID="..."
   bunx convex env set GOOGLE_CLIENT_SECRET="..."
   bunx convex env set GITHUB_CLIENT_ID="..."
   bunx convex env set GITHUB_CLIENT_SECRET="..."
   ```
4. Run the app:
   ```sh
   bun run dev
   ```
