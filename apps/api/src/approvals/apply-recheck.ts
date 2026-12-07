import { DICT_KIND_NAME, type DictItemOp, type DictKind } from '@neodb/domain';
import { reserveNorm } from '@neodb/rules';
import type { CheckProblem } from '@neodb/domain';
import type { ApplyProblem } from './apply.port.js';
import { pickAfter } from './apply.sql.js';
import type { DictRequestItemInput } from './approvals-input.js';

/**
 * 반영 직전 재검사(T-P2-203, 설계 §13.4 · 목업 app.js checkDictDoc 1283 ~ 1338줄) — 순수 함수. DB 사실(ApplyFacts)은 apply.sql loadFacts가 같은 트랜잭션에서 읽는다
 * (수정 대상 행은 SELECT … FOR UPDATE — 반영까지 다른 변경이 끼지 못한다).
 *
 * 막음(problems — 하나라도 있으면 반영하지 않고 recheck_fail):
 *   수정 · 사용 중지 · 삭제: 대상 행 없음 · 버전이 신청 때(item_ver)와 다름(다른 변경이 먼저 반영) · 이미 사용 중지(사용 중지 · 삭제)
 *   신규 · 이름을 바꾸는 변경: 같은 종류의 살아 있는 행과 정규화 이름 · 약어가 둘 다 같음(MD-01 — 한쪽만 같으면 허용)
 *   용어 · 엔터티 용어: 분해 단어(parts) · 도메인(dom)이 사전 또는 같은 문서 앞 순서의 신규 항목에 없음 · 신규 용어에 도메인 없음
 *   신규 도메인 데이터 타입 없음 · 코드값 중복 · 신청 값 형식 틀림(사전 표 칸에 넣을 수 없음)
 *   쓰는 용어 · 코드가 있는 단어 · 도메인의 삭제(목업 FB-4 — ‘사용 중지를 쓰세요’)
 * 영향 표시(impacts — 막지 않음, MD-11): 쓰는 용어가 있는 단어 · 도메인의 변경 · 사용 중지 → 감사 · dict.applied outbox에 담는다.
 * 신청 검사 규칙 전체(rules checkItem — 금칙어 · 형식단어 · 명명 · F-365 공통 표준 막음)는 apply.service가 같은 트랜잭션 · 같은 잠금 뒤 신청 검사 포트(APPR_ITEM_CHECK, D-036)로
 * 더한다(T-P2-203b · F-378): 입력 = 최종 값(itemCheckInputs) · ctx = 반영 시점 판정 입력 · 결과는 mergeCheckProblems로 이 재검사 문제와 합친다.
 */

export interface RecheckItem {
  key: string;
  seq: number;
  kind: DictKind;
  op: DictItemOp;
  itemId: string | null;
  itemVer: number | null;
  name: string;
  abbr: string;
  after: Record<string, unknown> | null;
}

export interface CurrentRow {
  id: string;
  kind: DictKind;
  ver: number;
  status: 'active' | 'retired';
  name: string;
  abbr: string;
  /** 코드만 — 적용 범위 · 대상 시스템(TP2203-04 최종 값 검사) */
  scope?: 'common' | 'system';
  targetSystem?: string | null;
}

export interface ApplyFacts {
  /** 수정 대상 행(잠근 행) — factKey(kind, id) */
  current: Map<string, CurrentRow>;
  /** 살아 있는 행의 정규화 이름 · 약어 — factKey(kind, nameKey, abbrKey) → id */
  liveDup: Map<string, string>;
  /** 살아 있는 단어 이름 → id */
  words: Map<string, string>;
  /** 살아 있는 도메인 이름 → id */
  domains: Map<string, string>;
  /** 단어 · 도메인을 쓰는 살아 있는 항목(단어 → 용어 · 엔터티 용어, 도메인 → 용어 · 코드) — factKey(kind, id) */
  dependents: Map<string, { n: number; names: string[] }>;
}

export interface ApplyImpact {
  key: string;
  kind: DictKind;
  itemId: string;
  name: string;
  dependents: number;
  names: string[];
}

