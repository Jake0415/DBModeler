import { sql } from 'drizzle-orm';
import { inArray } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  APPR_REVIEW_STEPS, domainSecurityOf, isPrivacyKind, type Actor, type CheckClass, type CheckDictEntry, type CheckGroup, type CheckItem, type CheckKind, type CheckOpenItem, type CheckPolicy,
  type CheckProblem, type CheckType, type DictItemOp, type LineStep,
} from '@neodb/domain';
import { approversFor, canUserSeeDoc, checkCtxNarrower, checkItem, codeValuesFrom, commonLocked, decompSummary, openForKind, type CheckCtxInput, type DecompSummary, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { DOC_COLS, loadHist, toApprovalDoc, type DocRow } from '../approvals/approvals.sql.js';
import { classFwSql } from '../approvals/class-items.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { KIND_TABLE } from './dict.sql.js';
import { loadDomainSecurityOfSystem } from './domain-security.js';

/**
 * 사전 신청 검사 ctx 조립 · 판정(T-P2-202b, D-036) — 미리 검사(dictionaryCheckItems) · 신청 재검사(approvalsCreate) · 반영 직전 재검사(203)가 같이 쓴다.
 * 판정 규칙은 @neodb/rules checkItem 하나(여기서 규칙을 다시 만들지 않는다). 여기는 DB에서 ctx를 채우는 일과 ctx 조립 기준만:
 *   dict = 단어 전부 · 도메인 전부 · 검사할 이름과 같은 이름의 용어 · 엔터티 용어 · 코드(rules CheckCtxInput.dict 주석 — 이 범위만 읽어도 결과가 같다)
 *   open = 결재 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목 중 검사할 이름과 같은 것 — 검사하는 사람이 볼 수 있는 문서만 번호(doc), 못 보면 null(TP2201b-01).
 *          docId 문서는 뺀다 — 단 그 문서를 볼 수 있을 때만(볼 수 없는 문서면 무시 — 정보 노출 없음, 계약 DictCheckRequest.docId).
 *   F-362: 항목마다 open을 그 항목의 종류로 거른다 — 충돌 확인(rules: kind 같음)과 문서 선택(rules: 이름만)이 같은 항목을 보게.
 *   F-365: 변경 · 미사용 · 삭제 대상이 공통 표준(src common)이면 막음 — 목업 app.js 1318줄 문구 그대로.
 */
type Q = Db | DbTx;
const I = schema.docItems, D = schema.documents;
/** 글자 배열 매개변수 — drizzle은 JS 배열을 ($1, $2) 목록으로 펼치므로 array[...]::text[]로 만든다(approvals.sql textArr와 같음) */
/** 배열은 매개변수 하나로(TP3103-06 — 엑셀 일괄 10만 행 재판정에서도 매개변수 한도를 넘지 않는다) */
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

/** 목업 app.js 1318 · 1308줄 문구(F-365) */
export const COMMON_LOCKED_MSG = '공통 표준은 기관에서 바꿀 수 없음(공통표준 새 판은 공통표준 관리에서 신청)';
export const COMMON_CLASS_LOCKED_MSG = '공통 분류는 기관에서 바꿀 수 없음';
/** 공통표준 신청 문서(T-P3-602a) — 공통 항목의 변경 · 사용 중지만 */
export const COMMON_ONLY_MSG = '공통표준 신청에서는 공통 항목의 변경 · 사용 중지만 할 수 있음';


const opOf = (it: Pick<CheckItem, 'op' | 'id'>): DictItemOp => it.op ?? (it.id ? 'change' : 'add');
const strs = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
const s = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

/**
 * 결재 문서 항목 · 신청 입력 → 검사 항목(변환기). 입력 = approvalsCreate DictRequestItem 계약 — 항목 칸 name · abbr · dom(+ 저장된 after.dom) · itemId와
 * after(신청 값 — 사전 상세 응답과 같은 camelCase, 반영(apply.sql pickAfter FIELDS · apply-recheck 최종 값)이 쓰는 그 모양): name · abbr(바뀐 뒤 — 없으면 항목 칸) ·
 *   eng · description · synonyms · forbidden · isFormat,
 * 코드 scope('common' | 'system' — 공백 · 빈 값은 판정 없음) · targetSystem · values[{ value, meaning }].
 * 출력 = rules CheckItem 내부 모양(desc · syn · forbid · codeScope · sys · vals[{ v, nm }]). 계약에 없는 칸은 읽지 않는다.
 */
export function toCheckItem(r: { key: string; kind: CheckKind; op: DictItemOp; itemId?: string | null; name: string; abbr?: string; dom?: string; parts?: readonly string[]; after?: Record<string, unknown> | null }): CheckInput {
  const a = r.after ?? {};
  // 변경 항목은 바뀐 뒤 값으로 검사한다(CheckItem 계약) — 반영과 같이 after.name · after.abbr가 있으면 그것(앞뒤 공백은 다듬는다)
  const out: CheckInput = { key: r.key, kind: r.kind, op: r.op, name: s(a.name)?.trim() || r.name, abbr: s(a.abbr)?.trim() || (r.abbr ?? '') };
  if (r.itemId) out.id = r.itemId;
  const dom = r.dom ?? s(a.dom);
  if (dom) out.dom = dom;
  const eng = s(a.eng); if (eng !== undefined) out.eng = eng;
  const desc = s(a.description); if (desc !== undefined) out.desc = desc;
  const syn = strs(a.synonyms); if (syn) out.syn = syn;
  const forbid = strs(a.forbidden); if (forbid) out.forbid = forbid;
  if (typeof a.isFormat === 'boolean') out.isFormat = a.isFormat;
  // 고른 분해(T-P3-101 TP3101-02 · 103) — 결재 재검사 checkItem이 엑셀 판정과 같은 분해로 판정한다. 항목 칸 parts가 먼저, 없으면 신청 값 after.parts
  const parts = r.parts ?? strs(a.parts);
  if ((r.kind === 'term' || r.kind === 'entity-term') && parts?.length) out.parts = [...parts];
  // 적용 범위(다섯 종류 — T-P3-007 · D-073 · F-801): 신청에 실린 칸만 싣는다 — 판정은 rules finalDictScope(신청 칸, 원본)가 반영과 같이 한다.
  // scope = common · system만(빈 값 · 공백 · null = 기본값이라 싣지 않음 — 모르는 값은 형식 막음 afterBad), targetSystem = 칸이 있으면 다듬은 값 · 명시적 비움(null · 공백)은 ''(TP3007-01)
  const sc = s(a.scope)?.trim();
  if (sc === 'common' || sc === 'system') out.codeScope = sc;
  if ('targetSystem' in a) out.sys = s(a.targetSystem)?.trim() ?? '';
  if (r.kind === 'class') {
    const fw = s(a.fw)?.trim(), group = s(a.groupId)?.trim();
    Object.assign(out, { ...(fw ? { fw } : {}), ...(group ? { group } : {}) });
  }
  if (r.kind === 'domain') {
    const g = s(a.groupId)?.trim(), c = s(a.classId)?.trim();
    if (g || c) out.refIds = { ...(g ? { groupId: g } : {}), ...(c ? { classId: c } : {}) };
    const sec = Object.fromEntries(SEC_KEYS.filter((k) => k in a).map((k) => [k, a[k]]));
    if (Object.keys(sec).length) out.sec = sec;
    const spec = domainSpecOf(a);
    if (spec) out.spec = spec;
  }
  if (r.kind === 'code') {
    // 저장(apply.sql pickAfter)과 같은 읽기 · 같은 정규화 값(TP2203b-04 · T-P3-902). 모양이 틀린 목록은 형식 막음(신청 입력 · 반영 재검사)이 따로 잡는다
    const vs = codeValuesFrom(a.values);
    if (vs.ok) out.vals = vs.values.map((v) => ({ v: v.value, nm: v.meaning, ...(v.parentValue ? { parent: v.parentValue } : {}) }));
    // 자체 규격(MD-30) — 신청에 실린 칸만(형식은 dictAfterProblems가 본다)
    if ('ownType' in a) out.ownType = s(a.ownType) ?? null;
    if ('ownLength' in a) out.ownLength = typeof a.ownLength === 'number' ? a.ownLength : null;
  }
  // 변경이 바꾼 칸(TP2203b-02 — runChecks가 원본 대비 새 위반만 고른다). 칸 이름 = 신청 값 키(+ 항목 칸 dom · parts)
  if (r.op === 'change') {
    // 미리 검사 전용 칸(group · fw · dg · cls — 검사 항목 이름)은 신청 값 키가 아니라 읽지 않는다
    const chg = Object.keys(a).filter((k) => (k in CHG_PROP && !PREVIEW_ONLY_CHG.has(k)) || k === 'parts');
    if (r.dom && !chg.includes('dom')) chg.push('dom');
    if (r.parts && !chg.includes('parts')) chg.push('parts');
    out.chg = chg;
  }
  return out;
}

/**
 * 코드 변경 · 미사용 · 삭제 항목의 after에 values가 없으면(코드값을 바꾸지 않는 변경) 지금 사전의 사용 중 코드값을 검사 값으로 채운다 —
 * 신청 값은 바뀌는 칸만 싣는데(반영 changeSet) rules는 바뀐 뒤 전체 값을 보므로 ‘코드값이 없음’으로 잘못 막지 않게.
 */
export async function fillCodeValues(db: Q, items: CheckItem[]): Promise<void> {
  const need = items.filter((it) => it.kind === 'code' && opOf(it) !== 'add' && it.id && it.vals === undefined);
  if (!need.length) return;
  await fillStoredValues(db, need);
}

/** 사전에 저장된 사용 중 코드값 — 상위 값은 그것도 사용 중일 때만(사용 중지한 상위 값은 이번 신청 탓이 아니다) */
async function fillStoredValues(db: Q, codes: CheckItem[]): Promise<void> {
  if (!codes.length) return;
  const got = (await db.execute(sql`select v.code_id, v.value, v.meaning, p.value as parent from dict.code_values v
    left join dict.code_values p on p.code_id = v.code_id and p.value = v.parent_value and p.status = 'active'
    where v.status = 'active' and v.code_id = any(${tarr(codes.map((x) => x.id!))}) order by v.code_id, v.sort, v.value`)).rows as Array<{ code_id: string; value: string; meaning: string; parent: string | null }>;
  for (const c of codes) c.vals = got.filter((g) => g.code_id === c.id).map((g) => ({ v: g.value, nm: g.meaning, ...(g.parent ? { parent: g.parent } : {}) }));
}

export interface CheckEnv {
  /** 항목마다 걸러 쓸 공통 ctx(open은 전체 — runChecks가 종류로 거른다) */
  ctx: Omit<CheckCtxInput, 'batch' | 'self'>;
  /** 공통 표준 대상 — `${kind}:${id}` */
  common: Set<string>;
  /** 변경 대상의 지금 사전 값(원본 — `${kind}:${id}`, TP2203b-02). 반영 재검사에서는 잠근 행을 같은 트랜잭션에서 읽은 값 */
  orig?: Map<string, CheckItem>;
  /** 신청 값이 가리키는 도메인 그룹 · 분류 id 중 사전에 있는 것(F-398) — 없으면 그 검사를 하지 않는다 */
  refs?: { groupIds: ReadonlySet<string>; classIds: ReadonlySet<string> };
}

/** 검사 항목 + 신청이 바꾼 칸(after 키 · dom · parts — 변경만). 없으면 바뀐 칸 정보 없음(미리 검사 입력 — 전체 검사) */
export type CheckInput = CheckItem & {
  chg?: string[];
  /** 도메인 그룹 · 분류 id(F-398 — 반영 칸 groupId · classId). 사전에 없으면 막음 */
  refIds?: { groupId?: string; classId?: string };
  /** 도메인 보안 칸(T-P3-804 — 신청이 실은 값 그대로, 원본이면 지금 보호등급). 바뀐 뒤 값은 securityOf가 만든다 */
  sec?: SecIn;
  /** 도메인 규격(신청이 실은 칸만, 원본이면 지금 값) — 같은 묶음의 코드값 검사가 최종 규격을 본다(T-P3-902 수정 1) */
  spec?: DomainSpec;
};

type DomainSpec = Pick<CheckDictEntry, 'dataType' | 'length' | 'allowed'>;
/** 실린 규격 칸만 — 없으면 undefined. 형식이 틀린 칸은 형식 막음(dictAfterProblems)이 따로 잡는다 */
export function domainSpecOf(a: Readonly<Record<string, unknown>>): DomainSpec | undefined {
  const out: DomainSpec = {
    ...(typeof a.dataType === 'string' ? { dataType: a.dataType.trim() } : {}),
    ...(typeof a.length === 'number' || a.length === null ? { length: a.length } : {}),
    ...(typeof a.allowed === 'string' ? { allowed: a.allowed.trim() } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

const SEC_KEYS = ['personal', 'protectLevel', 'encrypted', 'privacyKind'] as const;
type SecIn = Partial<Record<(typeof SEC_KEYS)[number], unknown>>;

/**
 * 도메인 보안 값의 바뀐 뒤 값(T-P3-804) — DB 트리거(0032 domains_privacy_sync)와 같은 규칙: 새 칸(구분)을 바꿨으면 새 칸이, 옛 칸만 바꿨으면 옛 칸이 기준.
 * 옛 화면이 개인정보를 켠 채 다시 저장해도 고유식별 · 민감은 남고, 보호등급은 뜻하는 구분이 실제로 바뀔 때만 따라간다.
 */
function securityOf(sec: SecIn, orig: CheckInput | undefined): Pick<CheckItem, 'privacyKind' | 'encrypted'> {
  const levelKind = (v: unknown) => domainSecurityOf({ personal: true, protectLevel: typeof v === 'string' ? v : null, encrypted: false }).kind;
  const old = orig?.privacyKind ?? 'none';
  const oldLevel = levelKind(orig ? orig.sec?.protectLevel : sec.protectLevel);
  const level = 'protectLevel' in sec ? levelKind(sec.protectLevel) : oldLevel;
  const personal = typeof sec.personal === 'boolean' && !isPrivacyKind(sec.privacyKind) ? sec.personal : null;
  let kind: string = isPrivacyKind(sec.privacyKind) ? sec.privacyKind : old;
  if (kind === old) {
    if (personal !== null && personal !== (kind !== 'none')) kind = personal ? level : 'none';
    else if (kind !== 'none' && level !== oldLevel && (level !== 'general' || kind === oldLevel)) kind = level;
  }
  return { privacyKind: kind, encrypted: typeof sec.encrypted === 'boolean' ? sec.encrypted : (orig?.encrypted ?? false) };
}

const nz = (v: string | null | undefined): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** 변경 대상 원본(TP2203b-02) — 바꾸지 않은 칸의 최종값. 분류(class)는 원본 없이 전체 검사 */
export async function loadOriginals(db: Q, items: readonly CheckItem[]): Promise<Map<string, CheckItem>> {
  const out = new Map<string, CheckItem>();
  const ids = (k: CheckKind) => [...new Set(items.filter((it) => it.kind === k && opOf(it) === 'change' && it.id).map((it) => it.id!))];
  type Row = { id: string; name: string; abbr: string; eng: string; description: string; synonyms?: string[]; forbidden?: string[]; is_format?: boolean; cls?: string | null; dg?: string | null; dom?: string | null; scope?: string; target_system?: string | null; grp?: string | null; fw?: string | null; privacy_kind?: string; encrypted?: boolean; protect_level?: string | null; own_type?: string | null; own_length?: number | null; data_type?: string; length?: number | null; allowed?: string };
  const put = (kind: CheckKind, r: Row) => {
    const it: CheckInput = { kind, id: r.id, op: 'change', name: r.name, abbr: r.abbr, eng: r.eng, desc: r.description };
    if (kind === 'word') Object.assign(it, { syn: r.synonyms ?? [], forbid: r.forbidden ?? [], isFormat: !!r.is_format, ...(r.cls ? { cls: r.cls } : {}) });
    if (kind === 'domain') Object.assign(it, { privacyKind: r.privacy_kind, encrypted: r.encrypted, sec: { protectLevel: r.protect_level }, spec: { dataType: r.data_type, length: r.length, allowed: r.allowed } });
    if (kind === 'code') Object.assign(it, { ownType: r.own_type, ownLength: r.own_length });
    if (r.dg) it.dg = r.dg;
    if (r.dom) it.dom = r.dom;
    // 적용 범위 원본(다섯 종류 — 0022). 분류(class)는 범위가 없고 그룹 · 연결 형식단어를 싣는다(F-409)
    if (kind === 'class') Object.assign(it, { ...(r.grp ? { group: r.grp } : {}), ...(r.fw ? { fw: r.fw } : {}) });
    else {
      if (r.scope === 'common' || r.scope === 'system') it.codeScope = r.scope;
      const sys = nz(r.target_system);
      if (sys) it.sys = sys;
    }
    out.set(`${kind}:${r.id}`, it);
  };
  const q = async (kind: CheckKind, text: (arr: ReturnType<typeof tarr>) => ReturnType<typeof sql>) => {
    const xs = ids(kind);
    if (xs.length) for (const r of (await db.execute(text(tarr(xs)))).rows as Row[]) put(kind, r);
  };
  await q('word', (a) => sql`select w.id, w.name, w.abbr, w.eng, w.description, w.synonyms, w.forbidden, w.is_format, c.name as cls, w.scope, w.target_system from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id where w.id = any(${a})`);
  await q('domain', (a) => sql`select d.id, d.name, d.abbr, d.eng, d.description, g.name as dg, d.scope, d.target_system, d.privacy_kind, d.encrypted, d.protect_level, d.data_type, d.length, d.allowed from dict.domains d left join dict.domain_groups g on g.id = d.group_id where d.id = any(${a})`);
  await q('term', (a) => sql`select t.id, t.name, t.abbr, t.eng, t.description, m.name as dom, t.scope, t.target_system from dict.terms t left join dict.domains m on m.id = t.domain_id where t.id = any(${a})`);
  await q('entity-term', (a) => sql`select id, name, abbr, eng, description, scope, target_system from dict.entity_terms where id = any(${a})`);
  // 분류(F-409) — 그룹 id · 연결 형식단어(검사 문맥 classes와 같은 고르기)
  await q('class', (a) => sql`select c.id, c.name, '' as abbr, '' as eng, '' as description, c.group_id as grp,
    ${classFwSql} as fw from dict.domain_classes c where c.id = any(${a})`);
  await q('code', (a) => sql`select c.id, c.name, c.abbr, c.eng, c.description, c.scope, c.target_system, c.own_type, c.own_length, m.name as dom from dict.codes c left join dict.domains m on m.id = c.domain_id where c.id = any(${a})`);
  // 원본 코드의 활성 코드값(TP2203b-R1-02 — 없으면 ‘코드값이 없음’이 원본 막음으로 보여 빈 목록 변경을 놓친다)
  const codes = [...out.values()].filter((x) => x.kind === 'code');
  for (const c of codes) c.vals = [];
  await fillStoredValues(db, codes);
  return out;
}

/** 검사 ctx를 DB에서 채운다 — 읽기만. me = 열람 판정에 쓸 실행자(지금 DB 기준), rctx = 판정 입력(loadRulesCtx), policy = 판정할 검수 기준(없으면 지금 판) */
export async function loadCheckEnv(db: Q, me: Actor, rctx: RulesCtx, items: readonly CheckItem[], excludeDocId?: string, policy?: CheckPolicy): Promise<CheckEnv> {
  const names = [...new Set(items.map((it) => (it.name || '').trim()).filter(Boolean))];
  const base = await loadCheckBase(db);
  const same = names.length
    ? rowsOf<{ id: string; kind: 'term' | 'entity-term' | 'code'; name: string; abbr: string; ver: number; status: 'active' | 'retired' }>(
      await db.execute(sql`select id, 'term' as kind, name, abbr, ver, status from dict.terms where name = any(${tarr(names)})
        union all select id, 'entity-term', name, abbr, ver, status from dict.entity_terms where name = any(${tarr(names)})
        union all select id, 'code', name, abbr, ver, status from dict.codes where name = any(${tarr(names)})`))
    : [];
  const dict: CheckDictEntry[] = [...base.dict, ...same.map((x) => ({ id: x.id, kind: x.kind, name: x.name, abbr: x.abbr, ver: x.ver, status: x.status }))];
  const { classes, groups, types, sysName } = base;
  const rows = rowsOf;

  // 공통 표준 대상(F-365) — 변경 · 미사용 · 삭제 항목의 src
  const common = new Set<string>();
  const targets = items.filter((it) => opOf(it) !== 'add' && it.id);
  for (const k of [...new Set(targets.map((t) => t.kind))]) {
    const ids = targets.filter((t) => t.kind === k).map((t) => t.id!);
    const table = k === 'class' ? 'domain_classes' : KIND_TABLE[k].table;
    const hit = rows<{ id: string }>(await db.execute(sql`select id from ${sql.raw(`dict.${table}`)} where src = 'common' and id = any(${tarr(ids)})`));
    for (const h of hit) common.add(`${k}:${h.id}`);
  }

  // 결재 중 추가 항목 — 같은 이름(이름 충돌) + 신규 단어 전부(분해 — 승인 전 단어, TP2202b-01). 열람 판정
  const nameCond = names.length ? sql`(${I.name} = any(${tarr(names)}) or ${I.kind} = 'word')` : sql`${I.kind} = 'word'`;
  const open = (await loadOpenItems(db, me, rctx, nameCond))
    .filter((x) => !(excludeDocId && x.docId === excludeDocId && x.seen))
    .map((x): CheckOpenItem => ({ doc: x.seen ? x.docId : null, docId: x.docId, item: x.item }));

  // 신청 값이 가리키는 도메인 그룹 · 분류 id(F-398) — 있는 것만 모은다(없으면 serverProblems가 막는다)
  const want = (k: 'groupId' | 'classId') => [...new Set((items as readonly CheckInput[]).map((it) => it.refIds?.[k]).filter((x): x is string => !!x))];
  // 사용 중지한 그룹 · 분류는 새로 가리킬 수 없다 — 없는 것과 같다(T-P3-302)
  const have = async (table: string, ids: string[]) =>
    new Set(ids.length ? rows<{ id: string }>(await db.execute(sql`select id from ${sql.raw(`dict.${table}`)} where status = 'active' and id = any(${tarr(ids)})`)).map((x) => x.id) : []);
  const refs = { groupIds: await have('domain_groups', want('groupId')), classIds: await have('domain_classes', want('classId')) };

  return { ctx: { dict, open, policy: policy ?? await loadCheckPolicy(db), classes, groups, types, sysName }, common, orig: await loadOriginals(db, items), refs };
}

const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];

/** 이름과 상관없는 검사 입력 — 단어 · 도메인 전부(id 순 — 같은 사전이면 같은 순서, ETag) · 도메인분류 · 그룹 · 타입 · 시스템 이름. loadCheckEnv · loadCheckContext가 함께 쓴다 */
async function loadCheckBase(db: Q) {
  const rows = rowsOf;
  const words = rows<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; syn: string[]; forbid: string[]; is_format: boolean; cls: string | null }>(
    await db.execute(sql`select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format, c.name as cls
      from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id order by w.id`));
  const domains = rows<{ id: string; name: string; abbr: string; ver: number; status: 'active' | 'retired'; dataType: string; length: number | null; allowed: string }>(
    await db.execute(sql`select id, name, abbr, ver, status, data_type as "dataType", length, allowed from dict.domains order by id collate "C"`));
  const dict: CheckDictEntry[] = [
    ...words.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: w.ver, status: w.status, syn: w.syn, forbid: w.forbid, isFormat: w.is_format, ...(w.cls ? { cls: w.cls } : {}) })),
    // 타입 · 길이 · 허용값 — 코드값 검사(T-P3-902)
    ...domains.map((d) => ({ ...d, kind: 'domain' as const })),
  ];

  const classes = rows<{ id: string; name: string; fw: string; grp: string; active: boolean }>(
    await db.execute(sql`select c.id, c.name, ${classFwSql} as fw, c.group_id as grp, c.status = 'active' as active from dict.domain_classes c order by c.name, c.id`))
    .map((c): CheckClass & { id: string } => ({ id: c.id, name: c.name, fw: c.fw, group: c.grp, active: c.active }));
  const groups = rows<{ id: string; name: string; active: boolean }>(
    await db.execute(sql`select id, name, status = 'active' as active from dict.domain_groups order by id`)).map((g): CheckGroup => ({ id: g.id, name: g.name, active: g.active }));
  const types = rows<{ ab: string; n: string; arg: CheckType['arg']; active: boolean; scope: string }>(
    await db.execute(sql`select ab, name as n, arg, status = '사용' as active, scope from types.logical_types order by ab`));
  const sysRows = rows<{ code: string; name: string }>(await db.execute(sql`select code, name from catalog.systems where deleted_at is null`));
  const sysName: Record<string, string> = Object.fromEntries(sysRows.map((r) => [r.code, r.name]));
  return { dict, classes, groups, types, sysName };
}

