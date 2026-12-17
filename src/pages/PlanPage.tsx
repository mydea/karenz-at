/**
 * Karenz planner: choose the last Karenz day, split the time between the parents and
 * see which parts are covered by Kinderbetreuungsgeld.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useUserData } from '@/hooks/useUserData';
import { DateInput, SegmentedControl } from '@/components/ui';
import { KarenzSlider } from '@/components/plan/KarenzSlider';
import { SwitchPopover } from '@/components/plan/SwitchPopover';
import { PlanSummary } from '@/components/plan/PlanSummary';
import { MUTTERSCHUTZ_COLORS, PARENT_COLORS, unpaidPattern } from '@/components/plan/colors';
import { KARENZ_CONFIG } from '@/data/constants';
import type { AllowanceType, KarenzPlan, ParentKey } from '@/types';
import {
  formatDay,
  formatDuration,
  fromDay,
  getParentName,
  otherParent,
  toDay,
} from '@/utils/plan';

export default function PlanPage() {
  const { userData, updateKarenzPlan, initKarenzPlan, updateSelectedModel, planAnalysis } =
    useUserData();
  const [openSwitch, setOpenSwitch] = useState<number | null>(null);
  const plan = userData.karenzPlan;

  // Close the switch details on outside click or Escape
  useEffect(() => {
    if (openSwitch === null) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('[data-switch-popover], [data-switch-handle]')) return;
      setOpenSwitch(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenSwitch(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openSwitch]);

  // Create and persist a default plan once a birth date is known
  useEffect(() => {
    if (!plan && userData.dueDate) initKarenzPlan();
  }, [plan, userData.dueDate, initKarenzPlan]);

  if (!userData.dueDate) {
    return (
      <div className="space-y-6">
        <PageHeader />
        <div className="rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 p-12 text-center">
          <h3 className="text-lg font-medium text-gray-900">Geburtstermin erforderlich</h3>
          <p className="mt-2 text-gray-600">
            Bitte geben Sie zuerst in den Einstellungen den (errechneten) Geburtstermin ein.
          </p>
          <Link to="/einstellungen" className="btn-primary mt-6 inline-flex">
            Zu den Einstellungen
          </Link>
        </div>
      </div>
    );
  }

  if (!plan || !planAnalysis) return null;

  const analysis = planAnalysis;
  const parentNames: Record<ParentKey, string> = {
    parent1: getParentName(userData, 'parent1'),
    parent2: getParentName(userData, 'parent2'),
  };
  const overlapDays = plan.switches[0]?.overlapDays ?? 0;
  const isIncomeBasedEligible =
    userData.parent1.hasWorked182Days || userData.parent2.hasWorked182Days;

  const update = (changes: Partial<KarenzPlan>) => updateKarenzPlan({ ...plan, ...changes });

  const setSwitchCount = (count: number) => {
    const { karenzStart, end } = analysis;
    const switches = plan.switches.slice(0, count);
    while (switches.length < count) {
      const previous =
        switches.length === 0 ? karenzStart : (toDay(switches[0]!.date) ?? karenzStart);
      const share = switches.length === 0 ? (count === 2 ? 0.45 : 0.6) : 0.5;
      switches.push({ date: fromDay(previous + Math.round((end - previous) * share)) });
    }
    setOpenSwitch(null);
    update({ switches });
  };

  const moveSwitch = (index: number, day: number) => {
    const { karenzStart, end, switchDays } = analysis;
    const min = index === 0 ? karenzStart + 1 : (switchDays[0] ?? karenzStart) + 1;
    const max = index === 0 && switchDays[1] !== undefined ? switchDays[1] - 1 : end;
    const clamped = Math.min(Math.max(day, min), max);
    const switches = plan.switches.map((sw, i) =>
      i === index ? { ...sw, date: fromDay(clamped) } : sw
    );
    update({ switches });
  };

  const setOverlap = (days: number) => {
    const switches = plan.switches.map((sw, i) => {
      if (i !== 0) return sw;
      return days > 0 ? { date: sw.date, overlapDays: days } : { date: sw.date };
    });
    update({ switches });
  };

  const setModel = (type: AllowanceType) => {
    updateSelectedModel({ type, chosenDurationDays: undefined });
  };

  const switchCount = plan.switches.length;
  const openIndex = openSwitch !== null && openSwitch < switchCount ? openSwitch : null;

  return (
    <div className="space-y-6">
      <PageHeader />

      {/* Controls */}
      <section className="card grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <div className="space-y-2">
          <span className="block text-sm font-semibold text-gray-700">Letzter Karenztag</span>
          <DateInput value={plan.endDate} onChange={(endDate) => endDate && update({ endDate })} />
          <p className="text-xs text-gray-600">
            Erster Arbeitstag: {formatDay(analysis.returnToWork)}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <PresetButton
              label="Max. bezahlt"
              date={analysis.maxPaidEnd}
              onClick={() => update({ endDate: fromDay(analysis.maxPaidEnd) })}
            />
            <PresetButton
              label="Max. Karenz"
              date={analysis.maxKarenzEnd}
              onClick={() => update({ endDate: fromDay(analysis.maxKarenzEnd) })}
            />
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-gray-700">Anzahl Karenzwechsel</span>
          <SegmentedControl
            label="Anzahl Karenzwechsel"
            value={switchCount}
            onChange={setSwitchCount}
            options={Array.from({ length: KARENZ_CONFIG.maxSwitches + 1 }, (_, n) => ({
              value: n,
              label: String(n),
            }))}
          />
          <p className="text-xs text-gray-600">
            {switchCount === 0
              ? 'Nur ein Elternteil geht in Karenz.'
              : `${switchCount} Wechsel: ${switchCount + 1} Karenzteile.`}
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-gray-700">Wer beginnt?</span>
          <SegmentedControl
            label="Wer beginnt mit der Karenz"
            value={plan.firstParent}
            onChange={(firstParent) => update({ firstParent })}
            options={[
              { value: 'parent1', label: parentNames.parent1 },
              { value: 'parent2', label: parentNames.parent2 },
            ]}
          />
          <p className="text-xs text-gray-600">Der Mutterschutz liegt immer davor.</p>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-gray-700">Kinderbetreuungsgeld</span>
          <SegmentedControl
            label="KBG-Modell"
            value={userData.selectedModel.type}
            onChange={setModel}
            options={[
              {
                value: 'incomeBased',
                label: 'Einkommensabh.',
                disabled: !isIncomeBasedEligible,
                title: isIncomeBasedEligible
                  ? undefined
                  : 'Mindestens ein Elternteil muss 182 Tage erwerbstätig gewesen sein',
              },
              { value: 'flatRate', label: 'Pauschal (Konto)' },
            ]}
          />
          <p className="text-xs text-gray-600">
            {userData.selectedModel.type === 'incomeBased'
              ? `Max. ${analysis.isBothParents ? 426 : 365} Tage ab Geburt, je Elternteil max. 365.`
              : `Variante passend zum Enddatum: ${analysis.kontoDays ?? '–'} Tage.`}
          </p>
        </div>
      </section>

      {/* Timeline slider */}
      <section className="card space-y-2" aria-label="Karenz-Zeitleiste">
        <div className="flex flex-wrap justify-between gap-2 text-sm text-gray-600">
          <span>
            <strong className="text-gray-900">
              {formatDuration(analysis.birth, analysis.end)}
            </strong>{' '}
            ab Geburt · Mutterschutz ab {formatDay(analysis.mutterschutzStart)}
          </span>
          <span>
            Letzter Karenztag {formatDay(analysis.end)} · zurück am{' '}
            {formatDay(analysis.returnToWork)}
          </span>
        </div>

        {analysis.isBothParents && (
          <div className="space-y-1.5 pt-1">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700">
              <span className="font-semibold">Aufteilung seit Geburt:</span>
              {(['parent1', 'parent2'] as const).map((p) => (
                <span key={p} className="flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-sm ${PARENT_COLORS[p].swatch}`} />
                  {parentNames[p]} <strong>{analysis.shareSinceBirth[p]} %</strong>
                  <span className="text-gray-500">
                    (
                    {analysis.daysSinceBirth[p] > 0
                      ? formatDuration(0, analysis.daysSinceBirth[p] - 1)
                      : '–'}
                    )
                  </span>
                </span>
              ))}
            </div>
            <div className="flex h-2 overflow-hidden rounded bg-gray-100" aria-hidden="true">
              {(['parent1', 'parent2'] as const).map((p) => (
                <div
                  key={p}
                  className={PARENT_COLORS[p].swatch}
                  style={{ width: `${analysis.shareSinceBirth[p]}%` }}
                />
              ))}
            </div>
          </div>
        )}

        <KarenzSlider
          analysis={analysis}
          parentNames={parentNames}
          openIndex={openIndex}
          onToggleOpen={(i) => setOpenSwitch((current) => (current === i ? null : i))}
          onMoveSwitch={moveSwitch}
          overlay={
            openIndex !== null && (
              <SwitchPopover
                analysis={analysis}
                index={openIndex}
                parentNames={{
                  previous: parentNames[analysis.parts[openIndex]?.parent ?? plan.firstParent],
                  next: parentNames[
                    analysis.parts[openIndex + 1]?.parent ?? otherParent(plan.firstParent)
                  ],
                }}
                overlapDays={overlapDays}
                onMoveSwitch={moveSwitch}
                onOverlapChange={setOverlap}
                onClose={() => setOpenSwitch(null)}
              />
            )
          }
        />

        <Legend parentNames={parentNames} />
        {switchCount > 0 && openIndex === null && (
          <p className="text-xs text-gray-500">
            Tipp: Ziehen Sie die Regler oder klicken Sie darauf, um Datum und Überlappung genau
            einzustellen.
          </p>
        )}
      </section>

      <PlanSummary analysis={analysis} parentNames={parentNames} />

      {/* Next steps */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/einstellungen" className="btn-secondary">
          Zurück zu den Einstellungen
        </Link>
        <div className="flex flex-wrap gap-3">
          <Link to="/zeitplan" className="btn-secondary">
            Zum Zeitplan
          </Link>
          <Link to="/rechner" className="btn-primary">
            Zum Rechner
          </Link>
        </div>
      </div>

      <p className="text-center text-xs text-gray-400">
        Ihr Plan wird automatisch in Ihrem Browser gespeichert
      </p>
    </div>
  );
}

