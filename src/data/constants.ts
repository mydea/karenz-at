/**
 * Configuration constants for childcare allowance calculations.
 * All amounts in EUR, durations in days.
 *
 * Amounts reflect the 2025 values. Annual valorisation of family benefits
 * (KBG, Familienzeitbonus, Familienbeihilfe, ...) is suspended for 2026–2028
 * (Budgetbegleitgesetz 2027-2028, BGBl. I Nr. 62/2026), so they remain valid
 * through 2028. Last verified: 2026-12.
 */

// === Flat-Rate Childcare Allowance (Pauschales KBG / Konto) ===

export const FLAT_RATE_CONFIG = {
  // Duration range
  /** ~12 months */
  minDaysSingleParent: 365,
  /** ~28 months */
  maxDaysSingleParent: 851,
  /** ~15 months */
  minDaysBothParents: 456,
  /** ~35 months */
  maxDaysBothParents: 1063,

  // Daily rates (inversely proportional to duration)
  /** EUR at longest duration */
  dailyRateMin: 17.65,
  /** EUR at shortest duration */
  dailyRateMax: 41.14,

  // Parent split rules
  /** 20% reserved for 2nd parent */
  secondParentMinPercent: 20,
  /** Minimum days in shortest variant */
  secondParentMinDays: 91,

  // Block rules
  /** Max switches between parents */
  maxSwitches: 2,
  /** Results in max 3 blocks */
  maxBlocks: 3,
  /** Each block minimum 61 days */
  minBlockDays: 61,
  /** Simultaneous receipt at first switch */
  overlapDaysAllowed: 31,

  // Additional income limit (Zuverdienst)
  /** EUR/year or 60% of previous income */
  additionalIncomeLimit: 18000,

  // Modification rules
  /** Can change duration once per child */
  canChangeVariantOnce: true,
  /** Must request 91 days before end */
  changeDeadlineDays: 91,
} as const;

// === Income-Based Childcare Allowance (Einkommensabhängiges KBG) ===

export const INCOME_BASED_CONFIG = {
  // Duration (fixed, not flexible like flat-rate)
  /** ~12 months */
  maxDaysSingleParent: 365,
  /** ~14 months (12+2) */
  maxDaysBothParents: 426,

  // Rate calculation
  /** 80% of net income */
  incomeReplacementPercent: 80,
  /** EUR (~2,400/month cap) */
  dailyRateMax: 80.12,
  /** EUR (fallback minimum) */
  dailyRateMin: 41.14,

  // Parent split rules
  /** Each parent has 61 days reserved */
  reservedDaysPerParent: 61,

  // Block rules
  /** Each block minimum 61 days */
  minBlockDays: 61,
  /** Simultaneous receipt at first switch */
  overlapDaysAllowed: 31,

  // Eligibility requirement
  /** Must work 182 days before birth */
  requiredWorkDaysBeforeBirth: 182,

  // Additional income limit (Zuverdienst)
  /** EUR/year (stricter than flat-rate) */
  additionalIncomeLimit: 8600,

  // Modification rules
  /** Cannot change once selected */
  canChangeVariant: false,
  /** Both must use same model */
  bothParentsBoundToModel: true,
} as const;

// === Elternkarenz ===

export const KARENZ_CONFIG = {
  /** Karenz lasts until the 2nd birthday when both parents take Karenz */
  maxMonthsBothParents: 24,
  /** Only one parent in Karenz: ends with the 22nd month (births from 1.11.2023) */
  maxMonthsSingleParent: 22,
  /** Each Karenz part must last at least 2 months */
  minPartMonths: 2,
  /** Max. switches between parents (= 3 parts) */
  maxSwitches: 2,
  /** Max. overlap at the first switch */
  maxOverlapDays: 31,
} as const;

// === Mutterschutz (Maternity Protection) ===

export const MUTTERSCHUTZ_CONFIG = {
  /** Standard weeks before due date */
  weeksBeforeBirth: 8,
  /** Standard weeks after birth */
  weeksAfterBirth: 8,
  /** Extended weeks for cesarean, premature, complicated */
  extendedWeeksAfterBirth: 12,
} as const;

// === Wochengeld (Maternity Allowance) ===

export const WOCHENGELD_CONFIG = {
  /** Fixed daily rate for marginally employed with self-insurance (2026) */
  minimumDailyRate: 12.19,
  /** Multiplier for unemployed (Arbeitslosengeld) recipients */
  unemployedMultiplier: 1.8,
} as const;

// === Partnership Bonus ===

export const PARTNERSHIP_BONUS_CONFIG = {
  /** Each parent receives this amount */
  bonusAmountPerParent: 500,
  /** Minimum days each parent must take to qualify */
  minDaysPerParent: 124,
  /** Split must be between 40:60 and 50:50 */
  minSharePercent: 40,
} as const;

// === Familienbonus Plus ===

export const FAMILIENBONUS_CONFIG = {
  /** EUR per month per child 0-18 years */
  monthlyAmount: 166.68,
  /** EUR per year per child */
  yearlyAmount: 2000,
  // Note: From 2027, for children aged 4+ the bonus can only be split 50:50 or 75:25
  // between parents (100:0 only in exceptions). Total per child is unchanged.
} as const;

// === Mehrlingszuschlag (Multiple birth supplement) ===
// Note: Only applies to pauschales KBG (Konto), NOT to income-based KBG

export const MULTIPLE_BIRTH_SUPPLEMENT = {
  /** Percentage extra per additional child (50% of daily rate) */
  percentPerAdditionalChild: 50,
} as const;
