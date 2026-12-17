import type React from 'react';
import { DateInput } from '@/components/ui';
import { KARENZ_CONFIG } from '@/data/constants';
import { formatDay, fromDay, toDay, type PlanAnalysis } from '@/utils/plan';

interface SwitchPopoverProps {
  analysis: PlanAnalysis;
  index: number;
  parentNames: { previous: string; next: string };
  overlapDays: number;
  onMoveSwitch: (index: number, day: number) => void;
  onOverlapChange: (days: number) => void;
  onClose: () => void;
}

/**
 * Details for one switch between parents: exact date and (first switch only) overlap.
 */
export function SwitchPopover({
  analysis,
  index,
  parentNames,
  overlapDays,
  onMoveSwitch,
  onOverlapChange,
  onClose,
}: SwitchPopoverProps) {
  const day = analysis.switchDays[index];
  if (day === undefined) return null;

  const lo = analysis.mutterschutzStart;
  const span = analysis.end + 1 - lo;
  const handlePct = ((day - lo) / span) * 100;
  const canOverlap = index === 0;
  const hasOverlap = overlapDays > 0;
  const setOverlap = (value: number) =>
    onOverlapChange(Math.max(1, Math.min(KARENZ_CONFIG.maxOverlapDays, Math.round(value))));

  return (
    <div className="relative pt-2.5" data-switch-popover="">
      <span
        aria-hidden="true"
        className="absolute top-1 z-[1] h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-l border-t border-gray-300 bg-white"
        style={{ left: `${handlePct}%` }}
      />
      <div
        role="dialog"
        aria-label={`Wechsel ${index + 1}: ${parentNames.next} übernimmt`}
        className="relative w-full space-y-3 rounded-xl border border-gray-300 bg-white p-4 shadow-xl sm:ml-[clamp(170px,var(--pop-left),calc(100%_-_170px))] sm:w-[340px] sm:-translate-x-1/2"
        style={{ '--pop-left': `${handlePct}%` } as React.CSSProperties}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-gray-900">
            Wechsel {index + 1}: {parentNames.next} übernimmt
          </h3>
          <button
            type="button"
            aria-label="Schließen"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
          >
            ×
          </button>
        </div>

        <div className="space-y-1">
          <span className="text-xs font-medium text-gray-700">Übernimmt am</span>
          <DateInput
            value={fromDay(day)}
            onChange={(value) => {
              const newDay = toDay(value);
              if (newDay !== null) onMoveSwitch(index, newDay);
            }}
          />
        </div>

        {canOverlap ? (
          <div className="space-y-2 border-t border-gray-100 pt-3">
            <label className="flex min-h-8 items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={hasOverlap}
                onChange={(e) =>
                  onOverlapChange(e.target.checked ? KARENZ_CONFIG.maxOverlapDays : 0)
                }
                className="h-[18px] w-[18px] rounded border-gray-300"
              />
              Überlappung (beide gleichzeitig in Karenz)
            </label>
            {hasOverlap && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Einen Tag weniger"
                  onClick={() => setOverlap(overlapDays - 1)}
                  className="h-9 w-9 rounded-lg border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
                >
                  −
                </button>
                <input
                  type="number"
                  min={1}
                  max={KARENZ_CONFIG.maxOverlapDays}
                  aria-label="Überlappung in Tagen"
                  value={overlapDays}
                  onChange={(e) => {
                    const value = parseInt(e.target.value, 10);
                    if (!Number.isNaN(value)) setOverlap(value);
                  }}
                  className="h-9 w-16 rounded-lg border border-gray-300 text-center text-sm"
                />
                <button
                  type="button"
                  aria-label="Einen Tag mehr"
                  onClick={() => setOverlap(overlapDays + 1)}
                  className="h-9 w-9 rounded-lg border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
                >
                  +
                </button>
                <span className="text-sm text-gray-700">
                  Tage (1–{KARENZ_CONFIG.maxOverlapDays})
                </span>
              </div>
            )}
            <p className="text-xs leading-relaxed text-gray-600">
              {hasOverlap
                ? `${parentNames.previous} bleibt bis ${formatDay(day + overlapDays - 1)} in Karenz. `
                : ''}
              Eine Überlappung verkürzt das späteste Karenz-Ende um diese Tage; KBG-Tage werden in
              dieser Zeit doppelt verbraucht.
            </p>
          </div>
        ) : (
          <p className="text-xs text-gray-600">Überlappen ist nur beim ersten Wechsel möglich.</p>
        )}
      </div>
    </div>
  );
}
