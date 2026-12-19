import { beforeEach, describe, expect, it, vi } from 'vitest';

const mutationMock = vi.fn();

vi.mock('./sync/convex.ts', async () => {
	const actual = await vi.importActual<typeof import('./sync/convex.ts')>('./sync/convex.ts');
	return {
		...actual,
		createHttpClient: vi.fn(async () => ({
			mutation: mutationMock,
			query: vi.fn()
		}))
	};
});

import { chart } from './chart.svelte.ts';
import { A, slotted } from './fixtures.ts';
import { emptyChart, todayKey } from './model.ts';
import { buildChart, getPreset } from './presets/index.ts';

beforeEach(() => {
	chart.data = slotted(emptyChart());
	mutationMock.mockReset();
});

describe('chart day log', () => {
	it('keeps the time of a tick and clears it when the action reopens', () => {
		chart.data.actions[0]![0] = 'Book a race';
		chart.finish(A.a0_0);
		expect(chart.todayLog.at?.[A.a0_0]).toMatch(/^\d\d:\d\d$/);
		expect(chart.data.meta?.[A.a0_0]).toMatchObject({ done: true, doneAt: todayKey() });
		chart.reopen(A.a0_0);
		expect(chart.todayLog.at).toBeUndefined();
		expect(chart.data.meta?.[A.a0_0]?.done).toBe(false);
	});

	it('sets focus for a day and marks the day started', () => {
		chart.setFocus('2026-10-05', [A.a0_0, A.a1_0]);
		expect(chart.data.days?.['2026-10-05']).toMatchObject({
			focus: [A.a0_0, A.a1_0],
			started: true
		});
	});
});

describe('chart shelves', () => {
	it('turns a pillar to its shelf, and back to its actions when a door names a cell', () => {
		chart.viewMode = 'split';
		chart.openShelf(2);
		expect(chart.face).toBe('shelf');
		chart.selectPillar(5);
		expect(chart.face).toBe('shelf');
		chart.jumpToKey(A.a5_1);
		expect(chart.face).toBe('actions');
		expect(chart.focusedKey).toBe('a5_1');
		chart.clearFocusedKey();
	});

	it('takes tools off in one slip, and its undo puts each back where it was', () => {
		chart.data = emptyChart();
		const [firstClip, secondClip, thirdClip] = ['SZaaZpKLTFE', 'wzMrFFcC1BU', 'dQw4w9WgXcQ'].map((videoId, index) =>
			chart.addTool(1, `https://youtu.be/${videoId}`, `Clip ${index + 1}`)
		);
		const site = chart.addTool(4, 'https://example.com/', 'Site');
		chart.removeTools([
			{ pillarIndex: 1, id: firstClip!.id },
			{ pillarIndex: 1, id: thirdClip!.id },
			{ pillarIndex: 4, id: site.id }
		]);
		expect(chart.data.tools?.p1?.map((tool) => tool.id)).toEqual([secondClip!.id]);
		expect(chart.data.tools?.p4).toBeUndefined();
		expect(chart.slips.at(-1)).toMatchObject({ kicker: 'Off the shelf', subject: '3 links' });
		chart.undoSlip();
		expect(chart.data.tools?.p1?.map((tool) => tool.id)).toEqual([firstClip!.id, secondClip!.id, thirdClip!.id]);
		expect(chart.data.tools?.p4?.map((tool) => tool.id)).toEqual([site.id]);
	});

	it('moves a tool to another shelf as it is', () => {
		chart.data = slotted(emptyChart());
		const clip = chart.addTool(1, 'https://youtu.be/SZaaZpKLTFE', 'Clip');
		chart.moveTools([{ pillarIndex: 1, id: clip.id }], 6);
		expect(chart.data.tools?.p1).toBeUndefined();
		expect(chart.data.tools?.p6).toEqual([{ id: clip.id, url: clip.url, title: 'Clip' }]);
	});
});

