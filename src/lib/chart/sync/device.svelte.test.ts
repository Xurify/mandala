import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyChart } from '../model.ts';
import type { ChartLibrary } from '../library.ts';
import type { RemoteChartRow } from './convex.ts';

let configured = true;
const getSessionMock = vi.fn();
const signOutMock = vi.fn();
const tokenMock = vi.fn();
const queryMock = vi.fn();
const mutationMock = vi.fn();
const closeMock = vi.fn();
const setAuthMock = vi.fn();
let onUpdateHandler: ((rows: RemoteChartRow[]) => void) | null = null;
const unsubscribeMock = vi.fn();

vi.mock('./convex.ts', () => ({
	isConvexConfigured: () => configured,
	refs: {
		chartsList: 'charts:list',
		chartsUpsert: 'charts:upsert',
		authProviders: 'auth:authProviders'
	},
	createHttpClient: vi.fn(async () => ({
		query: vi.fn(async () => ({ google: false, github: false }))
	})),
	createRealtimeClient: vi.fn(async () => ({
		setAuth: setAuthMock,
		close: closeMock,
		query: queryMock,
		mutation: mutationMock,
		onUpdate: vi.fn((_ref, _args, callback: (rows: RemoteChartRow[]) => void) => {
			onUpdateHandler = callback;
			return unsubscribeMock;
		})
	})),
	createBrowserAuthClient: vi.fn(async () => ({
		getSession: getSessionMock,
		signOut: signOutMock,
		convex: { token: tokenMock }
	}))
}));

import { AccountSync, SYNC_STATE } from './device.svelte.ts';

function makeStorage(): Storage {
	const store = new Map<string, string>();
	return {
		get length() {
			return store.size;
		},
		clear: () => store.clear(),
		getItem: (key) => store.get(key) ?? null,
		key: (index) => [...store.keys()][index] ?? null,
		removeItem: (key) => {
			store.delete(key);
		},
		setItem: (key, value) => {
			store.set(key, value);
		}
	};
}

function makeHost(initial: ChartLibrary) {
	let current = initial;
	const adopted: { next: ChartLibrary; from: ChartLibrary; changed: readonly string[] }[] = [];
	const copies: unknown[] = [];
	return {
		host: {
			library: () => current,
			adopt: (next: ChartLibrary, from: ChartLibrary, changed: readonly string[]) => {
				current = next;
				adopted.push({ next, from, changed });
			},
			copied: (items: readonly unknown[]) => {
				copies.push(...items);
			}
		},
		current: () => current,
		adopted,
		copies
	};
}

function makeLibrary(goal = 'Learn Slovak'): ChartLibrary {
	const data = emptyChart();
	data.goal = goal;
	return {
		activeId: 'chart_local',
		charts: [{ id: 'chart_local', updatedAt: 100, data }],
		deleted: []
	};
}

let windowListeners: Map<string, (() => void)[]>;
let docListeners: Map<string, (() => void)[]>;
let online = true;
let visibilityState: DocumentVisibilityState = 'visible';

function emit(map: Map<string, (() => void)[]>, event: string): void {
	for (const listener of map.get(event) ?? []) listener();
}

