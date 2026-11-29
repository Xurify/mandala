import { emptyChart, hasContent, type ChartData } from '../model.ts';
import { newRecord, type ChartLibrary, type ChartRecord, type DeletedRecord } from '../library.ts';

/** One chart as it travels: live, or in recently deleted with `deletedAt`. */
export type SyncedChart = { id: string; updatedAt: number; deletedAt?: number; data: ChartData };

/** A row on the server. `chart` is null once the chart was deleted for good, so no device brings it back. */
export type RemoteRow = { id: string; at: number; chart: SyncedChart | null };

/** What this device last agreed with the server on, per chart: the row's version and a fingerprint of what it held, null once deleted for good. */
export type Base = { at: number; sum: string | null };

export type Bases = Record<string, Base>;

/** `expected` is the version this write may replace; null writes only where there is no row yet. */
export type Push = { id: string; chart: SyncedChart | null; expected: number | null };

export type ChartPlan = { next?: SyncedChart | null; push?: Push; base?: Base; copy?: SyncedChart };

export type Plan = {
	library: ChartLibrary;
	push: Push[];
	bases: Bases;
	changed: string[];
	copies: SyncedChart[];
};

export function localChart(library: ChartLibrary, id: string): SyncedChart | null {
	const live = library.charts.find((record) => record.id === id);
	if (live) return { id, updatedAt: live.updatedAt, data: live.data };
	const gone = library.deleted.find((record) => record.id === id);
	return gone ? { id, updatedAt: gone.updatedAt, deletedAt: gone.deletedAt, data: gone.data } : null;
}

/** cyrb53: a base keeps a fingerprint, not a second copy of every chart in localStorage. */
export function sumOf(chart: SyncedChart | null): string | null {
	if (!chart) return null;
	const text = JSON.stringify([chart.deletedAt ?? null, chart.data]);
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let index = 0; index < text.length; index++) {
		const code = text.charCodeAt(index);
		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function touchedAt(chart: SyncedChart): number {
	return Math.max(chart.updatedAt, chart.deletedAt ?? 0);
}

function worthKeeping(chart: SyncedChart): boolean {
	return chart.deletedAt === undefined && hasContent(chart.data);
}

/**
 * One chart. `row` is the server's, when it was read this round; without it the server still holds `base`.
 * Changed on one side, it goes to the other. Changed on both, the side changed last wins, and the other is kept as a
 * copy. Deleting for good wins over any edit.
 */
export function planChart(id: string, local: SyncedChart | null, base: Base | undefined, row: RemoteRow | undefined): ChartPlan {
	// Ids are never reused, so a chart deleted for good that shows up here again is a stale copy (another tab's).
	if (base && base.sum === null && (!row || row.at === base.at)) return local ? { next: null } : {};
	const remoteChanged = row !== undefined && row.at !== base?.at;
	const localChanged = base ? sumOf(local) !== base.sum : local !== null;
	if (!remoteChanged) {
		if (!localChanged || (!local && !base)) return {};
		if (local && !base && !local.deletedAt && !hasContent(local.data)) return {};
		return { push: { id, chart: local, expected: base?.at ?? null } };
	}
	const remote = row!;
	const seen: Base = { at: remote.at, sum: sumOf(remote.chart) };
	if (sumOf(local) === seen.sum) return { base: seen };
	if (!localChanged) return { next: remote.chart, base: seen };
	if (!local) return { base: seen, push: { id, chart: null, expected: remote.at } };
	if (!remote.chart) return { next: null, base: seen, ...(worthKeeping(local) ? { copy: local } : {}) };
	const remoteWins = touchedAt(remote.chart) > touchedAt(local);
	const loser = remoteWins ? local : remote.chart;
	const copy = worthKeeping(loser) ? { copy: loser } : {};
	if (remoteWins) return { next: remote.chart, base: seen, ...copy };
	return { base: seen, push: { id, chart: local, expected: remote.at }, ...copy };
}

export function planSync(library: ChartLibrary, bases: Bases, rows: readonly RemoteRow[]): Plan {
	const byId = new Map(rows.map((row) => [row.id, row]));
	const ids = new Set([...library.charts.map((record) => record.id), ...library.deleted.map((record) => record.id), ...Object.keys(bases), ...byId.keys()]);
	const nextBases: Bases = { ...bases };
	const changes = new Map<string, SyncedChart | null>();
	const push: Push[] = [];
	const copies: SyncedChart[] = [];
	for (const id of ids) {
		const plan = planChart(id, localChart(library, id), bases[id], byId.get(id));
		if (plan.base) nextBases[id] = plan.base;
		if (plan.next !== undefined) changes.set(id, plan.next);
		if (plan.push) push.push(plan.push);
		if (plan.copy) copies.push(plan.copy);
	}
	return { library: withCharts(library, changes), push, bases: nextBases, changed: [...changes.keys()], copies };
}

/** Puts each chart where it now belongs: live, recently deleted, or nowhere. The open chart stays this device's choice. */
export function withCharts(library: ChartLibrary, changes: ReadonlyMap<string, SyncedChart | null>): ChartLibrary {
	if (changes.size === 0) return library;
	let charts = library.charts.filter((record) => !changes.has(record.id) || isLive(changes.get(record.id)));
	let deleted = library.deleted.filter((record) => !changes.has(record.id) || isGone(changes.get(record.id)));
	for (const [id, chart] of changes) {
		if (!chart) continue;
		const data = JSON.parse(JSON.stringify(chart.data)) as ChartData;
		if (chart.deletedAt === undefined) {
			const record: ChartRecord = { id, updatedAt: chart.updatedAt, data };
			charts = charts.some((each) => each.id === id) ? charts.map((each) => (each.id === id ? record : each)) : [...charts, record];
		} else {
			const record: DeletedRecord = { id, updatedAt: chart.updatedAt, deletedAt: chart.deletedAt, data };
			deleted = deleted.some((each) => each.id === id) ? deleted.map((each) => (each.id === id ? record : each)) : [...deleted, record];
		}
	}
	if (charts.length === 0) charts = [newRecord(emptyChart())];
	const activeId = charts.some((record) => record.id === library.activeId)
		? library.activeId
		: charts.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0]!.id;
	return { activeId, charts, deleted };
}

function isLive(chart: SyncedChart | null | undefined): boolean {
	return !!chart && chart.deletedAt === undefined;
}

function isGone(chart: SyncedChart | null | undefined): boolean {
	return !!chart && chart.deletedAt !== undefined;
}
