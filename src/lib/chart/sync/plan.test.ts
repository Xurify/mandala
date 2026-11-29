import { describe, expect, it } from 'vitest';
import { A, slotted } from '../fixtures.ts';
import { emptyChart, type ChartData } from '../model.ts';
import type { ChartLibrary } from '../library.ts';
import { localChart, planChart, planSync, sumOf, type Base, type Bases, type SyncedChart } from './plan.ts';

function chart(goal: string, extra: (data: ChartData) => void = () => {}): ChartData {
	const data = slotted(emptyChart());
	data.goal = goal;
	extra(data);
	return data;
}

function synced(id: string, data: ChartData, at = 1, deletedAt?: number): SyncedChart {
	return { id, updatedAt: at, ...(deletedAt === undefined ? {} : { deletedAt }), data };
}

function base(at: number, chart: SyncedChart | null): Base {
	return { at, sum: sumOf(chart) };
}

function library(charts: SyncedChart[], activeId = charts[0]?.id ?? ''): ChartLibrary {
	return {
		activeId,
		charts: charts.filter((each) => each.deletedAt === undefined).map(({ id, updatedAt, data }) => ({ id, updatedAt, data })),
		deleted: charts.filter((each) => each.deletedAt !== undefined).map(({ id, updatedAt, deletedAt, data }) => ({ id, updatedAt, deletedAt: deletedAt!, data }))
	};
}

describe('planChart', () => {
	const id = 'chart_run';
	const run = synced(id, chart('Run a half marathon'));

	it('sends a chart the server has not seen', () => {
		expect(planChart(id, run, undefined, undefined)).toEqual({ push: { id, chart: run, expected: null } });
	});

	it('keeps an empty chart that was never synced to this device', () => {
		expect(planChart('chart_blank', synced('chart_blank', chart('')), undefined, undefined)).toEqual({});
	});

	it('does nothing when neither side moved', () => {
		expect(planChart(id, run, base(5, run), undefined)).toEqual({});
		expect(planChart(id, run, base(5, run), { id, at: 5, chart: run })).toEqual({});
	});

	it('sends an edit made here over the version it started from', () => {
		const edited = synced(id, chart('Run a full marathon'), 2);
		expect(planChart(id, edited, base(5, run), undefined).push).toEqual({ id, chart: edited, expected: 5 });
	});

	it('takes an edit made on the other device', () => {
		const there = synced(id, chart('Run a full marathon'), 2);
		expect(planChart(id, run, base(5, run), { id, at: 9, chart: there })).toEqual({ next: there, base: base(9, there) });
	});

	it('takes a chart it has never seen', () => {
		expect(planChart(id, null, undefined, { id, at: 9, chart: run })).toEqual({ next: run, base: base(9, run) });
	});

	it('only moves the base when both devices made the same edit', () => {
		const same = synced(id, chart('Run a full marathon'), 3);
		expect(planChart(id, same, base(5, run), { id, at: 9, chart: { ...same, updatedAt: 4 } })).toEqual({ base: base(9, same) });
	});

	it('keeps the chart changed last and a copy of the other when both devices changed it', () => {
		const here = synced(id, chart('Run a full marathon'), 3);
		const there = synced(id, chart('Run a half marathon', (data) => (data.pillars[0] = 'Long runs')), 4);
		expect(planChart(id, here, base(5, run), { id, at: 9, chart: there })).toEqual({ next: there, base: base(9, there), copy: here });
		const later = { ...here, updatedAt: 6 };
		expect(planChart(id, later, base(5, run), { id, at: 9, chart: there })).toEqual({
			base: base(9, there),
			push: { id, chart: later, expected: 9 },
			copy: there
		});
	});

	it('keeps an edit there as a copy when the chart was deleted here later, and no copy of the deleted side', () => {
		const binned = { ...run, deletedAt: 7 };
		const there = synced(id, chart('Run a full marathon'), 4);
		expect(planChart(id, binned, base(5, run), { id, at: 9, chart: there })).toEqual({
			base: base(9, there),
			push: { id, chart: binned, expected: 9 },
			copy: there
		});
		const later = { ...there, updatedAt: 8 };
		expect(planChart(id, binned, base(5, run), { id, at: 9, chart: later })).toEqual({ next: later, base: base(9, later) });
	});

	it('moves a chart to recently deleted on both devices, and back', () => {
		const binned = { ...run, deletedAt: 7 };
		expect(planChart(id, binned, base(5, run), undefined).push?.chart).toEqual(binned);
		expect(planChart(id, run, base(5, run), { id, at: 9, chart: binned }).next).toEqual(binned);
		expect(planChart(id, run, base(5, binned), { id, at: 9, chart: run }).next).toBeUndefined();
		expect(planChart(id, binned, base(5, binned), { id, at: 9, chart: run }).next).toEqual(run);
	});

	it('lets deleting for good win over an edit, and keeps the edit here as a copy', () => {
		const there = synced(id, chart('Run a full marathon'), 4);
		expect(planChart(id, null, base(5, run), undefined).push).toEqual({ id, chart: null, expected: 5 });
		expect(planChart(id, null, base(5, run), { id, at: 9, chart: there }).push).toEqual({ id, chart: null, expected: 9 });
		const edited = synced(id, chart('Run a full marathon'), 3);
		expect(planChart(id, edited, base(5, run), { id, at: 9, chart: null })).toEqual({ next: null, base: base(9, null), copy: edited });
		expect(planChart(id, run, base(5, run), { id, at: 9, chart: null })).toEqual({ next: null, base: base(9, null) });
	});

	it('takes a chart deleted for good off again when a stale copy brings it back', () => {
		expect(planChart(id, run, base(9, null), undefined)).toEqual({ next: null });
		expect(planChart(id, null, base(9, null), undefined)).toEqual({});
	});
});

