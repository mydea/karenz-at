import type { UserData, ParentData, ValidationError } from '@/types';
import { isValidDateString } from './dates';

/**
 * Validate parent data.
 */
export function validateParentData(parent: ParentData, label: string): ValidationError[] {
  const errors: ValidationError[] = [];

  if (parent.monthlyNetIncome < 0) {
    errors.push({
      field: `${label}.monthlyNetIncome`,
      message: `${label}: Einkommen kann nicht negativ sein`,
    });
  }

  return errors;
}

/**
 * Validate complete user data.
 */
export function validateUserData(data: Partial<UserData>): ValidationError[] {
  const errors: ValidationError[] = [];

  // Due date
  if (!data.dueDate) {
    errors.push({
      field: 'dueDate',
      message: 'Geburtstermin ist erforderlich',
    });
  } else if (!isValidDateString(data.dueDate)) {
    errors.push({
      field: 'dueDate',
      message: 'Ungültiges Datumsformat für Geburtstermin',
    });
  }

  // Parent data
  if (data.parent1) {
    errors.push(...validateParentData(data.parent1, 'Elternteil 1'));
  }

  if (data.parent2) {
    errors.push(...validateParentData(data.parent2, 'Elternteil 2'));
  }

  // Model selection
  if (!data.selectedModel?.type) {
    errors.push({
      field: 'selectedModel',
      message: 'Bitte wählen Sie ein KBG-Modell',
    });
  }

  // Income-based eligibility check
  if (data.selectedModel?.type === 'incomeBased') {
    const parent1Eligible = data.parent1?.hasWorked182Days ?? false;
    const parent2Eligible = data.parent2?.hasWorked182Days ?? false;

    if (!parent1Eligible && !parent2Eligible) {
      errors.push({
        field: 'selectedModel',
        message:
          'Für das einkommensabhängige Modell muss mindestens ein Elternteil 182 Tage erwerbstätig gewesen sein',
      });
    }
  }

  return errors;
}