/**
 * 결재 중(da · biz · final) 사전 문서의 반려되지 않은 추가 항목 + 열람 판정(canUserSeeDoc — 지금 DB의 실행자). cond = 항목 조건(없으면 모든 종류).
 * 순서 = 문서 신청 시각 · 번호 · 항목 순서(같은 문맥이면 같은 순서).
 */
async function loadOpenItems(db: Q, me: Actor, rctx: RulesCtx, cond?: ReturnType<typeof sql>): Promise<Array<{ docId: string; seen: boolean; item: CheckInput }>> {
  const its = await db.select({ docId: I.docId, key: I.key, kind: I.kind, op: I.op, itemId: I.itemId, name: I.name, abbr: I.abbr, after: I.after })
    .from(I).innerJoin(D, sql`${D.id} = ${I.docId}`)
    .where(sql`${D.type} = 'dict' and ${D.step} = any(${tarr(APPR_REVIEW_STEPS)}) and ${I.status} <> 'rejected' and ${I.op} = 'add' and ${cond ?? sql`true`}`)
    .orderBy(D.createdAt, D.id, I.seq);
  if (!its.length) return [];
  const ids = [...new Set(its.map((x) => x.docId))];
  const docs = (await db.select(DOC_COLS).from(D).where(inArray(D.id, ids))) as DocRow[];
  const hist = await loadHist(db, ids);
  const seen = new Map(docs.map((d) => [d.id, canUserSeeDoc(rctx, me, toApprovalDoc(d, hist.get(d.id) ?? []))]));
  return its.map((x) => ({ docId: x.docId, seen: !!seen.get(x.docId), item: toCheckItem({ ...x, kind: x.kind as CheckKind, op: x.op as DictItemOp }) }));
}

