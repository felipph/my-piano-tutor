export type FireworkPalette =
  | 'rainbow'
  | 'gold-overdrive'
  | 'emerald-cyan'
  | 'violet-gold';

const PALETTES: Record<FireworkPalette, readonly string[]> = {
  rainbow: ['#22d3ee', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#38bdf8'],
  'gold-overdrive': ['#fde047', '#fbbf24', '#ffffff', '#22d3ee', '#f59e0b'],
  'emerald-cyan': ['#34d399', '#22d3ee', '#67e8f9', '#a7f3d0', '#ffffff'],
  'violet-gold': ['#c084fc', '#e879f9', '#fbbf24', '#fde047', '#ffffff'],
};

const DEFAULT_MAX_PARTICLES = 420;
const FLASH_DURATION_S = 0.26;
const EMBER_GRAVITY = 170;
const DRAG_PER_60FPS = 0.965;
const ROCKET_GRAVITY = 340;
const ROCKET_DETONATE_VY = -18;
const MAX_PHYSICS_STEP = 1 / 30;

type ParticleKind = 'ember' | 'core' | 'trail';

interface Particle {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: ParticleKind;
}

interface Rocket {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  targetY: number;
  palette: FireworkPalette;
  color: string;
}

interface Flash {
  x: number;
  y: number;
  age: number;
  duration: number;
  color: string;
  maxRadius: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function paletteColors(palette: FireworkPalette): readonly string[] {
  return PALETTES[palette] ?? PALETTES.rainbow;
}

function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.replace('#', '');
  const value = Number.parseInt(raw, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class FireworksSystem {
  private readonly maxParticles: number;
  private rockets: Rocket[] = [];
  private particles: Particle[] = [];
  private flashes: Flash[] = [];

  constructor(maxParticles?: number) {
    const cap = maxParticles ?? DEFAULT_MAX_PARTICLES;
    this.maxParticles = Number.isFinite(cap) ? Math.max(1, Math.floor(cap)) : DEFAULT_MAX_PARTICLES;
  }

  launchSalvo(
    count: number,
    width: number,
    height: number,
    palette: FireworkPalette = 'rainbow',
  ): void {
    const rocketCount = Math.max(0, Math.floor(count));
    if (rocketCount === 0 || width <= 0 || height <= 0) return;

    const startY = height * 0.94;
    const minX = width * 0.15;
    const maxX = width * 0.85;
    const minApex = height * 0.18;
    const maxApex = height * 0.48;

    for (let i = 0; i < rocketCount; i += 1) {
      const t = rocketCount === 1 ? 0.5 : i / (rocketCount - 1);
      const x = clamp(minX + (maxX - minX) * t + rand(-width * 0.02, width * 0.02), minX, maxX);
      const targetY = rand(minApex, maxApex);
      const distance = Math.max(8, startY - targetY);
      const colors = paletteColors(palette);

      this.rockets.push({
        x,
        y: startY,
        prevX: x,
        prevY: startY,
        vx: rand(-36, 36),
        vy: -Math.sqrt(2 * ROCKET_GRAVITY * distance),
        targetY,
        palette,
        color: pick(colors),
      });
    }
  }

  burstAt(
    x: number,
    y: number,
    palette: FireworkPalette = 'rainbow',
    particleCount?: number,
  ): void {
    const colors = paletteColors(palette);
    const flashColor = pick(colors);

    this.flashes.push({
      x,
      y,
      age: 0,
      duration: FLASH_DURATION_S,
      color: flashColor,
      maxRadius: rand(42, 78),
    });

    const primaryCount =
      particleCount === undefined
        ? Math.round(rand(26, 40))
        : Math.max(0, Math.floor(particleCount) - Math.max(1, Math.round(Math.floor(particleCount) * 0.28)));
    const coreCount =
      particleCount === undefined
        ? Math.round(rand(8, 12))
        : Math.max(0, Math.floor(particleCount) - primaryCount);

    if (primaryCount + coreCount === 0) return;

    for (let i = 0; i < primaryCount; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, primaryCount) + rand(-0.12, 0.12);
      const speed = rand(85, 240);
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: rand(1.15, 1.85),
        color: pick(colors),
        size: rand(1.6, 2.8),
        kind: 'ember',
      });
    }

    for (let i = 0; i < coreCount; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, coreCount) + rand(-0.2, 0.2);
      const speed = rand(28, 92);
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: rand(0.7, 1.15),
        color: Math.random() < 0.55 ? '#ffffff' : '#fde047',
        size: rand(1.2, 2.2),
        kind: 'core',
      });
    }
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;

    let remaining = dt;
    while (remaining > 0) {
      const step = Math.min(remaining, MAX_PHYSICS_STEP);
      this.step(step);
      remaining -= step;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (!ctx) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const flash of this.flashes) {
      this.drawFlash(ctx, flash);
    }

    for (const particle of this.particles) {
      this.drawParticle(ctx, particle);
    }

    for (const rocket of this.rockets) {
      this.drawRocket(ctx, rocket);
    }

    ctx.restore();
  }

  clear(): void {
    this.rockets = [];
    this.particles = [];
    this.flashes = [];
  }

  getCounts(): { rockets: number; particles: number; flashes: number } {
    return {
      rockets: this.rockets.length,
      particles: this.particles.length,
      flashes: this.flashes.length,
    };
  }

  private step(dt: number): void {
    const drag = Math.pow(DRAG_PER_60FPS, dt * 60);
    const survivingRockets: Rocket[] = [];

    for (const rocket of this.rockets) {
      rocket.prevX = rocket.x;
      rocket.prevY = rocket.y;
      rocket.vy += ROCKET_GRAVITY * dt;
      rocket.vx *= drag;
      rocket.x += rocket.vx * dt;
      rocket.y += rocket.vy * dt;

      this.spawnTrail(rocket);

      if (rocket.y <= rocket.targetY || rocket.vy >= ROCKET_DETONATE_VY) {
        this.burstAt(rocket.x, rocket.y, rocket.palette);
      } else {
        survivingRockets.push(rocket);
      }
    }

    this.rockets = survivingRockets;

    const survivingParticles: Particle[] = [];
    for (const particle of this.particles) {
      particle.prevX = particle.x;
      particle.prevY = particle.y;
      particle.vy += EMBER_GRAVITY * dt;
      particle.vx *= drag;
      particle.vy *= drag;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.life -= dt;
      if (particle.life > 0) survivingParticles.push(particle);
    }
    this.particles = survivingParticles;

    const survivingFlashes: Flash[] = [];
    for (const flash of this.flashes) {
      flash.age += dt;
      if (flash.age < flash.duration) survivingFlashes.push(flash);
    }
    this.flashes = survivingFlashes;
  }

  private spawnTrail(rocket: Rocket): void {
    const sparks = 1 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < sparks; i += 1) {
      this.spawnParticle({
        x: rocket.x + rand(-1.4, 1.4),
        y: rocket.y + rand(0, 4),
        vx: rocket.vx * 0.15 + rand(-18, 18),
        vy: rand(12, 48),
        life: rand(0.12, 0.22),
        color: Math.random() < 0.4 ? '#ffffff' : rocket.color,
        size: rand(1.1, 1.8),
        kind: 'trail',
      });
    }
  }

  private spawnParticle(init: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    color: string;
    size: number;
    kind: ParticleKind;
  }): void {
    while (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }

    this.particles.push({
      x: init.x,
      y: init.y,
      prevX: init.x,
      prevY: init.y,
      vx: init.vx,
      vy: init.vy,
      life: init.life,
      maxLife: init.life,
      color: init.color,
      size: init.size,
      kind: init.kind,
    });
  }

  private drawFlash(ctx: CanvasRenderingContext2D, flash: Flash): void {
    const t = clamp(flash.age / flash.duration, 0, 1);
    const radius = flash.maxRadius * (0.28 + t * 0.72);
    const alpha = (1 - t) * 0.72;
    const gradient = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
    gradient.addColorStop(0, hexToRgba('#ffffff', alpha));
    gradient.addColorStop(0.35, hexToRgba(flash.color, alpha * 0.7));
    gradient.addColorStop(1, hexToRgba(flash.color, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(flash.x, flash.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, particle: Particle): void {
    const lifeRatio = clamp(particle.life / particle.maxLife, 0, 1);
    let alpha = particle.kind === 'trail' ? lifeRatio * 0.7 : 0.35 + lifeRatio * 0.65;
    if (lifeRatio < 0.4) {
      alpha *= 0.4 + Math.random() * 0.6;
    }

    ctx.strokeStyle = hexToRgba(particle.color, alpha * 0.85);
    ctx.lineWidth = particle.kind === 'core' ? 1.4 : 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(particle.prevX, particle.prevY);
    ctx.lineTo(particle.x, particle.y);
    ctx.stroke();

    ctx.fillStyle = hexToRgba('#ffffff', alpha);
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * (0.55 + lifeRatio * 0.45), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hexToRgba(particle.color, alpha * 0.8);
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * 1.35, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawRocket(ctx: CanvasRenderingContext2D, rocket: Rocket): void {
    ctx.strokeStyle = hexToRgba(rocket.color, 0.85);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rocket.prevX, rocket.prevY);
    ctx.lineTo(rocket.x, rocket.y);
    ctx.stroke();

    const glow = ctx.createRadialGradient(rocket.x, rocket.y, 0, rocket.x, rocket.y, 10);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.4, hexToRgba(rocket.color, 0.7));
    glow.addColorStop(1, hexToRgba(rocket.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(rocket.x, rocket.y, 10, 0, Math.PI * 2);
    ctx.fill();
  }
}
