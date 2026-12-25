import { isId, newId, type Id } from './id.ts';

export const HUES = [25, 60, 100, 150, 195, 240, 290, 345] as const;
export const POS = [
	'top left',
	'top center',
	'top right',
	'middle left',
	'middle right',
	'bottom left',
	'bottom center',
	'bottom right'
] as const;
export const CELL_COUNT = 73;
export const TEXT_MAX = 120;

export type CellInfo =
	| { type: 'goal' }
	| { type: 'pillar'; k: number }
	| { type: 'action'; k: number };

export type ActionKind = 'routine' | 'milestone';

export type ActionId = Id<'action'>;

export type ActionMeta = {
	kind: ActionKind;
	pinned?: boolean;
	done?: boolean;
	doneAt?: string;
	note?: string;
};

export type DayLog = {
	focus: ActionId[];
	checked: ActionId[];
	started?: boolean;
	/** Local time of each tick, "HH:MM". */
	at?: Record<ActionId, string>;
};

/** Out of share links and published shares. Sync takes it to your own devices. */
export type ChartBrief = {
	timeline?: string;
	situation?: string;
	focus?: string;
	constraint?: string;
};

const BRIEF_FIELDS = ['timeline', 'situation', 'focus', 'constraint'] as const;

export function parseBrief(value: unknown): ChartBrief | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const record = value as Record<string, unknown>;
	const brief: ChartBrief = {};
	for (const field of BRIEF_FIELDS) {
		const text = record[field];
		if (typeof text === 'string' && text.trim()) brief[field] = text.trim().slice(0, TEXT_MAX * 2);
	}
	return Object.keys(brief).length > 0 ? brief : undefined;
}

export type Tool = {
	id: string;
	url: string;
	title: string;
	/** Oldest first. */
	opened?: string[];
};

export type ChartData = {
	version?: number;
	goal: string;
	pillars: string[];
	actions: string[][];
	/** Each action's id, in the same places as `actions`. A line keeps its id while its words change, and gets a new one once it is cleared. */
	actionIds: ActionId[][];
	meta?: Record<ActionId, ActionMeta>;
	days?: Record<string, DayLog>;
	brief?: ChartBrief;
	/** Keyed `p0` to `p7`. */
	tools?: Record<string, Tool[]>;
	icons?: Record<string, string>;
	cleared?: Record<ActionId, ClearedAction>;
	/** The page this chart is published to, and the secret that updates or removes it. Travels only between your devices. */
	share?: Share;
};

export type Share = {
	id: Id<'share'>;
	secret: string;
	updatedAt: number;
	/** The page is published again after each edit. */
	auto?: boolean;
	/** The page carries each action's note and board notes. */
	notes?: boolean;
};

/** A line cleared from the chart that something still points at, so its days still name it, and the same words back in the same place bring it back whole. */
export type ClearedAction = { text: string; pillar: number; slot: number };

export const ICON_MAX = 96_000;

export function parseIcons(value: unknown): Record<string, string> | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const out: Record<string, string> = {};
	for (const [host, icon] of Object.entries(value as Record<string, unknown>)) {
		if (!/^[a-z0-9.-]+(?::\d+)?$/i.test(host) || typeof icon !== 'string') continue;
		if (!icon.startsWith('data:image/') || icon.length > ICON_MAX) continue;
		out[host.toLowerCase()] = icon;
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

export function parseTools(value: unknown): Record<string, Tool[]> | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const out: Record<string, Tool[]> = {};
	for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
		if (!/^p[0-7]$/.test(key) || !Array.isArray(list)) continue;
		const tools = list.flatMap((item): Tool[] => {
			if (!item || typeof item !== 'object') return [];
			const record = item as Record<string, unknown>;
			if (typeof record.id !== 'string' || typeof record.url !== 'string' || !isUrl(record.url)) return [];
			const tool: Tool = {
				id: record.id,
				url: record.url.trim(),
				title: typeof record.title === 'string' ? record.title.trim().slice(0, TEXT_MAX * 2) : ''
			};
			if (Array.isArray(record.opened)) tool.opened = record.opened.filter((day): day is string => typeof day === 'string').slice(-60);
			return [tool];
		});
		if (tools.length > 0) out[key] = tools;
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

export function parseShare(value: unknown): Share | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const record = value as Record<string, unknown>;
	if (!isId('share', record.id) || typeof record.secret !== 'string' || !record.secret) return undefined;
	if (typeof record.updatedAt !== 'number' || !Number.isFinite(record.updatedAt)) return undefined;
	const share: Share = { id: record.id, secret: record.secret, updatedAt: record.updatedAt };
	if (record.auto === true) share.auto = true;
	if (record.notes === true) share.notes = true;
	return share;
}