function PageHeader() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Karenz planen</h1>
      <p className="mt-1 max-w-3xl text-gray-600">
        Legen Sie fest, bis wann Sie in Karenz sein möchten, und teilen Sie die Zeit zwischen den
        Eltern auf. Die Zeitleiste zeigt, welche Zeit mit Kinderbetreuungsgeld bezahlt ist.
      </p>
    </div>
  );
}

function PresetButton({
  label,
  date,
  onClick,
}: {
  label: string;
  date: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-9 rounded-lg border border-gray-300 bg-gray-50 px-2.5 text-left text-xs text-gray-800 hover:bg-gray-100"
    >
      {label} <span className="text-gray-500">· {formatDay(date)}</span>
    </button>
  );
}

function Legend({ parentNames }: { parentNames: Record<ParentKey, string> }) {
  const items = [
    { label: 'Mutterschutz', style: { background: MUTTERSCHUTZ_COLORS.afterBirth } },
    {
      label: `${parentNames.parent1} · mit KBG`,
      style: { background: PARENT_COLORS.parent1.solid },
    },
    {
      label: `${parentNames.parent2} · mit KBG`,
      style: { background: PARENT_COLORS.parent2.solid },
    },
    {
      label: 'Karenz ohne KBG (unbezahlt)',
      style: { background: unpaidPattern('parent1'), border: '1px solid #94a3b8' },
    },
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 pt-2 text-xs text-gray-700">
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-1.5">
          <span className="h-3.5 w-3.5 rounded-sm" style={item.style} />
          {item.label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span
          className="h-1.5 w-3.5 rounded-sm"
          style={{
            background: PARENT_COLORS.parent1.solid,
            boxShadow: `0 6px 0 ${PARENT_COLORS.parent2.solid}`,
          }}
        />
        <span className="ml-0">&nbsp;Überlappung</span>
      </span>
    </div>
  );
}
