// seal island: the seal wanders, plays & sleeps on a schedule by the
// visitor's clock. click to pet (or wake), drag to move it. drag it off
// the island & it roams the page, following you between pages

import data from './seal-data.json';

type Mood = 'walk' | 'pet' | 'sleep' | 'pop';
type TimeKey = keyof typeof data.times;
type Activity =
	| 'idle'
	| 'wander'
	| 'play'
	| 'sleep'
	| 'pet'
	| 'wake'
	| 'follow'
	| 'mess';

// colour multiply, colour add, shadow shear, squash, strength
const TIMES = data.times as unknown as Record<
	TimeKey,
	[number[], number[], number, number, number]
>;

const W = 150;
const H = 136;
const SIZE = 20;
const SPEED = 10; // px a second

// [time, start hour] in order through the day
const HOURS: [TimeKey, number][] = [
	['sunrise', 5],
	['early-morning', 7],
	['noon', 11],
	['afternoon', 14],
	['sunset', 17],
	['early-night', 19],
	['night', 22],
];

// what it picks next at each time: [wander, play, sleep]
const WEIGHTS: Record<TimeKey, [number, number, number]> = {
	sunrise: [0.5, 0.1, 0.4],
	'early-morning': [0.7, 0.2, 0.1],
	noon: [0.35, 0.6, 0.05],
	afternoon: [0.3, 0.5, 0.2],
	sunset: [0.6, 0.1, 0.3],
	'early-night': [0.3, 0, 0.7],
	night: [0.03, 0, 0.97],
};

// petpet squish, [scale x, scale y] per 60ms
const SQUISH = [
	[1, 1],
	[1.1, 0.9],
	[1.2, 0.8],
	[1.1, 0.9],
	[1, 1],
];

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rand = (min: number, max: number) => min + Math.random() * (max - min);

function timeKey(date = new Date()): TimeKey {
	const hour = date.getHours();
	let key: TimeKey = 'night';
	for (const [name, start] of HOURS) if (hour >= start) key = name;
	return key;
}

function loadImage(src: string) {
	return new Promise<HTMLImageElement>((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error(`seal: ${src} failed`));
		img.src = src;
	});
}

interface Sprites {
	frames: ImageData[];
	durations: number[];
}

// out on the page: drawn 2x, wanders, follows the cursor & tugs at stuff
const PAGE_SCALE = 2;
const PAGE_SPEED = 70;
const ROAM_KEY = 'seal-roam';
// what it likes to tug at
const TOYS = 'main strong, main b, main a, article strong, article a';

interface Grab {
	fx: number; // where it's held, in sprite px
	fy: number;
	sx: number;
	sy: number;
	moved: boolean;
}

class Seal {
	box: HTMLElement;
	bg: HTMLImageElement;
	sealCanvas: HTMLCanvasElement;
	shadowCanvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	shadowCtx: CanvasRenderingContext2D;
	roamer: HTMLCanvasElement;
	stopped = false;
	// replaced by a newer seal
	dead = false;
	roamCtx: CanvasRenderingContext2D;
	petButton: HTMLButtonElement | null;
	note: HTMLElement | null;
	homeButton: HTMLButtonElement | null;
	raw: Record<Mood, Sprites>;
	graded = new Map<string, HTMLCanvasElement[]>();
	time: TimeKey = timeKey();

	// island spot (box px) or page spot (viewport px) while roaming
	x = 0;
	y = 0;
	roaming = false;
	px = 0;
	py = 0;
	mouse: [number, number] | null = null;
	tug: { el: HTMLElement; startX: number; until: number } | null = null;

	target: [number, number] | null = null;
	facingRight = false;
	mood: Mood = 'walk';
	frame = 0;
	frameAt = 0;
	activity: Activity = 'idle';
	until = 0;
	next: Activity | null = null;
	awakeUntil = 0;
	squishAt = -1;
	grab: Grab | null = null;
	frameId = 0;
	last = 0;
	savedAt = 0;