export const CHART_VERSION = 1;

export function emptyChart(): ChartData {
	return {
		version: CHART_VERSION,
		goal: '',
		pillars: Array.from({ length: 8 }, () => ''),
		actions: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => '')),
		actionIds: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => newId('action')))
	};
}

export function countCompletedBlocks(data: ChartData): number {
	return data.pillars.filter((name, k) => name.trim() && data.actions[k]?.every((action) => action.trim())).length;
}

export function isActionId(ref: string): ref is ActionId {
	return isId('action', ref);
}

export function idAt(data: ChartData, pillarIndex: number, slot: number): ActionId {
	return data.actionIds[pillarIndex]![slot]!;
}

export function slotOf(data: ChartData, id: ActionId): { pillarIndex: number; slot: number } | null {
	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		const slot = data.actionIds[pillarIndex]?.indexOf(id) ?? -1;
		if (slot >= 0) return { pillarIndex, slot };
	}
	return null;
}

export function keyOf(data: ChartData, id: ActionId): string | null {
	const at = slotOf(data, id);
	return at ? actionKey(at.pillarIndex, at.slot) : null;
}

export function pillarOfAction(data: ChartData, id: ActionId): number | null {
	return slotOf(data, id)?.pillarIndex ?? data.cleared?.[id]?.pillar ?? null;
}

export function wordsOf(data: ChartData, id: ActionId): string {
	const at = slotOf(data, id);
	return at ? (data.actions[at.pillarIndex]?.[at.slot] ?? '').trim() : (data.cleared?.[id]?.text ?? '');
}

export function idOfKey(data: ChartData, key: string): ActionId | null {
	const match = key.match(/^a([0-7])_([0-7])$/);
	return match ? idAt(data, Number(match[1]), Number(match[2])) : null;
}

function pointedAt(data: ChartData, id: ActionId): boolean {
	if (data.meta?.[id]) return true;
	return Object.values(data.days ?? {}).some((log) => log.focus.includes(id) || log.checked.includes(id));
}

function clearLine(data: ChartData, pillarIndex: number, slot: number, words: string): void {
	const id = idAt(data, pillarIndex, slot);
	if (pointedAt(data, id)) data.cleared = { ...data.cleared, [id]: { text: words.trim(), pillar: pillarIndex, slot } };
	data.actionIds[pillarIndex]![slot] = newId('action');
}

/** Words that come back to the place they were cleared from, as an undo does, bring their action back. */
function bringBack(data: ChartData, pillarIndex: number, slot: number, words: string): void {
	const found = Object.entries(data.cleared ?? {}).find(
		([, line]) => line.pillar === pillarIndex && line.slot === slot && line.text === words.trim()
	);
	if (!found || pointedAt(data, idAt(data, pillarIndex, slot))) return;
	const id = found[0] as ActionId;
	data.actionIds[pillarIndex]![slot] = id;
	const cleared = { ...data.cleared };
	delete cleared[id];
	data.cleared = Object.keys(cleared).length > 0 ? cleared : undefined;
}

export function idx(p: number): number {
	return p < 4 ? p : p - 1;
}

export function blockOfK(k: number): number {
	return k < 4 ? k : k + 1;
}