/* ---------- 검사 문맥(GET /dictionary/check-context — 계약 조각 dict-check-context.openapi.json, T-P2-G6F14 · G6F11) ---------- */

/** 볼 수 있는 문서 항목에 싣는 칸(조각 DictCheckCtxItem — additionalProperties false). 서버 내부 칸(scopeRaw · chg)은 없다 */
const CTX_ITEM_KEYS = ['key', 'kind', 'op', 'id', 'name', 'abbr', 'eng', 'desc', 'dom', 'isFormat', 'cls', 'syn', 'forbid', 'scope', 'dg', 'fw', 'group', 'vals', 'ownType', 'ownLength', 'codeScope', 'sys'] as const;
export type CheckContextOpen =
  | { doc: string; item: Record<string, unknown> }
  | { doc: null; item: { kind: CheckKind; name: string; abbr?: string } };
/** 결재선 미리보기(조각 DictLinePreview — 수 · 여부만) */
export interface LinePreview { da: number; final: boolean; finalN: number }
export interface CheckContext extends Omit<CheckCtxInput, 'batch' | 'self' | 'open' | 'sysName'> { open: CheckContextOpen[]; sysName: Record<string, string>; linePreview: LinePreview }

/**
 * 사전 신청 결재선 미리보기(T-P2-G6F16 — 목업 dictionary.html 481줄, BH-dictionary-191): DA 단계를 처리할 수 있는 사람 수 · 최종 승인 단계 사용 여부(기관 정책 finalDict) ·
 * 최종 승인을 처리할 수 있는 사람 수(final이 false면 0). 쓸 수 있는 계정만(@neodb/rules approversFor — 신청자를 정하지 않은 사전 문서로 센다). 이름 · 계정은 싣지 않는다.
 */
