// RED 자리 — 구현 전
const todo = (): never => { throw new Error('미구현'); };
export const ADMIN_ONLY = ''; export const DBMS_OPTIONS: ReadonlyArray<readonly [string, string]> = [];
export const dbmsLabel = (..._a: unknown[]) => todo(); export const infoErrors = (..._a: unknown[]) => todo();
export const infoPatch = (..._a: unknown[]) => todo(); export const namingChanges = (..._a: unknown[]) => todo();
export const normalizeCode = (..._a: unknown[]) => todo(); export const previewLine = (..._a: unknown[]) => todo();
export const regErrors = (..._a: unknown[]): Array<[string, string]> => todo(); export const sysFailure = (..._a: unknown[]): { kind: string; text?: string } => todo();
export const typeMapSummary = (..._a: unknown[]): { miss: string[] } => todo(); export const verSchema = (..._a: unknown[]) => todo();
