import { buildChart, getPreset, type PresetId } from './presets/index.ts';
import type { ViewMode } from './chart.svelte.ts';
import { applyChange, dateKeyOf, finish, idOfKey, type ActionId, type ActionMeta, type ChartData, type Share, type Tool } from './model.ts';
import { newId } from './id.ts';

export type DemoId =
	| 'complete'
	| 'pillar'
	| 'borrowed'
	| 'building'
	| 'phone'
	| 'today'
	| 'calendar'
	| 'tools'
	| 'select'
	| 'shares'
	| 'account';

export type DemoSetup = {
	/** Null opens a new, empty one. */
	data: ChartData | null;
	view: ViewMode;
	focus?: string;
	copies?: number;
	startSheet?: { borrowedPreset: PresetId | null };
	/** Opened as charts of their own before `data`, so a view across charts has more than one goal. */
	others?: ChartData[];
	open?: { select: true } | { shares: true } | { sync: true };
	/** A page the chart counts as published, so the list has one to stop. */
	share?: Share;
};

export type Demo = {
	id: DemoId;
	title: string;
	group: 'Writing the chart' | 'Days and weeks' | 'Tools' | 'Your charts';
	steps: string[];
	reply?: () => string;
};

function preset(id: PresetId): ChartData {
	return buildChart(getPreset(id)!);
}

function idIn(data: ChartData, key: string): ActionId {
	return idOfKey(data, key)!;
}

function metaFor(data: ChartData, byCell: Record<string, ActionMeta>): Record<ActionId, ActionMeta> {
	return Object.fromEntries(Object.entries(byCell).map(([key, meta]) => [idIn(data, key), meta]));
}

function history(data: ChartData, now: Date, days: Record<number, { focus: string[]; checked: string[] }>): void {
	data.days = {};
	for (const back of Object.keys(days).map(Number).sort((a, b) => b - a)) {
		const date = new Date(now);
		date.setDate(now.getDate() - back);
		const dateKey = dateKeyOf(date);
		const { focus, checked } = days[back]!;
		data.days[dateKey] = { focus: focus.map((key) => idIn(data, key)), checked: [], started: focus.length > 0 };
		checked.forEach((key, index) =>
			applyChange(data, finish(data, idIn(data, key), dateKey, `0${7 + (index % 3)}:${10 + index * 7}`))
		);
	}
}

function livedIn(now: Date): ChartData {
	const data = preset('language');
	data.meta = metaFor(data, { a2_7: { kind: 'milestone' }, a0_0: { kind: 'routine' } });
	history(data, now, {
		0: { focus: ['a0_1', 'a2_0', 'a4_0'], checked: ['a1_6', 'a0_1'] },
		1: { focus: ['a0_0', 'a1_0', 'a3_2'], checked: ['a0_0', 'a1_0', 'a3_2'] },
		2: { focus: ['a5_1', 'a1_3', 'a2_2'], checked: ['a5_1', 'a2_2', 'a3_5'] },
		3: { focus: ['a0_2', 'a3_0', 'a4_1'], checked: ['a0_2', 'a3_0', 'a4_1', 'a1_1'] },
		4: { focus: ['a5_1', 'a2_3', 'a0_0'], checked: ['a2_3', 'a0_0'] },
		5: { focus: ['a1_2', 'a4_2', 'a5_1'], checked: ['a1_2', 'a4_2'] },
		9: { focus: ['a5_1'], checked: [] }
	});
	return data;
}

function inTraining(now: Date): ChartData {
	const data = preset('fitness');
	data.meta = metaFor(data, { a1_0: { kind: 'routine' } });
	history(data, now, {
		0: { focus: ['a2_1', 'a3_0'], checked: ['a1_0'] },
		2: { focus: ['a0_2', 'a6_1'], checked: ['a1_0', 'a0_2'] },
		3: { focus: ['a3_0'], checked: ['a1_0'] },
		6: { focus: ['a4_3', 'a5_0'], checked: ['a4_3', 'a5_0', 'a1_0'] }
	});
	return data;
}

function shelves(now: Date): NonNullable<ChartData['tools']> {
	const days = (count: number) =>
		Array.from({ length: count }, (_, index) => {
			const date = new Date(now);
			date.setDate(now.getDate() - index);
			return dateKeyOf(date);
		}).reverse();
	const tool = (id: string, url: string, title: string, extra: Partial<Tool> = {}): Tool => ({ id, url, title, ...extra });
	return {
		p0: [tool('t-conv', 'https://youtu.be/6mCmru24BOI', 'Jak začít a udržet konverzaci s kýmkoliv')],
		p1: [
			tool('t-easy', 'https://youtu.be/SZaaZpKLTFE', "you'll understand this video WITHOUT subtitles! | Super Easy Russian", { opened: days(3) }),
			tool('t-talk', 'https://youtu.be/wzMrFFcC1BU', "Let's Talk IN RUSSIAN! Easy Russian Listening Practice"),
			tool('t-site', 'https://comprehensiblerussian.com/#/home', 'Comprehensible Russian')
		],
		p2: [
			tool('t-car', 'https://www.youtube.com/shorts/GKoQRaUraTo', 'Car Vocabulary in Slovak', { opened: days(6) }),
			tool('t-test', 'https://youtu.be/1FWYOawIJNA', 'Are you really A2 level? Take this vocabulary test', { opened: days(1) })
		],
		p4: [
			tool('t-lingq', 'https://www.lingq.com/en/learn/ru/web/reader/23800803', 'LingQ reader'),
			tool('t-read', 'https://readline.app/r/moya-devushka', 'Moya devushka · readline')
		]
	};
}