export function info(b: number, c: number): CellInfo {
	if (b === 4 && c === 4) return { type: 'goal' };
	if (b === 4) return { type: 'pillar', k: idx(c) };
	if (c === 4) return { type: 'pillar', k: idx(b) };
	return { type: 'action', k: idx(b) };
}

export function cellKey(b: number, c: number): string {
	const i = info(b, c);
	if (i.type === 'goal') return 'g';
	if (i.type === 'pillar') return `p${i.k}`;
	return `a${i.k}_${idx(c)}`;
}

export function actionKey(k: number, j: number): string {
	return `a${k}_${j}`;
}

export function allKeys(): string[] {
	const out = ['g'];
	for (let k = 0; k < 8; k++) out.push(`p${k}`);
	for (let k = 0; k < 8; k++) {
		for (let j = 0; j < 8; j++) out.push(`a${k}_${j}`);
	}
	return out;
}

export function kOfKey(key: string): number {
	if (key === 'g') return -1;
	return key.charAt(0) === 'p' ? Number(key.slice(1)) : Number(key.slice(1).split('_')[0]);
}

/**
 * A copy, with a new id for every action and everything that points at one moved over. A chart that arrives
 * as a new one (a duplicate, an import, a share) gets its own ids, so no two charts hold the same action.
 */
export function blockOfKey(key: string): number {
	return key === 'g' ? 4 : blockOfK(kOfKey(key));
}

export function withNewIds(data: ChartData): ChartData {
	const ids = new Map<ActionId, ActionId>();
	const swap = (id: ActionId): ActionId => {
		let next = ids.get(id);
		if (!next) {
			next = newId('action');
			ids.set(id, next);
		}
		return next;
	};
	const list = (values: ActionId[] | undefined) => values?.map(swap);
	const keyed = <T>(record: Record<ActionId, T> | undefined) =>
		record ? (Object.fromEntries(Object.entries(record).map(([id, value]) => [swap(id as ActionId), value])) as Record<ActionId, T>) : undefined;
	const copy = parseChart(JSON.stringify(data)) ?? emptyChart();
	// A copy is a new chart: a page published from the original stays the original's.
	delete copy.share;
	return {
		...copy,
		actionIds: copy.actionIds.map((row) => row.map(swap)),
		meta: keyed(copy.meta),
		cleared: keyed(copy.cleared),
		days: copy.days
			? Object.fromEntries(
					Object.entries(copy.days).map(([dateKey, log]) => [
						dateKey,
						{
							...log,
							focus: list(log.focus)!,
							checked: list(log.checked)!,
							at: keyed(log.at)
						}
					])
				)
			: undefined
	};
}

/** A cell (`g`, `p{k}`, `a{k}_{j}`) or an action's id. */
export type Ref = string;

export function getByKey(data: ChartData, ref: Ref): string {
	const key = isActionId(ref) ? keyOf(data, ref) : ref;
	if (!key) return '';
	if (key === 'g') return data.goal;
	if (key.charAt(0) === 'p') return data.pillars[Number(key.slice(1))] ?? '';
	const [k, j] = key.slice(1).split('_').map(Number);
	return data.actions[k]?.[j] ?? '';
}

/** Clearing an action's words clears the action: the line gets a new id, and what pointed at the old one stays with it. */
export function setByKey(data: ChartData, ref: Ref, value: string): void {
	const key = isActionId(ref) ? keyOf(data, ref) : ref;
	if (!key) return;
	const v = value.slice(0, TEXT_MAX);
	if (key === 'g') {
		data.goal = v;
		return;
	}
	if (key.charAt(0) === 'p') {
		data.pillars[Number(key.slice(1))] = v;
		return;
	}
	const [k, j] = key.slice(1).split('_').map(Number);
	const row = data.actions[k!];
	if (!row || j === undefined) return;
	const before = row[j] ?? '';
	row[j] = v;
	if (before.trim() && !v.trim()) clearLine(data, k!, j, before);
	else if (v.trim() && data.cleared) bringBack(data, k!, j, v);
}