	constructor(box: HTMLElement, raw: Record<Mood, Sprites>) {
		this.box = box;
		this.raw = raw;
		this.bg = box.querySelector('[data-seal-bg]')!;
		this.shadowCanvas = box.querySelector('[data-seal-shadow]')!;
		this.sealCanvas = box.querySelector('[data-seal-sprite]')!;
		this.petButton = box.querySelector('[data-seal-pet]');
		this.note = box.parentElement?.querySelector('[data-seal-note]') ?? null;
		this.homeButton =
			box.parentElement?.querySelector('[data-seal-home]') ?? null;
		this.ctx = this.sealCanvas.getContext('2d')!;
		this.shadowCtx = this.shadowCanvas.getContext('2d')!;
		for (const canvas of [this.sealCanvas, this.shadowCanvas]) {
			canvas.width = W;
			canvas.height = H;
		}
		// one roamer at a time, even if an old one is left over
		for (const old of document.querySelectorAll('[data-seal-roamer]'))
			old.remove();
		this.roamer = document.createElement('canvas');
		this.roamer.dataset.sealRoamer = '';
		this.roamer.className = 'seal-roamer';
		this.roamer.setAttribute('aria-hidden', 'true');
		this.roamer.width = this.roamer.height = 24;
		this.roamCtx = this.roamer.getContext('2d')!;
		this.setTime();
		this.restore();
		this.listen();
	}

	setTime() {
		this.time = timeKey();
		this.bg.src = `/seal/island-${this.time}.webp`;
	}

	// sprites recoloured for the time of day, like the island
	sprites(mood: Mood, time: TimeKey = this.time) {
		const key = `${mood}-${time}`;
		let out = this.graded.get(key);
		if (out) return out;
		const [mult, add] = TIMES[time];
		out = this.raw[mood].frames.map(frame => {
			const px = new ImageData(new Uint8ClampedArray(frame.data), SIZE, SIZE);
			for (let i = 0; i < px.data.length; i += 4) {
				if (!px.data[i + 3]) continue;
				for (let c = 0; c < 3; c++) {
					px.data[i + c] = Math.min(255, px.data[i + c] * mult[c] + add[c]);
				}
			}
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = SIZE;
			canvas.getContext('2d')!.putImageData(px, 0, 0);
			return canvas;
		});
		this.graded.set(key, out);
		return out;
	}

	setMood(mood: Mood) {
		if (this.mood === mood) return;
		this.mood = mood;
		this.frame = 0;
		this.frameAt = performance.now();
	}

	// back out on the page after a reload, or start on the island
	restore() {
		let saved: { x?: unknown; y?: unknown } | null = null;
		try {
			saved = JSON.parse(sessionStorage.getItem(ROAM_KEY) ?? 'null');
		} catch {
			// broken, start at home
		}
		if (typeof saved?.x === 'number' && typeof saved.y === 'number') {
			this.roaming = true;
			[this.px, this.py] = this.clampPage(saved.x, saved.y);
			[this.x, this.y] = data.sleep;
			this.begin('idle');
			return;
		}
		const [wander, , sleep] = WEIGHTS[this.time];
		if (Math.random() < sleep / (wander + sleep)) {
			[this.x, this.y] = data.sleep;
			this.begin('sleep');
		} else {
			[this.x, this.y] = this.randomSpot();
			this.begin('wake');
		}
	}

	save() {
		if (this.roaming) {
			sessionStorage.setItem(
				ROAM_KEY,
				JSON.stringify({ x: Math.round(this.px), y: Math.round(this.py) }),
			);
		} else {
			sessionStorage.removeItem(ROAM_KEY);
		}
	}

	goHome() {
		this.release();
		this.roaming = false;
		[this.x, this.y] = this.randomSpot();
		this.save();
		this.begin('wake');
	}

	randomSpot(): [number, number] {
		const spots = data.spots;
		const [x, y] = spots[Math.floor(Math.random() * spots.length)];
		return [x, y];
	}

	nearestSpot(): [number, number] {
		let best = data.spots[0];
		let bestD = Infinity;
		for (const spot of data.spots) {
			const d = (spot[0] - this.x) ** 2 + (spot[1] - this.y) ** 2;
			if (d < bestD) [best, bestD] = [spot, d];
		}
		return [best[0], best[1]];
	}

	clampPage(x: number, y: number): [number, number] {
		const size = 24 * PAGE_SCALE;
		return [
			Math.max(0, Math.min(innerWidth - size, x)),
			Math.max(0, Math.min(innerHeight - size, y)),
		];
	}

	sleepWeight() {
		return performance.now() < this.awakeUntil ? 0 : WEIGHTS[this.time][2];
	}

	pick(): Activity {
		const [wander, play] = WEIGHTS[this.time];
		const sleep = this.sleepWeight();
		const roll = Math.random() * (wander + play + sleep);
		return (
			roll < wander ? 'wander'
			: roll < wander + play ? 'play'
			: 'sleep'
		);
	}

