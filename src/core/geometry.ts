import type { Dir, Node, OuterFrame, Rect, Sheet } from './types';

export interface CellBox extends Rect {
  leafId: string;
  photoId: string;
}

export interface DividerBox extends Rect {
  splitId: string;
  dir: Dir;
  /** Length along which the divider moves (the split's size minus the gap). */
  available: number;
  frac: number;
}

export interface Layout {
  cells: CellBox[];
  dividers: DividerBox[];
}

/** What the layout needs to know about the sheet. */
export type LayoutSheet = Pick<Sheet, 'widthMm' | 'heightMm' | 'gapMm' | 'outerFrame' | 'outer'>;

/** The frame around as it is first shown: everything the same as the edges. */
export const DEFAULT_OUTER: OuterFrame = { widthMm: 5, color: '#ffffff', radiusMm: 0, sameWidth: true, sameColor: true, sameRadius: true };

/** The look of the frame around (with "same as the edges" resolved), or null without one. */
export function frameOf(sheet: Pick<Sheet, 'gapMm' | 'radiusMm' | 'frameColor' | 'outerFrame' | 'outer'>): { widthMm: number; color: string; radiusMm: number } | null {
  if (!sheet.outerFrame) return null;
  const o = sheet.outer ?? DEFAULT_OUTER;
  return {
    widthMm: o.sameWidth ? sheet.gapMm : o.widthMm,
    color: o.sameColor ? sheet.frameColor : o.color,
    radiusMm: o.sameRadius ? sheet.radiusMm : o.radiusMm,
  };
}

/** The part of the sheet the photos fill: all of it, or inside the frame around. */
export function sheetArea(sheet: LayoutSheet): Rect {
  const w = Math.max(0, sheet.widthMm);
  const h = Math.max(0, sheet.heightMm);
  if (!sheet.outerFrame) return { x: 0, y: 0, w, h };
  const o = sheet.outer ?? DEFAULT_OUTER;
  const width = o.sameWidth ? sheet.gapMm : o.widthMm;
  // A frame wider than the sheet would leave no room; a tenth of the shorter side always stays for the photos.
  const m = Math.min(Math.max(0, width), (Math.min(w, h) * 0.9) / 2);
  return { x: m, y: m, w: w - 2 * m, h: h - 2 * m };
}

/**
 * Positions of all cells and dividers, in millimetres of the sheet.
 * The single source of truth for both the on-screen preview and the export,
 * so the saved file looks exactly like the screen.
 */
export function computeLayout(tree: Node | null, sheet: LayoutSheet): Layout {
  const out: Layout = { cells: [], dividers: [] };
  if (!tree) return out;
  const gap = Math.max(0, sheet.gapMm);
  const walk = (node: Node, r: Rect): void => {
    if (node.kind === 'leaf') {
      out.cells.push({ ...r, leafId: node.id, photoId: node.photoId });
      return;
    }
    const vertical = node.dir === 'V';
    const length = vertical ? r.w : r.h;
    const g = Math.min(gap, length);
    const available = length - g;
    const first = available * node.frac;
    const second = available - first;
    if (vertical) {
      walk(node.a, { x: r.x, y: r.y, w: first, h: r.h });
      out.dividers.push({ splitId: node.id, dir: 'V', x: r.x + first, y: r.y, w: g, h: r.h, available, frac: node.frac });
      walk(node.b, { x: r.x + first + g, y: r.y, w: second, h: r.h });
    } else {
      walk(node.a, { x: r.x, y: r.y, w: r.w, h: first });
      out.dividers.push({ splitId: node.id, dir: 'H', x: r.x, y: r.y + first, w: r.w, h: g, available, frac: node.frac });
      walk(node.b, { x: r.x, y: r.y + first + g, w: r.w, h: second });
    }
  };
  walk(tree, sheetArea(sheet));
  return out;
}

/** Corner radius that fits the cell (CSS and canvas both cap it at half the shorter side). */
export function cellRadius(radiusMm: number, cell: Rect): number {
  return Math.max(0, Math.min(radiusMm, cell.w / 2, cell.h / 2));
}

/** Corner radii of a cell, in mm: top-left, top-right, bottom-right, bottom-left (CSS and canvas order). */
export type Corners = [number, number, number, number];

const TOUCH_MM = 0.01;

/** Radius of the frame's 4 inner corners (the corners of the photo area), capped to fit; 0 without a frame. */
export function areaRadius(sheet: LayoutSheet & Pick<Sheet, 'radiusMm' | 'frameColor'>): number {
  const frame = frameOf(sheet);
  return frame ? cellRadius(frame.radiusMm, sheetArea(sheet)) : 0;
}

/**
 * Radii of the cell's corners. The whole collage is rounded like one photo:
 * a corner lying on a corner of the photo area takes the frame's radius
 * (only 4 such corners exist), every other corner the edges' radius.
 */
export function cellCorners(sheet: LayoutSheet & Pick<Sheet, 'radiusMm' | 'frameColor'>, cell: Rect): Corners {
  const inner = cellRadius(sheet.radiusMm, cell);
  if (!sheet.outerFrame) return [inner, inner, inner, inner];
  const outer = cellRadius(areaRadius(sheet), cell);
  const area = sheetArea(sheet);
  const left = Math.abs(cell.x - area.x) < TOUCH_MM;
  const top = Math.abs(cell.y - area.y) < TOUCH_MM;
  const right = Math.abs(cell.x + cell.w - (area.x + area.w)) < TOUCH_MM;
  const bottom = Math.abs(cell.y + cell.h - (area.y + area.h)) < TOUCH_MM;
  const pick = (a: boolean, b: boolean) => (a && b ? outer : inner);
  return [pick(top, left), pick(top, right), pick(bottom, right), pick(bottom, left)];
}
