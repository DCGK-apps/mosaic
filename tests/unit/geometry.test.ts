import { describe, expect, it } from 'vitest';
import { cellCorners, cellRadius, computeLayout, DEFAULT_OUTER, frameOf, sheetArea } from '../../src/core/geometry';
import { leaf, split } from './helpers';

const sheet = { widthMm: 210, heightMm: 100, gapMm: 10 };

describe('computeLayout', () => {
  it('splits the space without the gap by the divider position', () => {
    const { cells, dividers } = computeLayout(split('s', 'V', 0.25, leaf('a'), leaf('b')), sheet);
    expect(cells.map(({ x, y, w, h }) => [x, y, w, h])).toEqual([
      [0, 0, 50, 100],
      [60, 0, 150, 100],
    ]);
    expect(dividers).toEqual([{ splitId: 's', dir: 'V', x: 50, y: 0, w: 10, h: 100, available: 200, frac: 0.25 }]);
  });

  it('tiles the sheet: cells plus gaps cover it exactly, without overlaps', () => {
    const tree = split('s1', 'H', 0.4, split('s2', 'V', 0.5, leaf('a'), leaf('b')), split('s3', 'V', 0.7, leaf('c'), leaf('d')));
    const { cells, dividers } = computeLayout(tree, { widthMm: 300, heightMm: 200, gapMm: 6 });
    const cellArea = cells.reduce((s, c) => s + c.w * c.h, 0);
    // One horizontal band across the sheet, one vertical band in each row.
    const gapArea = 300 * 6 + dividers.filter((d) => d.dir === 'V').reduce((s, d) => s + d.w * d.h, 0);
    expect(cellArea + gapArea).toBeCloseTo(300 * 200);
    for (const a of cells)
      for (const b of cells) {
        if (a === b) continue;
        const overlap = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        expect(overlap).toBe(0);
      }
  });

  it('handles an empty tree, one photo and a gap larger than the space', () => {
    expect(computeLayout(null, sheet)).toEqual({ cells: [], dividers: [] });
    expect(computeLayout(leaf('a'), sheet).cells[0]).toMatchObject({ x: 0, y: 0, w: 210, h: 100 });
    const tiny = computeLayout(split('s', 'H', 0.5, leaf('a'), leaf('b')), { widthMm: 10, heightMm: 4, gapMm: 50 });
    expect(tiny.cells.every((c) => c.h >= 0)).toBe(true);
  });

  it('with a frame around, the photos sit inside a border as wide as the gap', () => {
    const framed = { ...sheet, outerFrame: true };
    expect(sheetArea(framed)).toEqual({ x: 10, y: 10, w: 190, h: 80 });
    expect(sheetArea(sheet)).toEqual({ x: 0, y: 0, w: 210, h: 100 });
    const { cells } = computeLayout(split('s', 'V', 0.5, leaf('a'), leaf('b')), framed);
    expect(cells.map(({ x, y, w, h }) => [x, y, w, h])).toEqual([
      [10, 10, 90, 80],
      [110, 10, 90, 80],
    ]);
    // A frame too wide for the sheet still leaves room for the photos.
    const tiny = sheetArea({ widthMm: 20, heightMm: 10, gapMm: 50, outerFrame: true });
    expect(tiny.w).toBeGreaterThan(0);
    expect(tiny.h).toBeCloseTo(1);
  });

  it('caps the corner radius at half the shorter side', () => {
    expect(cellRadius(5, { x: 0, y: 0, w: 100, h: 50 })).toBe(5);
    expect(cellRadius(40, { x: 0, y: 0, w: 100, h: 50 })).toBe(25);
    expect(cellRadius(-1, { x: 0, y: 0, w: 100, h: 50 })).toBe(0);
  });
});

describe('frame around', () => {
  const edges = { widthMm: 210, heightMm: 100, gapMm: 10, radiusMm: 3, frameColor: '#ffffff' };
  const own = { widthMm: 20, color: '#000000', radiusMm: 12, sameWidth: false, sameColor: false, sameRadius: false };

  it('takes every value from the edges by default (also in saves without its own settings)', () => {
    expect(frameOf(edges)).toBeNull();
    expect(frameOf({ ...edges, outerFrame: true })).toEqual({ widthMm: 10, color: '#ffffff', radiusMm: 3 });
    expect(frameOf({ ...edges, outerFrame: true, outer: DEFAULT_OUTER })).toEqual({ widthMm: 10, color: '#ffffff', radiusMm: 3 });
    expect(frameOf({ ...edges, outerFrame: true, outer: own })).toEqual({ widthMm: 20, color: '#000000', radiusMm: 12 });
    expect(frameOf({ ...edges, outerFrame: true, outer: { ...own, sameColor: true } })!.color).toBe('#ffffff');
  });

  it('its own width sets the space for the photos; the edges between them stay as they are', () => {
    const framed = { ...edges, outerFrame: true, outer: own };
    expect(sheetArea(framed)).toEqual({ x: 20, y: 20, w: 170, h: 60 });
    const { cells } = computeLayout(split('s', 'V', 0.5, leaf('a'), leaf('b')), framed);
    expect(cells.map(({ x, w }) => [x, w])).toEqual([
      [20, 80],
      [110, 80],
    ]);
    // Edges of 0 mm with a frame: photos touch each other inside the frame.
    const touching = computeLayout(split('s', 'V', 0.5, leaf('a'), leaf('b')), { ...framed, gapMm: 0 }).cells;
    expect(touching[0]!.x + touching[0]!.w).toBe(touching[1]!.x);
  });

  it('only the 4 corners of the collage take the frame radius, the others the edges radius', () => {
    const framed = { ...edges, outerFrame: true, outer: own };
    const tree = split('r', 'H', 0.5, split('t', 'V', 0.5, leaf('a'), leaf('b')), leaf('c'));
    const { cells } = computeLayout(tree, framed);
    // Only the 4 corners of the whole collage take the frame's radius, like one photo.
    expect(cells.map((c) => cellCorners(framed, c))).toEqual([
      [12, 3, 3, 3], // top-left photo
      [3, 12, 3, 3], // top-right
      [3, 3, 12, 12], // the bottom photo spans the width: both bottom corners
    ]);
    // Without the frame, every corner uses the edges radius.
    expect(cellCorners(edges, cells[0]!)).toEqual([3, 3, 3, 3]);
    // The radius is capped at half the shorter side.
    expect(cellCorners({ ...framed, outer: { ...own, radiusMm: 99 } }, cells[2]!)[3]).toBe(cells[2]!.h / 2);
  });
});
