export interface PublicPathAggregate { path: string; requests: number; totalCpuMs: number }
export interface HotPublicationPath extends PublicPathAggregate { priority: number }
export function planHotPaths(rows: PublicPathAggregate[], cap?: number): HotPublicationPath[];
export function buildHotEnrollmentSql(plan: HotPublicationPath[]): string;