describe('planSync', () => {
	it('adds charts from the other device and sends this one\'s, keeping the open chart', () => {
		const mine = synced('chart_mine', chart('Learn Slovak'));
		const theirs = synced('chart_theirs', chart('Learn Estonian'));
		const plan = planSync(library([mine]), {}, [{ id: 'chart_theirs', at: 9, chart: theirs }]);
		expect(plan.library.activeId).toBe('chart_mine');
		expect(plan.library.charts.map((record) => record.id).sort()).toEqual(['chart_mine', 'chart_theirs']);
		expect(plan.push.map((each) => each.id)).toEqual(['chart_mine']);
		expect(plan.bases.chart_theirs).toEqual(base(9, theirs));
	});

	it('hands back the losing side of a chart changed on both devices', () => {
		const start = synced('chart_run', chart('Run'));
		const here = synced('chart_run', chart('Run far'), 2);
		const there = synced('chart_run', chart('Run fast'), 3);
		const plan = planSync(library([here]), { chart_run: base(5, start) }, [{ id: 'chart_run', at: 9, chart: there }]);
		expect(plan.library.charts[0]!.data.goal).toBe('Run fast');
		expect(plan.copies).toEqual([here]);
		expect(plan.push).toEqual([]);
	});

	it('opens another chart when the open one was deleted on the other device', () => {
		const open = synced('chart_open', chart('Open'), 1);
		const other = synced('chart_other', chart('Other'), 2);
		const bases: Bases = { chart_open: base(5, open), chart_other: base(5, other) };
		const plan = planSync(library([open, other], 'chart_open'), bases, [{ id: 'chart_open', at: 9, chart: { ...open, deletedAt: 8 } }]);
		expect(plan.library.activeId).toBe('chart_other');
		expect(plan.library.deleted.map((record) => record.id)).toEqual(['chart_open']);
	});

	it('leaves a blank chart behind when every chart was deleted for good elsewhere', () => {
		const only = synced('chart_only', chart('Only'));
		const plan = planSync(library([only]), { chart_only: base(5, only) }, [{ id: 'chart_only', at: 9, chart: null }]);
		expect(plan.library.charts).toHaveLength(1);
		expect(plan.library.charts[0]!.data.goal).toBe('');
		expect(plan.push).toEqual([]);
	});

	it('reads a chart out of the library as it travels', () => {
		const lib = library([synced('chart_a', chart('A'), 3), synced('chart_b', chart('B'), 4, 6)]);
		expect(localChart(lib, 'chart_a')?.deletedAt).toBeUndefined();
		expect(localChart(lib, 'chart_b')?.deletedAt).toBe(6);
		expect(localChart(lib, 'chart_c')).toBeNull();
	});
});
