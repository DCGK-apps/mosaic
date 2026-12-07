import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { beginEdgeDrag, cellEdge, dragFrac, nearestCellEdge, type EdgeDrag, type Junction } from '../../core/edges';
import type { CellBox, Layout } from '../../core/geometry';
import { isolateSegment, joinLine } from '../../core/restructure';
import type { Dir, Node, Sheet } from '../../core/types';
import type { Mosaic } from '../../hooks/useMosaic';

/** Grab area of an edge in screen pixels (also when the frame is thin or 0). */
export const HIT_PX = 16;
/** An edge snaps to another one in line with it from this distance (Shift: no snapping). */
const SNAP_PX = 6;
/** At a crossing the first movement tells which edge is meant. */
const DIRECTION_SLOP_PX = 4;
/** Movement below this is still a click. */
const MOVE_SLOP_PX = 2;
/** Two clicks (taps) on an edge within this time and distance turn it around. */
const DOUBLE_TAP_MS = 400;
const DOUBLE_TAP_PX = 12;

interface Params {
  tree: Node | null;
  sheet: Sheet;
  layout: Layout;
  /** Screen pixels per millimetre. */
  scale: number;
  sheetRef: RefObject<HTMLDivElement | null>;
  act: Mosaic['act'];
  endGesture: () => void;
}

/**
 * Dragging edges. Two ways to grab:
 * - an edge (cursor ↔ / ↕): only that part moves – a line crossed by another
 *   one is cut there first (isolateSegment), so the shortest piece moves;
 * - a crossing (knob, cursor ✥): the first movement picks the line
 *   (sideways → the vertical one, up/down → the horizontal one) and the whole
 *   line moves – parts in line with each other are joined first (joinLine).
 * - a photo, with the "Układ" tool: the movement picks the axis and the
 *   photo's edge nearer to the finger moves (only that part, as above).
 * Cells never collapse, edges snap into line with others; one drag = one undo step.
 */
export function useEdgeDrag(params: Params): {
  active: string | null;
  onGrabEdge: (splitId: string, e: ReactPointerEvent) => void;
  onGrabJunction: (j: Junction, e: ReactPointerEvent) => void;
  onGrabCell: (cell: CellBox, e: ReactPointerEvent) => void;
} {
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  });
  const [active, setActive] = useState<string | null>(null);
  /** The last click on an edge (or a photo) that did not move it – for the double click. */
  const lastTap = useRef<{ target: string; time: number; x: number; y: number } | null>(null);
  /** True on the second of two clicks on the same target close in time and place. */
  const isDouble = useCallback((target: string, ev: PointerEvent) => {
    const prev = lastTap.current;
    const now = ev.timeStamp;
    if (prev && prev.target === target && now - prev.time < DOUBLE_TAP_MS && Math.hypot(ev.clientX - prev.x, ev.clientY - prev.y) < DOUBLE_TAP_PX) {
      lastTap.current = null;
      return true;
    }
    lastTap.current = { target, time: now, x: ev.clientX, y: ev.clientY };
    return false;
  }, []);

  /** `pick` chooses the edge once the direction of the movement is known (null: not yet). */
  const start = useCallback((
    e: ReactPointerEvent,
    pick: (dir: Dir | null, at: { x: number; y: number }) => string | null,
    mode: 'part' | 'line',
    onClick?: (ev: PointerEvent, at: { x: number; y: number }) => void,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const { scale, sheetRef } = latest.current;
    const rect = sheetRef.current?.getBoundingClientRect();
    if (!rect || scale <= 0) return;
    const at = { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
    const pointerId = e.pointerId;
    // The grabbed knob or edge may be re-rendered or replaced while the layout
    // changes; a phone ends the touch when its element leaves the page. The
    // sheet stays, so the pointer is held by the sheet for the whole drag.
    try {
      sheetRef.current?.setPointerCapture(pointerId);
    } catch {
      /* the pointer is already gone */
    }
    const origin = { x: e.clientX, y: e.clientY };
    let chosen = pick(null, at);
    let drag: EdgeDrag | null = null;
    if (chosen) setActive(chosen);

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - origin.x;
      const dy = ev.clientY - origin.y;
      if (!chosen) {
        if (Math.hypot(dx, dy) < DIRECTION_SLOP_PX) return;
        chosen = pick(Math.abs(dx) >= Math.abs(dy) ? 'V' : 'H', at);
        if (!chosen) return;
        setActive(chosen);
      }
      const { tree, sheet, scale: s, act } = latest.current;
      if (!drag) {
        if (!tree) return;
        // Same picture, rebuilt so that the grabbed part (or the whole line) is one edge.
        const next = mode === 'part' ? isolateSegment(tree, sheet, chosen, at) : joinLine(tree, sheet, chosen);
        const dir = beginEdgeDrag(next, sheet, chosen)?.dir;
        if (!dir || Math.abs(dir === 'V' ? dx : dy) < MOVE_SLOP_PX) return;
        if (next !== tree) act(mode === 'part' ? { type: 'isolate', splitId: chosen, x: at.x, y: at.y } : { type: 'joinLine', splitId: chosen }, { transient: true });
        drag = beginEdgeDrag(next, sheet, chosen);
        if (!drag) return;
      }
      const frac = dragFrac(drag, (drag.dir === 'V' ? dx : dy) / s, ev.shiftKey ? 0 : SNAP_PX / s);
      act({ type: 'moveEdge', splitId: drag.splitId, frac }, { transient: true });
    };
    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      setActive(null);
      latest.current.endGesture();
      // Pointer events, not dblclick: dblclick does not fire for touch everywhere.
      if (!drag && ev.type === 'pointerup' && Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) < DIRECTION_SLOP_PX) onClick?.(ev, at);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }, []);

  const onGrabEdge = useCallback(
    (splitId: string, e: ReactPointerEvent) =>
      start(e, () => splitId, 'part', (ev, at) => {
        if (isDouble(`edge:${splitId}`, ev)) latest.current.act({ type: 'flipEdge', splitId, x: at.x, y: at.y });
      }),
    [start, isDouble],
  );
  const onGrabJunction = useCallback(
    (j: Junction, e: ReactPointerEvent) => start(e, (dir) => (dir === 'V' ? j.vertical[0] : dir === 'H' ? j.horizontal[0] : null) ?? null, 'line'),
    [start],
  );
  const onGrabCell = useCallback(
    (cell: CellBox, e: ReactPointerEvent) =>
      start(
        e,
        (dir, at) => {
          if (!dir) return null;
          const d = cellEdge(latest.current.layout, cell, dir, at);
          if (!d) return null;
          // Cut the edge where it borders this photo: the point on the edge next to the finger.
          at.x = dir === 'V' ? d.x + d.w / 2 : Math.min(cell.x + cell.w, Math.max(cell.x, at.x));
          at.y = dir === 'H' ? d.y + d.h / 2 : Math.min(cell.y + cell.h, Math.max(cell.y, at.y));
          return d.splitId;
        },
        'part',
        // A double tap on the photo turns its nearest edge around.
        (ev, at) => {
          if (!isDouble(`cell:${cell.leafId}`, ev)) return;
          const near = nearestCellEdge(latest.current.layout, cell, at);
          if (near) latest.current.act({ type: 'flipEdge', splitId: near.edge.splitId, x: near.at.x, y: near.at.y });
        },
      ),
    [start, isDouble],
  );
  return { active, onGrabEdge, onGrabJunction, onGrabCell };
}
