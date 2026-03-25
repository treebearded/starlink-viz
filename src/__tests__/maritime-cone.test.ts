import { describe, it, expect } from 'vitest';
import {
  scannerConeHalfAngle,
  isShipInArvakerFootprint,
  hasLineOfSightToShip,
  angleFromNadirRad,
  createDemoFleet,
  shipSurfacePosition,
} from '@/lib/demo/ais-ships';
import { ARVAKER_SWATH_GLOBE_UNITS } from '@/lib/config';

describe('scannerConeHalfAngle', () => {
  it('matches atan2(radius, slant) in globe units', () => {
    const w = ARVAKER_SWATH_GLOBE_UNITS;
    const h = scannerConeHalfAngle(1.1, w);
    expect(h).toBeCloseTo(Math.atan2(w, 0.1), 5);
  });
});

describe('hasLineOfSightToShip', () => {
  it('allows direct view to a ship under the satellite', () => {
    const sat = { x: 0, y: 1.12, z: 0 };
    const ship = { x: 0, y: 1.001, z: 0 };
    expect(hasLineOfSightToShip(sat, ship, 1)).toBe(true);
  });

  it('blocks ray that passes through Earth to antipodal region', () => {
    const sat = { x: 0, y: 1.12, z: 0 };
    const ship = { x: 0, y: -1.001, z: 0 };
    expect(hasLineOfSightToShip(sat, ship, 1)).toBe(false);
  });
});

describe('angleFromNadirRad', () => {
  it('is ~0 for ship almost along nadir', () => {
    const sat = { x: 0, y: 1.12, z: 0 };
    const ship = { x: 0, y: 1.001, z: 0 };
    expect(angleFromNadirRad(sat, ship)).toBeLessThan(0.01);
  });
});

describe('isShipInArvakerFootprint', () => {
  const w = ARVAKER_SWATH_GLOBE_UNITS;

  it('includes surface point near subsatellite', () => {
    const sat = { x: 0, y: 1.12, z: 0 };
    const ship = { x: 0, y: 1.001, z: 0 };
    expect(isShipInArvakerFootprint(sat, ship, w)).toBe(true);
  });

  it('excludes antipodal point (through Earth; nadir angle alone would not)', () => {
    const sat = { x: 0, y: 1.12, z: 0 };
    const ship = { x: 0, y: -1.001, z: 0 };
    expect(isShipInArvakerFootprint(sat, ship, w)).toBe(false);
  });

  it('excludes ships far across the globe from subsat', () => {
    const sat = { x: 0, y: 1.12, z: 0 };
    const len = Math.hypot(0.85, 0.45, 0);
    const k = 1.001 / len;
    const ship = { x: 0.85 * k, y: 0.45 * k, z: 0 };
    expect(isShipInArvakerFootprint(sat, ship, w)).toBe(false);
  });
});

describe('createDemoFleet', () => {
  it('places ships with valid surface positions', () => {
    const ships = createDemoFleet(20, 42);
    expect(ships).toHaveLength(20);
    for (const s of ships) {
      const p = shipSurfacePosition(s);
      const len = Math.hypot(p.x, p.y, p.z);
      expect(len).toBeGreaterThan(0.99);
      expect(len).toBeLessThan(1.02);
    }
  });
});