export function linePreviewOf(rctx: RulesCtx): LinePreview {
  const doc = { id: '_new', type: 'dict' as const, req: '', cc: [], line: ['da', 'final'] as LineStep[], hist: [] };
  const final = rctx.org.finalDict !== false;
  return { da: approversFor(rctx, { ...doc, step: 'da' }, 'da').length, final, finalN: final ? approversFor(rctx, { ...doc, step: 'final' }, 'final').length : 0 };
}

/** 볼 수 있는 문서의 항목 → 계약 칸만 */
export function visibleCtxItem(it: CheckInput): Record<string, unknown> {
  const src = it as unknown as Record<string, unknown>;
  return Object.fromEntries(CTX_ITEM_KEYS.filter((k) => src[k] !== undefined).map((k) => [k, src[k]]));
}
/** 볼 수 없는 문서의 항목 → 허용 목록(설계 §13.2): 신규 단어 = kind · name · abbr(분해 입력), 그 밖 = kind · name */
export function hiddenCtxItem(it: CheckInput): { kind: CheckKind; name: string; abbr?: string } {
  return it.kind === 'word' ? { kind: it.kind, name: it.name, abbr: it.abbr ?? '' } : { kind: it.kind, name: it.name };
}

/**
 * 검사 문맥 — 화면이 rules checkItem을 입력 중에 돌릴 입력(batch · self 제외). 읽기만.
 * dict = 단어 · 도메인 전부(용어 · 엔터티 용어 · 코드는 이름이 정해진 뒤 POST /dictionary/check가 판정) ·
 * open = 결재 중 추가 항목 **모든 종류**(이 GET은 이름을 받지 않으므로 kind = 'word' 제한을 쓰지 않는다) — 열람 판정을 거쳐 볼 수 없는 문서는 doc null + 허용 목록 ·
 * types = 공통 + system 전용 · sysName = system 하나(없으면 빈 객체).
 */
