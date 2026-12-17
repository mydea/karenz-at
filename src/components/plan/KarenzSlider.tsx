import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ParentKey } from '@/types';
import { addMonthsToDay, formatDay, formatDuration, type PlanAnalysis } from '@/utils/plan';
import { MUTTERSCHUTZ_COLORS, PARENT_COLORS, unpaidPattern } from './colors';

const MONTHS_SHORT = [
  'Jän',
  'Feb',
  'Mär',
  'Apr',
  'Mai',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Okt',
  'Nov',
  'Dez',
];

interface KarenzSliderProps {
  analysis: PlanAnalysis;
  parentNames: Record<ParentKey, string>;
  openIndex: number | null;
  onToggleOpen: (index: number) => void;
  onMoveSwitch: (index: number, day: number) => void;
  /** Overlay shown below the track (e.g. the switch details) */
  overlay?: ReactNode;
}

interface DragState {
  index: number;
  startX: number;
  moved: boolean;
}

/**
 * Horizontal Karenz timeline from the start of the Mutterschutz to the last Karenz day.
 * Each switch between parents is a draggable handle.
 */
export function KarenzSlider({
  analysis,
  parentNames,
  openIndex,
  onToggleOpen,
  onMoveSwitch,
  overlay,
}: KarenzSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);

  // Track width in px, used to decide which labels fit
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setTrackWidth(entry.contentRect.width);
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  const lo = analysis.mutterschutzStart;
  const span = analysis.end + 1 - lo;
  const pct = (day: number) => ((day - lo) / span) * 100;
  const widthPct = (start: number, end: number) => pct(end + 1) - pct(start);
  const toPx = (percent: number) => (percent / 100) * trackWidth;
  /** Whether a segment of the given width (in %) is wide enough for a label */
  const fitsLabel = (percent: number) => (trackWidth > 0 ? toPx(percent) >= 92 : percent > 9);

  // Handle flags: keep them inside the track, and stack them when handles are close together
  const FLAG_WIDTH = 124;
  const flags = analysis.switchDays.map((day, i) => {
    const x = toPx(pct(day));
    const left = x - FLAG_WIDTH / 2;
    const shift =
      trackWidth > 0 ? Math.max(-left, Math.min(0, trackWidth - (x + FLAG_WIDTH / 2))) : 0;
    const previous = analysis.switchDays[i - 1];
    const raised =
      previous !== undefined && trackWidth > 0 && x - toPx(pct(previous)) < FLAG_WIDTH + 8;
    return { shift, raised };
  });
  const anyRaised = flags.some((f) => f.raised);

  const dayFromClientX = (clientX: number): number | null => {
    const track = trackRef.current;
    if (!track) return null;
    const rect = track.getBoundingClientRect();
    return lo + Math.round(((clientX - rect.left) / rect.width) * span);
  };

  // Month ticks, labelled every 3 months
  const ticks: Array<{ left: number; label: string | null }> = [];
  const firstTickDate = new Date(lo * 86_400_000);
  for (let i = 1; i < 60; i++) {
    const tickDate = new Date(
      Date.UTC(firstTickDate.getUTCFullYear(), firstTickDate.getUTCMonth() + i, 1)
    );
    const day = Math.round(tickDate.getTime() / 86_400_000);
    if (day > analysis.end) break;
    const month = tickDate.getUTCMonth();
    ticks.push({
      left: pct(day),
      label:
        month % 3 === 0
          ? `${MONTHS_SHORT[month]} ${String(tickDate.getUTCFullYear()).slice(2)}`
          : null,
    });
  }

  // Markers below the track
  const markers: Array<{ left: number; text: string }> = [
    { left: pct(analysis.birth), text: `Geburt ${formatDay(analysis.birth)}` },
  ];
  for (const part of analysis.parts) {
    part.runs.forEach((run, i) => {
      const previous = part.runs[i - 1];
      if (!run.paid && previous?.paid) {
        markers.push({
          left: pct(run.start),
          text: `KBG ${parentNames[part.parent]} endet ${formatDay(run.start - 1)}`,
        });
      }
    });
  }
  if (analysis.kbgDaysAfterKarenz > 0) {
    markers.push({
      left: 100,
      text: `+${analysis.kbgDaysAfterKarenz} T. KBG nach Karenz-Ende`,
    });
  }

  const msLabel = analysis.motherHasWochengeld ? 'Mutterschutz' : 'Schutzfrist';
  // Markers near the edges are aligned to the edge so they stay inside the track
  const markerAlign = (left: number) => {
    if (trackWidth === 0) return 'center';
    const x = toPx(left);
    if (x < 80) return 'start';
    if (x > trackWidth - 80) return 'end';
    return 'center';
  };

  return (
    <div>
      <div
        ref={trackRef}
        className={`relative h-16 touch-none rounded-lg bg-gray-100 ${anyRaised ? 'mt-24' : 'mt-16'}`}
        aria-label="Karenz-Zeitleiste"
      >
        {/* Mutterschutz before birth */}
        <Segment
          left={0}
          width={pct(analysis.birth)}
          background={MUTTERSCHUTZ_COLORS.beforeBirth}
          title={msLabel}
          subtitle="vor Geburt"
          showLabel={fitsLabel(pct(analysis.birth))}
        />
        {/* Mutterschutz after birth */}
        <Segment
          left={pct(analysis.birth)}
          width={widthPct(analysis.birth, analysis.karenzStart - 1)}
          background={MUTTERSCHUTZ_COLORS.afterBirth}
          title={msLabel}
          subtitle={formatDuration(analysis.birth, analysis.karenzStart - 1)}
          showLabel={fitsLabel(widthPct(analysis.birth, analysis.karenzStart - 1))}
        />

        {/* Karenz parts with paid / unpaid runs */}
        {analysis.parts.map((part) => {
          const length = part.mainEnd - part.start + 1;
          return (
            <div
              key={part.index}
              className="absolute inset-y-0 overflow-hidden border-r-2 border-white"
              style={{
                left: `${pct(part.start)}%`,
                width: `${widthPct(part.start, part.mainEnd)}%`,
                boxShadow: part.isValid ? undefined : 'inset 0 0 0 3px #b91c1c',
              }}
            >
              {part.runs.map((run) => (
                <div
                  key={run.start}
                  className="absolute inset-y-0"
                  style={{
                    left: `${((run.start - part.start) / length) * 100}%`,
                    width: `${((run.end - run.start + 1) / length) * 100}%`,
                    background: run.paid
                      ? PARENT_COLORS[part.parent].solid
                      : unpaidPattern(part.parent),
                  }}
                />
              ))}
              {fitsLabel(widthPct(part.start, part.mainEnd)) && (
                <SegmentLabel
                  title={parentNames[part.parent]}
                  subtitle={formatDuration(part.start, part.end)}
                />
              )}
            </div>
          );
        })}

        {/* Overlap of the first part with the second */}
        {analysis.overlap && (
          <div
            className="pointer-events-none absolute top-0 h-[40%] border-b-2 border-white"
            title="Überlappung"
            style={{
              left: `${pct(analysis.overlap.start)}%`,
              width: `${widthPct(analysis.overlap.start, analysis.overlap.end)}%`,
              background: analysis.overlap.paid
                ? PARENT_COLORS[analysis.overlap.parent].solid
                : unpaidPattern(analysis.overlap.parent),
            }}
          />
        )}

        {/* Switch handles */}
        {analysis.switchDays.map((day, i) => {
          const nextParent = analysis.parts[i + 1]?.parent ?? 'parent2';
          const isInvalid = !analysis.parts[i]?.isValid || !analysis.parts[i + 1]?.isValid;
          const color = isInvalid ? '#b91c1c' : '#111827';
          const who = parentNames[nextParent];
          return (
            <button
              key={i}
              type="button"
              aria-label={`Wechsel ${i + 1}: ${who} übernimmt am ${formatDay(day)}${isInvalid ? ' – angrenzender Teil ungültig' : ''}. Pfeiltasten verschieben um einen Tag, mit Umschalt um eine Woche.`}
              aria-expanded={openIndex === i}
              title="Ziehen zum Verschieben, klicken für Details"
              data-switch-handle=""
              className="group absolute w-11 -translate-x-1/2 cursor-ew-resize touch-none focus:outline-none"
              style={{
                left: `${pct(day)}%`,
                zIndex: 10 + i,
                top: flags[i]?.raised ? -88 : -56,
                height: flags[i]?.raised ? 168 : 136,
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = { index: i, startX: e.clientX, moved: false };
              }}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag || drag.index !== i) return;
                if (Math.abs(e.clientX - drag.startX) > 3) drag.moved = true;
                if (!drag.moved) return;
                const newDay = dayFromClientX(e.clientX);
                if (newDay !== null) onMoveSwitch(i, newDay);
              }}
              onPointerUp={() => {
                const drag = dragRef.current;
                dragRef.current = null;
                if (drag && !drag.moved) onToggleOpen(i);
              }}
              onPointerCancel={() => {
                dragRef.current = null;
              }}
              onClick={(e) => {
                // Keyboard activation (pointer clicks are handled in onPointerUp)
                if (e.detail === 0) onToggleOpen(i);
              }}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 7 : 1;
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  onMoveSwitch(i, day - step);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  onMoveSwitch(i, day + step);
                } else if (e.key === 'PageUp') {
                  e.preventDefault();
                  onMoveSwitch(i, addMonthsToDay(day, 1));
                } else if (e.key === 'PageDown') {
                  e.preventDefault();
                  onMoveSwitch(i, addMonthsToDay(day, -1));
                }
              }}
            >
              <span
                className="absolute left-1/2 top-0 flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-left text-xs font-semibold leading-tight text-white shadow-sm ring-offset-2 transition group-hover:brightness-125 group-focus-visible:ring-2 group-focus-visible:ring-blue-400"
                style={{
                  background: color,
                  transform: `translateX(calc(-50% + ${flags[i]?.shift ?? 0}px))`,
                }}
              >
                <span>
                  {formatDay(day)}
                  <span className="block text-[11px] font-normal text-gray-100">
                    {who} übernimmt{isInvalid ? ' · prüfen' : ''}
                  </span>
                </span>
                <svg
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 flex-none transition-transform ${openIndex === i ? 'rotate-180' : ''}`}
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
                </svg>
              </span>
              <span
                className="absolute bottom-1 left-1/2 -ml-[1.5px] w-[3px]"
                style={{ background: color, top: 40 }}
              />
              {/* Grip knob, vertically centered on the track */}
              <span
                className="absolute left-1/2 flex h-9 w-7 -translate-x-1/2 items-center justify-center gap-[3px] rounded-lg border-2 bg-white shadow-md transition-transform group-hover:scale-110 group-focus-visible:ring-4 group-focus-visible:ring-blue-300 group-active:scale-110"
                style={{ borderColor: color, bottom: 30 }}
              >
                <span className="h-4 w-[2px] rounded-full" style={{ background: color }} />
                <span className="h-4 w-[2px] rounded-full" style={{ background: color }} />
              </span>
            </button>
          );
        })}
        {overlay && <div className="absolute inset-x-0 top-full z-40 mt-[70px]">{overlay}</div>}
      </div>

      {/* Markers */}
      <div className="relative h-11">
        {markers.map((marker) => {
          const align = markerAlign(marker.left);
          return (
            <div
              key={`${marker.left}-${marker.text}`}
              className={`absolute top-0 flex flex-col ${
                align === 'end'
                  ? '-translate-x-full items-end'
                  : align === 'start'
                    ? 'items-start'
                    : '-translate-x-1/2 items-center'
              }`}
              style={{ left: `${marker.left}%` }}
            >
              <span className="h-2.5 w-0.5 bg-gray-700" />
              <span className="whitespace-nowrap text-[11px] font-semibold text-gray-700">
                {marker.text}
              </span>
            </div>
          );
        })}
      </div>

      {/* Month axis */}
      <div className="relative h-6 border-t border-gray-200" aria-hidden="true">
        {ticks.map((tick) => (
          <div key={tick.left} className="absolute top-0" style={{ left: `${tick.left}%` }}>
            <span className={`block w-px bg-gray-400 ${tick.label ? 'h-2' : 'h-1'}`} />
            {tick.label && (
              <span className="absolute left-0.5 top-2 whitespace-nowrap text-[11px] text-gray-600">
                {tick.label}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Segment({
  left,
  width,
  background,
  title,
  subtitle,
  showLabel,
}: {
  left: number;
  width: number;
  background: string;
  title: string;
  subtitle: string;
  showLabel: boolean;
}) {
  return (
    <div
      className="absolute inset-y-0 overflow-hidden border-r-2 border-white"
      style={{ left: `${left}%`, width: `${width}%`, background }}
    >
      {showLabel && <SegmentLabel title={title} subtitle={subtitle} />}
    </div>
  );
}

function SegmentLabel({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span className="whitespace-nowrap rounded-md bg-white/95 px-2 py-0.5 text-center text-xs leading-snug text-gray-900">
        <strong>{title}</strong>
        <br />
        {subtitle}
      </span>
    </div>
  );
}
