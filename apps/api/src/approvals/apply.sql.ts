import { eq, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { encryptKindOf, isPrivacyKind, type DictCodeValueIn, type DictItemOp, type DictKind } from '@neodb/domain';
import { chosungOf, codeValuesFrom, DICT_AFTER_FIELDS, dictAfterFieldOk, dictAfterProblems, reserveNorm, SEARCH_SPACE_CLASS, securityAfter } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { KIND_TABLE } from '../dict/dict.sql.js';
import { dupKey, factKey, finalNameAbbr, type ApplyFacts, type CurrentRow, type ItemFinal, type RecheckItem } from './apply-recheck.js';
import { APPLY_LOCK_CLASS, lockBuckets } from './lock-buckets.js';

/**
 * 사전 반영 SQL · 값(T-P2-203) — 반영 포트(apply.service)가 같은 트랜잭션 핸들로 부른다.
 * 순수 부분(pickAfter · addValues · changeSet · snap · orgId)은 단위 시험, DB 부분(loadFacts · allocOrgIds · appliedHistory)은 통합 시험이 본다.
 *
 * 기관 항목 id: 공통 시드(W-C0001 · D-C001 · T-C00001 · C-S001)와 같은 모양에 출처 글자 O — W-O0001 · D-O001 · T-O00001 · E-O00001(엔터티 용어) · C-O001.
 *   종류별 권고 잠금(pg_advisory_xact_lock) 뒤 최댓값 + 1 — 동시에 두 문서가 반영해도 번호가 겹치지 않는다(잠금은 종류 순서로만 잡아 교착이 없다).
 * 검색 색인 칸: chosung은 @neodb/rules chosungOf(101 시드 · 102와 같은 규칙), search_extra는 DB 생성 열이라 쓰지 않는다.
 */

export const ORG_ID: Record<DictKind, { prefix: string; width: number }> = {
  word: { prefix: 'W-O', width: 4 },
  domain: { prefix: 'D-O', width: 3 },
  term: { prefix: 'T-O', width: 5 },
  'entity-term': { prefix: 'E-O', width: 5 },
  code: { prefix: 'C-O', width: 3 },
};
export const orgId = (kind: DictKind, n: number): string => `${ORG_ID[kind].prefix}${String(n).padStart(ORG_ID[kind].width, '0')}`;

/** 종류 → 표 이름(dict.sql KIND_TABLE과 같은 표) */
export const KIND_TABLE_NAME = Object.fromEntries(Object.entries(KIND_TABLE).map(([k, v]) => [k, v.table])) as Record<DictKind, string>;
export const DICT_TABLES = { word: schema.words, domain: schema.domains, term: schema.terms, 'entity-term': schema.entityTerms, code: schema.codes } as const;

export const nextOrgIdSql = (kind: DictKind) => ({ table: KIND_TABLE_NAME[kind], pattern: `^${ORG_ID[kind].prefix}[0-9]+$`, prefixLen: ORG_ID[kind].prefix.length });

/** outbox 업무 키 — 문서 하나에 한 번(202의 appr:<문서>:<rev>:notify와 겹치지 않는다) */
/** doc_items.after에만 두는 서버 칸(신청 시점 경고 — BH-dictionary-197). 응답 after · 변경 이력 after에는 싣지 않고, 반영이 after를 다시 써도 남긴다(T-P2-G6F16) */
export const AFTER_WARN_KEY = 'warnAtSubmit';
/** 엑셀 일괄 문서의 신청 시점 행 숫자(TP3103-07 — 결재 batch.sub 중 항목으로 셀 수 없는 칸). 문서 첫 항목 after에만, 신청 때 한 번 쓴다. 서버 칸 — 입력 · 응답에서 뺀다 */
export const AFTER_BATCH_SUB_KEY = 'batchSub';
/** 서버 칸(신청 때 굳힌 기록) — 반영이 after를 바꿀 때도 남긴다 */
export const AFTER_SERVER_KEYS: readonly string[] = [AFTER_WARN_KEY, AFTER_BATCH_SUB_KEY];
export const applyBizKey = (docId: string): string => `dict.applied:${docId}`;

/* ---------- 신청 값 → 사전 칸 ---------- */

/**
 * 신청 값 키(사전 상세 응답과 같은 camelCase) → 칸 형식 = @neodb/rules DICT_AFTER_FIELDS · dictAfterFieldOk(T-P3-007 — 신청 입력 검사와 같은 표 · 같은 판정).
 * 정수 칸은 PostgreSQL integer 상한까지(F-402), 적용 범위(scope · targetSystem)는 다섯 종류 모두(0022), 도메인 그룹 · 분류(groupId · classId — F-398).
 * dom · parts · values는 참조라 따로.
 */
const FIELDS = DICT_AFTER_FIELDS;
const okType = dictAfterFieldOk;
/** 참조 id 칸 — 빈 값은 참조 없음(null, FK) */
const REF_ID_FIELDS: ReadonlySet<string> = new Set(['groupId', 'classId']);

export interface PickedAfter { fields: Record<string, unknown>; values?: DictCodeValueIn[]; problems: string[] }

/** 신청 값에서 그 종류가 아는 칸만 고른다 — 형식이 틀린 칸은 problems(재검사가 막는다), 모르는 칸은 무시(신청 기록 after에는 남는다) */
export function pickAfter(kind: DictKind, after: Record<string, unknown> | null | undefined): PickedAfter {
  const out: PickedAfter = { fields: {}, problems: [] };
  if (!after) return out;
  for (const [k, t] of Object.entries(FIELDS[kind])) {
    if (!(k in after)) continue;
    const v = after[k];
    if (okType(t, v)) out.fields[k] = typeof v === 'string' ? (REF_ID_FIELDS.has(k) && !v.trim() ? null : v.trim()) : v;
    else out.problems.push(k);
  }
  if (kind === 'code' && 'values' in after) {
    const vs = codeValuesFrom(after.values);
    if (vs.ok) out.values = vs.values;
    else out.problems.push('values');
  }
  // 칸끼리 어긋남(T-P3-804 — 구분과 personal)
  for (const p of dictAfterProblems(kind, after)) if (!out.problems.includes(p.field)) out.problems.push(p.field);
  return out;
}

/**
 * 도메인 보안 값 맞추기(T-P3-804 · D-111) — 개인정보 구분(privacyKind)이 있으면 옛 칸(personal · encryptMethod)을 rules securityAfter로 함께 만든다.
 * 신청(approvals-input)과 반영(plainFields)이 같은 함수를 쓴다. 암호화 여부가 없으면(구분만 바꿈) 암호화 칸은 건드리지 않고, 적힌 암호화 방법은 지킨다.
 * 방법을 적지 않은 암호화: 신규는 기본 방법(양방향), 변경은 방법 칸을 빼서 지금 값을 그대로 둔다(단방향(SHA-256) 등을 덮어쓰지 않는다).
 * 옛 칸만 보내는 옛 화면은 그대로 둔다 — DB 트리거(0032 domains_privacy_sync)가 구분을 맞춘다.
 */
export function normalizeSecurityAfter<T extends Record<string, unknown> | null | undefined>(kind: DictKind, after: T, op: DictItemOp = 'add'): T {
  if (kind !== 'domain' || !after || !isPrivacyKind(after.privacyKind)) return after;
  const basis = after.privacyBasis;
  const hasEnc = typeof after.encrypted === 'boolean';
  const method = typeof after.encryptMethod === 'string' && after.encryptMethod.trim() ? after.encryptMethod.trim() : null;
  const { encrypted, encryptMethod, ...made } = securityAfter(
    { kind: after.privacyKind, enc: encryptKindOf(after.encrypted === true, method) },
    basis === null || typeof basis === 'string' ? (after.privacyKind === 'none' ? null : basis) : undefined,
  );
  const out: Record<string, unknown> = { ...after, ...made, ...(hasEnc ? { encrypted, encryptMethod: encrypted ? (method ?? encryptMethod) : null } : {}) };
  if (op === 'change' && encrypted && !method) delete out.encryptMethod;
  return out as T;
}

export interface ApplyRefs { domainId: string | null; wordIds: string[] }

/** 최종 값으로 쓰는 칸(이름 · 약어 · scope · targetSystem · 참조)을 뺀 일반 칸 — 신청 값 형식 그대로(pickAfter) */
function plainFields(kind: DictKind, after: Record<string, unknown> | null | undefined, op: DictItemOp): Record<string, unknown> {
  const { scope: _scope, targetSystem: _sys, ...rest } = normalizeSecurityAfter(kind, pickAfter(kind, after).fields, op);
  return rest;
}

/**
 * add — 새 행 값(기관 출처 · 판 없음 · V1 · 사용 · 초성). 이름 · 약어 · 코드 scope · targetSystem은 최종 값(fin — computeFinals) 그대로(R2-01).
 * 참조(refs)는 apply.service가 fin.domainId · wordIds의 new:<항목 키>만 새 id로 바꾼 값.
 */
export function addValues(kind: DictKind, after: Record<string, unknown> | null, fin: ItemFinal, id: string, refs: ApplyRefs): Record<string, unknown> {
  const name = fin.nameAbbr?.name ?? '';
  const v: Record<string, unknown> = {
    id, src: 'org', editionVer: null, status: 'active', ver: 1, name, abbr: fin.nameAbbr?.abbr ?? '', chosung: chosungOf(name), ...plainFields(kind, after, 'add'),
  };
  // 적용 범위 — 다섯 종류 모두 최종 값(finalDictScope — 0022 · D-073)
  Object.assign(v, { scope: fin.scope ?? 'common', targetSystem: fin.targetSystem ?? null });
  if (kind === 'term' || kind === 'code') v.domainId = refs.domainId;
  if (kind === 'term' || kind === 'entity-term') v.wordIds = refs.wordIds;
  return v;
}

/**
 * change — 갱신 칸 목록은 신청 값에 있는 칸만(이름이 바뀌면 초성도 · 참조는 dom · parts가 있을 때만), 그 칸에 쓰는 값은 최종 값(fin — R2-01:
 * 이름만 바꾸면 약어 칸은 쓰지 않아 사전 원본 그대로). retire · delete — 사용 중지(삭제도 W1은 같은 처리, 영구 삭제는 P3)
 */
export function changeSet(kind: DictKind, after: Record<string, unknown> | null, fin: ItemFinal, refs: ApplyRefs, op: DictItemOp = 'change'): Record<string, unknown> {
  if (op === 'retire' || op === 'delete') return { status: 'retired' };
  const a = after ?? {};
  const set: Record<string, unknown> = {};
  const na = fin.nameAbbr;
  if (na && typeof a.name === 'string' && a.name.trim()) Object.assign(set, { name: na.name, chosung: chosungOf(na.name) });
  if (na && typeof a.abbr === 'string') set.abbr = na.abbr;
  Object.assign(set, plainFields(kind, a, op));
  // 적용 범위 — 다섯 종류 모두, 범위 · 대상 시스템 중 하나라도 신청에 있으면 둘 다 최종 값으로 쓴다(finalDictScope — *_scope_ck: 범위 = system ⇔ 대상 있음).
  // F-383 · F-952 — 범위만 common으로 바꾸고 대상을 생략하면 최종 대상 = 없음 → null도 함께 쓴다
  if ('scope' in a || 'targetSystem' in a) Object.assign(set, { scope: fin.scope, targetSystem: fin.targetSystem ?? null });
  if ((kind === 'term' || kind === 'code') && typeof a.dom === 'string' && a.dom.trim()) {
    set.domainId = refs.domainId;
    // 코드가 도메인을 고르면 자체 규격은 비운다(MD-30 · codes_own_ck — 신청 검사 finalItems와 같은 규칙)
    if (kind === 'code') Object.assign(set, { ownType: null, ownLength: null });
  } else if (kind === 'code' && 'dom' in a) set.domainId = null;
  if ((kind === 'term' || kind === 'entity-term') && Array.isArray(a.parts)) set.wordIds = refs.wordIds;
  return set;
}

const SNAP_DROP = new Set(['chosung', 'searchExtra', 'createdAt', 'search_extra', 'created_at']);
/** 반영 전후 값(doc_items before · after — 변경 내역 원천) — 검색용 칸 · 만든 때를 빼고 시각은 ISO 문자열 */
export function snap(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (SNAP_DROP.has(k)) continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}

/** before에 싣지 않는 신청 값 키 — 참조(구성 단어 · 코드값) · 서버 칸 · 머리 칸(name · abbr · ver · status는 따로 싣는다) */
const BEFORE_SKIP = new Set(['parts', 'values', ...AFTER_SERVER_KEYS, 'id', 'name', 'abbr', 'ver', 'status']);
/**
 * 수정 신청의 before — 신청 값(after)에 든 칸마다 지금 값(G6F37 PN-21: 결재 문서 상세 ‘이전 → 이후’).
 * row = 사전 표 한 행(to_jsonb — snake_case 칸), domName = 그 행 domain_id의 도메인 이름(after.dom의 지금 값). 표에 없는 칸은 싣지 않는다.
 * 종류별 허용 칸(pickAfter의 FIELDS)과 dom(도메인을 참조하는 표만)만 싣는다 — 내부 칸(domain_class_id · source 등)은 신청 키에 있어도 빼기(TPG6F37-02).
 * 사용 중지 · 삭제는 바뀌는 칸이 없어 머리 칸(editState가 따로 싣는 name · abbr · ver · status)만 남긴다.
 */
export function beforeFields(kind: DictKind, op: string, fields: readonly string[], row: Record<string, unknown>, domName: string | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (op === 'retire' || op === 'delete') return out;
  const allowed = FIELDS[kind];
  for (const f of fields) {
    if (BEFORE_SKIP.has(f)) continue;
    if (f === 'dom') {
      if (!Object.prototype.hasOwnProperty.call(row, 'domain_id')) continue;
      out.dom = domName ?? '';
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(allowed, f)) continue;
    const col = f.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    if (Object.prototype.hasOwnProperty.call(row, col)) out[f] = row[col];
  }
  return out;
}

/* ---------- DB 읽기 · 쓰기(같은 트랜잭션) ---------- */

const ident = (t: string) => sql.raw(`dict.${t}`);
/** 글자 목록에 드는가 — 배열 매개변수 하나로(TP3112-02: in 목록은 값마다 매개변수라 65,535개를 넘지 못한다) */
const inList = (x: SQLWrapper, list: readonly string[]): SQL => sql`${x} = any(${sql.param(list)}::text[])`;
type Rows<T> = { rows: T[] };
const rowsOf = async <T>(q: Promise<unknown>): Promise<T[]> => ((await q) as Rows<T>).rows;

/**
 * 잠금 순서 규칙(TP2203-03 — 반영 트랜잭션은 모두 이 순서로만 잠근다, 202의 문서 행 잠금 · 실행자 재검사 다음):
 *   ① 권고 잠금 — applyLockKeys(채번 종류 dict.org_id:* · 반영 뒤 최종 키 dict.final:*)를 모두(lockApply — 최종 키는 버킷 번호 순서로 한 번에, 그다음 채번 종류를 정렬 순서로)
 *   ② 사전 행 잠금 — 수정 대상(FOR UPDATE)과 새로 참조하는 단어 · 도메인(FOR KEY SHARE — 외래 키 검사가 잡을 잠금을 미리)을 한 목록으로 (종류 순위, id) 순서대로(loadFacts)
 *   ③ 쓰기 — 이미 잡은 잠금 안에서만(채번 allocOrgIds의 권고 잠금은 ①에서 잡은 것을 다시 잡을 뿐 — 기다리지 않는다)
 * 권고 잠금이 행 잠금보다 먼저라, 행 잠금을 쥔 채 권고 잠금을 기다리는 일이 없다(옛 순서: 행 FOR UPDATE → 채번 잠금 → 외래 키 잠금 = 교착).
 */
export async function lockApply(tx: DbTx, keys: readonly string[]): Promise<void> {
  // 최종 키는 항목 수만큼 있어 버킷으로 묶는다(F-1016 — 잠금 표 초과 방지). 채번 키는 종류 수(5) 이하라 그대로 — allocOrgIds가 같은 키를 다시 잡는다
  const isOrgId = (k: string) => k.startsWith('dict.org_id:');
  await lockBuckets(tx, APPLY_LOCK_CLASS, keys.filter((k) => !isOrgId(k)));
  for (const k of keys.filter(isOrgId).sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${k}))`);
}


/** 사전 행 잠금 — 잠금 순서 규칙 ②: lockPlan이 정한 (종류 순위, id) 순서 그대로(수정 대상 FOR UPDATE · 최종 참조 FOR KEY SHARE) */
export async function lockRows(tx: DbTx, rows: ReadonlyArray<{ kind: DictKind; id: string; update: boolean }>): Promise<void> {
  // F-1249: 같은 (종류, 잠금 방식)이 이어지는 구간마다 한 문장 — 주어진 순서(ordinality)로 정렬한 뒤 잠그므로(LockRows가 Sort 위) 행마다 잠그던 순서 그대로다.
  // 매개변수는 배열 하나라 구간 길이와 상관없이 한도(65,535) 안이다
  for (let i = 0; i < rows.length;) {
    const { kind, update } = rows[i]!;
    let j = i;
    while (j < rows.length && rows[j]!.kind === kind && rows[j]!.update === update) j++;
    const ids = rows.slice(i, j).map((r) => r.id);
    await tx.execute(sql`select 1 from ${ident(KIND_TABLE_NAME[kind])} t join unnest(${sql.param(ids)}::text[]) with ordinality as u(id, o) on t.id = u.id
      order by u.o ${sql.raw(update ? 'for update of t' : 'for key share of t')}`);
    i = j;
  }
}

/**
 * 재검사 사실(잠그지 않고 읽기만) — apply.service가 잠금 전에 한 번(잠금 목록 = 최종 값 계산용), 잠금 뒤에 한 번(판정 · 쓰기용) 부른다.
 * 참조 후보 규칙(최종 참조 ID): 같은 이름의 살아 있는 행 중 id가 가장 작은 것(words · domains 맵) — apply-recheck computeFinals가 이 맵만 쓴다.
 */
export async function loadFacts(tx: DbTx, items: readonly RecheckItem[]): Promise<{ facts: ApplyFacts; rows: Map<string, Record<string, unknown>> }> {
  const facts: ApplyFacts = { current: new Map(), liveDup: new Map(), words: new Map(), domains: new Map(), dependents: new Map() };
  const rows = new Map<string, Record<string, unknown>>();
  const kinds = Object.keys(KIND_TABLE_NAME) as DictKind[];
  for (const kind of kinds) {
    const ids = [...new Set(items.filter((x) => x.kind === kind && x.op !== 'add' && x.itemId).map((x) => x.itemId!))].sort();
    if (!ids.length) continue;
    const t = DICT_TABLES[kind];
    // 전체 행(drizzle 칸 이름 — 이미 잠근 행) — 반영 전 값(before)으로도 쓴다
    const got = await tx.select().from(t).where(inList(t.id, ids)).orderBy(t.id);
    for (const r of got as Array<Record<string, unknown>>) {
      const id = String(r.id);
      facts.current.set(factKey(kind, id), {
        id, kind, ver: Number(r.ver), status: r.status as CurrentRow['status'], name: String(r.name), abbr: String(r.abbr),
        // 적용 범위 원본 — 다섯 종류 모두(0022)
        scope: r.scope as 'common' | 'system', targetSystem: (r.targetSystem as string | null) ?? null,
      });
      rows.set(factKey(kind, id), r);
    }
  }
  // 이름 · 약어 겹침 후보 — 정규화 이름이 같은 살아 있는 행(약어 비교는 JS reserveNorm으로 다시)
  for (const kind of kinds) {
    const names = new Set<string>();
    for (const x of items) {
      if (x.kind !== kind) continue;
      // 최종 이름(R2-01 — computeFinals와 같은 finalNameAbbr · 같은 사전 원본 행)
      const fin = finalNameAbbr(x, x.itemId ? facts.current.get(factKey(kind, x.itemId)) : undefined);
      if (fin) names.add(reserveNorm(fin.name));
    }
    if (!names.size) continue;
    const got = await rowsOf<{ id: string; name: string; abbr: string }>(tx.execute(sql`select id, name, abbr from ${ident(KIND_TABLE_NAME[kind])}
      where status = 'active' and ${inList(sql`upper(regexp_replace(normalize(name, NFKC), ${SEARCH_SPACE_CLASS}, '', 'g'))`, [...names])} order by id`));
    for (const r of got) if (!facts.liveDup.has(dupKey(kind, r.name, r.abbr))) facts.liveDup.set(dupKey(kind, r.name, r.abbr), r.id);
  }
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.trim()) : []);
  const wordNames = [...new Set(items.flatMap((x) => (x.kind === 'term' || x.kind === 'entity-term' ? strs(x.after?.parts) : [])))];
  if (wordNames.length) {
    for (const r of await rowsOf<{ id: string; name: string }>(tx.execute(sql`select id, name from dict.words where status = 'active' and ${inList(sql`name`, wordNames)} order by id`))) {
      if (!facts.words.has(r.name)) facts.words.set(r.name, r.id);
    }
  }
  const domNames = [...new Set(items.flatMap((x) => (typeof x.after?.dom === 'string' && x.after.dom.trim() ? [x.after.dom.trim()] : [])))];
  if (domNames.length) {
    for (const r of await rowsOf<{ id: string; name: string }>(tx.execute(sql`select id, name from dict.domains where status = 'active' and ${inList(sql`name`, domNames)} order by id`))) {
      if (!facts.domains.has(r.name)) facts.domains.set(r.name, r.id);
    }
  }
  // MD-11 — 단어 · 도메인을 쓰는 살아 있는 항목(이름 순 5개 + 수). F-1249: 항목마다 한 문장 → 종류마다 한 문장(id 배열 + lateral, 항목별 결과는 그대로)
  for (const kind of ['word', 'domain'] as const) {
    const ids = [...new Set(items.filter((x) => x.kind === kind && x.op !== 'add' && x.itemId).map((x) => x.itemId!))];
    if (!ids.length) continue;
    const q: SQL = kind === 'word'
      ? sql`select name from dict.terms where status = 'active' and word_ids @> array[x.id]::text[]
          union all select name from dict.entity_terms where status = 'active' and word_ids @> array[x.id]::text[]`
      : sql`select name from dict.terms where status = 'active' and domain_id = x.id
          union all select name from dict.codes where status = 'active' and domain_id = x.id`;
    const got = await rowsOf<{ id: string; n: number; names: string[] | null }>(tx.execute(sql`select x.id, d.n, d.names from unnest(${sql.param(ids)}::text[]) as x(id)
      cross join lateral (select count(*)::int as n, (array_agg(name order by name))[1:5] as names from (${q}) q) d where d.n > 0`));
    for (const g of got) facts.dependents.set(factKey(kind, g.id), { n: g.n, names: g.names ?? [] });
  }
  return { facts, rows };
}

/** 코드값 전체(사용 중지 포함) — 이력 스냅샷(TP2203-05) */
export async function codeValueRows(tx: DbTx, codeId: string): Promise<Array<Record<string, unknown>>> {
  // 행 전체(칸 목록을 고정하지 않는다 — R1-05: 유효 시작 · 종료일 등 모든 칸). code_values에는 검색 전용 생성 열이 없다 — snap이 공통 규칙으로 걸러 낸다
  const got = (await tx.select().from(schema.codeValues).where(eq(schema.codeValues.codeId, codeId)).orderBy(schema.codeValues.sort, schema.codeValues.value)) as Array<Record<string, unknown>>;
  return got.map(snap);
}

/**
 * 새 기관 항목 id n개 — 종류별 권고 잠금(lockApply가 먼저 잡은 것 — 잠금 순서 규칙 ③) 뒤 최댓값 + 1부터.
 * 영구 삭제한 번호(dict.purge_log)까지 센다(T-P3-202b) — 지운 id는 DB가 다시 못 쓰게 막으므로(0029 dict_purged_id) 안 세면 가장 큰 번호를 지운 뒤의 신규 승인이 실패한다.
 */
export async function allocOrgIds(tx: DbTx, kind: DictKind, n: number): Promise<string[]> {
  if (n <= 0) return [];
  const { table, pattern, prefixLen } = nextOrgIdSql(kind);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`dict.org_id:${kind}`}))`);
  const [r] = await rowsOf<{ n: number }>(tx.execute(sql`select coalesce(max(substring(id from ${prefixLen + 1}::int)::int), 0)::int as n
    from (select id from ${ident(table)} union all select item_id from dict.purge_log where kind = ${kind}) x where id ~ ${pattern}`));
  const start = (r?.n ?? 0) + 1;
  return Array.from({ length: n }, (_, i) => orgId(kind, start + i));
}

