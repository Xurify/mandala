import { makeFunctionReference, type FunctionReference } from 'convex/server';

export type RemoteChartRow = {
	id: string;
	at: number;
	updatedAt: number;
	deletedAt?: number;
	data: string | null;
};

export type UpsertResult =
	| { ok: true; at: number }
	| { ok: false; row: RemoteChartRow | null };

export type AuthUser = {
	id: string;
	email: string;
	name: string;
};

export type AuthProviders = {
	google: boolean;
	github: boolean;
};

export const refs = {
	chartsList: makeFunctionReference<'query', Record<string, never>, RemoteChartRow[]>('charts:list'),
	chartsUpsert: makeFunctionReference<
		'mutation',
		{ id: string; updatedAt: number; deletedAt?: number; data: string | null; expected: number | null },
		UpsertResult
	>('charts:upsert'),
	sharesGet: makeFunctionReference<'query', { id: string }, { data: string; updatedAt: number } | null>('shares:get'),
	sharesUpsert: makeFunctionReference<'mutation', { id: string; secret: string; data: string }, { id: string; updatedAt: number }>(
		'shares:upsert'
	),
	sharesRemove: makeFunctionReference<'mutation', { id: string; secret: string }, { ok: true }>('shares:remove'),
	authProviders: makeFunctionReference<'query', Record<string, never>, AuthProviders>('auth:authProviders')
} satisfies Record<string, FunctionReference<'query' | 'mutation'>>;

export function convexUrl(): string | null {
	const raw = (import.meta.env.PUBLIC_CONVEX_URL as string | undefined)?.trim();
	return raw ? raw.replace(/\/+$/, '') : null;
}

export function isConvexConfigured(): boolean {
	return convexUrl() !== null;
}

export async function createHttpClient() {
	const url = convexUrl();
	if (!url) throw new Error('Convex is not configured yet. Set PUBLIC_CONVEX_URL to enable cloud features.');
	const { ConvexHttpClient } = await import('convex/browser');
	return new ConvexHttpClient(url);
}

export async function createRealtimeClient() {
	const url = convexUrl();
	if (!url) throw new Error('Convex is not configured yet.');
	const { ConvexClient } = await import('convex/browser');
	return new ConvexClient(url);
}

export async function createBrowserAuthClient() {
	const [{ createAuthClient }, { convexClient }] = await Promise.all([
		import('better-auth/client'),
		import('@convex-dev/better-auth/client/plugins')
	]);
	const baseURL = typeof window === 'undefined' ? '' : window.location.origin;
	return createAuthClient({
		baseURL,
		plugins: [convexClient()]
	});
}
