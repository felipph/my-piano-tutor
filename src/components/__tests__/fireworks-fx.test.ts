import { describe, expect, it } from 'vitest';
import { FireworksSystem } from '@/components/fireworks-fx';

const DT = 1 / 60;

function advanceUntil(
  system: FireworksSystem,
  predicate: () => boolean,
  maxSeconds = 6,
): void {
  let elapsed = 0;
  while (elapsed < maxSeconds && !predicate()) {
    system.update(DT);
    elapsed += DT;
  }
}

describe('FireworksSystem', () => {
  it('launches salvo rockets that detonate into burst particles and flashes', () => {
    const system = new FireworksSystem();
    system.launchSalvo(4, 800, 600, 'rainbow');

    expect(system.getCounts().rockets).toBe(4);
    expect(system.getCounts().flashes).toBe(0);

    advanceUntil(system, () => system.getCounts().rockets === 0);

    const counts = system.getCounts();
    expect(counts.rockets).toBe(0);
    expect(counts.particles).toBeGreaterThan(0);
    expect(counts.flashes).toBeGreaterThan(0);
  });

  it('keeps burstAt particles bounded by maxParticles', () => {
    const system = new FireworksSystem(36);
    system.burstAt(120, 80, 'gold-overdrive', 200);
    expect(system.getCounts().particles).toBeLessThanOrEqual(36);
    expect(system.getCounts().particles).toBeGreaterThan(0);

    system.burstAt(240, 90, 'emerald-cyan', 80);
    expect(system.getCounts().particles).toBeLessThanOrEqual(36);
  });

  it('decays particles to zero after sufficient update time', () => {
    const system = new FireworksSystem();
    system.burstAt(200, 140, 'violet-gold');
    expect(system.getCounts().particles).toBeGreaterThan(0);

    for (let i = 0; i < 60 * 4; i += 1) {
      system.update(DT);
    }

    expect(system.getCounts().particles).toBe(0);
    expect(system.getCounts().flashes).toBe(0);
  });

  it('clears rockets, particles, and flashes for Zen mode', () => {
    const system = new FireworksSystem();
    system.launchSalvo(3, 640, 480, 'gold-overdrive');
    system.update(0.2);
    system.burstAt(180, 120, 'rainbow');

    const before = system.getCounts();
    expect(before.rockets + before.particles + before.flashes).toBeGreaterThan(0);

    system.clear();

    expect(system.getCounts()).toEqual({ rockets: 0, particles: 0, flashes: 0 });
  });
});
