import type { ConvexClient } from 'convex/browser';
import type { ChartLibrary } from '../library.ts';
import { parseChart } from '../model.ts';
import {
	createBrowserAuthClient,
	createHttpClient,
	createRealtimeClient,
	isConvexConfigured,
	refs,
	type AuthProviders,
	type AuthUser,
	type RemoteChartRow
} from './convex.ts';
import { localChart, planChart, planSync, sumOf, withCharts, type Bases, type Push, type RemoteRow, type SyncedChart } from './plan.ts';

export const SYNC_STATE = 'mandala-sync-v3';

const LOCK = 'mandala-sync';
const AFTER_EDIT_MS = 1_200;
const TRIES = 4;

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline' | 'error' | 'unavailable';

type State = { userId: string; bases: Bases };

export interface SyncHost {
	/** The library with this tab's edits written in. */
	library(): ChartLibrary;
	/** Charts that came from another device. `from` is the library they were planned against. */
	adopt(next: ChartLibrary, from: ChartLibrary, changed: readonly string[]): void;
	copied(copies: readonly SyncedChart[]): void;
}

function toRemoteRow(row: RemoteChartRow): RemoteRow | null {
	if (row.data === null) return { id: row.id, at: row.at, chart: null };
	const parsed = parseChart(row.data);
	if (!parsed) return null;
	return {
		id: row.id,
		at: row.at,
		chart: {
			id: row.id,
			updatedAt: row.updatedAt,
			...(row.deletedAt === undefined ? {} : { deletedAt: row.deletedAt }),
			data: parsed
		}
	};
}

/**
 * Account-backed real-time sync via Convex + Better Auth. Charts always live in localStorage first; signing in
 * opens a live subscription to the person's Convex rows and reconciles changes with last-write-wins + copies.
 */
export class AccountSync {
	configured = isConvexConfigured();
	user = $state<AuthUser | null>(null);
	providers = $state<AuthProviders>({ google: false, github: false });
	status = $state<SyncStatus>('off');
	lastAt = $state<number | null>(null);
	problem = $state('');
	busy = $state(false);

	#host: SyncHost;
	#client: ConvexClient | null = null;
	#auth: Awaited<ReturnType<typeof createBrowserAuthClient>> | null = null;
	#unsubscribe: (() => void) | null = null;
	#latestRows: RemoteChartRow[] | null = null;
	#running = false;
	#again = false;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#started = false;

	constructor(host: SyncHost) {
		this.#host = host;
	}

