/**
 * model-imports 입력 검사(T-P2-302) — 조각 ModelImportUpload · ModelImportChoicesUpdate · ModelImportCommit · ModelImportUndo · 목록 쿼리.
 * 형식이 틀리면 400(VALIDATION_MALFORMED · VALIDATION_REQUIRED_INPUT · VALIDATION_FORMAT, field).
 */
import { IMPORT_ISSUE_LEVELS, IMPORT_TARGETS, type ImportChoices, type ImportIssueLevel, type ImportTarget } from '@neodb/domain';
import { fail } from '../common/errors.js';

const LABEL: Record<string, string> = {
  target: '가져올 위치', areaId: '업무 영역', areaName: '새 업무 영역 이름', choices: '선택', planSeq: '계획 순번', seq: '순번', dryRun: '미리 보기',
  alsoRemove: '함께 지울 항목', file: '파일', 'If-Match': 'If-Match', lv: '구분', cursor: 'cursor', limit: 'limit',
};
export const malformed = (field?: string) => fail('VALIDATION_MALFORMED', undefined, field ? { field } : {});
export const required = (field: string) => fail('VALIDATION_REQUIRED_INPUT', { label: LABEL[field] ?? field }, { field });
export const badFormat = (field: string, reason?: string) => fail('VALIDATION_FORMAT', { label: LABEL[field] ?? field }, { field, ...(reason ? { detail: { reason } } : {}) });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidOrNull = (v: string): string | null => (UUID_RE.test(v) ? v.toLowerCase() : null);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 대상(new_area 기본) · areaId · areaName — 새 영역 이름은 NFC · 앞뒤 공백 정리 · 1 ~ 100자(areas_name_ck) */
export interface TargetInput { target: ImportTarget; areaId: string | null; areaName: string | null }
export function parseTarget(v: { target?: unknown; areaId?: unknown; areaName?: unknown }): TargetInput {
  const t = v.target === undefined || v.target === '' ? 'new_area' : v.target;
  if (typeof t !== 'string' || !(IMPORT_TARGETS as readonly string[]).includes(t)) throw badFormat('target');
  if (t === 'new_area') {
    if (v.areaName === undefined || v.areaName === null) throw required('areaName');
    if (typeof v.areaName !== 'string') throw malformed('areaName');
    const n = v.areaName.normalize('NFC').trim();
    if (!n) throw required('areaName');
    if (n.length > 100) throw badFormat('areaName', '100자 이하');
    return { target: 'new_area', areaId: null, areaName: n };
  }
  if (v.areaId === undefined || v.areaId === null || v.areaId === '') throw required('areaId');
  if (typeof v.areaId !== 'string') throw malformed('areaId');
  const id = uuidOrNull(v.areaId.trim());
  if (!id) throw badFormat('areaId');
  return { target: 'existing_area', areaId: id, areaName: null };
}

export function parseChoices(v: unknown): ImportChoices {
  if (!isObj(v)) throw required('choices');
  for (const k of Object.keys(v)) if (!['skipBlocked', 'asReference', 'revive'].includes(k)) throw malformed(`choices.${k}`);
  if (typeof v.skipBlocked !== 'boolean') throw malformed('choices.skipBlocked');
  if (!Array.isArray(v.asReference) || v.asReference.some((x) => typeof x !== 'string' || !x.trim() || x.length > 200) || v.asReference.length > 1000) throw malformed('choices.asReference');
  if (!isObj(v.revive) || Object.keys(v.revive).length > 1000 || Object.values(v.revive).some((x) => x !== 'revive' && x !== 'new')) throw malformed('choices.revive');
  return { skipBlocked: v.skipBlocked, asReference: [...new Set(v.asReference as string[])], revive: { ...(v.revive as Record<string, 'revive' | 'new'>) } };
}