	pickRoam(): Activity {
		const still = reduced();
		const options: [Activity, number][] = [
			['follow', still ? 0 : 0.45],
			['mess', still || !this.toy() ? 0 : 0.35],
			['idle', 0.2],
			['sleep', this.sleepWeight()],
		];
		let roll = Math.random() * options.reduce((sum, [, w]) => sum + w, 0);
		for (const [activity, weight] of options) {
			if ((roll -= weight) < 0) return activity;
		}
		return 'idle';
	}

	// a bold word or link on screen to play with
	toy() {
		const toys = [...document.querySelectorAll<HTMLElement>(TOYS)].filter(
			el => {
				const r = el.getBoundingClientRect();
				return (
					r.width > 0 &&
					r.width < 360 &&
					r.top > 40 &&
					r.bottom < innerHeight - 10 &&
					r.left > 60 &&
					r.right < innerWidth
				);
			},
		);
		return toys[Math.floor(Math.random() * toys.length)];
	}

	// walk somewhere first, then do the activity
	begin(activity: Activity): void {
		const now = performance.now();
		this.activity = activity;
		this.next = null;
		this.target = null;
		if (activity === 'wander') {
			this.target = this.randomSpot();
		} else if (activity === 'play' || activity === 'sleep') {
			if (this.roaming) {
				// out on the page it naps right where it is
				this.arriveAs(activity, now);
				return;
			}
			this.target = [...(activity === 'play' ? data.play : data.sleep)] as [
				number,
				number,
			];
			this.next = activity;
			this.activity = 'wander';
		} else if (activity === 'follow') {
			this.until = now + rand(4000, 8000);
		} else if (activity === 'mess') {
			const el = this.toy();
			if (!el) return this.begin('idle');
			const r = el.getBoundingClientRect();
			// stand just left of it, feet on its baseline
			this.target = this.clampPage(
				r.left - 22 * PAGE_SCALE,
				r.bottom - 21 * PAGE_SCALE,
			);
			this.tug = { el, startX: 0, until: 0 };
			this.next = 'mess';
		} else if (activity === 'idle') {
			this.setMood('walk');
			this.until = now + rand(1000, 3000);
		} else if (activity === 'pet') {
			this.setMood('pet');
			this.squishAt = now;
			this.until = now + 2500;
		} else if (activity === 'wake') {
			this.setMood('pop');
			this.until = now + this.raw.pop.durations.reduce((a, b) => a + b, 0);
		}
		if (this.target && reduced()) {
			// no walking: just be there
			if (this.roaming) [this.px, this.py] = this.target;
			else [this.x, this.y] = this.target;
			this.target = null;
		}
		if (this.next && !this.target) this.arrive(now);
		else if (this.activity === 'wander' && !this.target) this.arrive(now);
	}

	arrive(now: number) {
		const next = this.next;
		this.next = null;
		this.arriveAs(next ?? 'idle', now);
	}

	arriveAs(activity: Activity, now: number) {
		this.activity = activity;
		if (activity === 'play') {
			this.setMood('pet');
			this.until = now + rand(6000, 10_000);
		} else if (activity === 'sleep') {
			this.setMood('sleep');
			const night = this.time === 'night' || this.time === 'early-night';
			this.until = now + (night ? rand(60_000, 120_000) : rand(20_000, 45_000));
		} else if (activity === 'mess' && this.tug?.el.isConnected) {
			// grab it & waddle backwards, dragging it along
			this.facingRight = true;
			this.tug.startX = this.px;
			this.tug.until = now + 2500;
			this.tug.el.style.position = 'relative';
			this.tug.el.style.transition = 'none';
			this.setMood('walk');
			this.until = this.tug.until;
		} else {
			this.activity = 'idle';
			this.tug = null;
			this.setMood('walk');
			this.until = now + rand(1000, 3000);
		}
	}

	// let go of whatever it's tugging; it springs back
	release() {
		const el = this.tug?.el;
		this.tug = null;
		if (!el) return;
		el.style.transition = 'left 0.5s cubic-bezier(0.3, 1.6, 0.5, 1)';
		el.style.left = '0px';
		setTimeout(() => {
			el.style.removeProperty('position');
			el.style.removeProperty('left');
			el.style.removeProperty('transition');
		}, 600);
	}