	start(): void {
		if (this.#started || typeof window === 'undefined') return;
		this.#started = true;
		if (!this.configured) {
			this.status = 'off';
			return;
		}
		window.addEventListener('online', () => {
			if (this.user) this.soon(0);
			else if (this.status === 'offline') void this.#loadSession();
		});
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState !== 'visible') return;
			if (this.user) this.soon(0);
			else if (this.status === 'offline') void this.#loadSession();
		});
		void this.#bootstrap();
	}

	async refreshProviders(): Promise<void> {
		if (!this.configured) return;
		try {
			const http = await createHttpClient();
			this.providers = await http.query(refs.authProviders, {});
		} catch {}
	}

	async signInEmail(email: string, password: string): Promise<string | null> {
		if (!this.configured) return 'Convex is not configured yet.';
		this.busy = true;
		try {
			const auth = await this.#getAuth();
			const result = await auth.signIn.email({ email: email.trim(), password });
			if (result.error) return result.error.message ?? 'Could not sign in.';
			await this.#loadSession();
			return null;
		} catch (error) {
			return error instanceof Error ? error.message : 'Could not sign in.';
		} finally {
			this.busy = false;
		}
	}

	async signUpEmail(name: string, email: string, password: string): Promise<string | null> {
		if (!this.configured) return 'Convex is not configured yet.';
		this.busy = true;
		try {
			const auth = await this.#getAuth();
			const trimmedEmail = email.trim();
			const displayName = name.trim() || trimmedEmail.split('@')[0] || 'Mandala user';
			const result = await auth.signUp.email({ name: displayName, email: trimmedEmail, password });
			if (result.error) return result.error.message ?? 'Could not create account.';
			await this.#loadSession();
			return null;
		} catch (error) {
			return error instanceof Error ? error.message : 'Could not create account.';
		} finally {
			this.busy = false;
		}
	}

	async signInSocial(provider: 'google' | 'github'): Promise<string | null> {
		if (!this.configured) return 'Convex is not configured yet.';
		this.busy = true;
		try {
			const auth = await this.#getAuth();
			const result = await auth.signIn.social({
				provider,
				callbackURL: typeof window === 'undefined' ? '/' : window.location.href
			});
			if (result.error) return result.error.message ?? `Could not sign in with ${provider}.`;
			return null;
		} catch (error) {
			return error instanceof Error ? error.message : `Could not sign in with ${provider}.`;
		} finally {
			this.busy = false;
		}
	}

	async signOut(): Promise<void> {
		this.busy = true;
		try {
			if (this.#auth) await this.#auth.signOut();
		} catch {}
		this.#teardown();
		try {
			localStorage.removeItem(SYNC_STATE);
		} catch {}
		this.user = null;
		this.status = 'off';
		this.problem = '';
		this.lastAt = null;
		this.busy = false;
	}

	soon(delay = AFTER_EDIT_MS): void {
		if (!this.user) return;
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.#timer = null;
			void this.now();
		}, delay);
	}

	async now(): Promise<void> {
		if (!this.user || !this.#client) return;
		if (typeof navigator !== 'undefined' && navigator.onLine === false) {
			this.status = 'offline';
			return;
		}
		if (this.#running) {
			this.#again = true;
			return;
		}
		this.#running = true;
		this.status = 'syncing';
		const userId = this.user.id;
		try {
			await withLock(() => this.#round(userId));
			if (this.user?.id !== userId) return;
			this.status = 'synced';
			this.problem = '';
			this.lastAt = Date.now();
		} catch (error) {
			if (this.user?.id !== userId) return;
			this.status = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error';
			this.problem = error instanceof Error ? error.message : 'Could not sync right now.';
		} finally {
			this.#running = false;
			if (this.#again) {
				this.#again = false;
				this.soon(300);
			}
		}
	}

	async #bootstrap(): Promise<void> {
		void this.refreshProviders();
		await this.#loadSession();
	}

	async #getAuth() {
		this.#auth ??= await createBrowserAuthClient();
		return this.#auth;
	}

	async #loadSession(): Promise<void> {
		if (!this.configured) return;
		try {
			const auth = await this.#getAuth();
			const { data } = await auth.getSession();
			const user = data?.user;
			if (!user) {
				this.#teardown();
				this.user = null;
				this.status = 'off';
				return;
			}
			const nextUser: AuthUser = { id: user.id, email: user.email, name: user.name };
			const changed = this.user?.id !== nextUser.id;
			this.user = nextUser;
			if (changed || !this.#client) await this.#connect(nextUser.id);
		} catch {
			if (typeof navigator !== 'undefined' && navigator.onLine === false) {
				this.status = 'offline';
			}
		}
	}

	async #connect(userId: string): Promise<void> {
		this.#teardown();
		const auth = await this.#getAuth();
		const client = await createRealtimeClient();
		if (this.user?.id !== userId) {
			void client.close();
			return;
		}
		client.setAuth(async () => {
			try {
				const result = await auth.convex.token({ fetchOptions: { throw: false } });
				return result.data?.token ?? null;
			} catch {
				return null;
			}
		});
		this.#client = client;
		this.status = 'syncing';
		this.#unsubscribe = client.onUpdate(refs.chartsList, {}, (rows) => {
			if (this.user?.id !== userId) return;
			this.#latestRows = rows;
			this.soon(0);
		});
	}

	#teardown(): void {
		if (this.#timer) {
			clearTimeout(this.#timer);
			this.#timer = null;
		}
		this.#unsubscribe?.();
		this.#unsubscribe = null;
		void this.#client?.close();
		this.#client = null;
		this.#latestRows = null;
	}

	async #round(userId: string): Promise<void> {
		const client = this.#client;
		if (!client) return;
		const rawRows = this.#latestRows ?? (await client.query(refs.chartsList, {}));
		if (this.user?.id !== userId) return;
		const rows = rawRows.map(toRemoteRow).filter((row): row is RemoteRow => row !== null);
		const state = readState(userId);
		const from = this.#host.library();
		const plan = planSync(from, state.bases, rows);
		if (plan.changed.length > 0) this.#host.adopt(plan.library, from, plan.changed);
		if (plan.copies.length > 0) this.#host.copied(plan.copies);
		state.bases = plan.bases;
		writeState(state);
		for (const push of plan.push) await this.#send(push, state, userId);
	}

	async #send(first: Push, state: State, userId: string): Promise<void> {
		const client = this.#client;
		if (!client) return;
		let push: Push | undefined = first;
		for (let attempt = 0; push && attempt < TRIES; attempt++) {
			if (this.user?.id !== userId) return;
			const written = await client.mutation(refs.chartsUpsert, {
				id: push.id,
				updatedAt: push.chart?.updatedAt ?? Date.now(),
				...(push.chart?.deletedAt === undefined ? {} : { deletedAt: push.chart.deletedAt }),
				data: push.chart ? JSON.stringify(push.chart.data) : null,
				expected: push.expected
			});
			if (written.ok) {
				state.bases[push.id] = { at: written.at, sum: sumOf(push.chart) };
				writeState(state);
				return;
			}
			if (!written.row) {
				push = { ...push, expected: null };
				continue;
			}
			const row = toRemoteRow(written.row);
			if (!row) return;
			const from = this.#host.library();
			const plan = planChart(push.id, localChart(from, push.id), state.bases[push.id], row);
			if (plan.base) state.bases[push.id] = plan.base;
			if (plan.next !== undefined) this.#host.adopt(withCharts(from, new Map([[push.id, plan.next]])), from, [push.id]);
			if (plan.copy) this.#host.copied([plan.copy]);
			writeState(state);
			push = plan.push;
		}
		if (push) throw new Error('Another device kept saving the same chart. Trying again soon.');
	}
}

async function withLock(run: () => Promise<void>): Promise<void> {
	if (typeof navigator !== 'undefined' && navigator.locks) await navigator.locks.request(LOCK, run);
	else await run();
}

function readState(userId: string): State {
	try {
		const parsed = JSON.parse(localStorage.getItem(SYNC_STATE) ?? 'null') as State | null;
		if (parsed?.userId === userId && parsed.bases) return parsed;
	} catch {}
	return { userId, bases: {} };
}

function writeState(state: State): void {
	try {
		localStorage.setItem(SYNC_STATE, JSON.stringify(state));
	} catch {}
}
