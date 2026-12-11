import { HttpStatus } from '@nestjs/common';
import { CODE_LIMITS, CODE_OWN_TYPES, PRIVACY_KINDS, isCodeOwnType, isPrivacyKind, type ErrorCode } from '@neodb/domain';
import { domainSpecOf, type CheckInput } from './dict-check.ctx.js';
import { PAGE_CAP_DETAIL } from './dict.query.js';
import { parseDictChangeQuery, type DictChangeQuery } from '@neodb/rules';
import { AppError } from '../common/errors.js';

/**
 * 미리 검사 요청 · 변경 내역 질의 해석(T-P2-202b) — 계약 조각 dict-changes.openapi.json DictCheckRequest · DictCheckItem · dictionaryListChanges 매개변수.
 * 문구는 조각 400 예시 형식(디자인 가이드 §11.2 — 무엇을 안 했나 · 왜 · 어떻게).
 */
const checkFail = (code: ErrorCode, field: string | undefined, reason: string, next: string) =>
  new AppError(HttpStatus.BAD_REQUEST, code, `검사하지 않았습니다. ${reason}. ${next}`, field);
const fmt = (field: string, reason: string) => checkFail('VALIDATION_FORMAT', field, reason, '값을 고쳐 다시 검사하세요');

const KINDS = ['word', 'domain', 'term', 'entity-term', 'code', 'class'] as const;
const OPS = ['add', 'change', 'retire', 'delete'] as const;
const STR_MAX: Record<string, number> = {
  key: 64, id: 64, name: 200, abbr: 200, eng: 200, desc: 4000, dom: 100, cls: 100, scope: 64, dg: 100, fw: 100, group: 64, sys: 64,
};
const LIST_MAX: Record<string, [number, number]> = { syn: [50, 100], forbid: [50, 100] };
const ITEM_KEYS = new Set([...Object.keys(STR_MAX), ...Object.keys(LIST_MAX), 'kind', 'op', 'isFormat', 'vals', 'codeScope', 'chg', 'privacyKind', 'encrypted', 'ownType', 'ownLength', 'dataType', 'length', 'allowed']);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export interface DictCheckInput { items: CheckInput[]; docId?: string }

function parseItem(v: unknown, i: number): CheckInput {
  const p = `items[${i}]`;
  if (!isObj(v)) throw fmt(p, '항목은 객체여야 합니다');
  for (const k of Object.keys(v)) if (!ITEM_KEYS.has(k)) throw fmt(`${p}.${k}`, `모르는 칸 ${k}입니다`);
  for (const [k, max] of Object.entries(STR_MAX)) {
    const x = v[k];
    if (x === undefined) continue;
    if (typeof x !== 'string' || x.length > max) throw fmt(`${p}.${k}`, `${k}는 ${max}자까지 글자입니다`);
  }
  if (typeof v.key !== 'string' || !v.key) throw fmt(`${p}.key`, '항목 키가 비어 있습니다');
  if (typeof v.name !== 'string') throw fmt(`${p}.name`, '이름은 글자여야 합니다');
  if (typeof v.kind !== 'string' || !(KINDS as readonly string[]).includes(v.kind))
    throw checkFail('VALIDATION_FORMAT', `${p}.kind`, '항목 종류 값이 올바르지 않습니다', `${KINDS.join(' · ')} 중에서 고르세요`);
  if (v.op !== undefined && (typeof v.op !== 'string' || !(OPS as readonly string[]).includes(v.op))) throw fmt(`${p}.op`, `신청 동작은 ${OPS.join(' · ')} 중 하나입니다`);
  for (const [k, [n, max]] of Object.entries(LIST_MAX)) {
    const x = v[k];
    if (x === undefined) continue;
    if (!Array.isArray(x) || x.length > n || x.some((e) => typeof e !== 'string' || e.length > max)) throw fmt(`${p}.${k}`, `${k}는 ${max}자까지 글자 ${n}개까지입니다`);
  }
  if (v.isFormat !== undefined && typeof v.isFormat !== 'boolean') throw fmt(`${p}.isFormat`, 'isFormat은 참 · 거짓입니다');
  if (v.codeScope !== undefined && v.codeScope !== 'common' && v.codeScope !== 'system') throw fmt(`${p}.codeScope`, 'codeScope는 common · system 중 하나입니다');
  // 도메인 보안 값(T-P3-804 — 변경은 바뀐 뒤 값)
  if (v.privacyKind !== undefined && !isPrivacyKind(v.privacyKind)) throw fmt(`${p}.privacyKind`, `개인정보 구분은 ${PRIVACY_KINDS.join(' · ')} 중 하나입니다`);
  if (v.encrypted !== undefined && typeof v.encrypted !== 'boolean') throw fmt(`${p}.encrypted`, 'encrypted는 참 · 거짓입니다');
  // 바뀐 칸(F-409 — 계약 DictCheckItem.chg: 64자까지 글자 50개까지). 주면 원본 대비 새 위반만(신청 검사와 같은 기준)
  if (v.chg !== undefined && (!Array.isArray(v.chg) || v.chg.length > 50 || v.chg.some((e) => typeof e !== 'string' || e.length > 64))) throw fmt(`${p}.chg`, 'chg는 64자까지 글자 50개까지입니다');
  if (v.vals !== undefined) {
    const ok = Array.isArray(v.vals) && v.vals.length <= 1000 && v.vals.every((e) => isObj(e) && Object.keys(e).every((k) => k === 'v' || k === 'nm' || k === 'parent')
      && typeof e.v === 'string' && e.v.length <= 100 && typeof e.nm === 'string' && e.nm.length <= 200
      && (e.parent === undefined || e.parent === null || (typeof e.parent === 'string' && e.parent.length <= 100)));
    if (!ok) throw fmt(`${p}.vals`, '코드값은 { v(100자) · nm(200자) · parent(100자) } 1,000개까지입니다');
  }
  // 코드 자체 규격(T-P3-902 — 변경은 바뀐 뒤 값)
  if (v.ownType !== undefined && v.ownType !== null && !isCodeOwnType(v.ownType)) throw fmt(`${p}.ownType`, `자체 규격 타입은 ${CODE_OWN_TYPES.join(' · ')} 중 하나입니다`);
  if (v.ownLength !== undefined && v.ownLength !== null && !(Number.isInteger(v.ownLength) && Number(v.ownLength) >= 1 && Number(v.ownLength) <= CODE_LIMITS.ownLength))
    throw fmt(`${p}.ownLength`, `자체 규격 길이는 1 ~ ${CODE_LIMITS.ownLength} 정수입니다`);
  // 도메인 규격(T-P3-902 수정 1 — 변경은 바뀐 뒤 값). 같이 낸 코드의 코드값 검사가 본다
  for (const [k, max] of [['dataType', 30], ['allowed', 4000]] as const) if (v[k] !== undefined && (typeof v[k] !== 'string' || v[k].length > max)) throw fmt(`${p}.${k}`, `${k}는 ${max}자까지 글자입니다`);
  if (v.length !== undefined && v.length !== null && !(Number.isInteger(v.length) && Number(v.length) >= 0 && Number(v.length) <= 2_147_483_647)) throw fmt(`${p}.length`, 'length는 0 이상 정수입니다');
  const { dataType: _t, length: _l, allowed: _a, ...item } = v;
  const spec = v.kind === 'domain' ? domainSpecOf(v) : undefined;
  return { ...item, ...(spec ? { spec } : {}) } as unknown as CheckInput;
}

