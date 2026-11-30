export const MAX_ROUTE_TELEMETRY_QUERIES: number;
export const MIN_ROUTE_TELEMETRY_WINDOW_MS: number;
export function shouldSplitTelemetryWindow(count: number, start: number, end: number): boolean;
export function selectInvocationSummary<T>(events: T[]): T | null;
export function classifyProductionRoute(path: string, eventType?: string): string;
export function classifyProductPublicationEligibility(
  path: string,
  method: string,
  headers: Record<string, unknown> | null | undefined
): string[];
export function requestBodyBytes(request: {
  headers?: Record<string, unknown>;
  contentLength?: unknown;
  bodySize?: unknown;
} | null | undefined): number | null;