export const factKey = (...parts: string[]): string => parts.join('\u0000');
/** 신규 · 이름 변경 중복 키 — @neodb/rules reserveNorm(예약 키와 같은 정규화) */
export const dupKey = (kind: DictKind, name: string, abbr: string): string => factKey(kind, reserveNorm(name), reserveNorm(abbr));

const strOf = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()) : []);
const josaI = (w: string): string => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 ? '이' : '가';
};
const josaUl = (w: string): string => {
  const c = w.charCodeAt(w.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 !== 0 ? '을' : '를';
};

/**
 * 반영 뒤 최종 이름 · 약어(신규 = 신청 값, 이름 바꾸는 변경 = 신청 칸 ?? 사전 원본 행 ?? 신청 때 값). 이름 · 약어가 그대로인 변경 · 사용 중지 · 삭제는 null.
 * 값 정규화(R2-01): 앞뒤 공백(전각 공백 포함 — JS trim)만 다듬어 저장 값 그대로를 돌려준다. 전각 · 대소문자는 저장 값에 남기고 비교(중복 · 잠금 키)만 reserveNorm(NFKC · 공백 제거 · 대문자).
 */
export function finalNameAbbr(it: Pick<RecheckItem, 'op' | 'name' | 'abbr' | 'after'>, row?: { name: string; abbr: string }): { name: string; abbr: string } | null {
  if (it.op === 'add') return { name: it.name.trim(), abbr: it.abbr.trim() };
  if (it.op !== 'change') return null;
  const name = strOf(it.after?.name);
  const abbr = typeof it.after?.abbr === 'string' ? it.after.abbr.trim() : undefined;
  if (!name && abbr === undefined) return null;
  return { name: name ?? row?.name ?? it.name.trim(), abbr: abbr ?? row?.abbr ?? it.abbr.trim() };
}

/** 코드 적용 범위 최종 값(R2-01 — targetSystem과 같은 규칙): 칸 없음 · null · 공백 · 빈 문자열 → 기본값(신규 common · 변경은 사전 원본), 글자는 앞뒤 공백 정리. 정규화로도 맞지 않는 값은 그대로 두어 pickAfter 형식 오류(recheck_fail)로 막는다 */
export function finalScope(after: Record<string, unknown>, row?: Pick<CurrentRow, 'scope'>): unknown {
  const raw = 'scope' in after ? after.scope : undefined;
  const v = typeof raw === 'string' ? raw.trim() : raw;
  return v === undefined || v === null || v === '' ? (row?.scope ?? 'common') : v;
}

/**
 * 코드 최종 적용 범위 · 대상 시스템(신청 검사 dict-check.ctx runChecks와 반영 재검사 computeFinals가 같이 쓰는 한 함수 — TP2203b-R1-03):
 * scope = finalScope(빈 값 → 신규 common · 변경은 원본), targetSystem = 신청에 칸이 있으면 그 값(공백 · null → 없음 — 명시적으로 비움), 없으면 원본.
 */
export function finalCodeScope(after: Record<string, unknown>, row?: { scope?: 'common' | 'system'; targetSystem?: string | null }): { scope: unknown; targetSystem: string | null } {
  const sysRaw = 'targetSystem' in after ? after.targetSystem : (row?.targetSystem ?? null);
  return { scope: finalScope(after, row), targetSystem: typeof sysRaw === 'string' && sysRaw.trim() ? sysRaw.trim() : null };
}

/**
 * 이 문서 반영에 필요한 권고 잠금 키(TP2203-01 · 03) — 채번 종류(dict.org_id:<종류>) · 반영 뒤 최종 키(dict.final:<종류>:<정규화 이름>:<정규화 약어>).
 * 정렬 · 중복 제거한 순서 그대로 잡는다(apply.sql lockApply) — 모든 반영 트랜잭션이 같은 전역 순서라 권고 잠금끼리는 교착이 없다.
 * 최종 키 잠금 뒤에 살아 있는 행을 다시 읽으므로, 같은 최종 키를 만드는 다른 문서(신규 예약 키 ↔ 이름 변경 키가 달라 예약을 둘 다 통과한 경우)는 차례로 판정된다.
 */
export function applyLockKeys(items: readonly RecheckItem[], finals?: ReadonlyMap<string, ItemFinal>): string[] {
  const keys = new Set<string>();
  for (const it of items) {
    if (it.op === 'add') keys.add(`dict.org_id:${it.kind}`);
    const fin = finals ? finals.get(it.key)?.nameAbbr : finalNameAbbr(it);
    if (fin) for (const k of finalLockKeys(it.kind, fin)) keys.add(k);
  }
  return [...keys].sort();
}

/**
 * 최종 이름 · 약어 잠금 키(TP2203b-03) — 신청 검사(rules checkItem)가 이름만 같아도 · 약어만 같아도 막으므로 (이름, 약어) 조합이 아니라 이름 키 · 약어 키를 따로 잡는다
 * (이름만 같은 두 변경이 서로 다른 키를 잡고 둘 다 반영되지 않게). 엔터티 용어는 용어와 이름 공간이 같다(rules sameKind). 빈 약어(도메인)는 약어 키 없음.
 */
export const finalLockKeys = (kind: DictKind, fin: { name: string; abbr: string }): string[] => {
  const space = kind === 'entity-term' ? 'term' : kind;
  const abbr = reserveNorm(fin.abbr);
  return [`dict.final:${space}:name:${reserveNorm(fin.name)}`, ...(abbr ? [`dict.final:${space}:abbr:${abbr}`] : [])];
};

/** 같은 신청 앞 순서의 신규 항목을 가리키는 참조(쓰기 때 새 id로 바뀐다) */
export const NEW_REF = 'new:';

/**
 * 항목 하나의 ‘최종 값’(R1 원칙 — 재검사 · 잠금 · 쓰기가 모두 이것만 쓴다):
 *   nameAbbr: 반영 뒤 이름 · 약어(신규 · 이름 바꾸는 변경 — 요청 칸 ?? 사전 원본 행) · domainId / wordIds: 최종 참조(요청에 dom · parts가 있을 때만 —
 *   같은 신청 앞 순서 신규 = new:<항목 키>, 아니면 같은 이름의 살아 있는 행 중 id가 가장 작은 것) · scope / targetSystem: 코드 최종 적용 범위(finalScope · 공백 대상 시스템 → null)
 * 쓰기(apply.sql addValues · changeSet)는 ‘어느 칸을 쓰는가’만 신청 값으로 정하고, 이름 · 약어 · scope · targetSystem · 참조 칸에 쓰는 값은 모두 이것에서 가져온다(R2-01).
 */
export interface ItemFinal {
  nameAbbr: { name: string; abbr: string } | null;
  domName?: string;
  domainId?: string | null;
  wordIds?: string[];
  missingWords: string[];
  scope?: unknown;
  targetSystem?: string | null;
}

export function computeFinals(items: readonly RecheckItem[], f: ApplyFacts): Map<string, ItemFinal> {
  const out = new Map<string, ItemFinal>();
  const newWords = new Map<string, string>();
  const newDomains = new Map<string, string>();
  for (const it of [...items].sort((a, b) => a.seq - b.seq)) {
    const a = it.after ?? {};
    const row = it.itemId ? f.current.get(factKey(it.kind, it.itemId)) : undefined;
    const fin: ItemFinal = { nameAbbr: finalNameAbbr(it, row), missingWords: [] };
    if (it.op === 'add' || it.op === 'change') {
      const dom = strOf(a.dom);
      if (dom && (it.kind === 'term' || it.kind === 'code')) {
        fin.domName = dom;
        fin.domainId = newDomains.get(dom) ?? f.domains.get(dom) ?? null;
      }
      if ((it.kind === 'term' || it.kind === 'entity-term') && Array.isArray(a.parts)) {
        const ids: string[] = [];
        for (const w of listOf(a.parts)) {
          const id = newWords.get(w) ?? f.words.get(w);
          if (id) ids.push(id);
          else fin.missingWords.push(w);
        }
        fin.wordIds = ids;
      }
      if (it.kind === 'code') {
        const fc = finalCodeScope(a, row);
        fin.scope = fc.scope;
        fin.targetSystem = fc.targetSystem;
      }
    }
    if (it.op === 'add' && it.kind === 'word') newWords.set(it.name.trim(), `${NEW_REF}${it.key}`);
    if (it.op === 'add' && it.kind === 'domain') newDomains.set(it.name.trim(), `${NEW_REF}${it.key}`);
    out.set(it.key, fin);
  }
  return out;
}

export interface LockPlan {
  keys: string[];
  /** (종류 순위, id) 순 — 수정 대상 update, 최종 참조(기존 행) key share */
  rows: Array<{ kind: DictKind; id: string; update: boolean }>;
}
const KIND_RANK: Record<DictKind, number> = { word: 0, domain: 1, term: 2, 'entity-term': 3, code: 4 };

/** 최종 값 → 잠금 목록(권고 키 · 사전 행). 잠금 전 · 뒤 두 번 계산해 뒤 목록이 이미 잡은 잠금 안에 있는지 본다(lockPlanCovers) */
export function lockPlan(items: readonly RecheckItem[], finals: ReadonlyMap<string, ItemFinal>): LockPlan {
  const rows = new Map<string, { kind: DictKind; id: string; update: boolean }>();
  for (const it of items) if (it.op !== 'add' && it.itemId) rows.set(factKey(it.kind, it.itemId), { kind: it.kind, id: it.itemId, update: true });
  for (const it of items) {
    const fin = finals.get(it.key);
    if (!fin) continue;
    const refs: Array<[DictKind, string]> = [...(fin.domainId ? [['domain', fin.domainId] as [DictKind, string]] : []), ...(fin.wordIds ?? []).map((w) => ['word', w] as [DictKind, string])];
    for (const [kind, id] of refs) if (!id.startsWith(NEW_REF) && !rows.has(factKey(kind, id))) rows.set(factKey(kind, id), { kind, id, update: false });
  }
  return {
    keys: applyLockKeys(items, finals),
    rows: [...rows.values()].sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

/** 잠금 뒤 다시 계산한 목록(after)이 잡은 잠금(held) 안에 있는가 — 아니면 잠금 대기 중 이름 · 참조 후보가 바뀐 것(R1-03) */
export function lockPlanCovers(held: LockPlan, after: LockPlan): boolean {
  const keys = new Set(held.keys);
  const rows = new Map(held.rows.map((r) => [factKey(r.kind, r.id), r.update]));
  return after.keys.every((k) => keys.has(k)) && after.rows.every((r) => rows.has(factKey(r.kind, r.id)) && (!r.update || rows.get(factKey(r.kind, r.id))));
}

export function recheckApply(items: readonly RecheckItem[], f: ApplyFacts, finals: ReadonlyMap<string, ItemFinal> = computeFinals(items, f)): { problems: ApplyProblem[]; impacts: ApplyImpact[] } {
  const problems: ApplyProblem[] = [];
  const impacts: ApplyImpact[] = [];
  const block = (it: RecheckItem, message: string) => problems.push({ key: it.key, message });
  const kn = (k: DictKind) => DICT_KIND_NAME[k];
  const dupCheck = (it: RecheckItem, name: string, abbr: string, self: string | null) => {
    const hit = f.liveDup.get(dupKey(it.kind, name, abbr));
    if (hit && hit !== self) block(it, `같은 이름 · 약어의 ${kn(it.kind)}${josaI(kn(it.kind))} 이미 있음(${hit})`);
  };
  const sorted = [...items].sort((a, b) => a.seq - b.seq);
  const finOf = (it: RecheckItem): ItemFinal => finals.get(it.key) ?? { nameAbbr: null, missingWords: [] };
  // TP2203-04 — 코드 최종 적용 범위 · 대상 시스템(codes_scope_ck · 목업 app.js 1289줄) — 최종 값(빈 문자열 → null 정규화가 끝난 값)
  const scopeCheck = (it: RecheckItem) => {
    const { scope, targetSystem: sys } = finOf(it);
    if (scope === 'system' && !sys) block(it, '시스템 코드인데 대상 시스템이 없음');
    else if (scope === 'common' && sys) block(it, '공통 코드에는 대상 시스템을 둘 수 없음');
  };
  // TP2203-02 · R1-02 — 같은 문서에서 새로 참조하는 행(최종 참조 ID — 쓰기와 같은 규칙) → 첫 항목 키
  const refBy = { domain: new Map<string, string>(), word: new Map<string, string>() };
  for (const it of sorted) {
    const fin = finOf(it);
    if (fin.domainId && !refBy.domain.has(fin.domainId)) refBy.domain.set(fin.domainId, it.key);
    for (const w of fin.wordIds ?? []) if (!refBy.word.has(w)) refBy.word.set(w, it.key);
  }
  // TP2203-01 — 같은 문서 안 반영 뒤 최종 키 → 앞 순서 항목 키
  const finalKeys = new Map<string, string>();
  const inDoc = (it: RecheckItem, fin: { name: string; abbr: string } | null) => {
    if (!fin) return;
    const k = dupKey(it.kind, fin.name, fin.abbr);
    const prev = finalKeys.get(k);
    if (prev) block(it, `같은 신청의 ${prev}와 반영 뒤 이름 · 약어가 같음`);
    else finalKeys.set(k, it.key);
  };

  for (const it of sorted) {
    const picked = pickAfter(it.kind, it.after);
    if (it.op === 'add') {
      // R2-01 — 신규 중복도 최종 값(쓰기와 같은 이름 · 약어)으로
      const fin = finOf(it).nameAbbr;
      inDoc(it, fin);
      if (fin) dupCheck(it, fin.name, fin.abbr, null);
      if (it.kind === 'domain' && !(typeof picked.fields.dataType === 'string' && picked.fields.dataType)) block(it, '데이터 타입이 없음');
      if (it.kind === 'code') scopeCheck(it);
    } else {
      const row = it.itemId ? f.current.get(factKey(it.kind, it.itemId)) : undefined;
      if (!row) {
        block(it, `대상 항목 ${it.itemId ?? '(없음)'}가 사전에 없음`);
        continue;
      }
      if (row.ver !== it.itemVer) {
        block(it, `다른 변경이 먼저 반영됨 — 신청 때 V${it.itemVer} · 지금 V${row.ver}`);
        continue;
      }
      if (it.op !== 'change' && row.status === 'retired') block(it, '이미 사용 중지된 항목');
      const fin = finOf(it).nameAbbr;
      if (fin) {
        dupCheck(it, fin.name, fin.abbr, row.id);
        inDoc(it, fin);
      }
      if (it.op !== 'change' && (it.kind === 'domain' || it.kind === 'word')) {
        const by = refBy[it.kind].get(row.id);
        if (by) block(it, `같은 신청의 ${by}가 이 ${kn(it.kind)}${josaUl(kn(it.kind))} 참조 — 사용 중지 · 삭제할 수 없음`);
      }
      if (it.kind === 'code' && it.op === 'change') scopeCheck(it);
      const dep = it.kind === 'word' || it.kind === 'domain' ? f.dependents.get(factKey(it.kind, row.id)) : undefined;
      if (dep && dep.n > 0) {
        if (it.op === 'delete') block(it, `이 ${kn(it.kind)}${josaUl(kn(it.kind))} 쓰는 항목 ${dep.n}개(${dep.names.join(', ')})가 있어 삭제할 수 없음 — 사용 중지를 쓰세요`);
        else impacts.push({ key: it.key, kind: it.kind, itemId: row.id, name: it.name, dependents: dep.n, names: dep.names });
      }
    }
    // 용어 · 엔터티 용어 · 코드의 참조(신규 · 변경 공통 — 변경은 신청 값에 있을 때만)
    if (it.op === 'add' || it.op === 'change') {
      const fin = finOf(it);
      if (it.kind === 'term' && it.op === 'add' && !fin.domName) block(it, '도메인이 없음');
      if (fin.domName && !fin.domainId) block(it, `도메인 '${fin.domName}'이 사전에 없음`);
      if (fin.missingWords.length) block(it, `구성 단어 미승인: ${fin.missingWords.join(', ')}`);
      if (it.kind === 'code' && picked.values) {
        const vs = picked.values.map((v) => v.value);
        const dup = [...new Set(vs.filter((v, i) => vs.indexOf(v) !== i))];
        if (dup.length) block(it, `코드값 중복: ${dup.join(', ')}`);
      }
      for (const p of picked.problems) block(it, `신청 값 형식이 맞지 않음: ${p}`);
    }
  }
  return { problems, impacts };
}

/**
 * 반영 재검사의 신청 검사 입력(T-P2-203b · F-378) — 신청 원문이 아니라 최종 값(fix3 ‘최종 값은 한 번 계산’ 원칙).
 * 이름 · 약어 = computeFinals nameAbbr ?? 사전 원본 행(이름을 안 바꾸는 변경 · 사용 중지 · 삭제) ?? 신청 때 값 · 코드 scope · targetSystem = 최종 값(빈 대상 시스템 → 없음) ·
 * dom = 최종 도메인 이름 · parts · dupReason은 신청 값. after의 name · abbr · scope · targetSystem은 최종 값으로 바꿔 넣는다(신청 검사가 after 칸을 우선 읽으므로).
 */
export function itemCheckInputs(items: readonly RecheckItem[], finals: ReadonlyMap<string, ItemFinal>, f: ApplyFacts): DictRequestItemInput[] {
  return items.map((it) => {
    const fin = finals.get(it.key);
    const row = it.itemId ? f.current.get(factKey(it.kind, it.itemId)) : undefined;
    const na = fin?.nameAbbr ?? (row ? { name: row.name, abbr: row.abbr } : { name: it.name.trim(), abbr: it.abbr.trim() });
    const src = it.after ?? {};
    const { name: _n, abbr: _a, scope: _s, targetSystem: _t, dom, parts, dupReason, ...rest } = src;
    const after: Record<string, unknown> = { ...rest };
    // 변경은 신청이 바꾼 칸만 after에 남긴다(TP2203b-02 — 신청 검사가 원본 대비 바뀐 칸의 새 위반만 본다). 값은 최종 값
    const change = it.op === 'change';
    if (change && fin?.nameAbbr && typeof src.name === 'string' && src.name.trim()) after.name = na.name;
    if (change && fin?.nameAbbr && typeof src.abbr === 'string') after.abbr = na.abbr;
    if (it.kind === 'code' && fin && 'scope' in fin && (!change || 'scope' in src || 'targetSystem' in src)) {
      after.scope = fin.scope;
      if (fin.targetSystem) after.targetSystem = fin.targetSystem;
      else if ('targetSystem' in src) after.targetSystem = null; // 명시적으로 비운 대상 시스템은 신청 검사에도 비운 값으로(TP2203b-R1-03)
    }
    const out: DictRequestItemInput = { key: it.key, kind: it.kind, op: it.op, name: na.name, abbr: na.abbr, after };
    if (it.itemId) out.itemId = it.itemId;
    if (it.itemVer !== null) out.itemVer = it.itemVer;
    const d = fin?.domName ?? strOf(dom);
    if (d) out.dom = d;
    if (Array.isArray(parts)) out.parts = listOf(parts);
    const why = strOf(dupReason);
    if (why) out.dupReason = why;
    return out;
  });
}

/**
 * 재검사 문제 + 신청 검사 막음(T-P2-203b) — 같은 key는 한 항목(신청 검사 막음 문구를 이어 붙임), 새 key는 뒤에. 문구는 포트 결과 msg 그대로(미리 검사 · 신청 검사와 같은 출처).
 * 경고(lvl warn)는 막지 않으므로 넣지 않는다.
 */
export function mergeCheckProblems(problems: readonly ApplyProblem[], blocked: ReadonlyArray<{ key: string; problems: readonly CheckProblem[] }>): ApplyProblem[] {
  const out = problems.map((p) => ({ ...p }));
  for (const b of blocked) {
    const msg = [...new Set(b.problems.filter((p) => p.lvl === 'block').map((p) => p.msg))].join(', ');
    if (!msg) continue;
    const hit = out.find((p) => p.key === b.key);
    if (!hit) out.push({ key: b.key, message: msg });
    else if (!hit.message.includes(msg)) hit.message = `${hit.message} · ${msg}`;
  }
  return out;
}