export async function loadCheckContext(db: Q, me: Actor, rctx: RulesCtx, system?: string): Promise<CheckContext> {
  const base = await loadCheckBase(db);
  const open = (await loadOpenItems(db, me, rctx)).map((x): CheckContextOpen => (x.seen ? { doc: x.docId, item: visibleCtxItem(x.item) } : { doc: null, item: hiddenCtxItem(x.item) }));
  // 화면 모델 검증 입력(T-P3-804) — 서버 검증과 같은 범위의 도메인 보안 값
  const look = await loadDomainSecurityOfSystem(db, system);
  const dict = base.dict.map((e) => {
    const d = e.kind === 'domain' ? look(e.id) : null;
    return d?.id === e.id ? { ...e, privacyKind: d.kind, enc: d.enc } : e;
  });
  return {
    dict, open, policy: await loadCheckPolicy(db), classes: base.classes, groups: base.groups,
    types: base.types.filter((t) => t.scope === '공통' || (!!system && t.scope === system)),
    sysName: system && base.sysName[system] !== undefined ? { [system]: base.sysName[system]! } : {},
    linePreview: linePreviewOf(rctx),
  };
}

/**
 * 항목마다 판정 — rules checkItem(나머지 항목 = batch, 변경 · 미사용 · 삭제는 자기 자신 제외 = self — rules checkItems와 같은 조립) +
 * F-362(이름 충돌은 그 항목 종류의 결재 중 항목으로) + TP2202b-01(용어 · 엔터티 용어 분해에는 결재 중 신규 단어도) + F-365(공통 표준 대상 막음, 맨 앞).
 */
