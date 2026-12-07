import { twMerge } from 'tailwind-merge';
import { tv as tvLite } from 'tailwind-variants/lite';

type Classes = string | undefined;

const tv = ((...args: Parameters<typeof tvLite>) => {
	const component = tvLite(...args);
	const merge = (classes: Classes): Classes => (classes ? twMerge(classes) : classes);
	const merged = (props?: Record<string, unknown>) => {
		const result: unknown = component(props as never);
		if (typeof result !== 'object' || result === null) return merge(result as Classes);
		return Object.fromEntries(
			Object.entries(result).map(([slot, render]) => [slot, (slotProps?: unknown) => merge((render as (slotProps?: unknown) => Classes)(slotProps))])
		);
	};
	return Object.assign(merged, component);
}) as typeof tvLite;

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

export const fieldInk = 'field-ink h-[42px] w-full rounded-full text-base';

export const textField = `${fieldInk} px-4`;

export const textArea =
	'field-ink w-full resize-y rounded-[20px] px-4 py-3 text-[0.9rem] leading-[1.45] max-[900px]:text-base coarse:text-base';

export const button = tv({
	base: `inline-flex cursor-pointer appearance-none items-center justify-center gap-2 rounded-full border-0 py-0 font-sans font-[560] [font-synthesis:none] tracking-[-0.005em] whitespace-nowrap no-underline transition-[color,scale] duration-150 ease-ui active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 ${focus}`,
	variants: {
		variant: {
			primary:
				'shadow-press text-on-accent bg-accent hover:bg-accent-hover focus-visible:bg-accent-hover',
			soft: 'text-text bg-soft hover:bg-soft-hover focus-visible:bg-soft-hover',
			ghost:
				'text-muted hover:text-text focus-visible:text-text hover:bg-sunken focus-visible:bg-sunken dark:hover:bg-soft dark:focus-visible:bg-soft',
			danger:
				'text-danger hover:bg-danger-wash focus-visible:bg-danger-wash'
		},
		size: {
			md: 'min-h-[42px] px-[18px] text-[0.9rem]/none',
			sm: 'min-h-[34px] gap-1.5 px-3.5 text-[0.84rem]/none coarse:min-h-[44px]'
		}
	},
	defaultVariants: { variant: 'primary', size: 'md' }
});

export const splitButton = tv({
	slots: {
		wrap: 'inline-flex items-stretch gap-px',
		main: 'rounded-e-[6px]',
		toggle: 'rounded-s-[6px] px-0'
	},
	variants: {
		size: {
			md: { toggle: 'w-[38px]' },
			sm: { toggle: 'w-8' }
		}
	},
	defaultVariants: { size: 'md' }
});

export const iconButton = tv({
	base: `inline-flex size-[42px] shrink-0 cursor-pointer appearance-none items-center justify-center rounded-full border-0 p-0 text-text transition-[color,scale] duration-150 ease-ui hover:bg-sunken aria-expanded:bg-sunken active:scale-[0.94] disabled:pointer-events-none disabled:opacity-30 aria-disabled:pointer-events-none aria-disabled:opacity-30 ${focus}`
});

export const segmented = tv({
	slots: {
		group: 'relative inline-flex w-fit gap-0.5 self-start rounded-full bg-sunken p-[3px]',
		option: `relative z-[1] inline-flex cursor-pointer appearance-none items-center gap-1.5 rounded-full border-0 py-0 font-sans font-[560] text-muted transition-[color,scale] duration-150 ease-ui hover:text-text active:scale-[0.96] aria-pressed:text-text aria-selected:text-text ${focus}`
	},
	variants: {
		size: {
			md: { option: 'min-h-[34px] px-4 text-[0.86rem]/none' },
			sm: { option: 'min-h-7 gap-[5px] px-[11px] text-[0.76rem]/none coarse:min-h-[34px]' }
		}
	},
	defaultVariants: { size: 'md' }
});

