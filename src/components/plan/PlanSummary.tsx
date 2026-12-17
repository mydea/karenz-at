import type { ParentKey } from '@/types';
import { formatDay, formatDuration, type CheckLevel, type PlanAnalysis } from '@/utils/plan';
import { PARENT_COLORS } from './colors';

interface PlanSummaryProps {
  analysis: PlanAnalysis;
  parentNames: Record<ParentKey, string>;
}

const formatEuro = (value: number) => `${Math.round(value).toLocaleString('de-AT')} €`;
const formatRate = (value: number) =>
  value.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CHECK_STYLES: Record<CheckLevel, { icon: string; className: string; label: string }> = {
  ok: { icon: '✓', className: 'bg-green-700', label: 'In Ordnung' },
  error: { icon: '!', className: 'bg-red-700', label: 'Problem' },
  info: { icon: 'i', className: 'bg-gray-600', label: 'Hinweis' },
};

export function PlanSummary({ analysis, parentNames }: PlanSummaryProps) {
  const parents = (['parent1', 'parent2'] as const).filter(
    (p) => p === 'parent1' || analysis.karenzDays[p] > 0
  );

  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {parents.map((parent) => {
        const parts = analysis.parts.filter((part) => part.parent === parent);
        const karenzDays = analysis.karenzDays[parent];
        const rows: Array<[string, string]> = [];
        if (parent === 'parent1') {
          rows.push([
            'Mutterschutz',
            `${formatDuration(analysis.birth, analysis.karenzStart - 1)} (${analysis.postBirthMutterschutzDays} T.)`,
          ]);
        }
        rows.push([
          'Karenz',
          karenzDays > 0 ? `${formatDuration(0, karenzDays - 1)} (${karenzDays} T.)` : '–',
        ]);
        rows.push(['mit KBG', `${karenzDays - analysis.unpaidDays[parent]} T.`]);
        rows.push(['unbezahlt', `${analysis.unpaidDays[parent]} T.`]);
        rows.push([
          `KBG (${formatRate(analysis.dailyRates[parent])} €/Tag)`,
          formatEuro(analysis.kbgDays[parent] * analysis.dailyRates[parent]),
        ]);

        const shares = [
          {
            label: 'Karenz',
            title: 'Anteil an der Karenz (ohne Mutterschutz)',
            value: analysis.karenzShare[parent],
          },
          {
            label: 'ab Geburt',
            title: 'Anteil seit der Geburt (Mutterschutz nach der Geburt zählt für die Mutter)',
            value: analysis.shareSinceBirth[parent],
          },
          {
            label: 'ab Mutterschutz',
            title: 'Anteil seit Beginn des Mutterschutzes (8 Wochen vor der Geburt)',
            value: analysis.shareSinceMutterschutz[parent],
          },
        ];

        return (
          <section
            key={parent}
            className="card space-y-4 border-t-4"
            style={{ borderTopColor: PARENT_COLORS[parent].solid }}
          >
            <h2 className="text-lg font-semibold text-gray-900">{parentNames[parent]}</h2>

            {analysis.isBothParents && (
              <div className="grid grid-cols-3 gap-2">
                {shares.map((share) => (
                  <div
                    key={share.label}
                    title={share.title}
                    className="rounded-lg bg-gray-50 px-1 py-2 text-center"
                  >
                    <p className="text-xl font-semibold text-gray-900">{share.value} %</p>
                    <p className="whitespace-nowrap text-xs text-gray-600">
                      <span className="sr-only">{share.title}</span>
                      <span aria-hidden="true">{share.label}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}

            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="truncate text-gray-600">{label}</dt>
                  <dd className="whitespace-nowrap text-right font-semibold text-gray-900">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            {parts.length > 0 && (
              <div className="space-y-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-700">
                {parts.map((part) => (
                  <dl key={part.index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
                    <dt className="truncate font-medium text-gray-900">
                      Karenzteil {part.index + 1}
                    </dt>
                    <dd className="whitespace-nowrap text-right font-medium text-gray-900">
                      {formatDay(part.start)} – {formatDay(part.end)}
                    </dd>
                    <dt className="truncate">Meldung bis</dt>
                    <dd
                      className="whitespace-nowrap text-right"
                      title={`Meldung beim Arbeitgeber ${part.notification.label}`}
                    >
                      {formatDay(part.notification.date)}
                    </dd>
                  </dl>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <section className="card space-y-3">
        <h2 className="text-lg font-semibold text-gray-900">Prüfung</h2>
        <ul className="space-y-2">
          {analysis.checks.map((check) => {
            const style = CHECK_STYLES[check.level];
            return (
              <li
                key={check.message}
                className="flex items-start gap-2 text-sm leading-snug text-gray-800"
              >
                <span
                  aria-hidden="true"
                  className={`mt-px flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-bold text-white ${style.className}`}
                >
                  {style.icon}
                </span>
                <span>
                  <span className="sr-only">{style.label}: </span>
                  {check.message}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
