import { startSky, type Weather } from './sky';

// site settings: theme, cursor, cursor trail, seal & weather, kept in
// localStorage. MainLayout's inline head script sets the theme & cursor
// before paint (and rolls the visit's weather), this module does the same
// after and runs the trails & the weather

export interface Settings {
	theme:
		| 'primary'
		| 'mocha'
		| 'orange'
		| 'dark'
		| 'light'
		| 'starry'
		| 'foggy'
		| 'snowy';
	cursor: 'theme' | 'normal';
	trail: 'off' | 'glitter' | 'fairy' | 'ghost';
	seal: 'on' | 'off';
	weather: 'on' | 'off';
}

const KEY = 'site-settings';
export const DEFAULTS: Settings = {
	theme: 'primary',
	cursor: 'theme',
	trail: 'off',
	seal: 'on',
	weather: 'on',
};
const OPTIONS: { [K in keyof Settings]: readonly Settings[K][] } = {
	theme: [
		'primary',
		'mocha',
		'orange',
		'dark',
		'light',
		'starry',
		'foggy',
		'snowy',
	],
	cursor: ['theme', 'normal'],
	trail: ['off', 'glitter', 'fairy', 'ghost'],
	seal: ['on', 'off'],
	weather: ['on', 'off'],
};

export function loadSettings(): Settings {
	let saved: Partial<Record<keyof Settings, unknown>> = {};
	try {
		saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
	} catch {
		// broken json, start over
	}
	// the old tan arrow is the theme arrow now
	if (saved.cursor === 'tan') saved.cursor = 'theme';
	const pick = <K extends keyof Settings>(key: K): Settings[K] =>
		OPTIONS[key].find(option => option === saved[key]) ?? DEFAULTS[key];
	return {
		theme: pick('theme'),
		cursor: pick('cursor'),
		trail: pick('trail'),
		seal: pick('seal'),
		weather: pick('weather'),
	};
}

export function saveSettings(settings: Settings) {
	localStorage.setItem(KEY, JSON.stringify(settings));
}

// weather this visitor has really seen; unlocks its easter egg theme
const EGGS_KEY = 'site-eggs';

export function seenWeather(): string[] {
	try {
		const seen: unknown = JSON.parse(localStorage.getItem(EGGS_KEY) ?? '[]');
		return Array.isArray(seen) ? seen.filter(w => typeof w === 'string') : [];
	} catch {
		return [];
	}
}

function markSeen(weather: Weather) {
	if (!weather) return;
	const seen = seenWeather();
	if (seen.includes(weather)) return;
	localStorage.setItem(EGGS_KEY, JSON.stringify([...seen, weather]));
}

// the visit's weather, rolled by MainLayout's head script
function rolledWeather(): Weather {
	const rolled = sessionStorage.getItem('site-weather');
	return rolled === 'fog' || rolled === 'stars' || rolled === 'snow' ?
			rolled
		:	null;
}

// each weather & its theme
const WEATHER_THEMES = {
	stars: 'starry',
	fog: 'foggy',
	snow: 'snowy',
} as const;

// weather themes always bring their weather; a rolled event brings its theme
export function effective(settings: Settings) {
	const own = Object.entries(WEATHER_THEMES).find(
		([, theme]) => theme === settings.theme,
	)?.[0] as Weather | undefined;
	const weather: Weather =
		own ?? (settings.weather === 'on' ? rolledWeather() : null);
	const theme = weather ? WEATHER_THEMES[weather] : settings.theme;
	return { theme, weather };
}

// a theme picked by hand ends this tab's rolled weather
export function endRolledWeather() {
	sessionStorage.setItem('site-weather', 'none');
}

interface Effect {
	destroy(): void;
}

declare global {
	interface Window {
		cursoreffects?: {
			fairyDustCursor: new (options: { colors: string[] }) => Effect;
			ghostCursor: new (options: { image: string }) => Effect;
		};
	}
}

let trail: Effect | undefined;
let trailName: Settings['trail'] = 'off';
let libLoading: Promise<void> | undefined;

// cursor-effects is self-hosted, only loaded when a trail needs it
function loadLib() {
	libLoading ??= new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = '/js/cursor-effects.js';
		script.onload = () => resolve();
		script.onerror = () => reject(new Error('cursor-effects failed to load'));
		document.head.append(script);
	});
	return libLoading;
}

// own trail: the glitter sparkle, fades & drifts down
function glitterTrail(): Effect {
	let last = 0;
	const onMove = (event: MouseEvent) => {
		const now = performance.now();
		if (now - last < 45) return;
		last = now;
		const img = document.createElement('img');
		img.src = '/graphics/glitter.webp';
		img.alt = '';
		const size = [10, 14, 20, 28][Math.floor(Math.random() * 4)];
		Object.assign(img.style, {
			position: 'fixed',
			zIndex: '9999',
			pointerEvents: 'none',
			width: `${size}px`,
			height: `${size}px`,
			left: `${event.clientX + Math.random() * 16 - 8}px`,
			top: `${event.clientY + Math.random() * 16 - 8}px`,
			translate: '-50% -50%',
			imageRendering: 'pixelated',
			transition: 'opacity .6s, translate .6s',
		});
		document.body.append(img);
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				img.style.opacity = '0';
				img.style.translate = '-50% 0%';
			}),
		);
		setTimeout(() => img.remove(), 700);
	};
	addEventListener('mousemove', onMove);
	return { destroy: () => removeEventListener('mousemove', onMove) };
}

async function startTrail(name: Settings['trail']) {
	trail?.destroy();
	trail = undefined;
	trailName = name;
	if (name === 'off') return;
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	if (name === 'glitter') {
		trail = glitterTrail();
		return;
	}
	await loadLib();
	// picked something else while loading
	if (trailName !== name || !window.cursoreffects) return;
	const css = getComputedStyle(document.documentElement);
	const colour = (name: string) => css.getPropertyValue(name).trim();
	trail =
		name === 'fairy' ?
			new window.cursoreffects.fairyDustCursor({
				colors: [
					colour('--accent-red'),
					colour('--yellow'),
					colour('--blue-light'),
					colour('--nav-link-color'),
				],
			})
		:	new window.cursoreffects.ghostCursor({
				image: `/cursors/arrow-${document.documentElement.dataset.theme ?? 'primary'}.png`,
			});
}

export function applySettings() {
	const root = document.documentElement;
	// shrines & other own-look pages skip all of it
	if (!document.body.classList.contains('main-layout')) {
		delete root.dataset.theme;
		delete root.dataset.cursor;
		delete root.dataset.seal;
		void startTrail('off');
		startSky(null);
		return;
	}
	const settings = loadSettings();
	const { theme, weather } = effective(settings);
	root.dataset.theme = theme;
	root.dataset.cursor = settings.cursor;
	root.dataset.seal = settings.seal;
	startSky(weather);
	markSeen(weather);
	document.dispatchEvent(new Event('site-settings'));
	// trails draw into document.body, which a page change replaces
	void startTrail(settings.trail);
}

// rerun on every page, after the new body is in
document.addEventListener('astro:page-load', applySettings);