	walkTo(now: number, dt: number, speed: number) {
		if (!this.target) return;
		this.setMood('walk');
		const [cx, cy] = this.roaming ? [this.px, this.py] : [this.x, this.y];
		const dx = this.target[0] - cx;
		const dy = this.target[1] - cy;
		const dist = Math.hypot(dx, dy);
		const step = speed * dt;
		if (Math.abs(dx) > 0.5) this.facingRight = dx > 0;
		let nx = cx + (dx / dist) * step;
		let ny = cy + (dy / dist) * step;
		const done = dist <= step;
		if (done) [nx, ny] = this.target;
		if (this.roaming) [this.px, this.py] = [nx, ny];
		else [this.x, this.y] = [nx, ny];
		if (done) {
			this.target = null;
			if (this.activity !== 'follow') this.arrive(now);
		}
	}

	update(now: number, dt: number) {
		if (this.grab) return;
		if (!this.roaming) {
			if (this.target) return this.walkTo(now, dt, SPEED);
			if (now >= this.until)
				this.begin(this.activity === 'wake' ? 'idle' : this.pick());
			return;
		}
		if (this.activity === 'follow') {
			if (this.mouse) {
				const [mx, my] = this.mouse;
				const goal = this.clampPage(mx - 60, my - 30);
				const far = Math.hypot(goal[0] - this.px, goal[1] - this.py) > 30;
				this.target = far ? goal : null;
				if (!far) this.setMood('walk');
			}
			this.walkTo(now, dt, PAGE_SPEED);
			if (now >= this.until) this.begin(this.pickRoam());
			return;
		}
		if (this.target) return this.walkTo(now, dt, PAGE_SPEED);
		if (this.activity === 'mess' && this.tug) {
			if (!this.tug.el.isConnected) this.tug = null;
			else {
				// waddles back 15px a second, the word comes along
				this.px -= 15 * dt;
				this.tug.el.style.left = `${Math.round(this.px - this.tug.startX)}px`;
			}
			if (now >= this.until) {
				this.release();
				this.begin('pet');
				this.squishAt = -1;
			}
			return;
		}
		if (now >= this.until)
			this.begin(this.activity === 'wake' ? 'idle' : this.pickRoam());
	}

	frameFor(now: number) {
		const durations = this.raw[this.mood].durations;
		const count = durations.length;
		const moving =
			this.target !== null || (this.activity === 'mess' && this.tug);
		// walk frames only while walking; standing still shows frame 0
		if (!reduced() && (moving || this.mood !== 'walk')) {
			while (now - this.frameAt >= durations[this.frame]) {
				this.frameAt += durations[this.frame];
				this.frame = (this.frame + 1) % count;
			}
		} else {
			this.frame = 0;
			this.frameAt = now;
		}
		const [sx, sy] =
			!reduced() && this.squishAt >= 0 ?
				(SQUISH[Math.floor((now - this.squishAt) / 60) % SQUISH.length] ?? [
					1, 1,
				])
			:	[1, 1];
		if (now - this.squishAt > 1200) this.squishAt = -1;
		return { sx, sy };
	}

	// sprite anchored at its feet, flipped to face where it walks
	drawSprite(
		c: CanvasRenderingContext2D,
		sprite: HTMLCanvasElement,
		x: number,
		y: number,
		sx: number,
		sy: number,
	) {
		c.imageSmoothingEnabled = false;
		c.save();
		c.translate(x + SIZE / 2, y + SIZE - 1);
		c.scale(this.facingRight ? -sx : sx, sy);
		c.drawImage(sprite, -SIZE / 2, -(SIZE - 1));
		c.restore();
	}

	draw(now: number) {
		const { sx, sy } = this.frameFor(now);
		this.ctx.clearRect(0, 0, W, H);
		this.shadowCtx.clearRect(0, 0, W, H);
		if (this.roaming) return this.drawRoam(sx, sy);

		const sprite = this.sprites(this.mood)[this.frame];
		const x = Math.round(this.x);
		const y = Math.round(this.y);
		this.drawSprite(this.ctx, sprite, x, y, sx, sy);

		// flat shadow, sheared away from the sun (multiplied in css)
		const [, , shear, squash, strength] = TIMES[this.time];
		if (strength <= 0 || this.grab) return;
		const s = this.shadowCtx;
		const base = y + SIZE - 2;
		s.save();
		s.setTransform(1, 0, -shear, squash, shear * base, (1 - squash) * base);
		s.drawImage(sprite, x, y);
		s.globalCompositeOperation = 'source-in';
		const tone = (k: number) => Math.round(255 * (1 - k * strength));
		s.fillStyle = `rgb(${tone(0.22)} ${tone(0.26)} ${tone(0.14)})`;
		s.fillRect(0, 0, W, H);
		s.restore();
	}

