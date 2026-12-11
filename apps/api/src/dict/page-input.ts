import { INT4_MAX } from '@neodb/domain';
import { fail } from '../common/errors.js';

/** 커서 쪽(T-P3-202b 공표 차수 · 실린 변경 · 영구 삭제 로그) — 커서는 정수 하나(차수 · 건너뛸 줄 수 · 로그 번호)를 불투명한 글자로 감싼 것 */
const LIMIT_DEFAULT = 50, LIMIT_MAX = 200;

export const badInput = (field: string, label = '요청') => fail('VALIDATION_FORMAT', { label }, { field });
export const encodePos = (n: number): string => Buffer.from(String(n), 'utf8').toString('base64url');

function decodePos(v: unknown): number {
  const t = typeof v === 'string' ? Buffer.from(v, 'base64url').toString('utf8') : '';
  if (!/^\d{1,15}$/.test(t) || encodePos(Number(t)) !== v) throw badInput('cursor');
  return Number(t);
}

/** limit(1 ~ 200, 기본 50) · cursor(없으면 null) — 틀리면 400 VALIDATION_FORMAT */
export function parsePage(q: Record<string, unknown>): { limit: number; pos: number | null } {
  let limit = LIMIT_DEFAULT;
  if (q.limit !== undefined) {
    if (typeof q.limit !== 'string' || !/^\d{1,3}$/.test(q.limit)) throw badInput('limit');
    limit = Number(q.limit);
    if (limit < 1 || limit > LIMIT_MAX) throw badInput('limit');
  }
  return { limit, pos: q.cursor === undefined || q.cursor === '' ? null : decodePos(q.cursor) };
}

/** 1 이상 정수(차수 — 경로 · 쿼리). 틀리면 400 VALIDATION_FORMAT */
export function parseRound(v: unknown, field: string): number {
  if (typeof v !== 'string' || !/^[1-9]\d{0,9}$/.test(v) || Number(v) > INT4_MAX) throw badInput(field, '차수');
  return Number(v);
}

/** If-Match(정수 — 따옴표 · W/ 허용). 없으면 400 VALIDATION_REQUIRED_INPUT, 틀리면 400 VALIDATION_FORMAT */
export function parseIfMatchInt(v: string | undefined): number {
  if (!v?.trim()) throw fail('VALIDATION_REQUIRED_INPUT', { label: 'If-Match' }, { field: 'If-Match' });
  const m = /^(?:W\/)?"?(\d{1,10})"?$/.exec(v.trim());
  if (!m || Number(m[1]) > INT4_MAX) throw badInput('If-Match');
  return Number(m[1]);
}