export function parseCheckRequest(body: unknown): DictCheckInput {
  if (!isObj(body)) throw checkFail('VALIDATION_MALFORMED', undefined, '요청 본문을 읽지 못했습니다', 'JSON 형식을 확인하세요');
  for (const k of Object.keys(body)) if (k !== 'items' && k !== 'docId') throw fmt(k, `모르는 칸 ${k}입니다`);
  const { items, docId } = body;
  if (!Array.isArray(items) || items.length < 1 || items.length > 500) throw checkFail('VALIDATION_FORMAT', 'items', '항목은 한 번에 1 ~ 500건입니다', '나눠서 검사하세요');
  if (docId !== undefined && (typeof docId !== 'string' || docId.length > 64)) throw fmt('docId', 'docId는 64자까지 글자입니다');
  const parsed = items.map(parseItem);
  if (new Set(parsed.map((it) => it.key)).size !== parsed.length) throw checkFail('VALIDATION_FORMAT', 'items', '항목 키가 겹칩니다', '행마다 다른 키를 주세요');
  return docId ? { items: parsed, docId } : { items: parsed };
}

/* ---------- 변경 내역 질의 ---------- */

const listFail = (field: string, reason: string, next: string, detail?: unknown) =>
  new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FORMAT', `목록을 불러오지 않았습니다. ${reason}. ${next}`, field, detail);
const LIST_NEXT: Record<string, [string, string]> = {
  act: ['변경 종류 값이 올바르지 않습니다', 'all · add · change · retire · publish 중에서 고르세요'],
  per: ['기간 값이 올바르지 않습니다', '7 · 30 · pub · all 중에서 고르세요'],
};

/** 질의 → 규칙(parseDictChangeQuery) 판정. 같은 칸을 여러 번 주면(배열) 400 */
export function parseChangesQuery(raw: Record<string, unknown>): DictChangeQuery {
  const one = (k: string): string | undefined => {
    const v = raw[k];
    if (v === undefined) return undefined;
    if (typeof v !== 'string') throw listFail(k, `${k} 값은 하나만 줄 수 있습니다`, '조건을 고쳐 다시 불러오세요');
    return v;
  };
  const r = parseDictChangeQuery({ q: one('q'), act: one('act'), per: one('per'), page: one('page'), limit: one('limit') });
  if (r.ok) return r;
  // 쪽 상한만 detail로 가른다(F-406 — 화면은 상한 응답에만 ‘10,000건까지’ 안내, 일반 쪽 형식 오류는 그 안내 없이)
  if (r.field === 'page' && /건 뒤/u.test(r.reason)) throw listFail('page', '10,000건 뒤 쪽은 볼 수 없습니다', '기간이나 검색어로 좁혀 보세요', PAGE_CAP_DETAIL);
  const [reason, next] = LIST_NEXT[r.field] ?? [r.reason, '조건을 고쳐 다시 불러오세요'];
  throw listFail(r.field, reason, next);
}