	// on the page it keeps its daytime colours
	drawRoam(sx: number, sy: number) {
		// keep it on screen, even after the window shrinks
		[this.px, this.py] = this.clampPage(this.px, this.py);
		const c = this.roamCtx;
		c.clearRect(0, 0, 24, 24);
		if (!this.grab) {
			c.fillStyle = 'rgb(0 0 0 / 22%)';
			c.fillRect(6, 21, 12, 1);
			c.fillRect(4, 20, 16, 1);
		}
		this.drawSprite(
			c,
			this.sprites(this.mood, 'noon')[this.frame],
			2,
			1,
			sx,
			sy,
		);
		this.roamer.style.left = `${Math.round(this.px)}px`;
		this.roamer.style.top = `${Math.round(this.py)}px`;
	}

	// the little note under the island
	status() {
		if (this.grab) return 'wheee!';
		if (this.roaming) {
			if (this.activity === 'sleep') return 'napping out on the page';
			if (this.activity === 'mess') return 'out messing with your words';
			return 'out exploring the page! drag it back or';
		}
		if (this.next === 'sleep' || this.activity === 'sleep') {
			return this.activity === 'sleep' ?
					'asleep in the castle zzz'
				:	'heading to bed';
		}
		if (this.next === 'play' || this.activity === 'play')
			return 'playing with the coconut';
		if (this.activity === 'pet') return 'happy! <3';
		if (this.activity === 'wake') return 'popping out of the sand';
		return 'waddling around';
	}

	showStatus() {
		const text = this.status();
		if (this.note && this.note.textContent !== text)
			this.note.textContent = text;
		if (this.homeButton) this.homeButton.hidden = !this.roaming;
	}

	// where the sprite's top-left is on screen, & how big a sprite px is
	spriteRect() {
		if (this.roaming) {
			return {
				left: this.px + 2 * PAGE_SCALE,
				top: this.py + 1 * PAGE_SCALE,
				scale: PAGE_SCALE,
			};
		}
		const r = this.box.getBoundingClientRect();
		const scale = r.width / W;
		return {
			left: r.left + this.x * scale,
			top: r.top + this.y * scale,
			scale,
		};
	}

	hits(cx: number, cy: number) {
		const r = this.spriteRect();
		const fx = Math.floor((cx - r.left) / r.scale);
		const fy = Math.floor((cy - r.top) / r.scale);
		if (fx < 0 || fy < 0 || fx >= SIZE || fy >= SIZE) return false;
		const frame =
			this.raw[this.mood].frames[this.frame] ?? this.raw.walk.frames[0];
		const col = this.facingRight ? SIZE - 1 - fx : fx;
		return frame.data[(fy * SIZE + col) * 4 + 3] > 0;
	}

	inBox(cx: number, cy: number) {
		const r = this.box.getBoundingClientRect();
		return (
			this.box.offsetParent !== null &&
			cx >= r.left &&
			cx <= r.right &&
			cy >= r.top &&
			cy <= r.bottom
		);
	}

	pet() {
		this.awakeUntil = performance.now() + 20_000;
		this.release();
		this.begin(this.mood === 'sleep' ? 'wake' : 'pet');
	}

	setGrabbing(on: boolean) {
		this.box.classList.toggle('grabbing', on);
		this.roamer.classList.toggle('grabbing', on);
		document.documentElement.classList.toggle('seal-grabbing', on);
	}

