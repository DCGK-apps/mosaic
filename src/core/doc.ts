import { clampSide } from './formats';
import { autoLayout, fixedLayout } from './layouts';
import { createRng } from './random';
import { cleanText, type TextBox } from './text';
import { moveEdge } from './edges';
import { flipEdge, isolateSegment, joinLine } from './restructure';
import { leaves, removePhoto, setFrac, swapLeaves } from './tree';
import { DEFAULT_OUTER } from './geometry';
import type { Crop, Doc, LayoutMode, Node, OuterFrame, Photo, Sheet } from './types';

export const DEFAULT_SHEET: Sheet = { widthMm: 504, heightMm: 506, gapMm: 5, radiusMm: 0, frameColor: '#ffffff', outerFrame: false };
export const MAX_GAP_MM = 30;
export const MAX_RADIUS_MM = 50;
/** The frame around can be wider than the edges (a passe-partout). */
export const MAX_FRAME_MM = 60;

const clampTo = (max: number, v: unknown, fallback: number) => Math.min(max, Math.max(0, typeof v === 'number' && Number.isFinite(v) ? v : fallback));
const COLOR = /^#[0-9a-f]{6}$/i;

/** A valid frame-around style; missing or broken values fall back to "same as the edges". */
export function cleanOuter(o: Partial<OuterFrame> | undefined): OuterFrame {
  return {
    widthMm: clampTo(MAX_FRAME_MM, o?.widthMm, DEFAULT_OUTER.widthMm),
    color: typeof o?.color === 'string' && COLOR.test(o.color) ? o.color : DEFAULT_OUTER.color,
    radiusMm: clampTo(MAX_RADIUS_MM, o?.radiusMm, DEFAULT_OUTER.radiusMm),
    sameWidth: o?.sameWidth !== false,
    sameColor: o?.sameColor !== false,
    sameRadius: o?.sameRadius !== false,
  };
}
export const AUTO_HISTORY_LIMIT = 50;

export function emptyDoc(): Doc {
  return { photos: [], magazine: [], sheet: { ...DEFAULT_SHEET }, mode: 'auto', tree: null, autoHistory: [], autoIndex: 0 };
}

/** The layout currently on the sheet. */
export function currentTree(doc: Doc): Node | null {
  return doc.mode === 'auto' ? (doc.autoHistory[doc.autoIndex] ?? null) : doc.tree;
}

export type DocAction =
  | { type: 'addPhotos'; photos: Photo[]; seed: number }
  | { type: 'toMagazine'; photoId: string; seed: number }
  | { type: 'fromMagazine'; photoId: string; seed: number }
  | { type: 'deleteFromMagazine'; photoId: string }
  | { type: 'setMode'; mode: LayoutMode; seed: number }
  | { type: 'shuffle'; seed: number }
  | { type: 'autoStep'; delta: number }
  | { type: 'setFrac'; splitId: string; frac: number }
  /** Drag of an edge: like setFrac, but every other edge stays in place (see edges.ts). */
  | { type: 'moveEdge'; splitId: string; frac: number }
  /** Same picture, but the part of the edge under (x, y) mm becomes a divider of its own (see restructure.ts). */
  | { type: 'isolate'; splitId: string; x: number; y: number }
  /** Same picture, but the edge and the parts in line with it become one divider – the whole line. */
  | { type: 'joinLine'; splitId: string }
  /** Double click on an edge: the part under (x, y) mm turns from vertical to horizontal or back. */
  | { type: 'flipEdge'; splitId: string; x: number; y: number }
  | { type: 'swap'; leafA: string; leafB: string }
  | { type: 'setCrop'; photoId: string; crop: Crop }
  | { type: 'setSheet'; patch: Partial<Sheet> }
  | { type: 'rotateSheet' }
  | { type: 'addText'; box: TextBox }
  | { type: 'updateText'; id: string; patch: Partial<Omit<TextBox, 'id'>> }
  | { type: 'deleteText'; id: string };

function withTree(doc: Doc, tree: Node | null): Doc {
  if (doc.mode !== 'auto') return { ...doc, tree };
  if (!tree) return { ...doc, autoHistory: [], autoIndex: 0 };
  const autoHistory = [...doc.autoHistory];
  autoHistory[doc.autoIndex] = tree;
  return { ...doc, autoHistory };
}

/** True when the layout shows exactly the photos on the sheet. */
function fits(tree: Node | null | undefined, photos: Photo[]): boolean {
  if (!tree) return photos.length === 0;
  const ids = leaves(tree).map((l) => l.photoId).toSorted();
  const want = photos.map((p) => p.id).toSorted();
  return ids.length === want.length && ids.every((id, i) => id === want[i]);
}

/**
 * A fresh layout of the current photos in the current mode. In a fixed mode
 * the drawn auto layouts are kept – `setMode` brings them back if they still
 * show the same photos.
 */
function relayout(doc: Doc, seed: number): Doc {
  const rng = createRng(seed);
  if (doc.photos.length === 0) return { ...doc, tree: null, autoHistory: [], autoIndex: 0 };
  if (doc.mode === 'auto') return { ...doc, tree: null, autoHistory: [autoLayout(doc.photos, doc.sheet, rng)!], autoIndex: 0 };
  return { ...doc, tree: fixedLayout(doc.mode, doc.photos, rng) };
}

