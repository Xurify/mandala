import { newId } from '../id.ts';
import { parseChart, type ChartData, type Share } from '../model.ts';
import { forSharing } from '../share.ts';
import { createHttpClient, refs } from './convex.ts';

export function shareUrl(id: string): string {
	const origin = typeof location === 'undefined' ? '' : location.origin;
	return `${origin}/s/${id}`;
}

function newSecret(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(24));
	return Array.from(bytes, (byte) => byte.toString(36).padStart(2, '0')).join('');
}

/**
 * Publishes the chart to its page, or to a new one when it has none. The share that comes back is the chart's
 * to keep (`data.share`): the secret in it is what lets any of the person's devices update or remove the page.
 */
export async function publishChart(data: ChartData, existing: Share | null, notes = false): Promise<Share> {
	const id = existing?.id ?? newId('share');
	const secret = existing?.secret ?? newSecret();
	const client = await createHttpClient();
	const stored = await client.mutation(refs.sharesUpsert, {
		id,
		secret,
		data: JSON.stringify(forSharing(data, { notes }))
	});
	return { ...existing, id, secret, updatedAt: stored.updatedAt, ...(notes ? { notes: true } : { notes: undefined }) };
}

/** Removes the page. A page already gone counts as removed. */
export async function unpublishChart(share: Pick<Share, 'id' | 'secret'>): Promise<void> {
	const client = await createHttpClient();
	await client.mutation(refs.sharesRemove, { id: share.id, secret: share.secret });
}

export type FetchedRow = { chart: ChartData | null; updatedAt: number | null; unchanged: boolean };

export async function fetchRow(id: string): Promise<FetchedRow> {
	const client = await createHttpClient();
	const payload = await client.query(refs.sharesGet, { id });
	if (!payload) return { chart: null, updatedAt: null, unchanged: false };
	const chart = parseChart(payload.data);
	if (!chart) throw new Error('This chart cannot be read here. It may come from a newer version of Mandala.');
	return { chart, updatedAt: payload.updatedAt, unchanged: false };
}

export const fetchShare = fetchRow;
