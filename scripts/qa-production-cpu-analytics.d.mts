export interface ObservationWindow {
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
}
export interface CpuVersionSummary {
  version: string;
  requests: number;
  errors: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}
export interface CpuRowsSummary {
  requests: number;
  errors: number;
  versions: CpuVersionSummary[];
  aggregate: CpuVersionSummary | null;
}
export function parseObservationWindows(args: string[]): ObservationWindow[];
export function summarizeVersionRows(rows: unknown[]): CpuRowsSummary;