export function labelOfKey(data: ChartData, ref: Ref): string {
	if (isActionId(ref)) {
		const pillarIndex = pillarOfAction(data, ref);
		return pillarIndex === null ? 'A cleared line' : data.pillars[pillarIndex]?.trim() || `Pillar ${pillarIndex + 1}`;
	}
	const key = ref;
	if (key === 'g') return 'Goal';
	const k = kOfKey(key);
	if (key.charAt(0) === 'p') return `Pillar ${k + 1}`;
	return data.pillars[k]?.trim() || `Pillar ${k + 1}`;
}

export function describe(b: number, c: number): string {
	const i = info(b, c);
	if (i.type === 'goal') return 'Goal';
	if (i.type === 'pillar') return `Pillar ${i.k + 1}`;
	return `Pillar ${i.k + 1} action ${idx(c) + 1}`;
}

export type Milestones = {
	goalSet: boolean;
	pillarsCount: number;
	actionsCount: number;
	pillarActionCounts: number[];
	completedPillarsCount: number;
};

export function wholeness(data: ChartData): { pillars: boolean[]; chart: boolean } {
	const pillars = [0, 1, 2, 3, 4, 5, 6, 7].map(
		(pillarIndex) =>
			(data.pillars[pillarIndex] ?? '').trim() !== '' &&
			Array.from({ length: 8 }, (_, actionIndex) => data.actions[pillarIndex]?.[actionIndex] ?? '').every((action) => action.trim() !== '')
	);
	return { pillars, chart: data.goal.trim() !== '' && pillars.every(Boolean) };
}

export function completedBy(
	before: { pillars: boolean[]; chart: boolean },
	after: { pillars: boolean[]; chart: boolean }
): { pillars: number[]; chart: boolean } {
	return {
		pillars: after.pillars.flatMap((whole, pillarIndex) => (whole && !before.pillars[pillarIndex] ? [pillarIndex] : [])),
		chart: after.chart && !before.chart
	};
}

export function progressMilestones(data: ChartData): Milestones {
	const goalSet = data.goal.trim() !== '';
	let pillarsCount = 0;
	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		if ((data.pillars[pillarIndex] ?? '').trim() !== '') pillarsCount++;
	}

	const pillarActionCounts: number[] = [];
	let actionsCount = 0;
	let completedPillarsCount = 0;

	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		let currentPillarActions = 0;
		for (let actionIndex = 0; actionIndex < 8; actionIndex++) {
			const actionText = data.actions[pillarIndex]?.[actionIndex]?.trim() ?? '';
			if (actionText !== '') {
				currentPillarActions++;
			}
		}
		pillarActionCounts.push(currentPillarActions);
		actionsCount += currentPillarActions;
		if (currentPillarActions === 8) {
			completedPillarsCount++;
		}
	}

	return {
		goalSet,
		pillarsCount,
		actionsCount,
		pillarActionCounts,
		completedPillarsCount
	};
}

export function filledCount(data: ChartData): number {
	let count = 0;
	for (const key of allKeys()) {
		if (getByKey(data, key).trim()) count++;
	}
	return count;
}

export function searchHits(data: ChartData, query: string): string[] {
	const trimmedQuery = query.trim().toLowerCase();
	if (!trimmedQuery) return [];
	return allKeys().filter((key) => getByKey(data, key).toLowerCase().includes(trimmedQuery));
}

export function hasContent(data: ChartData): boolean {
	if (data.goal.trim()) return true;
	if (data.pillars.some((pillar) => pillar.trim())) return true;
	return data.actions.some((row) => row.some((action) => action.trim()));
}