describe('chart copies', () => {
	it('copies a chart fresh: the words and setup come, the history stays behind', () => {
		chart.data = emptyChart();
		chart.data.goal = 'Read more';
		chart.data.actions[0]![0] = 'Read 10 pages at lunch';
		const action = chart.data.actionIds[0]![0]!;
		chart.setActionMeta(action, { kind: 'routine', note: 'Page 40' });
		chart.finish(action);
		chart.duplicateChart(true);
		const copy = chart.data.actionIds[0]![0]!;
		expect(copy).not.toBe(action);
		expect(chart.data.actions[0]![0]).toBe('Read 10 pages at lunch');
		expect(chart.data.meta?.[copy]).toEqual({ kind: 'routine', note: 'Page 40' });
		expect(chart.data.days).toBeUndefined();
		expect(chart.slips.at(-1)?.kicker).toBe('Duplicated');
	});

	it('names the copy, and leaves the chart it came from as it was', () => {
		chart.data = emptyChart();
		chart.data.goal = 'Reach B1 in Slovak';
		const from = chart.charts.find((item) => item.active)!.id;
		chart.duplicateChart(true, 'Reach B1 in Estonian');
		expect(chart.data.goal).toBe('Reach B1 in Estonian');
		expect(chart.charts.find((item) => item.id === from)?.title).toBe('Reach B1 in Slovak');
	});
});

describe('starting from the center', () => {
	it('follows the chart it began on, and ends when a whole chart arrives', () => {
		chart.openStartSheet('fitness');
		expect(chart.inStartSheet).toBe(true);
		expect(chart.borrowedPreset).toBe('fitness');
		chart.setText('g', 'Run a half marathon');
		chart.newChart();
		expect(chart.inStartSheet).toBe(false);
		expect(chart.borrowedPreset).toBeNull();
		chart.openStartSheet(null);
		chart.importChart(buildChart(getPreset('music')!));
		expect(chart.inStartSheet).toBe(false);
	});

	it('ends only for the chart that is starting', () => {
		chart.openStartSheet(null);
		chart.closeStartSheet();
		expect(chart.inStartSheet).toBe(false);
	});
});

describe('share pages', () => {
	const share = { id: 'share_01m5qnzqnce1vrm4awy56y2tbk' as const, secret: 's3cret', updatedAt: 1_000 };

	it('reads the page from the chart, so it is there after a reload and on a synced device', () => {
		chart.data = { ...emptyChart(), share: { ...share, auto: true } };
		expect(chart.shareId).toBe(share.id);
		expect(chart.autoShare).toBe(true);
		expect(chart.shares.map((page) => page.share.id)).toEqual([share.id]);
	});

	it('keeps the page listed when the server could not take it down', async () => {
		chart.data = { ...emptyChart(), goal: 'Shared', share };
		mutationMock.mockRejectedValueOnce(new Error('offline'));
		await expect(chart.stopSharing()).rejects.toThrow();
		expect(chart.shareId).toBe(share.id);
		mutationMock.mockResolvedValueOnce({ ok: true });
		await chart.stopSharing();
		expect(mutationMock).toHaveBeenCalledTimes(2);
		expect(chart.shareId).toBe('');
		expect(chart.shares.find((page) => page.share.id === share.id)).toBeUndefined();
	});

	it('takes the page down when its chart is deleted', async () => {
		chart.data = { ...emptyChart(), goal: 'Shared', share };
		mutationMock.mockResolvedValueOnce({ ok: true });
		const id = chart.charts.find((item) => item.active)!.id;
		chart.deleteChart(id);
		await vi.waitFor(() => expect(mutationMock).toHaveBeenCalledTimes(1));
		await vi.waitFor(() => expect(chart.shares.find((page) => page.chartId === id)).toBeUndefined());
	});

	it('stops a page of a chart that is not open, from the list', async () => {
		chart.data = { ...emptyChart(), goal: 'Shared', share };
		const from = chart.charts.find((item) => item.active)!.id;
		chart.newChart();
		expect(chart.shares.some((page) => page.chartId === from)).toBe(true);
		mutationMock.mockResolvedValueOnce({ ok: true });
		await chart.stopSharingChart(from);
		expect(mutationMock).toHaveBeenCalledTimes(1);
		expect(chart.shares.some((page) => page.chartId === from)).toBe(false);
	});

	it('leaves the page with the original when a chart is duplicated', () => {
		chart.data = { ...emptyChart(), goal: 'Shared', share };
		const from = chart.charts.find((item) => item.active)!.id;
		chart.duplicateChart();
		expect(chart.shareId).toBe('');
		expect(chart.shares.filter((page) => page.share.id === share.id).map((page) => page.chartId)).toEqual([from]);
	});
});
