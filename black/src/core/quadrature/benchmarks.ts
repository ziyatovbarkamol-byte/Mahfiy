export interface BenchmarkPreset {
  id: string;
  labelKey: string;
  expression: string;
  lowerBoundRaw: string;
  upperBoundRaw: string;
  defaultN: number;
  exactValue: number | null;
  exactLabel: string | null;
  category: 'polynomial' | 'smooth' | 'singularity';
}

export const STAGE1_BENCHMARKS: readonly BenchmarkPreset[] = [
  {
    id: 'poly_x2',
    labelKey: 'presetPolyX2',
    expression: 'x^2',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 16,
    exactValue: 1 / 3,
    exactLabel: '1/3',
    category: 'polynomial',
  },
  {
    id: 'poly_x5',
    labelKey: 'presetPolyX5',
    expression: 'x^5',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: 1 / 6,
    exactLabel: '1/6',
    category: 'polynomial',
  },
  {
    id: 'exp_01',
    labelKey: 'presetExp',
    expression: 'exp(x)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: Math.E - 1,
    exactLabel: 'e - 1',
    category: 'smooth',
  },
  {
    id: 'sin_0pi',
    labelKey: 'presetSin',
    expression: 'sin(x)',
    lowerBoundRaw: '0',
    upperBoundRaw: 'pi',
    defaultN: 24,
    exactValue: 2,
    exactLabel: '2',
    category: 'smooth',
  },
  {
    id: 'arctan_pi4',
    labelKey: 'presetRational',
    expression: '1 / (1 + x^2)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: Math.PI / 4,
    exactLabel: 'π/4',
    category: 'smooth',
  },
  {
    id: 'ln_1x2',
    labelKey: 'presetLn',
    expression: 'ln(1 + x^2)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: Math.log(2) - 2 + Math.PI / 2,
    exactLabel: 'ln(2) - 2 + π/2',
    category: 'smooth',
  },
  {
    id: 'gaussian',
    labelKey: 'presetGaussian',
    expression: 'exp(-x^2)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: null,
    exactLabel: null,
    category: 'smooth',
  },
  {
    id: 'singularity_sqrt',
    labelKey: 'presetSingSqrt',
    expression: '1 / sqrt(x)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: 2,
    exactLabel: '2 (improper)',
    category: 'singularity',
  },
  {
    id: 'singularity_tan',
    labelKey: 'presetSingTan',
    expression: 'tan(2 * x)',
    lowerBoundRaw: '0',
    upperBoundRaw: '1',
    defaultN: 32,
    exactValue: null,
    exactLabel: null,
    category: 'singularity',
  },
];
