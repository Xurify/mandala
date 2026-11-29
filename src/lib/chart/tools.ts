import { newId } from './id.ts';
import { dateKeyOf, isUrl, type ChartData, type Tool } from './model.ts';

const VIDEO = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/;

export function videoId(url: string): string | null {
	return url.match(VIDEO)?.[1] ?? null;
}

export function thumbnailOf(url: string): string | null {
	const id = videoId(url);
	return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null;
}

export function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return '';
	}
}

export function iconOf(data: ChartData, url: string): string | null {
	return data.icons?.[hostOf(url)] ?? null;
}

export function svgIn(text: string): string | null {
	return text.match(/<svg[\s>][\s\S]*<\/svg>/i)?.[0] ?? null;
}

export function linkIn(text: string): string | null {
	if (svgIn(text)) return null;
	const match = text.match(/https?:\/\/[^\s<>"']+/);
	if (!match) return null;
	const url = match[0].replace(/[.,;:!?)]+$/, '');
	return isUrl(url) ? url : null;
}

export function newTool(url: string, title = ''): Tool {
	return { id: newId('tool'), url: url.trim(), title: title.trim() || hostOf(url) };
}

export function shelfOf(data: ChartData, pillarIndex: number): Tool[] {
	return data.tools?.[`p${pillarIndex}`] ?? [];
}

/** Two links are one when they play the same video, or name the same page whatever the www, the case of the host, or a closing slash. */
export function sameLink(a: string, b: string): boolean {
	const video = videoId(a);
	if (video) return video === videoId(b);
	const key = (url: string) => {
		try {
			const parsed = new URL(url.trim());
			return `${parsed.hostname.replace(/^www\./, '').toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
		} catch {
			return url.trim();
		}
	};
	return key(a) === key(b);
}

export function shelvesWith(data: ChartData, url: string): number[] {
	const out: number[] = [];
	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		if (shelfOf(data, pillarIndex).some((tool) => sameLink(tool.url, url))) out.push(pillarIndex);
	}
	return out;
}

export function toolInChart(data: ChartData, id: string): { pillarIndex: number; tool: Tool } | null {
	for (let pillarIndex = 0; pillarIndex < 8; pillarIndex++) {
		const tool = shelfOf(data, pillarIndex).find((each) => each.id === id);
		if (tool) return { pillarIndex, tool };
	}
	return null;
}

export function byLastOpened(tools: readonly Tool[]): Tool[] {
	const last = (tool: Tool) => tool.opened?.[tool.opened.length - 1] ?? '';
	return [...tools].sort((a, b) => last(b).localeCompare(last(a)));
}

export function opened(tool: Tool, now: Date = new Date()): Tool {
	const today = dateKeyOf(now);
	const days = tool.opened?.includes(today) ? tool.opened : [...(tool.opened ?? []), today].slice(-60);
	return { ...tool, opened: days };
}

/** The title a link carries, from YouTube's oEmbed (which allows the browser to ask), then noembed. Null when neither answers. */
export async function fetchTitle(url: string): Promise<string | null> {
	const ask = async (endpoint: string): Promise<string | null> => {
		try {
			const response = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
			if (!response.ok) return null;
			const body = (await response.json()) as { title?: unknown };
			return typeof body.title === 'string' && body.title.trim() ? body.title.trim() : null;
		} catch {
			return null;
		}
	};
	const encoded = encodeURIComponent(url);
	if (videoId(url)) {
		const title = await ask(`https://www.youtube.com/oembed?url=${encoded}&format=json`);
		if (title) return title;
	}
	return ask(`https://noembed.com/embed?url=${encoded}`);
}
