/**
 * Karenz planner logic.
 *
 * The user enters a KarenzPlan (end date, who starts, 0–2 switches with optional overlap).
 * From that we derive the Karenz parts per parent, which days are covered by
 * Kinderbetreuungsgeld (KBG) and which are unpaid, the resulting KBG blocks used by the
 * calculator/timeline, and a list of rule checks.
 *
 * Internally dates are handled as UTC day numbers to avoid DST issues; everything that
 * leaves this module as a date is a YYYY-MM-DD string.
 */

import type { DistributionBlock, KarenzPlan, ParentKey, UserData } from '@/types';
import {
  FLAT_RATE_CONFIG,
  INCOME_BASED_CONFIG,
  KARENZ_CONFIG,
  PARTNERSHIP_BONUS_CONFIG,
} from '@/data/constants';
import {
  calculateFlatRateDailyRate,
  calculateIncomeBasedDailyRate,
  calculateMutterschutz,
  calculatePartnershipBonus,
  hasWochengeldEntitlement,
} from './calculations';

const MS_PER_DAY = 86_400_000;

// === Day-number helpers ===

/** Convert YYYY-MM-DD to a UTC day number. */
export function toDay(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match;
  const n = Date.UTC(Number(y), Number(m) - 1, Number(d)) / MS_PER_DAY;
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Convert a UTC day number to YYYY-MM-DD. */
export function fromDay(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Format a day number as DD.MM.YYYY. */
export function formatDay(day: number): string {
  const [y, m, d] = fromDay(day).split('-');
  return `${d}.${m}.${y}`;
}

/** Add calendar months to a day number (clamping to the end of the month). */
export function addMonthsToDay(day: number, months: number): number {
  const date = new Date(day * MS_PER_DAY);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Math.round(
    Date.UTC(year, month, Math.min(date.getUTCDate(), lastDayOfTargetMonth)) / MS_PER_DAY
  );
}

/** Human readable duration of the inclusive range [start, end], e.g. "4 Mon. 12 T." */
export function formatDuration(start: number, end: number): string {
  if (end < start) return '0 T.';
  let months = 0;
  while (addMonthsToDay(start, months + 1) <= end + 1) months++;
  const rest = end + 1 - addMonthsToDay(start, months);
  const out: string[] = [];
  if (months) out.push(`${months} Mon.`);
  if (rest || !months) out.push(`${rest} T.`);
  return out.join(' ');
}

export function otherParent(parent: ParentKey): ParentKey {
  return parent === 'parent1' ? 'parent2' : 'parent1';
}

// === Plan defaults & migration ===

/** Default plan: first parent until the 1st birthday, second parent 2 months after. */
export function createDefaultPlan(dueDate: string): KarenzPlan | null {
  const birth = toDay(dueDate);
  if (birth === null) return null;
  return {
    endDate: fromDay(addMonthsToDay(birth, 14) - 1),
    firstParent: 'parent1',
    switches: [{ date: fromDay(addMonthsToDay(birth, 12)) }],
  };
}

/** Build a plan from manually entered KBG blocks of older app versions. */
export function migrateBlocksToPlan(blocks: DistributionBlock[]): KarenzPlan | null {
  const sorted = [...blocks]
    .filter((b) => toDay(b.startDate) !== null && toDay(b.endDate) !== null)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const first = sorted[0];
  if (!first) return null;

  const switches: KarenzPlan['switches'] = [];
  let lastEnd = toDay(first.endDate)!;
  let lastParent = first.parent;
  for (const block of sorted.slice(1)) {
    const start = toDay(block.startDate)!;
    if (block.parent !== lastParent && switches.length < KARENZ_CONFIG.maxSwitches) {
      const overlap =
        lastEnd >= start ? Math.min(lastEnd - start + 1, KARENZ_CONFIG.maxOverlapDays) : 0;
      switches.push({
        date: block.startDate,
        ...(overlap > 0 && switches.length === 0 ? { overlapDays: overlap } : {}),
      });
      lastParent = block.parent;
    }
    lastEnd = Math.max(lastEnd, toDay(block.endDate)!);
  }

  return { endDate: fromDay(lastEnd), firstParent: first.parent, switches };
}

// === Analysis ===

export type CheckLevel = 'ok' | 'error' | 'info';

export interface PlanCheck {
  level: CheckLevel;
  message: string;
}

export interface PlanRun {
  start: number;
  end: number;
  paid: boolean;
}

export interface PlanPart {
  index: number;
  parent: ParentKey;
  /** First day of this part */
  start: number;
  /** Last day of this part, including an overlap extension */
  end: number;
  /** Last day before the next part starts (end without overlap) */
  mainEnd: number;
  /** Paid/unpaid runs within [start, mainEnd] */
  runs: PlanRun[];
  paidDays: number;
  isValid: boolean;
  notification: { date: number; label: string };
}

export interface PlanAnalysis {
  birth: number;
  mutterschutzStart: number;
  /** First day after the Mutterschutz – earliest Karenz start */
  karenzStart: number;
  /** Last day of Karenz as used for drawing (at least shortly after Mutterschutz) */
  end: number;
  returnToWork: number;
  maxKarenzEnd: number;
  maxPaidEnd: number;
  isBothParents: boolean;
  overlapDays: number;
  /** Switch dates after sanitizing (ordered, within range) */
  switchDays: number[];
  parts: PlanPart[];
  /** Overlap region of the first part (after the switch), if any */
  overlap: { start: number; end: number; parent: ParentKey; paid: boolean } | null;
  /** Mutterschutz days after birth counted for the mother */
  postBirthMutterschutzDays: number;
  motherHasWochengeld: boolean;
  /** KBG blocks per parent, as used by calculator and timeline */
  kbgBlocks: DistributionBlock[];
  /** Pauschales KBG: automatically chosen account variant (days) */
  kontoDays: number | null;
  /** KBG days that continue after the Karenz end (Konto minimum longer than the Karenz) */
  kbgDaysAfterKarenz: number;
  dailyRates: Record<ParentKey, number>;
  kbgDays: Record<ParentKey, number>;
  karenzDays: Record<ParentKey, number>;
  unpaidDays: Record<ParentKey, number>;
  /** Share of Karenz time (after Mutterschutz), in percent */
  /** Share of Karenz time (after the Mutterschutz), in percent */
  karenzShare: Record<ParentKey, number>;
  /** Days at home since birth per parent (Mutterschutz after birth counted for the mother) */
  daysSinceBirth: Record<ParentKey, number>;
  /** Share of time since birth, Mutterschutz after birth counted for the mother, in percent */
  shareSinceBirth: Record<ParentKey, number>;
  /** Share of time from birth, Mutterschutz counted for the mother, in percent */
  shareSinceMutterschutz: Record<ParentKey, number>;
  partnershipBonus: number;
  checks: PlanCheck[];
}

export function getParentName(userData: UserData, parent: ParentKey): string {
  return userData[parent].name || (parent === 'parent1' ? 'Elternteil 1' : 'Elternteil 2');
}

/**
 * Analyze a Karenz plan. Returns null if there is no valid birth date.
 */
export function analyzePlan(userData: UserData, plan: KarenzPlan): PlanAnalysis | null {
  const birth = toDay(userData.dueDate);
  if (birth === null) return null;

  const mutterschutz = calculateMutterschutz(userData.dueDate, userData.birthConditions);
  const msStart = toDay(mutterschutz.startDate);
  const msEnd = toDay(mutterschutz.endDate);
  if (msStart === null || msEnd === null) return null;

  const karenzStart = msEnd + 1;
  const motherHasWochengeld = hasWochengeldEntitlement(userData.parent1);
  const name = (p: ParentKey) => getParentName(userData, p);

  const enteredEnd = toDay(plan.endDate);
  const end = Math.max(enteredEnd ?? karenzStart + 60, karenzStart + 14);

  // Switches: ordered and within the Karenz range
  const switchDays: number[] = [];
  for (const sw of plan.switches.slice(0, KARENZ_CONFIG.maxSwitches)) {
    const prev = switchDays[switchDays.length - 1] ?? karenzStart;
    const day = toDay(sw.date) ?? prev + 1;
    switchDays.push(Math.min(Math.max(day, prev + 1), end));
  }
  const isBothParents = switchDays.length > 0;
  const rawOverlap = plan.switches[0]?.overlapDays ?? 0;
  const overlapDays = isBothParents
    ? Math.max(0, Math.min(KARENZ_CONFIG.maxOverlapDays, Math.round(rawOverlap)))
    : 0;

  const maxKarenzEnd =
    addMonthsToDay(
      birth,
      isBothParents ? KARENZ_CONFIG.maxMonthsBothParents : KARENZ_CONFIG.maxMonthsSingleParent
    ) -
    1 -
    overlapDays;

  const parentOf = (i: number): ParentKey =>
    i % 2 === 0 ? plan.firstParent : otherParent(plan.firstParent);
  const starts = [karenzStart, ...switchDays];
  const partsBase = starts.map((start, i) => {
    const mainEnd = i < starts.length - 1 ? starts[i + 1]! - 1 : end;
    let partEnd = mainEnd;
    if (i === 0 && overlapDays > 0 && starts.length > 1) {
      const nextEnd = starts.length > 2 ? starts[2]! - 1 : end;
      partEnd = Math.min(mainEnd + overlapDays, nextEnd);
    }
    return { index: i, parent: parentOf(i), start, mainEnd, end: partEnd };
  });

  // === KBG quotas ===
  const model = userData.selectedModel.type;
  const totalDaysFromBirth = end - birth + 1 + overlapDays;
  let pool: number;
  let reserve: number;
  let kontoDays: number | null = null;
  const dailyRates: Record<ParentKey, number> = { parent1: 0, parent2: 0 };

  if (model === 'incomeBased') {
    pool = isBothParents
      ? INCOME_BASED_CONFIG.maxDaysBothParents
      : INCOME_BASED_CONFIG.maxDaysSingleParent;
    reserve = isBothParents ? INCOME_BASED_CONFIG.reservedDaysPerParent : 0;
    for (const p of ['parent1', 'parent2'] as const) {
      dailyRates[p] = userData[p].hasWorked182Days
        ? calculateIncomeBasedDailyRate(userData[p].monthlyNetIncome)
        : INCOME_BASED_CONFIG.dailyRateMin;
    }
  } else {
    const minDays = isBothParents
      ? FLAT_RATE_CONFIG.minDaysBothParents
      : FLAT_RATE_CONFIG.minDaysSingleParent;
    const maxDays = isBothParents
      ? FLAT_RATE_CONFIG.maxDaysBothParents
      : FLAT_RATE_CONFIG.maxDaysSingleParent;
    kontoDays = Math.max(minDays, Math.min(maxDays, totalDaysFromBirth));
    pool = kontoDays;
    reserve = isBothParents
      ? Math.max(
          FLAT_RATE_CONFIG.secondParentMinDays,
          Math.floor((kontoDays * FLAT_RATE_CONFIG.secondParentMinPercent) / 100)
        )
      : 0;
    const rate = calculateFlatRateDailyRate(kontoDays, isBothParents);
    dailyRates.parent1 = rate;
    dailyRates.parent2 = rate;
  }
  const cap = isBothParents ? pool - reserve : pool;

  // === Day-by-day simulation of KBG usage ===
  const used: Record<ParentKey, number> = { parent1: 0, parent2: 0 };
  let poolUsed = 0;
  const paid: Record<ParentKey, Set<number>> = { parent1: new Set(), parent2: new Set() };
  const take = (p: ParentKey, day: number) => {
    if (used[p] < cap && poolUsed < pool) {
      used[p]++;
      poolUsed++;
      paid[p].add(day);
    }
  };

  for (let day = birth; day <= end; day++) {
    if (day < karenzStart) {
      take('parent1', day);
      continue;
    }
    for (const part of partsBase) {
      if (day >= part.start && day <= part.end) take(part.parent, day);
    }
  }

  // Pauschales KBG: the account can be longer than the Karenz – KBG continues afterwards
  let kbgDaysAfterKarenz = 0;
  const lastParent = partsBase[partsBase.length - 1]!.parent;
  if (model === 'flatRate') {
    for (let day = end + 1; poolUsed < pool && used[lastParent] < cap; day++) {
      take(lastParent, day);
      kbgDaysAfterKarenz++;
    }
  }

  // === Runs & KBG blocks ===
  const runsOf = (p: ParentKey, from: number, to: number): PlanRun[] => {
    const runs: PlanRun[] = [];
    for (let day = from; day <= to; day++) {
      const isPaid = paid[p].has(day);
      const current = runs[runs.length - 1];
      if (current && current.paid === isPaid) current.end = day;
      else runs.push({ start: day, end: day, paid: isPaid });
    }
    return runs;
  };

  const lastDay = end + kbgDaysAfterKarenz;

  // KBG must be claimed in blocks of at least 61 days. Shorter paid stretches can't be
  // claimed, so they are reported as errors and treated as unpaid.
  // Runs entirely within the Mutterschutz (Wochengeld, KBG rests) are not KBG blocks.
  const shortBlocks: Array<{ parent: ParentKey; run: PlanRun }> = [];
  for (const p of ['parent1', 'parent2'] as const) {
    for (const run of runsOf(p, birth, lastDay)) {
      if (!run.paid) continue;
      if (motherHasWochengeld && run.end < karenzStart) continue;
      if (run.end - run.start + 1 < FLAT_RATE_CONFIG.minBlockDays) {
        shortBlocks.push({ parent: p, run });
        for (let day = run.start; day <= run.end; day++) paid[p].delete(day);
      }
    }
  }

  // KBG blocks exclude the Mutterschutz after birth when Wochengeld is paid (KBG rests)
  const kbgFrom = motherHasWochengeld ? karenzStart : birth;
  const kbgBlocks: DistributionBlock[] = (['parent1', 'parent2'] as const)
    .flatMap((p) =>
      runsOf(p, kbgFrom, lastDay)
        .filter((r) => r.paid)
        .map((r) => ({
          parent: p,
          startDate: fromDay(r.start),
          endDate: fromDay(r.end),
          durationDays: r.end - r.start + 1,
        }))
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  // === Parts with validity ===
  const parts: PlanPart[] = partsBase.map((part) => {
    const runs = runsOf(part.parent, part.start, part.mainEnd);
    let paidDays = 0;
    for (let day = part.start; day <= part.end; day++) if (paid[part.parent].has(day)) paidDays++;
    const tooShort = part.end < addMonthsToDay(part.start, KARENZ_CONFIG.minPartMonths) - 1;
    const hasShortBlock = shortBlocks.some(
      (s) => s.parent === part.parent && s.run.end >= part.start && s.run.start <= part.end
    );

    let notification: PlanPart['notification'];
    if (part.index === 0 && part.parent === 'parent1') {
      notification = {
        date: karenzStart - 1,
        label: 'spätestens am letzten Tag des Mutterschutzes',
      };
    } else if (part.start === karenzStart && part.parent === 'parent2') {
      notification = { date: birth + 56, label: 'spätestens 8 Wochen nach der Geburt' };
    } else {
      notification = { date: addMonthsToDay(part.start, -3), label: '3 Monate vor Beginn' };
    }

    return {
      ...part,
      runs,
      paidDays,
      isValid: !tooShort && !hasShortBlock,
      notification,
    };
  });

  let overlap: PlanAnalysis['overlap'] = null;
  const firstPart = parts[0]!;
  if (overlapDays > 0 && firstPart.end > firstPart.mainEnd) {
    let allPaid = true;
    for (let day = firstPart.mainEnd + 1; day <= firstPart.end; day++) {
      if (!paid[firstPart.parent].has(day)) allPaid = false;
    }
    overlap = {
      start: firstPart.mainEnd + 1,
      end: firstPart.end,
      parent: firstPart.parent,
      paid: allPaid,
    };
  }

  // === Totals & shares ===
  const postBirthMutterschutzDays = karenzStart - birth;
  const karenzDays: Record<ParentKey, number> = { parent1: 0, parent2: 0 };
  const karenzPaid: Record<ParentKey, number> = { parent1: 0, parent2: 0 };
  for (const part of parts) {
    karenzDays[part.parent] += part.end - part.start + 1;
    karenzPaid[part.parent] += part.paidDays;
  }
  const unpaidDays = {
    parent1: karenzDays.parent1 - karenzPaid.parent1,
    parent2: karenzDays.parent2 - karenzPaid.parent2,
  };
  const kbgDays = {
    parent1: kbgBlocks
      .filter((b) => b.parent === 'parent1')
      .reduce((s, b) => s + b.durationDays, 0),
    parent2: kbgBlocks
      .filter((b) => b.parent === 'parent2')
      .reduce((s, b) => s + b.durationDays, 0),
  };
  const karenzTotal = karenzDays.parent1 + karenzDays.parent2;
  const percent = (value: number, total: number) =>
    total > 0 ? Math.round((value / total) * 100) : 0;
  const karenzShare = {
    parent1: percent(karenzDays.parent1, karenzTotal),
    parent2: karenzTotal > 0 ? 100 - percent(karenzDays.parent1, karenzTotal) : 0,
  };
  // Mutterschutz counts for the mother; overlap days count for both parents
  const daysSinceBirth = {
    parent1: karenzDays.parent1 + postBirthMutterschutzDays,
    parent2: karenzDays.parent2,
  };
  const sinceBirthTotal = karenzTotal + postBirthMutterschutzDays;
  const shareSinceBirth = {
    parent1: percent(daysSinceBirth.parent1, sinceBirthTotal),
    parent2: 100 - percent(daysSinceBirth.parent1, sinceBirthTotal),
  };
  const preBirthMutterschutzDays = birth - msStart;
  const sinceMsTotal = sinceBirthTotal + preBirthMutterschutzDays;
  const shareSinceMutterschutz = {
    parent1: percent(daysSinceBirth.parent1 + preBirthMutterschutzDays, sinceMsTotal),
    parent2: 100 - percent(daysSinceBirth.parent1 + preBirthMutterschutzDays, sinceMsTotal),
  };

  const maxPaidEnd =
    model === 'incomeBased'
      ? birth + pool - 1 - overlapDays
      : Math.min(
          maxKarenzEnd,
          birth +
            (isBothParents
              ? FLAT_RATE_CONFIG.maxDaysBothParents
              : FLAT_RATE_CONFIG.maxDaysSingleParent) -
            1 -
            overlapDays
        );

  const partnershipBonus = calculatePartnershipBonus(kbgBlocks);

  // === Checks ===
  const checks: PlanCheck[] = [];
  if (enteredEnd === null) {
    checks.push({ level: 'error', message: 'Bitte geben Sie den letzten Karenztag ein.' });
  } else if (enteredEnd < karenzStart) {
    checks.push({
      level: 'error',
      message: `Der letzte Karenztag liegt vor dem Ende des Mutterschutzes (${formatDay(karenzStart - 1)}).`,
    });
  } else if (enteredEnd > maxKarenzEnd) {
    checks.push({
      level: 'error',
      message:
        `Der letzte Karenztag liegt nach dem Höchstanspruch (${formatDay(maxKarenzEnd)}` +
        (isBothParents ? '' : ', nur ein Elternteil: Ende des 22. Lebensmonats') +
        (overlapDays ? ', verkürzt um die Überlappung' : '') +
        ').',
    });
  } else {
    checks.push({
      level: 'ok',
      message: `Innerhalb des Höchstanspruchs der Karenz (max. ${formatDay(maxKarenzEnd)}).`,
    });
  }

  for (const part of parts) {
    if (part.end < addMonthsToDay(part.start, KARENZ_CONFIG.minPartMonths) - 1) {
      checks.push({
        level: 'error',
        message: `Karenzteil ${part.index + 1} (${name(part.parent)}) dauert nur ${formatDuration(part.start, part.end)} – mindestens 2 Monate nötig.`,
      });
    }
  }
  for (const { parent, run } of shortBlocks) {
    checks.push({
      level: 'error',
      message: `KBG-Bezug von ${name(parent)} ab ${formatDay(run.start)} wäre nur ${run.end - run.start + 1} Tage lang – mindestens ${FLAT_RATE_CONFIG.minBlockDays} Tage nötig, daher als unbezahlt dargestellt.`,
    });
  }

  if (isBothParents) {
    const second = otherParent(plan.firstParent);
    if (paid[second].size < reserve) {
      checks.push({
        level: 'info',
        message: `${name(second)} nutzt ${paid[second].size} von ${reserve} reservierten KBG-Tagen – der Rest verfällt.`,
      });
    }
    const totalKbg = kbgDays.parent1 + kbgDays.parent2;
    const smaller = percent(Math.min(kbgDays.parent1, kbgDays.parent2), totalKbg);
    if (partnershipBonus > 0) {
      checks.push({
        level: 'ok',
        message: `Partnerschaftsbonus erfüllt: +${partnershipBonus.toLocaleString('de-AT')} € (${PARTNERSHIP_BONUS_CONFIG.bonusAmountPerParent} € je Elternteil).`,
      });
    } else {
      checks.push({
        level: 'info',
        message: `Kein Partnerschaftsbonus: jeder Elternteil braucht mind. ${PARTNERSHIP_BONUS_CONFIG.minDaysPerParent} KBG-Tage bei höchstens 60:40 (aktuell ${100 - smaller}:${smaller}).`,
      });
    }
  } else {
    checks.push({
      level: 'info',
      message:
        'Nur ein Elternteil in Karenz: Der Anspruch endet mit dem 22. Lebensmonat (Ausnahme: Alleinerziehende).',
    });
  }

  if (isBothParents) {
    for (const p of ['parent1', 'parent2'] as const) {
      if (used[p] < cap) continue;
      const firstUnpaid = parts
        .filter((part) => part.parent === p)
        .flatMap((part) => part.runs)
        .find((run) => !run.paid);
      const otherPaidLater = parts.some(
        (part) =>
          part.parent !== p && firstUnpaid && part.start > firstUnpaid.start && part.paidDays > 0
      );
      if (firstUnpaid && otherPaidLater) {
        checks.push({
          level: 'info',
          message:
            `Ab ${formatDay(firstUnpaid.start)} ist der KBG-Anteil von ${name(p)} ausgeschöpft ` +
            `(max. ${cap} Tage ab Geburt) – die restlichen ${reserve} Tage sind für ` +
            `${name(otherParent(p))} reserviert. Die Zeit dazwischen ist unbezahlt.`,
        });
      }
    }
  }

  const unpaidTotal = unpaidDays.parent1 + unpaidDays.parent2;
  if (unpaidTotal > 0) {
    checks.push({
      level: 'info',
      message: `${unpaidTotal} Tage Karenz ohne Kinderbetreuungsgeld – in dieser Zeit gibt es kein Geld.`,
    });
  }
  if (kontoDays !== null) {
    checks.push({
      level: 'ok',
      message: `KBG-Konto passend zum Enddatum: ${kontoDays} Tage zu ${dailyRates.parent1.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/Tag.`,
    });
    if (kbgDaysAfterKarenz > 0) {
      checks.push({
        level: 'info',
        message: `Das KBG-Konto dauert mindestens ${isBothParents ? FLAT_RATE_CONFIG.minDaysBothParents : FLAT_RATE_CONFIG.minDaysSingleParent} Tage: ${kbgDaysAfterKarenz} Tage KBG laufen nach dem Karenz-Ende weiter (Zuverdienstgrenze beachten).`,
      });
    }
  }
  if (overlap) {
    checks.push({
      level: 'ok',
      message: `Überlappung von ${overlapDays} Tagen beim ersten Wechsel: beide Eltern gleichzeitig in Karenz.`,
    });
  }

  return {
    birth,
    mutterschutzStart: msStart,
    karenzStart,
    end,
    returnToWork: end + 1,
    maxKarenzEnd,
    maxPaidEnd,
    isBothParents,
    overlapDays,
    switchDays,
    parts,
    overlap,
    postBirthMutterschutzDays,
    motherHasWochengeld,
    kbgBlocks,
    kontoDays,
    kbgDaysAfterKarenz,
    dailyRates,
    kbgDays,
    karenzDays,
    unpaidDays,
    karenzShare,
    daysSinceBirth,
    shareSinceBirth,
    shareSinceMutterschutz,
    partnershipBonus,
    checks,
  };
}
