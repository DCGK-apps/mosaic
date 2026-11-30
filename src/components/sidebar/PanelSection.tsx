import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../cx';

/** Collapsible groups of the panel on a computer (one open at a time). */
export type SectionId = 'photos' | 'look' | 'save';

interface Props {
  id: SectionId;
  title: string;
  /** Shown after the title in lighter text, e.g. the photo count. */
  extra?: ReactNode;
  Icon: LucideIcon;
  /** Phone: no header, the content is always shown (the tabs choose what is visible). */
  collapsible: boolean;
  open: boolean;
  onOpen: (id: SectionId) => void;
  children: ReactNode;
}

export function PanelSection({ id, title, extra, Icon, collapsible, open, onOpen, children }: Props) {
  if (!collapsible) return <>{children}</>;
  return (
    <section className="border-b border-slate-200" data-testid={`section-${id}`}>
      <button
        type="button"
        onClick={() => onOpen(id)}
        aria-expanded={open}
        aria-controls={`section-body-${id}`}
        data-testid={`section-${id}-toggle`}
        className="flex w-full items-center gap-3 px-6 py-4 text-left text-sm font-bold text-slate-800 transition-colors hover:bg-slate-50"
      >
        <Icon className="h-5 w-5 text-slate-500" strokeWidth={1.75} />
        <span>
          {title}
          {extra !== undefined && <span className="ml-1.5 text-xs font-medium text-slate-500">{extra}</span>}
        </span>
        <ChevronDown className={cx('ml-auto h-4 w-4 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={`section-body-${id}`} className="flex flex-col gap-6 px-6 pb-6 pt-1">
          {children}
        </div>
      )}
    </section>
  );
}