/**
 * 항목 하나에 넘길 결재 중 항목 — 같은 종류(이름 충돌 · 문서 번호 선택, F-362)를 앞에, 용어 · 엔터티 용어면 그 뒤에 다른 종류의 신규 단어(분해 입력, TP2202b-01).
 * rules checkItem은 충돌을 '같은 이름 · 같은 종류'로 보고 문서 번호는 같은 이름의 첫 항목에서 고르므로, 같은 종류를 앞에 두면 단어가 섞여도 번호를 다른 종류 문서에서 고르지 않는다.
 * 단어가 아닌 다른 종류(도메인 · 코드 · 분류)는 분해를 하지 않으니 같은 종류만.
 */
export function openFor(open: readonly CheckOpenItem[], it: CheckItem): CheckOpenItem[] {
  // 화면(GET /dictionary/check-context의 open)과 같은 함수 하나로 고른다(@neodb/rules openForKind — G6F14 재리뷰 R1-02)
  return openForKind(open, it.kind);
}

/** 신청 값 칸(after 키) → 검사 항목 속성 — 변경의 최종값 = 원본 + 이 칸들만 신청 값 */
const CHG_PROP: Record<string, ReadonlyArray<keyof CheckItem>> = {
  name: ['name'], abbr: ['abbr'], eng: ['eng'], description: ['desc'], synonyms: ['syn'], forbidden: ['forbid'], isFormat: ['isFormat'],
  dom: ['dom'], values: ['vals'], ownType: ['ownType'], ownLength: ['ownLength'], scope: ['codeScope'], targetSystem: ['sys'],
  // 미리 검사 바뀐 칸(F-409 — 계약 DictCheckItem.chg): 분류 그룹 · 연결 형식단어 · 도메인 그룹 · 분류
  group: ['group'], fw: ['fw'], dg: ['dg'], cls: ['cls'],
  // 도메인 보안 값(T-P3-804) — 신청 검사는 securityOf가 최종값으로 덮는다, personal · protectLevel은 볼 칸(CHG_FIELDS)만 정한다
  privacyKind: ['privacyKind'], encrypted: ['encrypted'], personal: [], protectLevel: [],
};
const PREVIEW_ONLY_CHG: ReadonlySet<string> = new Set(['group', 'fw', 'dg', 'cls']);
/** 신청 값 칸 → 그 칸이 바뀌면 볼 문제 칸(rules CheckProblem.f) — 연동 칸 포함(도메인 → 코드값 길이, 동의어 · 금칙어 → 이름 겹침, 단어 구성 → 이름 · 약어) */
const CHG_FIELDS: Record<string, readonly string[]> = {
  name: ['name'], abbr: ['abbr'], eng: ['eng'], description: ['desc'], synonyms: ['syn'], forbidden: ['syn', 'name'], isFormat: ['fmt', 'name'],
  dom: ['dom', 'vals'], values: ['vals'], ownType: ['dom', 'vals'], ownLength: ['dom', 'vals'], scope: ['scope'], targetSystem: ['scope'], parts: ['name', 'abbr'],
  group: ['group', 'dg'], fw: ['fw'], dg: ['dg', 'name'], cls: ['name', 'cls'],
  privacyKind: ['security'], encrypted: ['security'], personal: ['security'], protectLevel: ['security'],
};
/** 목업 app.js 1336줄 sig — 같은 규칙 위반이면 약어 · 숫자가 달라도 같은 문제로 본다 */
const sigOf = (p: CheckProblem) => `${p.f}|${p.msg.replace(/[A-Z0-9_]+/g, '#')}`;

/** 변경 최종값(TP2203b-02) — 잠근 원본(바꾸지 않은 칸 · 용어 · 코드의 도메인) 위에 신청이 바꾼 칸만. 코드값은 신청 값 또는 지금 사전 값(fillCodeValues) */
function mergeChange(orig: CheckItem, it: CheckInput, chg: readonly string[]): CheckItem {
  const m: CheckItem = { ...orig, kind: it.kind, ...(it.key !== undefined ? { key: it.key } : {}), ...(it.op ? { op: it.op } : {}), ...(it.id ? { id: it.id } : {}) };
  const rec = m as unknown as Record<string, unknown>;
  for (const c of chg) for (const p of CHG_PROP[c] ?? []) {
    if (it[p] === undefined) delete rec[p];
    else rec[p] = it[p];
  }
  if (it.kind === 'code' && it.vals !== undefined) m.vals = it.vals;
  // 도메인을 고르면 원본의 자체 규격은 비워진다(반영 changeSet과 같은 규칙 — T-P3-902). 신청이 자체 규격도 함께 적었으면 rules가 막는다
  if (it.kind === 'code' && chg.includes('dom') && it.dom?.trim()) for (const k of ['ownType', 'ownLength'] as const) if (!chg.includes(k)) m[k] = null;
  return m;
}

