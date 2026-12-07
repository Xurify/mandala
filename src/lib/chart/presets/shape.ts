import { emptyChart, type ChartData } from '../model.ts';

export type Eight<T> = readonly [T, T, T, T, T, T, T, T];

export const PRESET_IDS = [
	'language',
	'language-conversation',
	'language-exam',
	'language-moving',
	'language-family',
	'fitness',
	'career',
	'money',
	'study',
	'side-project',
	'health',
	'relationships',
	'writing',
	'music'
] as const;

export type PresetId = (typeof PRESET_IDS)[number];

export function isPresetId(id: unknown): id is PresetId {
	return PRESET_IDS.includes(id as PresetId);
}

export type Preset = {
	id: PresetId;
	group?: PresetId;
	variant?: string;
	title: string;
	goal: string;
	pillars: Eight<string>;
	actions: Eight<Eight<string>>;
};

export type PresetSummary = Pick<Preset, 'id' | 'title' | 'goal' | 'pillars'>;

export function buildChart(preset: Preset): ChartData {
	const data = emptyChart();
	data.goal = preset.goal;
	data.pillars = [...preset.pillars];
	data.actions = preset.actions.map((row) => [...row]);
	return data;
}
