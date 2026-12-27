import type { DataRow, Dataset } from '../types';
import {
  buildColumnSchemas,
  countMissingCells,
  findDuplicateRowIndices,
} from './dataProcessing';
import { generateId } from './formatters';

/**
 * Sample Household Socio-Economic Survey dataset (labelled explicitly as Sample).
 * Includes realistic M&E indicators across 4 districts with a couple of missing
 * observations and 1 duplicate row so cleaning tools demonstrate real impact.
 */
export const SAMPLE_HOUSEHOLD_ROWS: DataRow[] = [
  { household_id: 'HH-001', district: 'Lilongwe', settlement: 'Urban', household_size: 4, monthly_income: 540, monthly_expenditure: 390, food_expenditure: 195, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-12', satisfaction_score: 4 },
  { household_id: 'HH-002', district: 'Lilongwe', settlement: 'Rural', household_size: 6, monthly_income: 280, monthly_expenditure: 245, food_expenditure: 155, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-01-14', satisfaction_score: 3 },
  { household_id: 'HH-003', district: 'Blantyre', settlement: 'Urban', household_size: 3, monthly_income: 680, monthly_expenditure: 470, food_expenditure: 210, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-15', satisfaction_score: 5 },
  { household_id: 'HH-004', district: 'Blantyre', settlement: 'Urban', household_size: 5, monthly_income: 510, monthly_expenditure: 410, food_expenditure: 205, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-16', satisfaction_score: 4 },
  { household_id: 'HH-005', district: 'Mzuzu', settlement: 'Urban', household_size: 4, monthly_income: 460, monthly_expenditure: 340, food_expenditure: 170, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-18', satisfaction_score: 4 },
  { household_id: 'HH-006', district: 'Mzuzu', settlement: 'Rural', household_size: 7, monthly_income: 240, monthly_expenditure: 225, food_expenditure: 150, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-01-19', satisfaction_score: 2 },
  { household_id: 'HH-007', district: 'Zomba', settlement: 'Rural', household_size: 5, monthly_income: 310, monthly_expenditure: 260, food_expenditure: 162, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-01-21', satisfaction_score: 3 },
  { household_id: 'HH-008', district: 'Zomba', settlement: 'Urban', household_size: 4, monthly_income: 495, monthly_expenditure: 355, food_expenditure: 180, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-22', satisfaction_score: 4 },
  { household_id: 'HH-009', district: 'Lilongwe', settlement: 'Rural', household_size: 5, monthly_income: null, monthly_expenditure: 270, food_expenditure: 165, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-01-24', satisfaction_score: 3 },
  { household_id: 'HH-010', district: 'Blantyre', settlement: 'Rural', household_size: 6, monthly_income: 335, monthly_expenditure: 295, food_expenditure: 178, water_source: 'Protected Well', electricity_access: 'No', survey_date: '2026-01-25', satisfaction_score: 3 },
  { household_id: 'HH-011', district: 'Mzuzu', settlement: 'Urban', household_size: 3, monthly_income: 615, monthly_expenditure: 420, food_expenditure: 190, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-27', satisfaction_score: 5 },
  { household_id: 'HH-012', district: 'Zomba', settlement: 'Rural', household_size: 8, monthly_income: 220, monthly_expenditure: 215, food_expenditure: 148, water_source: 'Protected Well', electricity_access: 'No', survey_date: '2026-01-28', satisfaction_score: 2 },
  { household_id: 'HH-013', district: 'Lilongwe', settlement: 'Urban', household_size: 4, monthly_income: 720, monthly_expenditure: 505, food_expenditure: 225, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-01', satisfaction_score: 5 },
  { household_id: 'HH-014', district: 'Blantyre', settlement: 'Urban', household_size: 2, monthly_income: 590, monthly_expenditure: 380, food_expenditure: 160, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-03', satisfaction_score: 4 },
  { household_id: 'HH-015', district: 'Mzuzu', settlement: 'Rural', household_size: 5, monthly_income: 295, monthly_expenditure: 255, food_expenditure: null, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-02-04', satisfaction_score: 3 },
  { household_id: 'HH-016', district: 'Zomba', settlement: 'Urban', household_size: 4, monthly_income: 440, monthly_expenditure: 330, food_expenditure: 168, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-06', satisfaction_score: 4 },
  { household_id: 'HH-017', district: 'Lilongwe', settlement: 'Rural', household_size: 6, monthly_income: 265, monthly_expenditure: 240, food_expenditure: 158, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-02-08', satisfaction_score: 2 },
  { household_id: 'HH-018', district: 'Blantyre', settlement: 'Rural', household_size: 5, monthly_income: 350, monthly_expenditure: 300, food_expenditure: 175, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-02-09', satisfaction_score: 3 },
  { household_id: 'HH-019', district: 'Mzuzu', settlement: 'Urban', household_size: 4, monthly_income: 530, monthly_expenditure: 385, food_expenditure: 185, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-11', satisfaction_score: 4 },
  { household_id: 'HH-020', district: 'Zomba', settlement: 'Rural', household_size: 6, monthly_income: 275, monthly_expenditure: 250, food_expenditure: 160, water_source: 'Protected Well', electricity_access: 'No', survey_date: '2026-02-12', satisfaction_score: 3 },
  { household_id: 'HH-021', district: 'Lilongwe', settlement: 'Urban', household_size: 3, monthly_income: 645, monthly_expenditure: 440, food_expenditure: 198, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-14', satisfaction_score: 5 },
  { household_id: 'HH-022', district: 'Blantyre', settlement: 'Urban', household_size: 5, monthly_income: 480, monthly_expenditure: 375, food_expenditure: 190, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-15', satisfaction_score: 4 },
  { household_id: 'HH-023', district: 'Mzuzu', settlement: 'Rural', household_size: 7, monthly_income: 255, monthly_expenditure: 235, food_expenditure: 152, water_source: 'Borehole', electricity_access: 'No', survey_date: '2026-02-17', satisfaction_score: 2 },
  { household_id: 'HH-024', district: 'Zomba', settlement: 'Urban', household_size: 3, monthly_income: 515, monthly_expenditure: 360, food_expenditure: 175, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-02-18', satisfaction_score: 4 },
  // Intentional duplicate row for testing Remove Duplicates
  { household_id: 'HH-004', district: 'Blantyre', settlement: 'Urban', household_size: 5, monthly_income: 510, monthly_expenditure: 410, food_expenditure: 205, water_source: 'Piped', electricity_access: 'Yes', survey_date: '2026-01-16', satisfaction_score: 4 },
];

export const SAMPLE_DISTRICT_TARGETS: DataRow[] = [
  { district: 'Lilongwe', target_households: 1200, reached_households: 1085, budget_usd: 45000, spent_usd: 41200 },
  { district: 'Blantyre', target_households: 950, reached_households: 910, budget_usd: 38000, spent_usd: 36450 },
  { district: 'Mzuzu', target_households: 700, reached_households: 615, budget_usd: 29000, spent_usd: 25800 },
  { district: 'Zomba', target_households: 800, reached_households: 690, budget_usd: 32000, spent_usd: 28900 },
];

export function createSampleDataset(projectId: string | null = null): Dataset {
  const cols = Object.keys(SAMPLE_HOUSEHOLD_ROWS[0]);
  const rowsCopy = SAMPLE_HOUSEHOLD_ROWS.map((r) => ({ ...r }));
  const schemas = buildColumnSchemas(rowsCopy, cols);
  const now = new Date().toISOString();

  return {
    id: generateId('ds'),
    name: 'Household Survey (Sample)',
    fileName: 'onefris_sample_household_survey.xlsx',
    fileType: 'sample',
    fileSize: JSON.stringify(rowsCopy).length,
    sheetName: 'Households',
    availableSheets: ['Households', 'District_Targets'],
    projectId,
    importedAt: now,
    updatedAt: now,
    isModified: false,
    isSample: true,
    originalColumns: schemas.map((c) => ({ ...c })),
    originalRows: rowsCopy.map((r) => ({ ...r })),
    columns: schemas,
    rows: rowsCopy,
    undoStack: [],
    cleaningLog: [],
    missingTotal: countMissingCells(rowsCopy, cols),
    duplicateCount: findDuplicateRowIndices(rowsCopy, cols).length,
  };
}