/** 코드 규격을 바꾸는 칸(도메인 · 자체 규격) */
const SPEC_CHG = ['dom', 'ownType', 'ownLength'];
const NO_SPEC: CheckProblem = { f: 'dom', msg: '도메인도 자체 규격(타입 · 길이)도 없음 — 도메인을 고르거나 자체 규격을 정하세요', lvl: 'block', rule: 'code.spec' };
/**
 * 규격 없는 코드 막음(MD-30 · T-P3-902) — rules는 신규에 경고(code.spec)만 내므로 서버가 막음으로 올린다.
 * 이미 저장된 옛 코드는 규격 칸을 건드리는 변경만 막는다(설명 · 코드값 변경은 그대로).
 */
function codeSpecProblems(problems: CheckProblem[], it: CheckInput, cur: CheckItem): CheckProblem[] {
  if (it.kind !== 'code') return problems;
  const out = problems.map((p) => (p.rule === NO_SPEC.rule ? NO_SPEC : p));
  if (opOf(it) === 'change' && it.chg?.some((c) => SPEC_CHG.includes(c)) && !cur.dom?.trim() && !cur.ownType && !cur.ownLength) out.push(NO_SPEC);
  return out;
}

/** rules checkItem 이름 충돌 문구(같은 이름이 사전에 있음 · 결재 중 같은 이름 · 같이 작성 중인 행 · 같은 이름의 분류) */
const NAME_CLASH = /같은 이름|이름이 겹침/;

/**
 * 적용 범위 칸은 신청이 실은 값만(TP3007-01 — 원본을 합치지 않는다): rules checkItem이 ctx.orig(원본 범위)와 함께 finalDictScope(신청 칸, 원본)로
 * 반영(apply-recheck computeFinals)과 같은 최종값을 만든다. 대상 생략(칸 없음) = 원본 유지, 명시적 비움('') = 대상 없음.
 */
function requestScope(base: CheckItem, it: CheckInput): CheckItem {
  const m: CheckItem = { ...base };
  if (it.codeScope !== undefined) m.codeScope = it.codeScope;
  else delete m.codeScope;
  if (it.sys !== undefined) m.sys = it.sys;
  else delete m.sys;
  return m;
}

/**
 * 서버가 더 보는 막음(신청 · 반영 재검사 · 미리 검사 공통) — rules checkItem이 모르는 DB 사실:
 *   모르는 대상 시스템(검사 문맥 sysName — 지운 시스템 제외, F-414), 없는 도메인 그룹 · 분류 id(F-398).
 *   신청 값 형식(rules dictAfterProblems)은 신청 입력(approvals-input — 400)과 반영(apply.sql pickAfter)이 같은 표로 본다.
 */
function serverProblems(it: CheckInput, env: CheckEnv): CheckProblem[] {
  const out: CheckProblem[] = [];
  const sys = it.sys?.trim();
  if (sys && env.ctx.sysName && !(sys in env.ctx.sysName)) out.push({ f: 'scope', msg: `대상 시스템 '${sys}'이 없음`, lvl: 'block' });
  const r = it.refIds;
  if (r && env.refs) {
    if (r.groupId && !env.refs.groupIds.has(r.groupId)) out.push({ f: 'dg', msg: `도메인 그룹 '${r.groupId}'이 없음`, lvl: 'block' });
    if (r.classId && !env.refs.classIds.has(r.classId)) out.push({ f: 'cls', msg: `도메인분류 '${r.classId}'가 없음`, lvl: 'block' });
  }
  return out;
}

/** 바뀐 칸 → 볼 문제 칸(목업 app.js 1333 ~ 1334줄: 이름이 바뀌면 약어도, 용어 · 엔터티 용어는 약어가 바뀌면 이름도) */
function changedFields(kind: CheckKind, chg: readonly string[]): Set<string> {
  const f = new Set(chg.flatMap((c) => CHG_FIELDS[c] ?? [c]));
  if (f.has('name')) f.add('abbr');
  if (f.has('abbr') && (kind === 'term' || kind === 'entity-term')) f.add('name');
  return f;
}

/**
 * 항목마다 판정(신청 검사 · 반영 재검사 · 미리 검사 공통 — 목업 app.js checkDictDoc 1315 ~ 1338줄):
 *   F-365 공통 표준 대상 막음(맨 앞, 변경 · 사용 중지 · 삭제).
 *   사용 중지 · 삭제(TP2203b-01): 이름 · 약어 · 명명 규칙을 보지 않는다(대상 상태 · 판 · 의존성은 신청 editState · 반영 recheckApply가 본다).
 *   변경 + 원본(env.orig) + 바뀐 칸(chg — 신청 · 반영 입력)(TP2203b-02): 최종값 = 원본 + 바뀐 칸, 바뀐 칸 · 연동 칸의 문제 중 원본에 없던 것만.
 *   그 밖(추가 · 미리 검사 입력처럼 바뀐 칸 정보가 없는 변경): rules checkItem 결과 전체.
 */
/** 변경 + 원본 + 바뀐 칸이면 그 원본(최종값을 만들고 원본 대비 새 위반만 볼 때) */
const origOfIn = (env: CheckEnv) => (it: CheckInput): CheckItem | undefined =>
  opOf(it) === 'change' && it.id && it.chg ? env.orig?.get(`${it.kind}:${it.id}`) : undefined;

/**
 * 검사 묶음의 최종 행(TP3008-02) — 변경 + 원본 + 바뀐 칸이면 원본 위에 바뀐 칸만(mergeChange · requestScope), 그 밖은 요청 행 그대로.
 * 검사(runChecks)와 분해 결과(checkDecomps)가 같은 행 · 같은 묶음을 쓴다 — 단어 이름만 바꾸고 약어를 생략해도 원본 약어로 분해한다.
 */
export function finalItems(items: readonly CheckInput[], env: CheckEnv): CheckItem[] {
  const origOf = origOfIn(env);
  return items.map((it) => {
    const o = origOf(it);
    const m = o ? requestScope(mergeChange(o, it, it.chg!), it) : it;
    return it.sec ? { ...m, ...securityOf(it.sec, o) } : m;
  });
}

/** 분해 결과(F-373 — 용어 · 엔터티 용어 약어 자동 채움, 그 밖은 null): 검사와 같은 최종 행 · 같은 묶음 · 결재 중 단어(checkItem과 같은 분해 입력) */
export function checkDecomps(items: readonly CheckInput[], env: CheckEnv): Array<DecompSummary | null> {
  const eff = finalItems(items, env);
  return eff.map((it) => decompSummary(it, { ...env.ctx, open: openFor(env.ctx.open ?? [], it), batch: eff }));
}