export const DEMOS: readonly Demo[] = [
	{
		id: 'complete',
		title: 'Complete a chart',
		group: 'Writing the chart',
		steps: ['Split view opens with 72 of 73 cells filled and the cursor in the last empty action.', 'Type anything and pause (or click out). The ring redraws all eight arcs and seals.']
	},
	{
		id: 'pillar',
		title: 'Complete one pillar',
		group: 'Writing the chart',
		steps: ['Pillar 3 has one empty action left, while pillar 7 is half empty.', 'Type in the empty cell and pause: the pillar stamps complete without completing the whole chart.']
	},
	{
		id: 'borrowed',
		title: 'Write from a borrowed preset',
		group: 'Writing the chart',
		steps: ['Center-out writing opens on the pillars ring with actions ready to borrow from Fitness.']
	},
	{
		id: 'building',
		title: 'Resume a chart in progress',
		group: 'Writing the chart',
		steps: ['Three blocks are filled and one pillar is unnamed. Press Keep building above the chart.']
	},
	{
		id: 'phone',
		title: 'Chart on a phone',
		group: 'Writing the chart',
		steps: ['A full chart in View mode. Resize under 900px and tap any pillar to open its block sheet.']
	},
	{
		id: 'today',
		title: 'Today and picking focus',
		group: 'Days and weeks',
		steps: ['Today opens with routines and picked actions. Tap Adjust to use the simplified checklist picker.']
	},
	{
		id: 'calendar',
		title: 'Progress and calendar across goals',
		group: 'Days and weeks',
		steps: ['Three charts in scope: weekly progress summary at the top, monthly dots below, and pillar rings when narrowed to one goal.']
	},
	{
		id: 'tools',
		title: 'Shelves behind a pillar',
		group: 'Tools',
		steps: ['Today lists each pillar shelf sorted by last opened. Open a shelf icon to manage links or see all shelves.']
	},
	{
		id: 'select',
		title: 'Select and delete several charts',
		group: 'Your charts',
		steps: ['Opens Select charts with six charts ready to pick and delete in one batch with Undo.']
	},
	{
		id: 'shares',
		title: 'Manage published share pages',
		group: 'Your charts',
		steps: ['Opens Shared pages with a live demo share entry.']
	},
	{
		id: 'account',
		title: 'Account & Convex sync',
		group: 'Your charts',
		steps: ['Opens the Account & sync dialog for signing in with email/password or OAuth through Convex + Better Auth.']
	}
];

export function demoSetup(id: DemoId, now: Date = new Date()): DemoSetup {
	if (id === 'complete') {
		const data = preset('language');
		data.actions[7]![7] = '';
		return { data, view: 'split', focus: 'a7_7' };
	}
	if (id === 'pillar') {
		const data = preset('language');
		data.actions[2]![5] = '';
		for (let index = 4; index < 8; index++) data.actions[6]![index] = '';
		return { data, view: 'split', focus: 'a2_5' };
	}
	if (id === 'borrowed') {
		const data = preset('fitness');
		data.actions = data.actions.map((row) => row.map(() => ''));
		return { data, view: 'view', startSheet: { borrowedPreset: 'fitness' } };
	}
	if (id === 'building') {
		const data = preset('career');
		data.actions = data.actions.map((row, k) => (k < 3 ? row : row.map(() => '')));
		data.pillars[6] = '';
		return { data, view: 'view' };
	}
	if (id === 'phone') return { data: livedIn(now), view: 'view' };
	if (id === 'today') return { data: livedIn(now), view: 'today', others: [inTraining(now)] };
	if (id === 'calendar') return { data: livedIn(now), view: 'calendar', others: [inTraining(now), preset('money')] };
	if (id === 'tools') {
		const data = livedIn(now);
		data.meta = { ...data.meta, ...metaFor(data, { a1_0: { kind: 'routine' }, a1_1: { kind: 'routine' }, a2_1: { kind: 'routine' }, a4_0: { kind: 'milestone', pinned: true } }) };
		data.tools = shelves(now);
		return { data, view: 'today' };
	}
	if (id === 'select') return { data: preset('language'), view: 'view', copies: 5, open: { select: true } };
	if (id === 'shares') {
		const share: Share = { id: newId('share', now.getTime()), secret: 'demo', updatedAt: now.getTime() - 50 * 60_000, auto: true };
		return { data: preset('language'), view: 'view', open: { shares: true }, share };
	}
	return { data: livedIn(now), view: 'view', open: { sync: true } };
}

export function isDemoId(value: string | null): value is DemoId {
	return DEMOS.some((demo) => demo.id === value);
}
