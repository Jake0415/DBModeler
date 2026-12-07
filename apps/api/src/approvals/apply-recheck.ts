import { DICT_KIND_NAME, type DictItemOp, type DictKind } from '@neodb/domain';
import { reserveNorm } from '@neodb/rules';
import type { ApplyProblem } from './apply.port.js';
import { pickAfter } from './apply.sql.js';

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
 * 신청 검사 규칙 전체(rules checkItem — 금칙어 · 형식단어 · 명명)는 신청 검사 포트(APPR_ITEM_CHECK, D-036)로 apply.service가 더한다.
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

export function recheckApply(items: readonly RecheckItem[], f: ApplyFacts): { problems: ApplyProblem[]; impacts: ApplyImpact[] } {
  const problems: ApplyProblem[] = [];
  const impacts: ApplyImpact[] = [];
  const newWords = new Set<string>();
  const newDomains = new Set<string>();
  const block = (it: RecheckItem, message: string) => problems.push({ key: it.key, message });
  const kn = (k: DictKind) => DICT_KIND_NAME[k];
  const dupCheck = (it: RecheckItem, name: string, abbr: string, self: string | null) => {
    const hit = f.liveDup.get(dupKey(it.kind, name, abbr));
    if (hit && hit !== self) block(it, `같은 이름 · 약어의 ${kn(it.kind)}${josaI(kn(it.kind))} 이미 있음(${hit})`);
  };
  const domainKnown = (dom: string) => f.domains.has(dom) || newDomains.has(dom);

  for (const it of [...items].sort((a, b) => a.seq - b.seq)) {
    const after = it.after ?? {};
    const picked = pickAfter(it.kind, it.after);
    if (it.op === 'add') {
      dupCheck(it, it.name, it.abbr, null);
      if (it.kind === 'domain' && !strOf(after.dataType)) block(it, '데이터 타입이 없음');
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
      if (it.op === 'change' && (strOf(after.name) || strOf(after.abbr))) dupCheck(it, strOf(after.name) ?? row.name, strOf(after.abbr) ?? row.abbr, row.id);
      const dep = it.kind === 'word' || it.kind === 'domain' ? f.dependents.get(factKey(it.kind, row.id)) : undefined;
      if (dep && dep.n > 0) {
        if (it.op === 'delete') block(it, `이 ${kn(it.kind)}${josaUl(kn(it.kind))} 쓰는 항목 ${dep.n}개(${dep.names.join(', ')})가 있어 삭제할 수 없음 — 사용 중지를 쓰세요`);
        else impacts.push({ key: it.key, kind: it.kind, itemId: row.id, name: it.name, dependents: dep.n, names: dep.names });
      }
    }
    // 용어 · 엔터티 용어 · 코드의 참조(신규 · 변경 공통 — 변경은 신청 값에 있을 때만)
    if (it.op === 'add' || it.op === 'change') {
      const dom = strOf(after.dom);
      if (it.kind === 'term' && it.op === 'add' && !dom) block(it, '도메인이 없음');
      if (dom && (it.kind === 'term' || it.kind === 'code') && !domainKnown(dom)) block(it, `도메인 '${dom}'이 사전에 없음`);
      if (it.kind === 'term' || it.kind === 'entity-term') {
        const missing = listOf(after.parts).filter((w) => !f.words.has(w) && !newWords.has(w));
        if (missing.length) block(it, `구성 단어 미승인: ${missing.join(', ')}`);
      }
      if (it.kind === 'code' && picked.values) {
        const vs = picked.values.map((v) => v.value);
        const dup = [...new Set(vs.filter((v, i) => vs.indexOf(v) !== i))];
        if (dup.length) block(it, `코드값 중복: ${dup.join(', ')}`);
      }
      for (const p of picked.problems) block(it, `신청 값 형식이 맞지 않음: ${p}`);
    }
    if (it.op === 'add' && it.kind === 'word') newWords.add(it.name.trim());
    if (it.op === 'add' && it.kind === 'domain') newDomains.add(it.name.trim());
  }
  return { problems, impacts };
}