export function parseChart(raw: string): ChartData | null {
	try {
		const parsedObject = JSON.parse(raw) as unknown;
		if (!parsedObject || typeof parsedObject !== 'object') return null;
		const record = parsedObject as Record<string, unknown>;
		// A newer version's chart would lose what this one does not know, and be written back without it.
		if (typeof record.version === 'number' && record.version > CHART_VERSION) return null;
		if (typeof record.goal !== 'string') return null;
		if (!Array.isArray(record.pillars) || record.pillars.length !== 8) return null;
		if (!record.pillars.every((pillar) => typeof pillar === 'string')) return null;
		if (!Array.isArray(record.actions) || record.actions.length !== 8) return null;
		if (
			!record.actions.every(
				(row) =>
					Array.isArray(row) &&
					row.length === 8 &&
					row.every((action) => typeof action === 'string')
			)
		) {
			return null;
		}

		const actionIds = parseActionIds(record.actionIds);
		return {
			version: CHART_VERSION,
			goal: record.goal,
			pillars: record.pillars as string[],
			actions: record.actions as string[][],
			actionIds,
			meta: parseMeta(record.meta),
			days: parseDays(record.days),
			brief: parseBrief(record.brief),
			tools: parseTools(record.tools),
			icons: parseIcons(record.icons),
			cleared: parseCleared(record.cleared, new Set(actionIds.flat())),
			share: parseShare(record.share)
		};
	} catch {
		return null;
	}
}

/** A chat app's reply has no ids, so a place without a readable one gets a new one. */
function parseActionIds(value: unknown): ActionId[][] {
	const seen = new Set<string>();
	const rows = Array.isArray(value) ? value : [];
	return Array.from({ length: 8 }, (_, pillarIndex) => {
		const row: unknown[] = Array.isArray(rows[pillarIndex]) ? rows[pillarIndex] : [];
		return Array.from({ length: 8 }, (_, slot) => {
			const id = row[slot];
			if (!isId('action', id) || seen.has(id)) return newId('action');
			seen.add(id);
			return id;
		});
	});
}

function parseActionIdList(value: unknown): ActionId[] {
	if (!Array.isArray(value)) return [];
	return [...new Set(value.filter((item): item is ActionId => isId('action', item)))];
}

function parseDays(value: unknown): Record<string, DayLog> | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const out: Record<string, DayLog> = {};
	for (const [dateKey, entry] of Object.entries(value as Record<string, unknown>)) {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) || !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
		const record = entry as Record<string, unknown>;
		const log: DayLog = {
			focus: parseActionIdList(record.focus),
			checked: parseActionIdList(record.checked)
		};
		if (record.started === true) log.started = true;
		if (record.at && typeof record.at === 'object' && !Array.isArray(record.at)) {
			const atEntries = Object.entries(record.at as Record<string, unknown>).filter(
				(pair): pair is [ActionId, string] =>
					isId('action', pair[0]) && typeof pair[1] === 'string' && /^\d{2}:\d{2}$/.test(pair[1])
			);
			if (atEntries.length > 0) log.at = Object.fromEntries(atEntries);
		}
		out[dateKey] = log;
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

function parseMeta(value: unknown): Record<ActionId, ActionMeta> | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
	const entries = Object.entries(value as Record<string, unknown>).filter(
		(entry): entry is [ActionId, ActionMeta] =>
			isId('action', entry[0]) && !!entry[1] && typeof entry[1] === 'object' && !Array.isArray(entry[1])
	);
	return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function parseCleared(value: unknown, live: ReadonlySet<string>): Record<ActionId, ClearedAction> | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const out: Record<ActionId, ClearedAction> = {};
	for (const [id, line] of Object.entries(value as Record<string, unknown>)) {
		if (!isId('action', id) || live.has(id) || !line || typeof line !== 'object') continue;
		const { text, pillar, slot } = line as Record<string, unknown>;
		if (typeof text !== 'string' || !isPlace(pillar) || !isPlace(slot)) continue;
		out[id] = { text: text.slice(0, TEXT_MAX), pillar, slot };
	}
	return Object.keys(out).length > 0 ? out : undefined;
}

function isPlace(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= 0 && (value as number) < 8;
}