/**
 * 같은 묶음에서 더하거나 바꾸는 도메인의 최종 모습(T-P3-902 수정 1) — 이름 → 사전 줄. 코드값 검사가 지금 사전 값 대신 이것을 본다
 * (도메인 변경은 코드 신규보다 나중에 반영되므로 저장된 값으로 보면 반영 뒤 어긋난다). 이름을 바꾸는 도메인은 옛 이름으로 적은 코드도 같은 규격.
 */
function batchDomains(items: readonly CheckInput[], eff: readonly CheckItem[], env: CheckEnv): Map<string, CheckDictEntry> {
  const out = new Map<string, CheckDictEntry>();
  items.forEach((it, i) => {
    const op = opOf(it);
    if (it.kind !== 'domain' || (op !== 'add' && op !== 'change')) return;
    const orig = op === 'change' && it.id ? (env.orig?.get(`domain:${it.id}`) as CheckInput | undefined) : undefined;
    const name = (eff[i]!.name || '').trim();
    const e: CheckDictEntry = { id: it.id ?? `new:${it.key ?? i}`, kind: 'domain', name, abbr: '', ver: 1, status: 'active', ...orig?.spec, ...it.spec };
    if (orig && orig.name !== name) out.set(orig.name, { ...e, name: orig.name });
    out.set(name, e);
  });
  return out;
}

export function runChecks(items: readonly CheckInput[], env: CheckEnv): Array<{ key: string; problems: CheckProblem[] }> {
  return items.map(itemChecker(items, env));
}
/** 같은 판정을 나눠서 — 수만 건을 검사하는 동안 다른 요청이 밀리지 않게 */
export async function runChecksYielding(items: readonly CheckInput[], env: CheckEnv): Promise<Array<{ key: string; problems: CheckProblem[] }>> {
  const check = itemChecker(items, env);
  const out: Array<{ key: string; problems: CheckProblem[] }> = [];
  for (const [i, it] of items.entries()) {
    out.push(check(it, i));
    if (i % 200 === 199) await new Promise((r) => setImmediate(r));
  }
  return out;
}
function itemChecker(items: readonly CheckInput[], env: CheckEnv): (it: CheckInput, i: number) => { key: string; problems: CheckProblem[] } {
  const open = env.ctx.open ?? [];
  const origOf = origOfIn(env);
  // batch도 최종값으로(같이 작성 중인 행과 이름 겹침 · 분해 입력) — checkItem은 batch에서 자기 자신을 참조로 뺀다
  const eff = finalItems(items, env);
  // 항목마다 사전 · 결재 중 · 묶음 전체를 훑지 않게 그 항목이 볼 줄만 추린다(T-P3-112 — 10만 항목, 판정은 같은 checkItem)
  const narrow = checkCtxNarrower({ dict: env.ctx.dict, open, batch: eff });
  const doms = batchDomains(items, eff, env);
  const dictFor = (it: CheckItem, dict: CheckDictEntry[]): CheckDictEntry[] => {
    const d = it.kind === 'code' ? doms.get((it.dom ?? '').trim()) : undefined;
    return d ? [d, ...dict.filter((x) => x.kind !== 'domain' || x.name !== d.name)] : dict;
  };
  const source = env.ctx.common ? 'common' : 'basket';
  return (it, i) => {
    const op = opOf(it);
    const src = it.id && env.common.has(`${it.kind}:${it.id}`) ? 'common' : 'org';
    const lock: CheckProblem[] = op !== 'add' && it.id && commonLocked({ op, src }, source)
      ? [{ f: 'name', msg: source === 'common' ? COMMON_ONLY_MSG : it.kind === 'class' ? COMMON_CLASS_LOCKED_MSG : COMMON_LOCKED_MSG, lvl: 'block', rule: 'dict.commonLocked' }]
      : [];
    if (op === 'retire' || op === 'delete') return { key: it.key ?? '', problems: lock };
    const cur = eff[i]!;
    const self = op === 'add' ? undefined : it.id;
    const orig = origOf(it);
    // 변경 + 원본: 원본 적용 범위를 ctx.orig로(rules finalDictScope — 반영과 같은 판정, TP3007-01)
    const scopeOrig = orig && it.kind !== 'class' ? { orig: { ...(orig.codeScope ? { scope: orig.codeScope } : {}), targetSystem: orig.sys ?? null } } : {};
    const nc = narrow(cur);
    const problems = codeSpecProblems(checkItem(cur, { ...env.ctx, dict: dictFor(cur, nc.dict), open: openFor(nc.open, cur), batch: nc.batch, self, ...scopeOrig }), it, cur);
    // 서버 막음은 신청 값 자체의 문제라 원본 비교 없이 늘 싣는다
    const server = serverProblems(it, env);
    if (!orig) return { key: it.key ?? '', problems: [...lock, ...problems, ...server] };
    const fields = changedFields(it.kind, it.chg!);
    const no = narrow(orig);
    const before = new Set(checkItem(orig, { ...env.ctx, dict: no.dict, open: openFor(no.open, orig), batch: [], self }).filter((p) => p.lvl === 'block').map(sigOf));
    // 실제로 이름이 바뀌면 새 이름의 충돌은 원본 막음 비교와 따로 본다(목업 app.js 1329 ~ 1331 G5 — 원본도 동명 충돌이면 sig가 같아 놓치므로, TP2203b-R1-01)
    const renamed = (cur.name || '').trim() !== (orig.name || '').trim();
    // 코드값 목록 · 규격을 바꾸면 목록 전체를 다시 본다(MD-31 — 하나라도 걸리면 전체 막음). 원본에 있던 위반과 문구 모양이 같아도 넘기지 않는다
    const fresh = (p: CheckProblem) => (renamed && p.f === 'name' && NAME_CLASH.test(p.msg)) || (it.kind === 'code' && (p.f === 'vals' || p.f === 'dom'));
    return { key: it.key ?? '', problems: [...lock, ...problems.filter((p) => fields.has(p.f) && (fresh(p) || !(p.lvl === 'block' && before.has(sigOf(p))))), ...server] };
  };
}
