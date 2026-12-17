import { useCallback, useEffect, useMemo } from 'react';
import { useLocalStorage } from './useLocalStorage';
import type {
  UserData,
  ParentData,
  ChildcareAllowanceModel,
  BirthCondition,
  KarenzPlan,
} from '@/types';
import { FLAT_RATE_CONFIG } from '@/data/constants';
import { analyzePlan, createDefaultPlan, migrateBlocksToPlan } from '@/utils/plan';

const STORAGE_KEY = 'karenz-user-data';

const DEFAULT_PARENT: ParentData = {
  monthlyNetIncome: 0,
  hasWorked182Days: false,
  employmentStatus: 'employed',
};

const DEFAULT_USER_DATA: UserData = {
  dueDate: '',
  parent1: { ...DEFAULT_PARENT },
  parent2: { ...DEFAULT_PARENT },
  selectedModel: {
    type: 'flatRate',
    chosenDurationDays: FLAT_RATE_CONFIG.minDaysBothParents,
  },
  distributionPlan: [],
  birthConditions: [],
};

// Migration helper for old data format
interface OldParentData {
  name?: string;
  monthlySalary?: number;
  monthlyNetIncome?: number;
  hasWorked182Days: boolean;
  employmentStatus?: ParentData['employmentStatus'];
  dailyUnemploymentBenefit?: number;
}

function migrateParentData(parent: OldParentData | ParentData): ParentData {
  const oldParent = parent as OldParentData;
  return {
    name: parent.name,
    // Migrate old monthlySalary to monthlyNetIncome (assume ~70% net of gross as approximation)
    monthlyNetIncome:
      parent.monthlyNetIncome ?? (oldParent.monthlySalary ? oldParent.monthlySalary * 0.7 : 0),
    hasWorked182Days: parent.hasWorked182Days,
    employmentStatus: parent.employmentStatus ?? 'employed',
    dailyUnemploymentBenefit: parent.dailyUnemploymentBenefit,
  };
}

export function useUserData() {
  const [storedData, setUserData, clearUserData] = useLocalStorage<UserData>(
    STORAGE_KEY,
    DEFAULT_USER_DATA
  );

  // Derive KBG blocks (and the Konto duration) from the Karenz plan
  const planAnalysis = useMemo(
    () => (storedData.karenzPlan ? analyzePlan(storedData, storedData.karenzPlan) : null),
    [storedData]
  );

  const userData = useMemo<UserData>(() => {
    if (!storedData.karenzPlan) {
      return { ...storedData, distributionPlan: [] };
    }
    return {
      ...storedData,
      distributionPlan: planAnalysis?.kbgBlocks ?? [],
      selectedModel:
        storedData.selectedModel.type === 'flatRate' && planAnalysis?.kontoDays
          ? { ...storedData.selectedModel, chosenDurationDays: planAnalysis.kontoDays }
          : storedData.selectedModel,
    };
  }, [storedData, planAnalysis]);

  // Migrate old data format on first load
  useEffect(() => {
    // Manually entered KBG blocks (old block builder) become a Karenz plan
    if (!storedData.karenzPlan && storedData.distributionPlan?.length > 0) {
      const migratedPlan = migrateBlocksToPlan(storedData.distributionPlan);
      setUserData((prev) => ({
        ...prev,
        distributionPlan: [],
        ...(migratedPlan ? { karenzPlan: migratedPlan } : {}),
      }));
    }

    const oldParent1 = storedData.parent1 as OldParentData;
    const oldParent2 = storedData.parent2 as OldParentData;

    // Check if migration is needed (old format had monthlySalary or missing employmentStatus)
    const needsMigration =
      'monthlySalary' in oldParent1 ||
      'monthlySalary' in oldParent2 ||
      !oldParent1.employmentStatus ||
      !oldParent2.employmentStatus;

    if (needsMigration) {
      setUserData((prev) => ({
        ...prev,
        parent1: migrateParentData(prev.parent1),
        parent2: migrateParentData(prev.parent2),
      }));
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const updateDueDate = useCallback(
    (dueDate: string) => {
      setUserData((prev) => ({ ...prev, dueDate }));
    },
    [setUserData]
  );

  const updateParent1 = useCallback(
    (parent1: ParentData) => {
      setUserData((prev) => ({ ...prev, parent1 }));
    },
    [setUserData]
  );

  const updateParent2 = useCallback(
    (parent2: ParentData) => {
      setUserData((prev) => ({ ...prev, parent2 }));
    },
    [setUserData]
  );

  const updateSelectedModel = useCallback(
    (selectedModel: ChildcareAllowanceModel) => {
      setUserData((prev) => ({ ...prev, selectedModel }));
    },
    [setUserData]
  );

  // Create a default plan if none exists yet (and no old blocks are waiting for migration)
  const initKarenzPlan = useCallback(() => {
    setUserData((prev) => {
      if (prev.karenzPlan || prev.distributionPlan?.length > 0) return prev;
      const defaultPlan = createDefaultPlan(prev.dueDate);
      return defaultPlan ? { ...prev, karenzPlan: defaultPlan } : prev;
    });
  }, [setUserData]);

  const updateKarenzPlan = useCallback(
    (karenzPlan: KarenzPlan) => {
      setUserData((prev) => ({ ...prev, karenzPlan }));
    },
    [setUserData]
  );

  const updateBirthConditions = useCallback(
    (birthConditions: BirthCondition[]) => {
      setUserData((prev) => ({ ...prev, birthConditions }));
    },
    [setUserData]
  );

  const resetData = useCallback(() => {
    clearUserData();
  }, [clearUserData]);

  // Both parents take Karenz if the plan has at least one switch
  const isBothParents = planAnalysis?.isBothParents ?? false;

  // Check if data is complete enough for calculations
  // Note: For mothers without employment (notEmployed), income can be 0
  const isDataComplete =
    userData.dueDate !== '' &&
    (userData.parent1.monthlyNetIncome > 0 ||
      userData.parent2.monthlyNetIncome > 0 ||
      userData.parent1.employmentStatus === 'notEmployed' ||
      userData.parent1.employmentStatus === 'marginallyEmployed');

  return {
    userData,
    updateDueDate,
    updateParent1,
    updateParent2,
    updateSelectedModel,
    updateKarenzPlan,
    initKarenzPlan,
    updateBirthConditions,
    resetData,
    isBothParents,
    isDataComplete,
    planAnalysis,
  };
}