export interface ChoicesUpdateInput { target: TargetInput | null; choices: ImportChoices }
export function parseChoicesUpdate(v: unknown): ChoicesUpdateInput {
  if (!isObj(v)) throw malformed();
  for (const k of Object.keys(v)) if (!['target', 'areaId', 'areaName', 'choices'].includes(k)) throw malformed(k);
  const choices = parseChoices(v.choices);
  const hasTarget = v.target !== undefined || v.areaId !== undefined || v.areaName !== undefined;
  return { target: hasTarget ? parseTarget(v) : null, choices };
}

const seqOf = (v: unknown, field: string): number => {
  if (v === undefined || v === null) throw required(field);
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > Number.MAX_SAFE_INTEGER) throw badFormat(field);
  return v;
};

export function parseCommit(v: unknown): { planSeq: number } {
  if (!isObj(v)) throw malformed();
  for (const k of Object.keys(v)) if (k !== 'planSeq') throw malformed(k);
  return { planSeq: seqOf(v.planSeq, 'planSeq') };
}

export interface UndoInput { dryRun: boolean; seq: number | null; alsoRemove: string[] }
export function parseUndo(v: unknown): UndoInput {
  if (!isObj(v)) throw malformed();
  for (const k of Object.keys(v)) if (!['dryRun', 'seq', 'alsoRemove'].includes(k)) throw malformed(k);
  if (typeof v.dryRun !== 'boolean') throw required('dryRun');
  if (v.alsoRemove !== undefined && (!Array.isArray(v.alsoRemove) || v.alsoRemove.some((x) => typeof x !== 'string' || x.length > 100) || v.alsoRemove.length > 10_000)) throw malformed('alsoRemove');
  const alsoRemove = (v.alsoRemove as string[] | undefined) ?? [];
  // 미리 보기도 고른 함께 지우기를 받아 실행과 같은 최종 삭제 집합을 보여 준다(TP2302-R1-03)
  if (v.dryRun) return { dryRun: true, seq: null, alsoRemove };
  return { dryRun: false, seq: seqOf(v.seq, 'seq'), alsoRemove };
}

export const LIST_LIMIT_DEFAULT = 50;
export const LIST_LIMIT_MAX = 200;
export interface PageQuery { limit: number; cursor: string | null }
export const encodeCursor = (k: string) => Buffer.from(JSON.stringify({ k }), 'utf8').toString('base64url');

function parsePage(q: Record<string, unknown>, extra: readonly string[]): PageQuery {
  for (const k of Object.keys(q)) if (k !== 'limit' && k !== 'cursor' && !extra.includes(k)) throw malformed(k);
  let limit = LIST_LIMIT_DEFAULT;
  if (q.limit !== undefined) {
    if (typeof q.limit !== 'string' || !/^\d{1,4}$/.test(q.limit)) throw malformed('limit');
    limit = Number(q.limit);
    if (limit < 1 || limit > LIST_LIMIT_MAX) throw malformed('limit');
  }
  let cursor: string | null = null;
  if (q.cursor !== undefined && q.cursor !== '') {
    if (typeof q.cursor !== 'string') throw malformed('cursor');
    try {
      const o = JSON.parse(Buffer.from(q.cursor, 'base64url').toString('utf8')) as { k?: unknown };
      if (typeof o.k !== 'string') throw new Error('x');
      cursor = o.k;
    } catch { throw malformed('cursor'); }
  }
  return { limit, cursor };
}

export function parseIssuesQuery(q: Record<string, unknown>): PageQuery & { lv: ImportIssueLevel | null } {
  const p = parsePage(q, ['lv']);
  if (q.lv !== undefined && q.lv !== '' && (typeof q.lv !== 'string' || !(IMPORT_ISSUE_LEVELS as readonly string[]).includes(q.lv))) throw malformed('lv');
  return { ...p, lv: q.lv ? (q.lv as ImportIssueLevel) : null };
}
export const parseHistoryQuery = (q: Record<string, unknown>): PageQuery => parsePage(q, []);

export function parseIfMatch(v: string | undefined): number {
  if (v === undefined || !v.trim()) throw required('If-Match');
  const t = v.trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  if (!/^[1-9]\d{0,15}$/.test(t)) throw badFormat('If-Match');
  return Number(t);
}
