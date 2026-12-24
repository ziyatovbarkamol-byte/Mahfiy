import { z } from 'zod';

export const VerificationStatusSchema = z.enum([
  'verified',
  'warning',
  'unverified',
  'failed',
]);

export const ComputationRecordSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  problemType: z.literal('definite_integral'),
  expressionRaw: z.string().min(1).max(256),
  expressionLatex: z.string().min(1),
  astNodeCount: z.number().int().positive(),
  variable: z.string().min(1).max(8),
  lowerBoundRaw: z.string().min(1).max(64),
  upperBoundRaw: z.string().min(1).max(64),
  lowerBound: z.number().finite(),
  upperBound: z.number().finite(),
  methodCode: z.literal('composite_trapezoidal'),
  parameters: z.object({
    n: z.number().int().min(1).max(10000),
    stepSize: z.number().finite().nonnegative(),
    evaluationPoints: z.number().int().positive(),
  }),
  resultValue: z.number().finite(),
  theoreticalBound: z.number().finite().nonnegative().nullable(),
  referenceMethod: z.literal('composite_gauss_legendre_16x64'),
  referenceValue: z.number().finite().nullable(),
  exactValue: z.number().finite().nullable(),
  exactLabel: z.string().nullable(),
  empiricalError: z.number().finite().nonnegative().nullable(),
  relativeError: z.number().finite().nonnegative().nullable(),
  relativeWarning: z.boolean(),
  verificationStatus: VerificationStatusSchema,
  elapsedMs: z.number().finite().nonnegative(),
  appVersion: z.string().min(1),
});

export type ComputationRecord = z.infer<typeof ComputationRecordSchema>;

export const ComputationStoreSchema = z.object({
  schemaVersion: z.literal(1),
  records: z.array(ComputationRecordSchema),
});
