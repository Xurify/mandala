import { describe, expect, it } from 'vitest';
import { DEMOS, demoSetup, isDemoId } from './demos.ts';
import { shelfOf } from './tools.ts';
import { completedBy, getByKey, idOfKey, wholeness } from './model.ts';
import { monthOf } from './calendar.ts';
import { getPreset } from './presets/index.ts';
import { countCompletedBlocks, presetActionsToLend, resumeStep } from './start.ts';

const now = new Date(2026, 9, 10, 12);

describe('demos', () => {
	it('sets up every demo on the list, and knows its ids', () => {
		for (const demo of DEMOS) {
			expect(isDemoId(demo.id)).toBe(true);
			expect(() => demoSetup(demo.id, now)).not.toThrow();
		}
		expect(isDemoId('nope')).toBe(false);
	});

	it('leaves one cell for the chart moment, with the cursor in it', () => {
		const setup = demoSetup('complete', now);
		const data = setup.data!;
		expect(getByKey(data, setup.focus!)).toBe('');
		const before = wholeness(data);
		expect(data.actions.flat().filter((action) => !action.trim())).toHaveLength(1);
		data.actions[7]![7] = 'Done';
		expect(completedBy(before, wholeness(data))).toEqual({ pillars: [7], chart: true });
	});

	it('opens a borrowed start on the ring, with actions to lend', () => {
		const setup = demoSetup('borrowed', now);
		expect(setup.startSheet).toEqual({ borrowedPreset: 'fitness' });
		expect(resumeStep(setup.data!)).toEqual({ step: 'pillars', pillar: null });
		expect(presetActionsToLend(setup.data!, getPreset('fitness'), 2)).toHaveLength(8);
	});

	it('leaves blocks to keep building, and a pillar to name', () => {
		const data = demoSetup('building', now).data!;
		expect(countCompletedBlocks(data)).toBe(3);
		expect(data.pillars[6]).toBe('');
		expect(resumeStep(data)).toEqual({ step: 'overview', pillar: null });
	});

	it('finishes a pillar without finishing the chart', () => {
		const setup = demoSetup('pillar', now);
		const data = setup.data!;
		const before = wholeness(data);
		data.actions[2]![5] = 'Done';
		expect(completedBy(before, wholeness(data))).toEqual({ pillars: [2], chart: false });
	});

	it('puts real links on shelves behind routines Today shows', () => {
		const data = demoSetup('tools', now).data!;
		expect(shelfOf(data, 1).length).toBeGreaterThan(1);
		expect(data.meta?.[idOfKey(data, 'a1_0')!]?.kind).toBe('routine');
	});

	it('opens the calendar on three goals: two that moved this month and one with nothing yet', () => {
		const setup = demoSetup('calendar', now);
		const goals = [...setup.others!, setup.data!].map((data, index) => ({ id: `g${index}`, title: data.goal, data }));
		const month = monthOf(goals, now.getFullYear(), now.getMonth(), now);
		expect(month.moved).toEqual(['g0', 'g2']);
		expect(month.byGoal.map((row) => row.finished > 0)).toEqual([true, false, true]);
		expect(month.weeks.flat().some((day) => day.goals.length === 2)).toBe(true);
	});
});