export const select = tv({
	slots: {
		wrap: 'relative flex min-w-0',
		trigger:
			'field-ink inline-flex w-full cursor-pointer appearance-none items-center justify-between gap-2 rounded-full text-start font-sans font-[560] aria-expanded:bg-surface aria-expanded:shadow-[0_0_0_1px_color-mix(in_oklch,var(--accent)_42%,transparent),0_0_0_4px_color-mix(in_oklch,var(--accent)_9%,transparent)]',
		value: 'min-w-0 flex-1 truncate',
		chevron: 'shrink-0 text-muted motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-ui',
		backdrop: 'fixed inset-0 z-[49] cursor-default border-0 bg-transparent p-0',
		panel:
			'absolute start-0 top-[calc(100%+8px)] z-50 flex max-h-[min(70dvh,20rem)] w-full min-w-full flex-col gap-px overflow-x-clip overflow-y-auto overscroll-contain rounded-[20px] bg-surface p-1.5 shadow-float origin-top-left motion-safe:animate-menu',
		option:
			'flex w-full min-h-[42px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border-0 px-3 text-start font-sans text-[0.9rem] font-medium text-text hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink aria-selected:bg-sunken coarse:min-h-[46px]',
		check: 'shrink-0 text-text'
	},
	variants: {
		size: {
			md: { trigger: 'h-[42px] px-4 text-base' },
			sm: { trigger: 'h-[34px] px-3.5 text-[0.84rem]' }
		},
		open: {
			true: { chevron: 'rotate-180' },
			false: {}
		}
	},
	defaultVariants: { size: 'md', open: false }
});

export const menu = tv({
	slots: {
		wrap: 'relative isolate flex',
		trigger: 'relative z-50 w-full',
		backdrop: 'fixed inset-0 z-[49] cursor-default border-0 bg-transparent p-0',
		panel:
			'absolute top-[calc(100%+8px)] z-50 flex max-h-[min(70dvh,32rem)] min-w-[min(290px,calc(100vw-32px))] flex-col gap-px overflow-x-clip overflow-y-auto overscroll-contain rounded-[20px] bg-surface p-1.5 shadow-float [view-transition-name:menu] motion-safe:animate-menu'
	},
	variants: {
		align: {
			end: { panel: 'end-0 origin-top-right' },
			start: { panel: 'start-0 min-w-[min(340px,calc(100vw-32px))] origin-top-left' }
		}
	},
	defaultVariants: { align: 'end' }
});

export const menuItem = tv({
	slots: {
		base: 'group flex w-full min-h-[42px] cursor-pointer items-center justify-between gap-3 rounded-[14px] border-0 px-3 py-2 text-start font-sans text-[0.9rem] font-medium text-text hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink coarse:min-h-[46px] coarse:text-[0.94rem]',
		main: 'relative flex min-w-0 flex-1 items-center gap-3',
		icon: 'shrink-0 text-muted',
		badge: 'shrink-0 font-sans text-[0.8rem] font-normal tracking-[0.01em] text-muted tabular-nums',
		count: 'min-w-5 shrink-0 rounded-full bg-sunken px-1.5 py-px text-center font-sans text-[0.74rem] font-[620] text-muted tabular-nums group-hover:bg-surface group-focus-visible:bg-surface'
	},
	variants: {
		tone: {
			default: {},
			danger: {
				base: 'text-danger hover:bg-danger-wash focus-visible:bg-danger-wash',
				icon: 'text-danger'
			}
		},
		active: {
			true: { base: 'bg-sunken' },
			false: {}
		}
	},
	defaultVariants: { tone: 'default', active: false }
});

export const dialog = tv({
	slots: {
		panel:
			'm-auto h-fit overflow-clip rounded-[30px] border-0 bg-surface p-0 text-text shadow-float outline-none open:flex open:flex-col open:motion-safe:animate-dialog dialog-backdrop print:hidden',
		sheet: 'relative flex min-h-0 w-full max-h-full flex-col overflow-clip',
		head: 'relative z-20 flex shrink-0 items-start justify-between gap-3 bg-surface pt-[22px] ps-[26px] pe-4 pb-3',
		title:
			'm-0 mt-1 font-serif text-[1.6rem] font-[480] leading-[1.15] tracking-[-0.01em] text-balance text-text',
		// No stacking context of its own, so a select's list (fixed, z-50) can rise over the head and the foot.
		body: 'relative min-h-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain pt-2.5 ps-[26px] pe-3.5 pb-[26px] text-[0.95rem] text-pretty scrollbar-gutter-stable',
		sub: 'm-0 mt-1 font-sans text-[0.88rem] leading-[1.4] font-normal tracking-normal text-pretty text-muted',
		foot: 'relative z-20 flex shrink-0 items-center justify-end gap-2 bg-surface px-[26px] pt-4 pb-[22px]'
	},
	variants: {
		size: {
			md: { panel: 'w-[min(38rem,calc(100vw-32px))] max-h-[min(88dvh,780px)]' },
			sm: { panel: 'w-[min(34rem,calc(100vw-32px))] max-h-[min(80dvh,660px)]' }
		},
		footer: {
			true: { body: 'pb-4' },
			false: {}
		}
	},
	defaultVariants: { size: 'md', footer: false }
});

