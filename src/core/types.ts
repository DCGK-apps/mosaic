/**
 * Data model of a mosaic. Everything here is plain, serialisable data: the
 * image bytes live outside the document (see storage/ and hooks/useImages).
 */

/** `V` – a vertical divider (children side by side), `H` – a horizontal one (stacked). */
export type Dir = 'V' | 'H';

export interface Leaf {
  kind: 'leaf';
  id: string;
  photoId: string;
}

export interface Split {
  kind: 'split';
  id: string;
  dir: Dir;
  /** Share of the available length (without the gap) taken by `a`, 0..1. */
  frac: number;
  /** Left (V) or top (H) part. */
  a: Node;
  /** Right (V) or bottom (H) part. */
  b: Node;
}

export type Node = Leaf | Split;

/**
 * How a photo sits in its cell. The photo always covers the whole cell
 * ("cover"), so there is never an empty gap inside a cell:
 * - `zoom` ≥ 1 magnifies it further,
 * - `x`/`y` in -1..1 move it within the part that overflows the cell
 *   (0 = centred, -1 = left/top edge of the photo at the cell edge… etc.).
 */
export interface Crop {
  x: number;
  y: number;
  zoom: number;
}

export interface Photo {
  id: string;
  name: string;
  /** Natural size in pixels – only the aspect ratio matters for the layout. */
  width: number;
  height: number;
  crop: Crop;
}

export interface Sheet {
  widthMm: number;
  heightMm: number;
  /** Edges: the gap between photos, in millimetres of the printed sheet. */
  gapMm: number;
  /** Corner radius of the photos, in millimetres (the 4 corners of the collage use the frame's own). */
  radiusMm: number;
  /** Colour of the edges between photos. */
  frameColor: string;
  /** A frame runs around the whole collage; without it photos reach the sheet's edges. */
  outerFrame?: boolean;
  /** Look of the frame around; missing in older saves = everything the same as the edges. */
  outer?: OuterFrame;
}

/**
 * The frame around the collage. Each value has a "same as the edges" switch;
 * turning it off starts the own value from the edges' current one.
 */
export interface OuterFrame {
  widthMm: number;
  color: string;
  /** Radius of the frame's 4 inner corners (the collage rounded like one photo). */
  radiusMm: number;
  sameWidth: boolean;
  sameColor: boolean;
  sameRadius: boolean;
}

export type LayoutMode = 'auto' | 'grid' | 'central' | 'rows' | 'cols';

export interface Doc {
  /** Photos placed on the sheet, in the order they were added. */
  photos: Photo[];
  /** Photos put aside ("Magazyn odłożonych"). */
  magazine: Photo[];
  sheet: Sheet;
  mode: LayoutMode;
  /** Layout for the non-auto modes. */
  tree: Node | null;
  /** Layouts drawn in the auto mode – the user can browse them. */
  autoHistory: Node[];
  autoIndex: number;
  /** Captions on the sheet, drawn above the photos in this order. */
  texts?: TextBox[];
  /**
   * Set on the collages of an automatic series ("Kolaże z folderu"): which
   * collage of the series this document is, so edits go back to it.
   */
  batchKey?: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type FontId = 'roboto' | 'lora' | 'playfair' | 'oswald' | 'caveat' | 'pacifico' | 'comfortaa';
export type TextAlign = 'left' | 'center' | 'right';

/** A caption on the sheet (see core/text.ts). */
export interface TextBox {
  id: string;
  /** The caption; may have several lines ("\n"). */
  text: string;
  /** Centre of the caption as a share of the sheet's width and height (0..1), so it stays in place when the size changes. */
  x: number;
  y: number;
  /** Font size in millimetres of the printed sheet. */
  sizeMm: number;
  font: FontId;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string;
  align: TextAlign;
  /** Clockwise, in degrees (-180..180). */
  rotation: number;
  /** Soft dark shadow – makes a caption readable on a busy photo. */
  shadow: boolean;
}