export function parseText(raw: string): ChartData | null {
	if (!raw || typeof raw !== 'string') return null;
	const trimmed = raw.trim();
	if (!trimmed) return null;

	if (trimmed.startsWith('{') || (trimmed.includes('{') && trimmed.includes('}'))) {
		const jsonParsed = parseChart(trimmed);
		if (jsonParsed) return jsonParsed;

		const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
		const candidateText = fencedMatch?.[1]?.trim() ?? trimmed;
		const startIndex = candidateText.indexOf('{');
		const endIndex = candidateText.lastIndexOf('}');
		if (startIndex >= 0 && endIndex > startIndex) {
			const candidateParsed = parseChart(candidateText.slice(startIndex, endIndex + 1));
			if (candidateParsed) return candidateParsed;
		}
	}

	const isIgnoredPlaceholder = (value: string): boolean => {
		const normalized = value.trim().toLowerCase();
		return (
			normalized === '(not set)' ||
			normalized === '(unnamed)' ||
			normalized === '(empty)'
		);
	};

	const sanitizeEntry = (value: string): string => {
		if (isIgnoredPlaceholder(value)) return '';
		return value.replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
	};

	const lines = trimmed.split(/\r?\n/);
	const data = emptyChart();

	let currentPillarIndex = -1;
	let nextAvailablePillarIndex = 0;
	let foundExplicitStructure = false;

	for (const originalLine of lines) {
		const trimmedLine = originalLine.trim();
		if (!trimmedLine) continue;

		const goalMatch = trimmedLine.match(/^(?:#+\s*)?(?:goal|aim|target)\s*[:=\-]\s*(.*)$/i);
		if (goalMatch) {
			data.goal = sanitizeEntry(goalMatch[1] ?? '');
			foundExplicitStructure = true;
			currentPillarIndex = -1;
			continue;
		}

		if (currentPillarIndex < 0 && trimmedLine.startsWith('# ')) {
			data.goal = sanitizeEntry(trimmedLine.slice(2));
			foundExplicitStructure = true;
			continue;
		}

		const pillarPrefixMatch = trimmedLine.match(
			/^(?:#+\s*)?pillar\s*(?:(\d+)\b)?\s*[:.\-]?\s*(.*)$/i
		);
		const markdownHeadingMatch = !pillarPrefixMatch
			? trimmedLine.match(/^##+\s*(?:(\d+)\s*[:.)\-]\s*)?(.*)$/)
			: null;

		if (pillarPrefixMatch || markdownHeadingMatch) {
			const numberString = pillarPrefixMatch
				? pillarPrefixMatch[1]
				: markdownHeadingMatch?.[1];
			const titleString = pillarPrefixMatch
				? pillarPrefixMatch[2]
				: markdownHeadingMatch?.[2];

			let targetPillarIndex: number;
			if (numberString) {
				const parsedNumber = parseInt(numberString, 10);
				if (parsedNumber >= 1 && parsedNumber <= 8) {
					targetPillarIndex = parsedNumber - 1;
				} else {
					targetPillarIndex = Math.min(nextAvailablePillarIndex, 7);
				}
			} else {
				targetPillarIndex = Math.min(nextAvailablePillarIndex, 7);
			}

			currentPillarIndex = targetPillarIndex;
			nextAvailablePillarIndex = Math.max(nextAvailablePillarIndex, targetPillarIndex + 1);

			const cleanedTitle = sanitizeEntry(titleString ?? '');
			if (cleanedTitle) {
				data.pillars[currentPillarIndex] = cleanedTitle;
			}
			foundExplicitStructure = true;
			continue;
		}

		const numberedPillarMatch = originalLine.match(/^(\d+)\s*[:.)\-]\s+(.+)$/);
		if (
			numberedPillarMatch &&
			(currentPillarIndex < 0 ||
				(data.actions[currentPillarIndex]?.filter(Boolean).length ?? 0) >= 8)
		) {
			const parsedNumber = parseInt(numberedPillarMatch[1] ?? '', 10);
			if (parsedNumber >= 1 && parsedNumber <= 8) {
				currentPillarIndex = parsedNumber - 1;
				nextAvailablePillarIndex = Math.max(nextAvailablePillarIndex, currentPillarIndex + 1);
				const cleanedTitle = sanitizeEntry(numberedPillarMatch[2] ?? '');
				if (cleanedTitle) {
					data.pillars[currentPillarIndex] = cleanedTitle;
				}
				foundExplicitStructure = true;
				continue;
			}
		}

		if (currentPillarIndex >= 0 && currentPillarIndex < 8) {
			const bulletMatch = trimmedLine.match(/^(?:[-*•+—]|(?:\d+[.)]|\(\d+\)|\[\d+\]))\s+(.*)$/);
			const rawAction = bulletMatch ? bulletMatch[1]! : trimmedLine;
			const cleanedAction = sanitizeEntry(rawAction);

			const actionRow = data.actions[currentPillarIndex]!;
			const emptySlotIndex = actionRow.findIndex((action) => action === '');
			if (emptySlotIndex >= 0 && emptySlotIndex < 8) {
				actionRow[emptySlotIndex] = cleanedAction;
			}
			foundExplicitStructure = true;
		}
	}

	if (!foundExplicitStructure) {
		return null;
	}

	if (
		!data.goal.trim() &&
		!data.pillars.some((pillar) => pillar.trim()) &&
		!data.actions.some((row) => row.some((action) => action.trim()))
	) {
		return null;
	}

	return data;
}

export function exportJson(data: ChartData): string {
	return JSON.stringify(data, null, 2);
}

export function exportFilename(data: ChartData): string {
	const sanitizedGoal = data.goal
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '');
	return sanitizedGoal ? `mandala-${sanitizedGoal}.json` : 'mandala-chart.json';
}

export function exportText(data: ChartData): string {
	const lines: string[] = [];
	lines.push(`Goal: ${data.goal.trim() || '(not set)'}`);
	data.pillars.forEach((pillarText, pillarIndex) => {
		const actions = data.actions[pillarIndex]!
			.map((action) => action.trim())
			.filter(Boolean);
		if (!pillarText.trim() && !actions.length) return;
		lines.push('');
		lines.push(`Pillar ${pillarIndex + 1}: ${pillarText.trim() || '(unnamed)'}`);
		actions.forEach((action) => lines.push(`  - ${action.trim()}`));
	});
	return lines.join('\n');
}

export function dateKeyOf(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export function clockOf(date: Date): string {
	return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function todayKey(): string {
	return dateKeyOf(new Date());
}

export function dateKeyOffset(offset: number, base: Date = new Date()): string {
	const date = new Date(base);
	date.setDate(date.getDate() + offset);
	return dateKeyOf(date);
}

export function weekStartKey(date: Date = new Date()): string {
	const dayOfWeek = date.getDay();
	const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
	const monday = new Date(date);
	monday.setDate(date.getDate() - daysToMonday);
	const year = monday.getFullYear();
	const month = String(monday.getMonth() + 1).padStart(2, '0');
	const day = String(monday.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export function isRoutine(meta: ActionMeta | undefined): boolean {
	return meta?.kind === 'routine';
}

export function isOpenFocus(meta: ActionMeta | undefined): boolean {
	if (isRoutine(meta)) return false;
	if (meta?.kind === 'milestone' && meta.done) return false;
	return true;
}

export function getMeta(data: ChartData, id: ActionId): ActionMeta | undefined {
	return data.meta?.[id];
}

export function setMeta(data: ChartData, id: ActionId, patch: Partial<ActionMeta>): void {
	if (!data.meta) data.meta = {};
	const existing = data.meta[id];
	if (existing) {
		Object.assign(existing, patch);
	} else {
		data.meta[id] = patch as ActionMeta;
	}
}

export function getDayLog(data: ChartData, dateKey: string): DayLog {
	return data.days?.[dateKey] ?? { focus: [], checked: [] };
}

export type DoneChange = {
	meta: Record<ActionId, Partial<ActionMeta>>;
	days: Record<string, DayLog>;
};

export function finishedOn(data: ChartData, id: ActionId, dateKey: string): boolean {
	if (data.days?.[dateKey]?.checked.includes(id)) return true;
	const meta = data.meta?.[id];
	return !isRoutine(meta) && meta?.done === true && meta.doneAt === dateKey;
}

function editDay(change: DoneChange, data: ChartData, dateKey: string, edit: (log: DayLog) => DayLog): void {
	const current = change.days[dateKey] ?? data.days?.[dateKey] ?? { focus: [], checked: [] };
	change.days[dateKey] = edit(current);
}

function tickDay(id: ActionId, time: string): (log: DayLog) => DayLog {
	return (log) => ({
		...log,
		checked: log.checked.includes(id) ? log.checked : [...log.checked, id],
		at: log.at?.[id] ? log.at : { ...log.at, [id]: time }
	});
}

function untickDay(id: ActionId): (log: DayLog) => DayLog {
	return (log) => {
		const at = { ...log.at };
		delete at[id];
		return {
			...log,
			checked: log.checked.filter((each) => each !== id),
			at: Object.keys(at).length > 0 ? at : undefined
		};
	};
}

/** A plain action becomes a milestone, so once done it leaves Today's picks. */
export function finish(
	data: ChartData,
	id: ActionId,
	today: string = todayKey(),
	time: string = clockOf(new Date())
): DoneChange {
	const change: DoneChange = { meta: {}, days: {} };
	const meta = data.meta?.[id];
	if (!isRoutine(meta) && !(meta?.done && meta.doneAt === today)) {
		change.meta[id] = { kind: meta?.kind ?? 'milestone', done: true, doneAt: today };
		if (meta?.done && meta.doneAt) editDay(change, data, meta.doneAt, untickDay(id));
	}
	editDay(change, data, today, tickDay(id, time));
	return change;
}

export function reopen(data: ChartData, id: ActionId, today: string = todayKey()): DoneChange {
	const change: DoneChange = { meta: {}, days: {} };
	const meta = data.meta?.[id];
	if (isRoutine(meta)) {
		editDay(change, data, today, untickDay(id));
	} else if (meta?.done) {
		change.meta[id] = { done: false, doneAt: undefined };
		if (meta.doneAt) editDay(change, data, meta.doneAt, untickDay(id));
	}
	return change;
}

export function applyChange(data: ChartData, change: DoneChange): boolean {
	const days = Object.keys(change.days);
	if (Object.keys(change.meta).length === 0 && days.length === 0) return false;
	for (const [id, patch] of Object.entries(change.meta)) setMeta(data, id as ActionId, patch);
	if (days.length > 0) data.days = { ...data.days, ...change.days };
	return true;
}

export function leftToday(data: ChartData, today: string = todayKey()): number {
	const focus = new Set(data.days?.[today]?.focus ?? []);
	let left = 0;
	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		for (let slot = 0; slot < 8; slot++) {
			if (!(data.actions[pillarIndex]?.[slot] ?? '').trim()) continue;
			const id = idAt(data, pillarIndex, slot);
			const meta = data.meta?.[id];
			if (isRoutine(meta)) {
				if (!finishedOn(data, id, today)) left += 1;
			} else if (focus.has(id) && isOpenFocus(meta) && !finishedOn(data, id, today)) {
				left += 1;
			}
		}
	}
	return left;
}

export function pillarActivityLast7(data: ChartData, now: Date = new Date()): number[] {
	const counts = Array.from({ length: 8 }, () => 0);
	if (!data.days) return counts;

	for (let offset = 0; offset < 7; offset++) {
		const dateKey = dateKeyOffset(-offset, now);
		const log: DayLog | undefined = data.days[dateKey];
		if (!log) continue;

		for (const id of new Set([...log.focus, ...log.checked])) {
			const pillarIndex = pillarOfAction(data, id);
			if (pillarIndex !== null) counts[pillarIndex]!++;
		}
	}
	return counts;
}

export function isUrl(value: string): boolean {
	return /^https?:\/\//i.test(value.trim());
}
