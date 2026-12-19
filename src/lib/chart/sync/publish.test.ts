import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyChart } from '../model.ts';

const mutationMock = vi.fn();
const queryMock = vi.fn();

vi.mock('./convex.ts', async () => {
	const actual = await vi.importActual<typeof import('./convex.ts')>('./convex.ts');
	return {
		...actual,
		createHttpClient: vi.fn(async () => ({
			mutation: mutationMock,
			query: queryMock
		}))
	};
});

import { fetchRow, publishChart, unpublishChart } from './publish.ts';

const share = { id: 'share_01m5qnzqnce1vrm4awy56y2tbk' as const, secret: 's3cret', updatedAt: 1_000, auto: true };

beforeEach(() => {
	mutationMock.mockReset();
	queryMock.mockReset();
});

describe('publishChart', () => {
	it('publishes a new page with a fresh id and secret through Convex', async () => {
		mutationMock.mockResolvedValueOnce({ id: 'share_new', updatedAt: 5_000 });
		const result = await publishChart(emptyChart(), null);
		expect(result.id).toMatch(/^share_/);
		expect(result.secret.length).toBeGreaterThan(16);
		expect(result.updatedAt).toBe(5_000);
		expect(mutationMock).toHaveBeenCalledTimes(1);
	});

	it('updates an existing page with its own secret, keeping how it is set up', async () => {
		mutationMock.mockResolvedValueOnce({ id: share.id, updatedAt: 6_000 });
		const result = await publishChart(emptyChart(), share, true);
		expect(result).toEqual({ ...share, updatedAt: 6_000, notes: true });
		expect(mutationMock.mock.calls[0]![1]).toMatchObject({ id: share.id, secret: 's3cret' });
	});

	it('never sends the share itself with the page', async () => {
		mutationMock.mockResolvedValueOnce({ id: share.id, updatedAt: 1 });
		await publishChart({ ...emptyChart(), share }, share);
		const sent = JSON.parse(mutationMock.mock.calls[0]![1].data as string);
		expect(sent.share).toBeUndefined();
	});

	it('surfaces errors from Convex', async () => {
		mutationMock.mockRejectedValueOnce(new Error('wrong secret'));
		await expect(publishChart(emptyChart(), share)).rejects.toThrow('wrong secret');
	});
});

describe('unpublishChart and fetchRow', () => {
	it('removes the page via Convex mutation', async () => {
		mutationMock.mockResolvedValueOnce({ ok: true });
		await expect(unpublishChart(share)).resolves.toBeUndefined();
		expect(mutationMock.mock.calls[0]![1]).toEqual({ id: share.id, secret: share.secret });
	});

	it('fetches and parses a shared chart', async () => {
		const data = { ...emptyChart(), goal: 'Learn piano' };
		queryMock.mockResolvedValueOnce({ data: JSON.stringify(data), updatedAt: 9_000 });
		const fetched = await fetchRow(share.id);
		expect(fetched.chart?.goal).toBe('Learn piano');
		expect(fetched.updatedAt).toBe(9_000);
	});
});
