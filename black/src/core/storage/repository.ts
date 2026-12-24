import type { IntegralSuccess } from '../quadrature/index.ts';
import {
  ComputationRecordSchema,
  ComputationStoreSchema,
  type ComputationRecord,
} from './schema.ts';

const STORAGE_KEY = 'oql_computations_v1';
const MAX_RECORDS = 200;

export interface ComputationRepository {
  list(): ComputationRecord[];
  save(record: ComputationRecord): ComputationRecord[];
  remove(id: string): ComputationRecord[];
  clear(): ComputationRecord[];
  findBySignature(expr: string, a: string, b: string, n: number): ComputationRecord | undefined;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `run_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createRecordFromResult(result: IntegralSuccess): ComputationRecord {
  return ComputationRecordSchema.parse({
    id: generateId(),
    createdAt: new Date().toISOString(),
    problemType: 'definite_integral',
    expressionRaw: result.expressionRaw,
    expressionLatex: result.expressionLatex,
    astNodeCount: result.astNodeCount,
    variable: result.variable,
    lowerBoundRaw: result.lowerBoundRaw,
    upperBoundRaw: result.upperBoundRaw,
    lowerBound: result.lowerBound,
    upperBound: result.upperBound,
    methodCode: result.methodCode,
    parameters: result.parameters,
    resultValue: result.resultValue,
    theoreticalBound: result.theoreticalBound,
    referenceMethod: result.referenceMethod,
    referenceValue: result.referenceValue,
    exactValue: result.exactValue,
    exactLabel: result.exactLabel,
    empiricalError: result.empiricalError,
    relativeError: result.relativeError,
    relativeWarning: result.relativeWarning,
    verificationStatus: result.verificationStatus,
    elapsedMs: result.elapsedMs,
    appVersion: result.appVersion,
  });
}

function readStorageSafe(): ComputationRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsedJson: unknown = JSON.parse(raw);
    const validated = ComputationStoreSchema.safeParse(parsedJson);
    if (!validated.success) {
      return [];
    }
    return validated.data.records;
  } catch {
    return [];
  }
}

function writeStorageSafe(records: ComputationRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const payload = ComputationStoreSchema.parse({
      schemaVersion: 1,
      records: records.slice(0, MAX_RECORDS),
    });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors gracefully in UI
  }
}

export function createLocalComputationRepository(): ComputationRepository {
  return {
    list() {
      return readStorageSafe();
    },
    save(record: ComputationRecord) {
      const valid = ComputationRecordSchema.parse(record);
      const next = [valid, ...readStorageSafe().filter((r) => r.id !== valid.id)].slice(
        0,
        MAX_RECORDS,
      );
      writeStorageSafe(next);
      return next;
    },
    remove(id: string) {
      const next = readStorageSafe().filter((r) => r.id !== id);
      writeStorageSafe(next);
      return next;
    },
    clear() {
      writeStorageSafe([]);
      return [];
    },
    findBySignature(expr: string, a: string, b: string, n: number) {
      const cleanExpr = expr.trim();
      const cleanA = a.trim();
      const cleanB = b.trim();
      return readStorageSafe().find(
        (r) =>
          r.expressionRaw === cleanExpr &&
          r.lowerBoundRaw === cleanA &&
          r.upperBoundRaw === cleanB &&
          r.parameters.n === n,
      );
    },
  };
}

export function serializeRecordsToJson(records: ComputationRecord[]): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      count: records.length,
      records,
    },
    null,
    2,
  );
}

function csvEscape(value: string | number | boolean | null): string {
  if (value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeRecordsToCsv(records: ComputationRecord[]): string {
  const headers = [
    'id',
    'createdAt',
    'expressionRaw',
    'lowerBoundRaw',
    'upperBoundRaw',
    'methodCode',
    'n',
    'stepSize',
    'resultValue',
    'theoreticalBound',
    'referenceMethod',
    'referenceValue',
    'exactValue',
    'empiricalError',
    'relativeError',
    'relativeWarning',
    'verificationStatus',
    'elapsedMs',
    'appVersion',
  ];

  const rows = records.map((r) =>
    [
      r.id,
      r.createdAt,
      r.expressionRaw,
      r.lowerBoundRaw,
      r.upperBoundRaw,
      r.methodCode,
      r.parameters.n,
      r.parameters.stepSize,
      r.resultValue,
      r.theoreticalBound,
      r.referenceMethod,
      r.referenceValue,
      r.exactValue,
      r.empiricalError,
      r.relativeError,
      r.relativeWarning,
      r.verificationStatus,
      r.elapsedMs,
      r.appVersion,
    ]
      .map(csvEscape)
      .join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}
