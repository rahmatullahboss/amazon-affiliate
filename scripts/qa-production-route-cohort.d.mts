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
