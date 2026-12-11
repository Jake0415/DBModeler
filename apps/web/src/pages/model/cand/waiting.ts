/**
 * 모델 화면의 단어 후보(BH-model-017 · 080 · 125) 순수 규칙 — 목업 model.html 221 ~ 226 · 467 ~ 471 · 525 ~ 537 · 2779 ~ 2782.
 * 기다리는 속성 = 이 영역의 발생 위치(candidatesList?area의 here)가 이 버전의 살아 있는 속성을 가리키고, 그 속성이 등록 때 이름 그대로이며
 * 그 단어를 이름에 쓰고 아직 미등록(unreg)인 것. 이름을 고쳤거나 표준 · 예외가 된 속성은 더는 기다리지 않는다.
 */
import type { CandPlaceInput, Candidate } from '@neodb/api-client';
import type { EntitySnap, LiveItems } from '@neodb/model-doc';
import { STATE_LABEL, docIdOf } from '../../candidates/candRules';

export interface WaitAttr {
  entityId: string;
  entityName: string;
  attrId: string;
  attrName: string;
}
export interface WaitWord {
  word: string;
  /** ‘대기’ · ‘신청 전환’ … */
  state: string;
  /** 연결 신청번호(대기가 아니고 볼 수 있을 때) */
  doc: string | null;
  done: boolean;
  attrs: WaitAttr[];
}

export function waitingWords(cands: readonly Candidate[], items: Pick<LiveItems, 'entities'>, ver: number): WaitWord[] {
  const byId = new Map(items.entities.filter((e) => !e.ref).map((e) => [e.id, e]));
  const out: WaitWord[] = [];
  for (const c of cands) {
    if (c.kind !== 'word') continue;
    const attrs: WaitAttr[] = [];
    for (const h of c.here ?? []) {
      if (h.ver !== ver || !h.attrId) continue;
      const e = byId.get(h.entId);
      const a = e?.attrs.find((x) => x.id === h.attrId);
      // 발생 위치는 사전 패널에서 아무 단어로나 적힐 수 있다(dictPlace) — 이름에 그 단어가 든 속성만 기다린다
      if (!e || !a || a.name !== h.attrName || !a.name.includes(c.name) || (a.s && a.s !== 'unreg')) continue;
      attrs.push({ entityId: e.id, entityName: e.name, attrId: a.id, attrName: a.name });
    }
    if (attrs.length) out.push({ word: c.name, state: STATE_LABEL[c.state], doc: c.state === 'open' ? null : docIdOf(c), done: c.state === 'done', attrs });
  }
  return out;
}

/** [후보 등록]의 발생 위치 — 고른 엔터티의 첫 미등록 · 조합 속성(없으면 엔터티만). 고른 엔터티가 없으면 위치 없이 */
export function dictPlace(areaId: string, ver: number, e: EntitySnap | undefined): CandPlaceInput[] {
  if (!e?.name.trim() || e.ref) return [];
  const named = e.attrs.filter((x) => x.name.trim());
  // 아직 판정하지 않은 속성(표시 없음)도 미준수로 세므로 미등록 · 조합 다음으로 본다
  const a = named.find((x) => x.s === 'unreg' || x.s === 'comb') ?? named.find((x) => !x.s);
  return [{ areaId, ver, entId: e.id, entName: e.name, attrId: a?.id ?? null, attrName: a?.name ?? null }];
}

export const registeredText = (word: string, n: number): string => `‘${word}’을 단어 후보로 등록했습니다 — 발생 위치 ${n}곳 · DA가 후보 큐에서 처리합니다`;
export const attrRegisteredText = (word: string, ent: string, attr: string): string => `‘${word}’을 단어 후보로 등록했습니다 — ‘${ent}.${attr}’은 승인될 때까지 대기(미준수로 집계)`;
export const approvedText = (L: ReadonlyArray<{ word: string; n: number }>): string => L.map((x) => `후보 ‘${x.word}’ 승인 — 속성 ${x.n}건을 표준 맞추기에서 다시 판정하세요`).join(' · ');
