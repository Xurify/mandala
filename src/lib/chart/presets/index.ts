import type { Preset, PresetId, PresetSummary } from './shape.ts';
import { career } from './career.ts';
import { fitness } from './fitness.ts';
import { health } from './health.ts';
import { language, languageConversation, languageExam, languageFamily, languageMoving } from './language.ts';
import { money } from './money.ts';
import { music } from './music.ts';
import { relationships } from './relationships.ts';
import { sideProject } from './side-project.ts';
import { study } from './study.ts';
import { writing } from './writing.ts';

export * from './shape.ts';

export const PRESETS: readonly Preset[] = [
	language,
	languageConversation,
	languageExam,
	languageMoving,
	languageFamily,
	fitness,
	career,
	money,
	study,
	sideProject,
	health,
	relationships,
	writing,
	music
];

export function listPresets(): readonly PresetSummary[] {
	return PRESETS.filter((preset) => !preset.group).map(({ id, title, goal, pillars }) => ({ id, title, goal, pillars }));
}

export function getPreset(id: string): Preset | undefined {
	return PRESETS.find((preset) => preset.id === id);
}

export function goalsOf(id: PresetId): readonly Preset[] {
	const root = getPreset(id)?.group ?? id;
	return PRESETS.filter((preset) => preset.id === root || preset.group === root);
}