export const dock = tv({
	slots: {
		wrap: 'pointer-events-none fixed inset-x-0 bottom-[max(18px,env(safe-area-inset-bottom,18px))] z-40 flex flex-col items-center gap-2.5 px-4 [:root[data-morphing]_&]:[view-transition-name:dock] print:hidden',
		bar: 'pointer-events-auto flex gap-1 rounded-full bg-[color-mix(in_oklch,var(--surface)_84%,transparent)] p-[5px] shadow-float backdrop-blur-[18px] backdrop-saturate-150 motion-safe:transition-[opacity,translate,visibility] [:root[data-morphing]_&]:bg-surface'
	},
	variants: {
		// Invisible rather than removed, so the toast above the bar keeps its place.
		hideTabs: {
			true: { bar: 'invisible translate-y-3 opacity-0 duration-500 ease-[cubic-bezier(0.2,0,0,1)]' },
			false: { bar: 'duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)]' }
		}
	},
	defaultVariants: { hideTabs: false }
});

export const dockTab = tv({
	base: `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-0 px-5 font-sans text-[0.9rem] font-[560] text-muted transition-[color,scale] duration-[180ms] ease-ui hover:bg-sunken hover:text-text active:scale-[0.96] aria-selected:bg-accent aria-selected:text-on-accent max-[900px]:px-[22px] max-[600px]:gap-1.5 max-[600px]:px-3.5 max-[400px]:px-3 max-[400px]:text-[0.86rem] max-[370px]:px-2.5 max-[340px]:gap-1 max-[340px]:px-2 max-[500px]:aria-[selected=false]:px-3.5 ${focus}`
});

export const toast = tv({
	slots: {
		root: 'group relative w-max max-w-full min-w-0',
		slip: 'relative flex min-w-0 items-center gap-3 rounded-[24px] bg-surface py-2.5 ps-2.5 pe-4 text-left text-text shadow-float max-[400px]:flex-wrap motion-safe:transition-[translate] motion-safe:duration-200 motion-safe:ease-ui can-hover:motion-safe:group-hover:-translate-y-0.5',
		sheet:
			'absolute inset-0 rounded-[24px] bg-surface shadow-card [translate:var(--sheet)] [rotate:var(--tilt)] motion-safe:transition-[translate,rotate] motion-safe:duration-200 motion-safe:ease-ui can-hover:motion-safe:group-hover:[translate:var(--fan)] can-hover:motion-safe:group-hover:[rotate:var(--tilt-fan)]',
		mark: 'block size-9 shrink-0 overflow-visible',
		copy: 'flex min-w-0 flex-1 flex-col gap-1',
		words: 'm-0',
		aside: 'flex shrink-0 items-center gap-2 max-[400px]:basis-full max-[400px]:ps-12',
		count:
			'm-0 grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-sunken px-2 text-[0.82rem] leading-none font-[620] tracking-[-0.02em] tabular-nums motion-safe:animate-toast-tick'
	},
	variants: {
		named: {
			// One line, so the slip hugs the name. A wrapped line leaves the box at its widest and the space beside the shorter line reads as a gap.
			true: {
				words: 'truncate font-serif text-[1.02rem] leading-[1.22] font-[540] tracking-[-0.01em] can-hover:group-hover:whitespace-normal'
			},
			false: {
				words: 'line-clamp-3 text-pretty text-[0.94rem] leading-snug font-medium can-hover:group-hover:line-clamp-none'
			}
		},
		undo: {
			true: { slip: 'pe-2.5' },
			false: {}
		}
	},
	defaultVariants: { named: true, undo: false }
});

export const notice = tv({
	base: 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-[22px] bg-surface py-3 ps-5 pe-3 text-[0.9rem] text-muted shadow-card print:hidden'
});

export const eyebrow = tv({
	base: 'm-0 inline-flex items-center gap-2 text-[0.72rem] font-semibold tracking-[0.12em] text-muted uppercase'
});

export const card = tv({
	base: 'rounded-[22px] bg-surface p-5 shadow-card'
});
