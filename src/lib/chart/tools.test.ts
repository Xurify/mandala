import { describe, expect, it } from 'vitest';
import { A, slotted } from './fixtures.ts';
import { ICON_MAX, dateKeyOf, emptyChart, parseChart, type ChartData, type Tool } from './model.ts';
import { byLastOpened, hostOf, sameLink, iconOf, linkIn, svgIn, newTool, opened, thumbnailOf, videoId } from './tools.ts';

const now = new Date(2026, 9, 10, 12);
const day = (offset: number) => dateKeyOf(new Date(2026, 9, 10 + offset, 12));

function chart(): ChartData {
	const data = slotted(emptyChart());
	data.goal = 'Hold a conversation in Slovak';
	data.pillars[1] = 'Listening';
	data.actions[1] = ['Watch one vlog at breakfast', 'Shadow a clip after lunch', '', '', '', '', '', ''];
	data.meta = { [A.a1_0]: { kind: 'routine' } };
	return data;
}

function tool(id: string, extra: Partial<Tool> = {}): Tool {
	return { id, url: `https://youtu.be/${id}00000000000`.slice(0, 28), title: id, ...extra };
}

describe('links', () => {
	it('reads a YouTube id from every way YouTube writes a link', () => {
		for (const url of [
			'https://youtu.be/SZaaZpKLTFE',
			'https://www.youtube.com/watch?v=SZaaZpKLTFE',
			'https://www.youtube.com/watch?feature=share&v=SZaaZpKLTFE&t=12',
			'https://www.youtube.com/shorts/SZaaZpKLTFE?feature=share',
			'https://youtube.com/embed/SZaaZpKLTFE'
		]) {
			expect(videoId(url)).toBe('SZaaZpKLTFE');
		}
		expect(videoId('https://comprehensiblerussian.com/#/home')).toBeNull();
		expect(thumbnailOf('https://youtu.be/SZaaZpKLTFE')).toBe('https://i.ytimg.com/vi/SZaaZpKLTFE/mqdefault.jpg');
		expect(thumbnailOf('https://readline.app/r/moya-devushka')).toBeNull();
	});

	it('names the site, and finds the link in a shared sentence', () => {
		expect(hostOf('https://www.lingq.com/en/learn/ru/web/reader/23800803')).toBe('lingq.com');
		expect(linkIn('Watch this! https://youtu.be/7VXq-j5Ni1g.')).toBe('https://youtu.be/7VXq-j5Ni1g');
		expect(linkIn('no link here')).toBeNull();
		expect(newTool('https://readline.app/r/moya-devushka').title).toBe('readline.app');
	});
});

describe('the shelf', () => {
	it('lists the link opened last first, then the rest as they were saved', () => {
		const tools = [tool('a', { opened: [day(-5)] }), tool('b'), tool('c', { opened: [day(-9), day(-1)] }), tool('d')];
		expect(byLastOpened(tools).map((entry) => entry.id)).toEqual(['c', 'a', 'b', 'd']);
	});

	it('marks the day a link was opened once, however often it is opened that day', () => {
		expect(opened(tool('a'), now).opened).toEqual([day(0)]);
		expect(opened(opened(tool('a'), now), now).opened).toEqual([day(0)]);
	});

	it('survives save and load, and drops what is not a tool', () => {
		const data = chart();
		data.tools = { p1: [tool('a', { opened: [day(-1)] })], p9: [tool('x')] };
		const loaded = parseChart(JSON.stringify({ ...data, tools: { ...data.tools, p2: [{ id: 'bad', url: 'not a link' }, 'junk'] } }));
		expect(loaded?.tools).toEqual({ p1: [tool('a', { opened: [day(-1)] })] });
	});

	it('gives every tool on a site the icon the person set for it', () => {
		const data = chart();
		const svg = 'data:image/svg+xml,%3Csvg%2F%3E';
		data.icons = { 'readline.app': svg };
		expect(iconOf(data, 'https://www.readline.app/moya-devushka')).toBe(svg);
		expect(iconOf(data, 'https://readline.app/other')).toBe(svg);
		expect(iconOf(data, 'https://example.com')).toBeNull();
		expect(iconOf(emptyChart(), 'https://readline.app')).toBeNull();
	});

	it('keeps icons through save and load, and drops what is not a picture', () => {
		const data = chart();
		const png = 'data:image/png;base64,iVBORw0KGgo=';
		const loaded = parseChart(
			JSON.stringify({
				...data,
				icons: {
					'Readline.app': png,
					'localhost:5173': png,
					'bad host/': png,
					'script.example': 'javascript:alert(1)',
					'html.example': 'data:text/html,<p>',
					'huge.example': `data:image/png;base64,${'A'.repeat(ICON_MAX)}`,
					'number.example': 4
				}
			})
		);
		expect(loaded?.icons).toEqual({ 'readline.app': png, 'localhost:5173': png });
		expect(parseChart(JSON.stringify({ ...data, icons: { 'a.example': 'junk' } }))?.icons).toBeUndefined();
	});

	it('finds SVG markup in a paste, and does not read its namespace as a link', () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>';
		expect(svgIn(svg)).toBe(svg);
		expect(svgIn(`<?xml version="1.0"?>\n<!-- logo -->\n${svg}\n`)).toBe(svg);
		expect(svgIn('<SVG\n  width="16">x</SVG>')).toBe('<SVG\n  width="16">x</SVG>');
		expect(svgIn('<svgfoo></svg>')).toBeNull();
		expect(svgIn('https://readline.app')).toBeNull();
		expect(linkIn(svg)).toBeNull();
		expect(linkIn('Watch this! https://youtu.be/6mCmru24BOI.')).toBe('https://youtu.be/6mCmru24BOI');
	});
});

describe('the same link twice', () => {
	it('knows one video however YouTube writes it, and one page whatever the www or the closing slash', () => {
		expect(sameLink('https://youtu.be/SZaaZpKLTFE', 'https://www.youtube.com/watch?v=SZaaZpKLTFE&t=12')).toBe(true);
		expect(sameLink('https://youtu.be/SZaaZpKLTFE', 'https://youtu.be/wzMrFFcC1BU')).toBe(false);
		expect(sameLink('https://www.Example.com/read/', 'https://example.com/read')).toBe(true);
		expect(sameLink('https://example.com/read?page=2', 'https://example.com/read?page=3')).toBe(false);
	});
});
