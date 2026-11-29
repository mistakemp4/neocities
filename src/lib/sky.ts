// page-wide weather on one fixed canvas: drifting fog clouds or a star
// shower. it sits over everything but lets clicks through

export type Weather = 'fog' | 'stars' | null;

interface Star {
	x: number;
	y: number;
	phase: number;
	speed: number;
	colour: string;
}

interface Meteor {
	x: number;
	y: number;
	vx: number;
	vy: number;
	length: number;
	age: number;
	life: number;
}

interface Cloud {
	img: HTMLCanvasElement;
	x: number;
	y: number;
	speed: number;
	alpha: number;
}

let canvas: HTMLCanvasElement | undefined;
let ctx: CanvasRenderingContext2D | null = null;
let mode: Weather = null;
let pixel = 2;
let stars: Star[] = [];
let meteors: Meteor[] = [];
let clouds: Cloud[] = [];
let frameId = 0;
let last = 0;
let nextMeteor = 0;

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// a cloud = a few blocks on one flat bottom, flat fill, light only on top
function cloudSprite(scale: number) {
	const blocks: [number, number, number][] = [];
	const count = 3 + Math.floor(Math.random() * 3);
	let width = 0;
	let height = 0;
	for (let i = 0; i < count; i++) {
		const w = Math.floor((14 + Math.random() * 22) * scale);
		const h = Math.floor((5 + Math.random() * 6) * scale);
		const x = i === 0 ? 0 : Math.floor(Math.random() * width * 0.8);
		const y = Math.floor(Math.random() * 6 * scale);
		blocks.push([x, y, w]);
		width = Math.max(width, x + w);
		height = Math.max(height, y + h);
	}
	const sprite = document.createElement('canvas');
	sprite.width = width;
	sprite.height = height;
	const c = sprite.getContext('2d');
	if (!c) return sprite;
	c.fillStyle = '#dde3ec';
	for (const [x, y, w] of blocks) c.fillRect(x, y, w, height - y);
	const img = c.getImageData(0, 0, width, height);
	const px = img.data;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			if (px[i + 3] && (y === 0 || !px[i - width * 4 + 3])) {
				px[i] = px[i + 1] = px[i + 2] = 255;
			}
		}
	}
	c.putImageData(img, 0, 0);
	return sprite;
}

function setup() {
	if (!canvas) return;
	pixel = mode === 'fog' ? 3 : 2;
	canvas.width = Math.ceil(innerWidth / pixel);
	canvas.height = Math.ceil(innerHeight / pixel);
	const { width, height } = canvas;
	if (mode === 'stars') {
		stars = Array.from({ length: Math.round((width * height) / 260) }, () => ({
			x: Math.floor(Math.random() * width),
			y: Math.floor(Math.random() * height),
			phase: Math.random() * Math.PI * 2,
			speed: 0.6 + Math.random() * 1.6,
			colour: Math.random() < 0.3 ? '170,220,255' : '235,240,255',
		}));
		meteors = [];
	} else {
		const count = Math.max(6, Math.round((width * height) / 9000));
		clouds = Array.from({ length: count }, () => {
			const scale = 0.8 + Math.random() * 1.4;
			return {
				img: cloudSprite(scale),
				x: Math.random() * width * 1.4 - width * 0.2,
				y: Math.random() * height * 0.95 - 10,
				speed: 4 + scale * 6,
				alpha: 0.38 + scale * 0.12,
			};
		});
		// far (slow) ones first
		clouds.sort((a, b) => a.speed - b.speed);
	}
}

function drawStars(c: CanvasRenderingContext2D, t: number, dt: number) {
	const still = reduced();
	for (const star of stars) {
		const a = still ? 0.7 : Math.max(0, Math.sin(t * star.speed + star.phase));
		if (a <= 0.02) continue;
		c.fillStyle = `rgba(${star.colour},${a.toFixed(2)})`;
		c.fillRect(star.x, star.y, 1, 1);
	}
	if (still || !canvas) return;
	if (t > nextMeteor) {
		meteors.push({
			x: canvas.width * (0.2 + Math.random() * 0.9),
			y: -10 + Math.random() * canvas.height * 0.4,
			vx: -(55 + Math.random() * 40),
			vy: 30 + Math.random() * 25,
			length: 30 + Math.random() * 50,
			age: 0,
			life: 1.4 + Math.random() * 0.8,
		});
		nextMeteor = t + 0.5 + Math.random() * 1.3;
	}
	meteors = meteors.filter(m => (m.age += dt) < m.life);
	for (const m of meteors) {
		m.x += m.vx * dt;
		m.y += m.vy * dt;
		const fade = Math.min(1, (m.life - m.age) * 2, m.age * 4);
		const speed = Math.hypot(m.vx, m.vy);
		const ux = -m.vx / speed;
		const uy = -m.vy / speed;
		// tail, one pixel a step, fading out
		for (let i = 1; i < m.length; i++) {
			const a = fade * (1 - i / m.length) * 0.6;
			c.fillStyle = `rgba(150,210,255,${a.toFixed(3)})`;
			c.fillRect(Math.round(m.x + ux * i), Math.round(m.y + uy * i), 1, 1);
		}
		// glowing head
		const hx = Math.round(m.x);
		const hy = Math.round(m.y);
		c.fillStyle = `rgba(60,200,255,${(fade * 0.35).toFixed(2)})`;
		c.fillRect(hx - 2, hy - 2, 5, 5);
		c.fillStyle = `rgba(90,220,255,${(fade * 0.8).toFixed(2)})`;
		c.fillRect(hx - 1, hy - 1, 3, 3);
		c.fillStyle = `rgba(230,250,255,${fade.toFixed(2)})`;
		c.fillRect(hx, hy, 1, 1);
	}
}

function drawFog(c: CanvasRenderingContext2D, dt: number) {
	if (!canvas) return;
	const still = reduced();
	for (const cloud of clouds) {
		if (!still) cloud.x += cloud.speed * dt;
		if (cloud.x > canvas.width) {
			cloud.x = -cloud.img.width;
			cloud.y = Math.random() * canvas.height * 0.95 - 10;
		}
		c.globalAlpha = cloud.alpha;
		c.drawImage(cloud.img, Math.round(cloud.x), Math.round(cloud.y));
	}
	c.globalAlpha = 1;
}

function frame(now: number) {
	const dt = Math.min(0.05, (now - last) / 1000 || 0);
	last = now;
	if (ctx && canvas) {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (mode === 'stars') drawStars(ctx, now / 1000, dt);
		else drawFog(ctx, dt);
	}
	frameId = requestAnimationFrame(frame);
}

function onResize() {
	if (mode) setup();
}

export function startSky(next: Weather) {
	if (!next) {
		mode = null;
		cancelAnimationFrame(frameId);
		canvas?.remove();
		return;
	}
	if (!canvas) {
		canvas = document.createElement('canvas');
		canvas.setAttribute('aria-hidden', 'true');
		Object.assign(canvas.style, {
			position: 'fixed',
			inset: '0',
			width: '100%',
			height: '100%',
			pointerEvents: 'none',
			zIndex: '9000',
			imageRendering: 'pixelated',
		});
		ctx = canvas.getContext('2d');
		addEventListener('resize', onResize);
	}
	// a page change swaps the body, so put it back each time
	if (!canvas.isConnected) document.body.append(canvas);
	if (next === mode) return;
	mode = next;
	setup();
	cancelAnimationFrame(frameId);
	last = performance.now();
	frameId = requestAnimationFrame(frame);
}