	listen() {
		const down = (event: PointerEvent) => {
			if (!this.hits(event.clientX, event.clientY)) return;
			event.preventDefault();
			(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
			const r = this.spriteRect();
			this.grab = {
				fx: (event.clientX - r.left) / r.scale,
				fy: (event.clientY - r.top) / r.scale,
				sx: event.clientX,
				sy: event.clientY,
				moved: false,
			};
			this.release();
			this.setGrabbing(true);
		};
		const move = (event: PointerEvent) => {
			const { clientX: cx, clientY: cy } = event;
			if (!this.grab) {
				this.box.classList.toggle(
					'over-seal',
					!this.roaming && this.hits(cx, cy),
				);
				return;
			}
			if (Math.hypot(cx - this.grab.sx, cy - this.grab.sy) > 4)
				this.grab.moved = true;
			if (!this.grab.moved) return;
			this.target = null;
			this.setMood('walk');
			// off the island & onto the page, or back
			this.roaming = !this.inBox(cx, cy);
			if (this.roaming) {
				[this.px, this.py] = this.clampPage(
					cx - (this.grab.fx + 2) * PAGE_SCALE,
					cy - (this.grab.fy + 1) * PAGE_SCALE,
				);
			} else {
				const r = this.box.getBoundingClientRect();
				const scale = r.width / W;
				this.x = (cx - r.left) / scale - this.grab.fx;
				this.y = (cy - r.top) / scale - this.grab.fy;
			}
		};
		const drop = () => {
			if (!this.grab) return;
			const moved = this.grab.moved;
			this.grab = null;
			this.setGrabbing(false);
			if (!moved) return this.pet();
			// put down: on the island it hops back onto the sand
			if (!this.roaming) [this.x, this.y] = this.nearestSpot();
			this.awakeUntil = performance.now() + 20_000;
			this.save();
			this.begin('idle');
		};
		for (const el of [this.box, this.roamer]) {
			el.addEventListener('pointerdown', down);
			el.addEventListener('pointermove', move);
			el.addEventListener('pointerup', drop);
			el.addEventListener('pointercancel', drop);
		}
		this.box.addEventListener('pointerleave', () =>
			this.box.classList.remove('over-seal'),
		);
		addEventListener('pointermove', event => {
			this.mouse = [event.clientX, event.clientY];
			// mouse: the roamer only catches clicks right on the seal
			this.roamer.classList.toggle(
				'over',
				this.roaming && this.hits(event.clientX, event.clientY),
			);
		});
		// settings.exe turned the seal back on
		document.addEventListener('site-settings', () => this.resume());
		this.homeButton?.addEventListener('click', () => this.goHome());
		this.petButton?.addEventListener('click', () => {
			if (this.roaming) this.goHome();
			else this.pet();
		});
		this.save();
	}

	resume() {
		if (!this.stopped || this.dead) return;
		this.stopped = false;
		this.last = performance.now();
		this.frameId = requestAnimationFrame(this.loop);
	}

	loop = (now: number) => {
		const off = document.documentElement.dataset.seal === 'off';
		// gone: setting off, or a page without the island (shrines).
		// stops until the next page load or the setting comes back on
		if (!this.box.isConnected || off) {
			this.release();
			this.roamer.remove();
			this.stopped = true;
			return;
		}
		this.frameId = requestAnimationFrame(this.loop);
		// a page change swaps the body, so put the roamer back
		if (this.roaming && !this.roamer.isConnected)
			document.body.append(this.roamer);
		if (!this.roaming && this.roamer.isConnected) this.roamer.remove();
		if (document.hidden) {
			this.last = now;
			return;
		}
		const dt = Math.min(0.1, (now - this.last) / 1000);
		this.last = now;
		if (timeKey() !== this.time) this.setTime();
		this.update(now, dt);
		this.draw(now);
		this.showStatus();
		if (this.roaming && now - this.savedAt > 1000) {
			this.savedAt = now;
			this.save();
		}
	};
}

let seal: Seal | undefined;
let loading: Promise<Record<Mood, Sprites>> | undefined;

async function loadSprites() {
	const moods: Mood[] = ['walk', 'pet', 'sleep', 'pop'];
	const out = {} as Record<Mood, Sprites>;
	await Promise.all(
		moods.map(async mood => {
			const img = await loadImage(`/seal/${mood}.png`);
			const canvas = document.createElement('canvas');
			canvas.width = img.width;
			canvas.height = img.height;
			const c = canvas.getContext('2d')!;
			c.drawImage(img, 0, 0);
			out[mood] = {
				frames: data.moods[mood].map((_, i) =>
					c.getImageData(i * SIZE, 0, SIZE, SIZE),
				),
				durations: data.moods[mood],
			};
		}),
	);
	return out;
}

export async function setupSeal() {
	const box = document.querySelector<HTMLElement>('[data-seal-box]');
	// the box persists across pages, so it's only set up once
	if (!box) return;
	if (box.dataset.ready) return seal?.resume();
	box.dataset.ready = 'true';
	loading ??= loadSprites();
	const raw = await loading;
	if (seal) {
		cancelAnimationFrame(seal.frameId);
		seal.dead = true;
	}
	seal = new Seal(box, raw);
	seal.last = performance.now();
	seal.frameId = requestAnimationFrame(seal.loop);
}
