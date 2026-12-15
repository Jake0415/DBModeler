import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { apiError } from '@neodb/domain';
import { AppError } from '../common/errors.js';
import { AUDIT_LIST_KINDS, type AuditListKind } from './kinds.js';
import { searchNorm } from './search-norm.js';

/** 기간 — 목업 기간 선택(최근 30일 · 최근 1년 · 전체 기간), 기본 30일 */
export const AUDIT_PERIODS = ['30', '365', 'all'] as const;
export type AuditPeriod = (typeof AUDIT_PERIODS)[number];

/** 05 §1 목록 규칙 — limit 기본 50 · 최대 200 */
export const AUDIT_LIST_LIMIT_DEFAULT = 50;
export const AUDIT_LIST_LIMIT_MAX = 200;
/** 검색어 길이 상한(앞뒤 공백을 뺀 뒤 글자 수) */
export const AUDIT_Q_MAX = 100;
/** 커서 문자열 길이 상한 — 정상 커서는 120자 안쪽 */
const CURSOR_MAX = 200;

/**
 * 기간 하한의 날짜 기준 — 한국 시간(Asia/Seoul, UTC+9 · 1988년 뒤 일광 절약 없음 → 고정 오프셋).
 * 목업 audit.html since()는 ‘오늘에서 N일 전 날짜’의 0시부터(날짜 단위)를 기간에 넣는다. 목업이 그 날짜를
 * toISOString()(UTC)으로 자르는 것은 목업 장치로 보고, 업무 날짜는 한국 시간으로 정한다
 * (조정자 판단 2026-12-03 · T-P1-06 수정 1 TP106-02). 설정값으로 빼는 것은 후속.
 */
export const AUDIT_DAY_TZ = { name: 'Asia/Seoul', offsetMs: 9 * 3_600_000 } as const;
const DAY_MS = 86_400_000;

/** PostgreSQL bigint 최댓값 — 커서 id 범위 검사(문자열 · BigInt로, number로 바꾸지 않는다) */
const PG_BIGINT_MAX = BigInt('9223372036854775807');

/** 키셋 커서 — at은 DB 시각 그대로(마이크로초까지, UTC), id는 순번(문자열 bigint), f는 필터 지문 */
export interface AuditCursor {
  at: string;
  id: string;
  f: string;
}

export interface AuditListQuery {
  period: AuditPeriod;
  kind: AuditListKind | null;
  /** 검색 단어(정규화 · 소문자) — 비면 검색 없음 */
  words: string[];
  /** 감사 내용 · 대상 정확 일치(F-1529 · iam-users 조각 AuditAct · AuditTarget) — 없으면 null. 글자를 바꾸지 않고 그대로 비교 */
  act: string | null;
  target: string | null;
  cursor: AuditCursor | null;
  limit: number;
}
/** 정확 일치 칸 길이 상한(iam-users 조각 AuditAct · AuditTarget maxLength) */
export const AUDIT_ACT_MAX = 200;
export const AUDIT_TARGET_MAX = 500;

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

/** LIKE 특수 문자(\ % _)를 글자 그대로 — 질의는 ESCAPE '\'로 */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * 필터 지문 — 기간 · 종류 · 정규화한 검색 단어의 해시(앞 16자). 다른 필터에서 얻은 커서를 거른다.
 * 서명(HMAC)은 하지 않는다 — 위치(at · id)를 위조해도 보는 범위(감리 등)는 서버가 질의마다 걸어 범위 밖이 보이지 않는다.
 */
export const auditFilterFingerprint = (q: Pick<AuditListQuery, 'period' | 'kind' | 'words'> & Partial<Pick<AuditListQuery, 'act' | 'target'>>) =>
  // 정확 일치 칸(F-1529)은 있을 때만 더한다 — 없는 질의의 지문(이미 내준 커서)은 그대로
  createHash('sha256').update(JSON.stringify([q.period, q.kind ?? '', q.words, ...(q.act || q.target ? [q.act ?? '', q.target ?? ''] : [])])).digest('base64url').slice(0, 16);

/** at: 연 0001 ~ 9999(네 자리 — PostgreSQL timestamptz 범위 안, 연도 0 · 무한대 없음) · 마이크로초 · UTC */
const CURSOR_AT = /^(\d{4})-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
/** id: 1 이상, 19자리까지(범위는 BigInt로 다시) */
const CURSOR_ID = /^[1-9]\d{0,18}$/;
const CURSOR_F = /^[A-Za-z0-9_-]{16}$/;

