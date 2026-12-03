import type { Role } from '@neodb/domain';
export type Lead = 'admin' | 'da' | 'owner' | 'modeler';
export type SectionId = string;
export const leadOf = (_r: readonly Role[]): Lead => 'modeler';
export const homeLayout = (_i: unknown): { lf: boolean; cols: [SectionId[], SectionId[]] } => ({ lf: false, cols: [[], []] });
export const homeDate = (_t: string) => '';
