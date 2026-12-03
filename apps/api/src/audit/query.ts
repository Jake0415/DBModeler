import { HttpStatus } from '@nestjs/common';
import { apiError } from '@neodb/domain';
import { AppError } from '../common/errors.js';
import { AUDIT_LIST_KINDS, type AuditListKind } from './kinds.js';

/** 기간 — 목업 기간 선택(최근 30일 · 최근 1년 · 전체 기간), 기본 30일 */
export const AUDIT_PERIODS = ['30', '365', 'all'] as const;
export type AuditPeriod = (typeof AUDIT_PERIODS)[number];

/** 05 §1 목록 규칙 — limit 기본 50 · 최대 200 */
export const AUDIT_LIST_LIMIT_DEFAULT = 50;
export const AUDIT_LIST_LIMIT_MAX = 200;
/** 검색어 길이 상한(앞뒤 공백을 뺀 뒤 글자 수) */
export const AUDIT_Q_MAX = 100;
/** 커서 문자열 길이 상한 — 정상 커서는 100자 안쪽 */
const CURSOR_MAX = 200;
/** 기간 위 경계의 허용 오차 — DB 시각(기본값 now())과 API 서버 시각이 조금 달라도 방금 쓴 기록이 빠지지 않게 */
export const AUDIT_CLOCK_SKEW_MS = 5 * 60_000;

/** 키셋 커서 위치 — at은 DB 시각 그대로(마이크로초까지, UTC), id는 순번(문자열) */
export interface AuditCursor {
  at: string;
  id: string;
}

export interface AuditListQuery {
  period: AuditPeriod;
  kind: AuditListKind | null;
  /** 검색 단어(정규화 · 소문자) — 비면 검색 없음 */
  words: string[];
  cursor: AuditCursor | null;
  limit: number;
}

/** 질의 값이 틀렸다 — 400 VALIDATION_MALFORMED + 칸 이름 */
const malformed = (field: string) => {
  const e = apiError('VALIDATION_MALFORMED');
  return new AppError(HttpStatus.BAD_REQUEST, e.code, e.message, field);
};

/** 질의 문자열 하나 — 같은 이름을 여러 번 보내면(배열) 틀린 값 */
function one(raw: Record<string, unknown>, k: string): string | undefined {
  const v = raw[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw malformed(k);
  return v;
}

/** 목업 listMatch의 normQ와 같은 정규화 — NFC · 전각 ASCII → 반각 · 전각 공백 → 공백 · 소문자 · 앞뒤 공백 제거 */
export const normSearch = (s: string) =>
  s.normalize('NFC').replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ').toLowerCase().trim();

/** 검색 단어 — 공백으로 나눈다(목업 listMatch: 단어는 모두 맞아야 하고, 한 단어는 한 칸 안에서 맞아야 한다) */
export const searchWords = (q: string) => normSearch(q).split(/\s+/).filter(Boolean);

/** LIKE 특수 문자(\ % _)를 글자 그대로 — 질의는 ESCAPE '\'로 */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

const CURSOR_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const CURSOR_ID = /^[1-9]\d{0,17}$/;

export const encodeAuditCursor = (c: AuditCursor) => Buffer.from(JSON.stringify({ at: c.at, id: c.id })).toString('base64url');

/** 커서 읽기 — 모양이 하나라도 다르면 null(위조 · 깨진 값). 다시 만든 글자가 같아야 한다 */
export function decodeAuditCursor(s: string): AuditCursor | null {
  if (!s || s.length > CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  let v: unknown;
  try {
    v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const { at, id, ...rest } = v as Record<string, unknown>;
  if (Object.keys(rest).length || typeof at !== 'string' || typeof id !== 'string') return null;
  if (!CURSOR_AT.test(at) || !CURSOR_ID.test(id)) return null;
  // 없는 날(2월 30일 등) — 밀리초까지 다시 만든 시각이 같아야 한다
  const ms = new Date(`${at.slice(0, 23)}Z`);
  if (Number.isNaN(ms.getTime()) || ms.toISOString().slice(0, 23) !== at.slice(0, 23)) return null;
  const c = { at, id };
  return encodeAuditCursor(c) === s ? c : null;
}

/** 질의(문자열 값) → 목록 조건. 틀린 값은 400 VALIDATION_MALFORMED(field = 질의 이름) */
export function parseAuditListQuery(raw: Record<string, unknown>): AuditListQuery {
  const period = one(raw, 'period') ?? '30';
  if (!(AUDIT_PERIODS as readonly string[]).includes(period)) throw malformed('period');

  const k = one(raw, 'kind') ?? '';
  if (k !== '' && !(AUDIT_LIST_KINDS as readonly string[]).includes(k)) throw malformed('kind');

  const q = one(raw, 'q') ?? '';
  if (normSearch(q).length > AUDIT_Q_MAX) throw malformed('q');

  const cs = one(raw, 'cursor') ?? '';
  const cursor = cs === '' ? null : decodeAuditCursor(cs);
  if (cs !== '' && !cursor) throw malformed('cursor');

  const ls = one(raw, 'limit');
  let limit = AUDIT_LIST_LIMIT_DEFAULT;
  if (ls !== undefined) {
    if (!/^[1-9]\d{0,2}$/.test(ls) || Number(ls) > AUDIT_LIST_LIMIT_MAX) throw malformed('limit');
    limit = Number(ls);
  }
  return { period: period as AuditPeriod, kind: k === '' ? null : (k as AuditListKind), words: searchWords(q), cursor, limit };
}

/** 기간 → 시각 범위 [from, to) — 서버 시각 기준. 전체 기간은 아래 경계 없음 */
export function periodRange(period: AuditPeriod, now: Date): { from: Date | null; to: Date } {
  const to = new Date(now.getTime() + AUDIT_CLOCK_SKEW_MS);
  if (period === 'all') return { from: null, to };
  return { from: new Date(now.getTime() - Number(period) * 86_400_000), to };
}