export function docReducer(doc: Doc, action: DocAction): Doc {
  switch (action.type) {
    case 'addPhotos':
      if (action.photos.length === 0) return doc;
      return relayout({ ...doc, photos: [...doc.photos, ...action.photos] }, action.seed);

    case 'toMagazine': {
      const photo = doc.photos.find((p) => p.id === action.photoId);
      if (!photo) return doc;
      const next = { ...doc, photos: doc.photos.filter((p) => p !== photo), magazine: [...doc.magazine, photo] };
      const tree = currentTree(doc);
      // Auto: the rest of the drawn layout stays, the neighbour fills the gap.
      if (doc.mode === 'auto' && tree) {
        const rest = removePhoto(tree, photo.id);
        return rest ? { ...next, autoHistory: [rest], autoIndex: 0 } : relayout(next, action.seed);
      }
      return relayout(next, action.seed);
    }

    case 'fromMagazine': {
      const photo = doc.magazine.find((p) => p.id === action.photoId);
      if (!photo) return doc;
      return relayout({ ...doc, magazine: doc.magazine.filter((p) => p !== photo), photos: [...doc.photos, photo] }, action.seed);
    }

    case 'deleteFromMagazine':
      return { ...doc, magazine: doc.magazine.filter((p) => p.id !== action.photoId) };

    case 'setMode': {
      if (action.mode === doc.mode) return doc;
      const next = { ...doc, mode: action.mode };
      if (action.mode === 'auto' && fits(doc.autoHistory[doc.autoIndex], doc.photos)) return next;
      return relayout(next, action.seed);
    }

    case 'shuffle': {
      if (doc.mode !== 'auto' || doc.photos.length === 0) return doc;
      const tree = autoLayout(doc.photos, doc.sheet, createRng(action.seed))!;
      const autoHistory = [...doc.autoHistory, tree].slice(-AUTO_HISTORY_LIMIT);
      return { ...doc, autoHistory, autoIndex: autoHistory.length - 1 };
    }

    case 'autoStep': {
      const autoIndex = Math.min(doc.autoHistory.length - 1, Math.max(0, doc.autoIndex + action.delta));
      return autoIndex === doc.autoIndex ? doc : { ...doc, autoIndex };
    }

    case 'setFrac': {
      const tree = currentTree(doc);
      if (!tree) return doc;
      const next = setFrac(tree, action.splitId, action.frac);
      return next === tree ? doc : withTree(doc, next);
    }

    case 'moveEdge': {
      const tree = currentTree(doc);
      if (!tree) return doc;
      const next = moveEdge(tree, doc.sheet, action.splitId, action.frac);
      return next === tree ? doc : withTree(doc, next);
    }

    case 'isolate': {
      const tree = currentTree(doc);
      if (!tree) return doc;
      const next = isolateSegment(tree, doc.sheet, action.splitId, { x: action.x, y: action.y });
      return next === tree ? doc : withTree(doc, next);
    }

    case 'joinLine': {
      const tree = currentTree(doc);
      if (!tree) return doc;
      const next = joinLine(tree, doc.sheet, action.splitId);
      return next === tree ? doc : withTree(doc, next);
    }

    case 'flipEdge': {
      const tree = currentTree(doc);
      if (!tree) return doc;
      const next = flipEdge(tree, doc.sheet, action.splitId, { x: action.x, y: action.y });
      return next === tree ? doc : withTree(doc, next);
    }

    case 'swap': {
      const tree = currentTree(doc);
      if (!tree) return doc;
      const next = swapLeaves(tree, action.leafA, action.leafB);
      return next === tree ? doc : withTree(doc, next);
    }

    case 'setCrop': {
      const { crop } = action;
      let changed = false;
      const photos = doc.photos.map((p) => {
        if (p.id !== action.photoId || (p.crop.x === crop.x && p.crop.y === crop.y && p.crop.zoom === crop.zoom)) return p;
        changed = true;
        return { ...p, crop };
      });
      return changed ? { ...doc, photos } : doc;
    }

    case 'setSheet': {
      const sheet = { ...doc.sheet, ...action.patch };
      sheet.widthMm = clampSide(sheet.widthMm);
      sheet.heightMm = clampSide(sheet.heightMm);
      sheet.gapMm = Math.min(MAX_GAP_MM, Math.max(0, sheet.gapMm || 0));
      sheet.radiusMm = Math.min(MAX_RADIUS_MM, Math.max(0, sheet.radiusMm || 0));
      sheet.outerFrame = sheet.outerFrame === true;
      if (sheet.outer) {
        const outer = cleanOuter(sheet.outer);
        const old = doc.sheet.outer;
        sheet.outer = old && (Object.keys(outer) as (keyof OuterFrame)[]).every((k) => outer[k] === old[k]) ? old : outer;
      }
      const same = (Object.keys(sheet) as (keyof Sheet)[]).every((k) => sheet[k] === doc.sheet[k]);
      return same ? doc : { ...doc, sheet };
    }

    case 'rotateSheet':
      return { ...doc, sheet: { ...doc.sheet, widthMm: doc.sheet.heightMm, heightMm: doc.sheet.widthMm } };

    case 'addText':
      return { ...doc, texts: [...(doc.texts ?? []), cleanText(action.box)] };

    case 'updateText': {
      const texts = doc.texts ?? [];
      const old = texts.find((t) => t.id === action.id);
      if (!old) return doc;
      const next = cleanText({ ...old, ...action.patch, id: old.id });
      if ((Object.keys(next) as (keyof TextBox)[]).every((k) => next[k] === old[k])) return doc;
      return { ...doc, texts: texts.map((t) => (t === old ? next : t)) };
    }

    case 'deleteText': {
      const texts = doc.texts ?? [];
      return texts.some((t) => t.id === action.id) ? { ...doc, texts: texts.filter((t) => t.id !== action.id) } : doc;
    }
  }
}