/** 사전 상세 이력 한 줄(변경 내역 원천 — appr.doc_items status = applied · before · after · appr.documents.done_at) */
export interface DictHistoryEntry {
  docId: string;
  title: string;
  op: DictItemOp;
  ver: number | null;
  at: string;
  by: string | null;
  byName: string | null;
  /** 처리 사유 — 처리자(마지막 승인) 행의 사유, 없으면 null(목업 dictionary.html 377 · 사유: …, D-091 덧붙임 24) */
  why: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/**
 * 항목 하나의 반영 내역 — 최신 먼저 50건(limit null = 전부 — 버전 엑셀의 앞 버전 · 코드값 복원, TP3056-05).신규 항목은 항목 행에 item_id가 없어(doc_items_ref_ck) after.id로 찾는다.
 * 처리자 = 그 문서의 마지막 승인(반영을 일으킨 승인)을 한 사람. 끝난 변경만이라 열람 필터가 없다(결재 중 내용은 202 pending).
 */
export async function appliedHistory(db: Db | DbTx, kind: DictKind, id: string, limit: number | null = 50): Promise<DictHistoryEntry[]> {
  const got = await rowsOf<{ doc_id: string; title: string; op: DictItemOp; ver: number | null; at: Date | string; by: string | null; by_name: string | null; why: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null }>(db.execute(sql`
    select i.doc_id, d.title, i.op, coalesce(i.item_ver, (i.after->>'ver')::int) as ver, d.done_at as at, h.who as by, u.name as by_name, nullif(btrim(h.why), '') as why, i.before, i.after
    from appr.doc_items i
    join appr.documents d on d.id = i.doc_id
    left join lateral (select who, why from appr.doc_history x where x.doc_id = d.id and x.act = 'approve' order by x.id desc limit 1) h on true
    left join iam.users u on u.id = h.who
    where i.status = 'applied' and i.kind = ${kind} and coalesce(i.item_id, i.after->>'id') = ${id}
    order by d.done_at desc, i.doc_id desc ${limit === null ? sql`` : sql`limit ${limit}`}`));
  return got.map((r) => ({
    docId: r.doc_id, title: r.title, op: r.op, ver: r.ver === null ? null : Number(r.ver), at: r.at instanceof Date ? r.at.toISOString() : new Date(r.at).toISOString(),
    by: r.by, byName: r.by_name, why: r.why, before: r.before, after: r.after && AFTER_SERVER_KEYS.some((k) => k in r.after!) ? Object.fromEntries(Object.entries(r.after).filter(([k]) => !AFTER_SERVER_KEYS.includes(k))) : r.after,
  }));
}
