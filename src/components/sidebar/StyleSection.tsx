import { cleanOuter, DEFAULT_SHEET, MAX_FRAME_MM, MAX_GAP_MM, MAX_RADIUS_MM } from '../../core/doc';
import { frameOf } from '../../core/geometry';
import type { OuterFrame, Sheet } from '../../core/types';

interface Props {
  sheet: Sheet;
  /** `transient` while a slider or colour picker is being dragged. */
  onSheet: (patch: Partial<Sheet>, transient?: boolean) => void;
  onEnd: () => void;
}

const fmt = (mm: number) => `${String(mm).replace('.', ',')} mm`;
const caption = 'text-[10px] font-bold uppercase text-slate-500';

interface SliderProps {
  label: string;
  value: number;
  max: number;
  testId: string;
  onChange: (v: number) => void;
  onEnd: () => void;
}

function Slider({ label, value, max, testId, onChange, onEnd }: SliderProps) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between">
        <span className={caption}>{label}</span>
        <span className="text-xs font-bold text-brand">{fmt(value)}</span>
      </span>
      <input
        type="range"
        min={0}
        max={max}
        step={0.5}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onEnd}
        onKeyUp={onEnd}
        onBlur={onEnd}
        className="w-full accent-brand"
      />
    </label>
  );
}

interface SameProps {
  label: string;
  /** "taka / taki / takie jak krawędzie" – agrees with the label. */
  same: string;
  checked: boolean;
  testId: string;
  onChange: (same: boolean) => void;
}

function SameRow({ label, same, checked, testId, onChange }: SameProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={caption}>{label}</span>
      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-brand" data-testid={testId} />
        {same}
      </label>
    </div>
  );
}

export function StyleSection({ sheet, onSheet, onEnd }: Props) {
  const outer = cleanOuter(sheet.outer);
  // The frame as it looks now; turning "same as the edges" off starts from this value, so nothing jumps.
  const frame = frameOf({ ...sheet, outerFrame: true })!;
  const setOuter = (patch: Partial<OuterFrame>, transient?: boolean) => onSheet({ outer: { ...outer, ...patch } }, transient);

  return (
    <>
      <div className="pt-2 text-[11px] font-bold text-slate-700">Krawędzie między zdjęciami</div>
      <div className="pt-1">
        <Slider label="Grubość krawędzi" value={sheet.gapMm} max={MAX_GAP_MM} testId="gap" onChange={(v) => onSheet({ gapMm: v }, true)} onEnd={onEnd} />
      </div>

      <div className="pt-2">
        <div className="mb-1 flex justify-between">
          <label htmlFor="frame-color" className={caption}>
            Kolor krawędzi
          </label>
          <button
            type="button"
            onClick={() => onSheet({ frameColor: DEFAULT_SHEET.frameColor })}
            className="text-[9px] font-bold text-slate-400 hover:text-brand"
            title="Przywróć domyślny biały"
          >
            DOMYŚLNY
          </button>
        </div>
        <input
          id="frame-color"
          type="color"
          value={sheet.frameColor}
          data-testid="frame-color"
          onChange={(e) => onSheet({ frameColor: e.target.value }, true)}
          onBlur={onEnd}
          className="h-8 w-full cursor-pointer rounded border-0 p-0"
        />
      </div>

      <div className="pt-2">
        <Slider label="Zaokrąglenie" value={sheet.radiusMm} max={MAX_RADIUS_MM} testId="radius" onChange={(v) => onSheet({ radiusMm: v }, true)} onEnd={onEnd} />
      </div>

      <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
        <input
          type="checkbox"
          checked={sheet.outerFrame === true}
          onChange={(e) => onSheet({ outerFrame: e.target.checked })}
          className="h-4 w-4 accent-brand"
          data-testid="outer-frame"
        />
        Ramka dookoła
      </label>

      {sheet.outerFrame === true && (
        <div className="mt-2 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-2" data-testid="outer-frame-options">
          <div className="space-y-1">
            <SameRow
              label="Grubość ramki"
              same="taka jak krawędzie"
              checked={outer.sameWidth}
              testId="frame-same-width"
              onChange={(same) => (same ? setOuter({ sameWidth: true }) : setOuter({ sameWidth: false, widthMm: frame.widthMm }))}
            />
            {!outer.sameWidth && (
              <Slider label="" value={outer.widthMm} max={MAX_FRAME_MM} testId="frame-width" onChange={(v) => setOuter({ widthMm: v }, true)} onEnd={onEnd} />
            )}
          </div>

          <div className="space-y-1">
            <SameRow
              label="Kolor ramki"
              same="taki jak krawędzie"
              checked={outer.sameColor}
              testId="frame-same-color"
              onChange={(same) => (same ? setOuter({ sameColor: true }) : setOuter({ sameColor: false, color: frame.color }))}
            />
            {!outer.sameColor && (
              <input
                type="color"
                aria-label="Kolor ramki"
                value={outer.color}
                data-testid="frame-outer-color"
                onChange={(e) => setOuter({ color: e.target.value }, true)}
                onBlur={onEnd}
                className="h-8 w-full cursor-pointer rounded border-0 p-0"
              />
            )}
          </div>

          <div className="space-y-1">
            <SameRow
              label="Zaokrąglenie"
              same="takie jak krawędzie"
              checked={outer.sameRadius}
              testId="frame-same-radius"
              onChange={(same) => (same ? setOuter({ sameRadius: true }) : setOuter({ sameRadius: false, radiusMm: frame.radiusMm }))}
            />
            {!outer.sameRadius && (
              <>
                <Slider label="" value={outer.radiusMm} max={MAX_RADIUS_MM} testId="frame-radius" onChange={(v) => setOuter({ radiusMm: v }, true)} onEnd={onEnd} />
                <p className="text-[10px] leading-tight text-slate-400">4 wewnętrzne rogi ramki</p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
