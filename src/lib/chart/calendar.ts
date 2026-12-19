import { dateKeyOf, dateKeyOffset, hasContent, pillarOfAction, weekStartKey, wordsOf, type ActionId, type ChartData, type Tool } from './model.ts';

export type DayDone = {
	id: ActionId;
	text: string;
	pillarIndex: number;
	at?: string;
	milestone: boolean;
};

export type Goal = { id: string; title: string; data: ChartData };

export type GoalDone = DayDone & { goal: string };

export type MonthDay = {
	key: string;
	day: number;
	inMonth: boolean;
	today: boolean;
	future: boolean;
	done: GoalDone[];
	goals: string[];
	pillars: number[];
};

export type Month = {
	year: number;
	/** 0 to 11, as `Date` counts. */
	month: number;
	title: string;
	weeks: MonthDay[][];
	finishedDays: number;
	finishedCount: number;
	moved: string[];
	/** Every goal with lines on it, in the order given, and how many things it finished this month. */
	byGoal: { goal: string; finished: number }[];
};

export type ProgressSummary = {
	everTicked: boolean;
	weekTicks: number;
	streak: number;
	pillarsTouched: number[];
	namedPillars: number;
	quietPillars: number[];
};

export function doneOn(data: ChartData, dateKey: string): DayDone[] {
	const log = data.days?.[dateKey];
	const out: DayDone[] = [];
	for (const id of new Set(log?.checked ?? [])) {
		const pillarIndex = pillarOfAction(data, id);
		if (pillarIndex === null) continue;
		const meta = data.meta?.[id];
		const milestone = meta?.kind === 'milestone' && meta.done === true && meta.doneAt === dateKey;
		out.push({ id, text: wordsOf(data, id) || 'A line since removed', pillarIndex, at: log?.at?.[id], milestone });
	}
	out.sort((a, b) => (a.at ?? '99').localeCompare(b.at ?? '99'));
	return out;
}

export function openedOn(data: ChartData, dateKey: string): { pillarIndex: number; tool: Tool }[] {
	const out: { pillarIndex: number; tool: Tool }[] = [];
	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		for (const tool of data.tools?.[`p${pillarIndex}`] ?? []) {
			if (tool.opened?.includes(dateKey)) out.push({ pillarIndex, tool });
		}
	}
	return out;
}

export function monthOf(goals: Goal[], year: number, month: number, now: Date = new Date()): Month {
	const first = new Date(year, month, 1, 12);
	const start = new Date(first);
	start.setDate(1 - ((first.getDay() + 6) % 7));
	const todayKey = dateKeyOf(now);
	const weeks: MonthDay[][] = [];
	const cursor = new Date(start);
	let finishedDays = 0;
	let finishedCount = 0;
	const tally = new Map<string, number>();
	do {
		const week: MonthDay[] = [];
		for (let column = 0; column < 7; column++) {
			const key = dateKeyOf(cursor);
			const inMonth = cursor.getMonth() === month && cursor.getFullYear() === year;
			const done = goals.flatMap((goal) => doneOn(goal.data, key).map((entry) => ({ ...entry, goal: goal.id })));
			const active = goals.filter((goal) => done.some((entry) => entry.goal === goal.id)).map((goal) => goal.id);
			if (inMonth && done.length > 0) {
				finishedDays += 1;
				finishedCount += done.length;
				for (const entry of done) tally.set(entry.goal, (tally.get(entry.goal) ?? 0) + 1);
			}
			const pillars = [...new Set(done.map((entry) => entry.pillarIndex))].sort((left, right) => left - right);
			week.push({ key, day: cursor.getDate(), inMonth, today: key === todayKey, future: key > todayKey, done, goals: active, pillars });
			cursor.setDate(cursor.getDate() + 1);
		}
		weeks.push(week);
	} while (cursor.getMonth() === month && cursor.getFullYear() === year);
	return {
		year,
		month,
		title: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
		weeks,
		finishedDays,
		finishedCount,
		moved: goals.filter((goal) => tally.has(goal.id)).map((goal) => goal.id),
		byGoal: goals
			.filter((goal) => tally.has(goal.id) || hasContent(goal.data))
			.map((goal) => ({ goal: goal.id, finished: tally.get(goal.id) ?? 0 }))
	};
}