beforeEach(() => {
	configured = true;
	online = true;
	visibilityState = 'visible';
	onUpdateHandler = null;
	windowListeners = new Map();
	docListeners = new Map();

	vi.stubGlobal('localStorage', makeStorage());
	vi.stubGlobal('window', {
		location: { href: 'https://mandala.test/', origin: 'https://mandala.test' },
		addEventListener: (event: string, listener: () => void) => {
			const list = windowListeners.get(event) ?? [];
			list.push(listener);
			windowListeners.set(event, list);
		}
	});
	vi.stubGlobal('document', {
		get visibilityState() {
			return visibilityState;
		},
		addEventListener: (event: string, listener: () => void) => {
			const list = docListeners.get(event) ?? [];
			list.push(listener);
			docListeners.set(event, list);
		}
	});
	vi.stubGlobal('navigator', {
		get onLine() {
			return online;
		}
	});

	getSessionMock.mockReset();
	signOutMock.mockReset();
	tokenMock.mockReset();
	queryMock.mockReset();
	mutationMock.mockReset();
	closeMock.mockReset();
	setAuthMock.mockReset();
	unsubscribeMock.mockReset();
	tokenMock.mockResolvedValue({ data: { token: 'jwt' } });
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('AccountSync', () => {
	it('stays off when Convex is not configured', () => {
		configured = false;
		const { host } = makeHost(makeLibrary());
		const sync = new AccountSync(host);
		sync.start();
		expect(sync.configured).toBe(false);
		expect(sync.status).toBe('off');
		expect(getSessionMock).not.toHaveBeenCalled();
	});

	it('retries session loading when coming back online after an offline start', async () => {
		online = false;
		getSessionMock.mockRejectedValueOnce(new Error('network down'));
		const { host } = makeHost(makeLibrary());
		const sync = new AccountSync(host);
		sync.start();

		await vi.waitFor(() => expect(sync.status).toBe('offline'));
		expect(sync.user).toBeNull();

		online = true;
		getSessionMock.mockResolvedValueOnce({
			data: { user: { id: 'user_1', email: 'test@example.com', name: 'Test' } }
		});
		emit(windowListeners, 'online');

		await vi.waitFor(() => expect(sync.user?.id).toBe('user_1'));
		expect(setAuthMock).toHaveBeenCalledTimes(1);
		expect(onUpdateHandler).not.toBeNull();
	});

	it('retries session loading on visibilitychange when offline and signed out', async () => {
		online = false;
		getSessionMock.mockRejectedValueOnce(new Error('offline'));
		const { host } = makeHost(makeLibrary());
		const sync = new AccountSync(host);
		sync.start();
		await vi.waitFor(() => expect(sync.status).toBe('offline'));

		online = true;
		visibilityState = 'visible';
		getSessionMock.mockResolvedValueOnce({
			data: { user: { id: 'user_2', email: 'two@example.com', name: 'Two' } }
		});
		emit(docListeners, 'visibilitychange');

		await vi.waitFor(() => expect(sync.user?.id).toBe('user_2'));
	});

	it('marks status offline without querying when navigator goes offline before now()', async () => {
		getSessionMock.mockResolvedValueOnce({
			data: { user: { id: 'user_1', email: 'test@example.com', name: 'Test' } }
		});
		const { host } = makeHost(makeLibrary());
		const sync = new AccountSync(host);
		sync.start();
		await vi.waitFor(() => expect(sync.user?.id).toBe('user_1'));

		online = false;
		await sync.now();
		expect(sync.status).toBe('offline');
		expect(queryMock).not.toHaveBeenCalled();
	});

	it('adopts remote charts, pushes local edits, and records bases on a sync round', async () => {
		getSessionMock.mockResolvedValueOnce({
			data: { user: { id: 'user_1', email: 'test@example.com', name: 'Test' } }
		});
		const remoteData = emptyChart();
		remoteData.goal = 'Run a 10K';
		queryMock.mockResolvedValueOnce([
			{ id: 'chart_remote', at: 42, updatedAt: 200, data: JSON.stringify(remoteData) }
		]);
		mutationMock.mockResolvedValueOnce({ ok: true, at: 50 });

		const tracker = makeHost(makeLibrary('Learn Slovak'));
		const sync = new AccountSync(tracker.host);
		sync.start();
		await vi.waitFor(() => expect(sync.user?.id).toBe('user_1'));

		await sync.now();
		expect(sync.status).toBe('synced');
		expect(tracker.adopted).toHaveLength(1);
		expect(tracker.current().charts.map((record) => record.id).sort()).toEqual(['chart_local', 'chart_remote']);
		expect(mutationMock).toHaveBeenCalledWith(
			'charts:upsert',
			expect.objectContaining({ id: 'chart_local', expected: null })
		);
		const saved = JSON.parse(localStorage.getItem(SYNC_STATE) ?? '{}') as { userId: string; bases: Record<string, { at: number }> };
		expect(saved.userId).toBe('user_1');
		expect(saved.bases.chart_local?.at).toBe(50);
		expect(saved.bases.chart_remote?.at).toBe(42);
	});

	it('clears sync state and closes the subscription on signOut()', async () => {
		getSessionMock.mockResolvedValueOnce({
			data: { user: { id: 'user_1', email: 'test@example.com', name: 'Test' } }
		});
		localStorage.setItem(SYNC_STATE, JSON.stringify({ userId: 'user_1', bases: {} }));
		const { host } = makeHost(makeLibrary());
		const sync = new AccountSync(host);
		sync.start();
		await vi.waitFor(() => expect(sync.user?.id).toBe('user_1'));

		await sync.signOut();
		expect(signOutMock).toHaveBeenCalledTimes(1);
		expect(unsubscribeMock).toHaveBeenCalledTimes(1);
		expect(closeMock).toHaveBeenCalledTimes(1);
		expect(localStorage.getItem(SYNC_STATE)).toBeNull();
		expect(sync.user).toBeNull();
		expect(sync.status).toBe('off');
		expect(sync.lastAt).toBeNull();
		expect(sync.problem).toBe('');
	});

	it('closes a stale realtime client if signOut happens mid-connect', async () => {
		const { createRealtimeClient } = await import('./convex.ts');
		let resolveClient: ((value: unknown) => void) | null = null;
		vi.mocked(createRealtimeClient).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveClient = resolve;
				}) as never
		);
		getSessionMock.mockResolvedValueOnce({
			data: { user: { id: 'user_1', email: 'test@example.com', name: 'Test' } }
		});

		const { host } = makeHost(makeLibrary());
		const sync = new AccountSync(host);
		sync.start();
		await vi.waitFor(() => expect(resolveClient).not.toBeNull());

		await sync.signOut();
		const staleClose = vi.fn();
		const staleSetAuth = vi.fn();
		resolveClient!({
			setAuth: staleSetAuth,
			close: staleClose,
			query: queryMock,
			mutation: mutationMock,
			onUpdate: vi.fn()
		});

		await vi.waitFor(() => expect(staleClose).toHaveBeenCalledTimes(1));
		expect(staleSetAuth).not.toHaveBeenCalled();
	});
});
