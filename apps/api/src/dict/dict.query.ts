import type { DictKind } from '@neodb/domain';

/** 검색 질의(가공 전) — 껍데기: 다음 커밋에서 규칙(@neodb/rules)으로 판정한다 */
export interface DictSearchInput { raw: Record<string, unknown> }
export const parseSearchQuery = (raw: Record<string, unknown>): DictSearchInput => ({ raw });
export const parseItemParams = (kind: string, id: string): { kind: DictKind; id: string } => ({ kind: kind as DictKind, id });