export function progressSummary(goals: readonly Goal[], now: Date = new Date()): ProgressSummary {
	const today = dateKeyOf(now);
	const monday = weekStartKey(now);
	const hasTickOn = (key: string): boolean => goals.some((goal) => (goal.data.days?.[key]?.checked.length ?? 0) > 0);
	const everTicked = goals.some((goal) => Object.values(goal.data.days ?? {}).some((log) => log.checked.length > 0));

	let streak = 0;
	const cursor = new Date(now);
	if (!hasTickOn(today)) cursor.setDate(cursor.getDate() - 1);
	while (hasTickOn(dateKeyOf(cursor))) {
		streak += 1;
		cursor.setDate(cursor.getDate() - 1);
	}

	let weekTicks = 0;
	const touched = new Set<number>();
	for (let offset = 0; offset < 7; offset++) {
		const key = dateKeyOffset(-offset, now);
		if (key < monday) break;
		for (const goal of goals) {
			const done = doneOn(goal.data, key);
			weekTicks += done.length;
			for (const entry of done) touched.add(entry.pillarIndex);
		}
	}

	const single = goals.length === 1 ? goals[0]!.data : null;
	const namedPillars = single ? single.pillars.filter((pillar) => pillar.trim()).length : 0;
	const quietPillars = single
		? single.pillars.flatMap((pillar, index) => {
				if (!pillar.trim() || !(single.actions[index] ?? []).some((action) => action.trim())) return [];
				return touched.has(index) ? [] : [index];
			})
		: [];

	return {
		everTicked,
		weekTicks,
		streak,
		pillarsTouched: [...touched].sort((a, b) => a - b),
		namedPillars,
		quietPillars
	};
}

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
	const date = new Date(year, month + by, 1, 12);
	return { year: date.getFullYear(), month: date.getMonth() };
}

export function lastDoneDay(month: Month): string | null {
	const days = month.weeks.flat().filter((day) => day.inMonth && day.done.length > 0);
	return days.at(-1)?.key ?? null;
}

export function firstDoneMonth(goals: Goal[]): { year: number; month: number } | null {
	const keys = goals.flatMap((goal) =>
		Object.entries(goal.data.days ?? {})
			.filter(([, log]) => log.checked.length > 0)
			.map(([key]) => key)
	);
	if (keys.length === 0) return null;
	const [year, month] = keys.sort()[0]!.split('-').map(Number);
	return { year: year!, month: month! - 1 };
}

export function monthLine(month: Month): string {
	if (month.finishedCount === 0) return 'Nothing finished this month yet.';
	const things = month.finishedCount === 1 ? '1 thing' : `${month.finishedCount} things`;
	const days = month.finishedDays === 1 ? '1 day' : `${month.finishedDays} days`;
	return month.moved.length > 1 ? `${things} finished across ${month.moved.length} goals.` : `${things} finished on ${days}.`;
}

export function dayTitle(dateKey: string): string {
	const [year, month, day] = dateKey.split('-').map(Number);
	return new Date(year!, month! - 1, day!, 12).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export type WeekStripDay = {
	key: string;
	label: string;
	today: boolean;
	ticks: number[];
};

export function weekStrip(data: ChartData, now: Date = new Date()): WeekStripDay[] {
	const today = dateKeyOf(now);
	return Array.from({ length: 7 }, (_, index) => {
		const offset = index - 6;
		const date = new Date(now);
		date.setDate(date.getDate() + offset);
		const key = dateKeyOf(date);
		return {
			key,
			label: date.toLocaleDateString('en-US', { weekday: 'short' }),
			today: key === today,
			ticks: doneOn(data, key).map((entry) => entry.pillarIndex)
		};
	});
}