export const encodeAuditCursor = (c: AuditCursor) => Buffer.from(JSON.stringify({ at: c.at, id: c.id, f: c.f })).toString('base64url');

/** 커서 at이 PostgreSQL이 받는 있는 시각인가 — 연도 0 · 없는 날 · 24시 · 60분 · 60초는 아니다(밀리초까지 다시 만든 시각이 같아야) */
function validCursorAt(at: string): boolean {
  const m = CURSOR_AT.exec(at);
  if (!m || m[1] === '0000') return false;
  const d = new Date(`${at.slice(0, 23)}Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 23) === at.slice(0, 23);
}

/**
 * 커서 읽기 — 모양이 하나라도 다르면 null(위조 · 깨진 값). 다시 만든 글자가 같아야 한다.
 * at에 서버 시각 상한은 두지 않는다 — 미래 시각 행(목록 맨 위)이 페이지 끝에 오면 그 위치가 커서가 된다(조정자 판단 2026-12-03).
 */
export function decodeAuditCursor(s: string): AuditCursor | null {
  if (!s || s.length > CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(s)) return null;
  let v: unknown;
  try {
    v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const { at, id, f, ...rest } = v as Record<string, unknown>;
  if (Object.keys(rest).length || typeof at !== 'string' || typeof id !== 'string' || typeof f !== 'string') return null;
  if (!validCursorAt(at) || !CURSOR_ID.test(id) || BigInt(id) > PG_BIGINT_MAX || !CURSOR_F.test(f)) return null;
  const c = { at, id, f };
  return encodeAuditCursor(c) === s ? c : null;
}

/**
 * 질의(문자열 값) → 목록 조건. 틀린 값은 400 VALIDATION_MALFORMED(field = 질의 이름).
 * 제어 문자: 검색어의 NUL(U+0000)만 400 — PostgreSQL text가 담지 못한다. 공백 제어 문자(탭 · 줄바꿈 등)는 단어 구분, 그 밖은 글자 그대로 찾는다.
 */
export function parseAuditListQuery(raw: Record<string, unknown>): AuditListQuery {
  const period = one(raw, 'period') ?? '30';
  if (!(AUDIT_PERIODS as readonly string[]).includes(period)) throw malformed('period');

  const k = one(raw, 'kind') ?? '';
  if (k !== '' && !(AUDIT_LIST_KINDS as readonly string[]).includes(k)) throw malformed('kind');

  const q = one(raw, 'q') ?? '';
  if (q.includes('\u0000') || searchNorm.text(q).length > AUDIT_Q_MAX) throw malformed('q');

  const ls = one(raw, 'limit');
  let limit = AUDIT_LIST_LIMIT_DEFAULT;
  if (ls !== undefined) {
    if (!/^[1-9]\d{0,2}$/.test(ls) || Number(ls) > AUDIT_LIST_LIMIT_MAX) throw malformed('limit');
    limit = Number(ls);
  }

  // 정확 일치(F-1529) — 1 ~ 상한 글자, NUL은 400(PostgreSQL text가 담지 못한다)
  const exact = (name: 'act' | 'target', max: number): string | null => {
    const v = one(raw, name);
    if (v === undefined) return null;
    if (!v.length || v.length > max || v.includes('\u0000')) throw malformed(name);
    return v;
  };
  const filter = { period: period as AuditPeriod, kind: k === '' ? null : (k as AuditListKind), words: searchNorm.words(q), act: exact('act', AUDIT_ACT_MAX), target: exact('target', AUDIT_TARGET_MAX) };
  const cs = one(raw, 'cursor') ?? '';
  const cursor = cs === '' ? null : decodeAuditCursor(cs);
  // 깨진 커서 · 다른 필터(기간 · 종류 · 검색어)에서 얻은 커서
  if (cs !== '' && (!cursor || cursor.f !== auditFilterFingerprint(filter))) throw malformed('cursor');
  return { ...filter, cursor, limit };
}

/**
 * 기간 하한 — 한국 날짜로 (오늘 − N일)의 0시(목업 since()와 같은 날짜 단위). 전체 기간은 null.
 * 상한은 없다 — 감사 기록은 시각이 이상해도(서버 시각보다 뒤) 숨기지 않고 최근 순 맨 위에 보인다(TP106-02).
 */
export function periodStart(period: AuditPeriod, now: Date): Date | null {
  if (period === 'all') return null;
  const today = Math.floor((now.getTime() + AUDIT_DAY_TZ.offsetMs) / DAY_MS);
  return new Date((today - Number(period)) * DAY_MS - AUDIT_DAY_TZ.offsetMs);
}
