/**
 * 통합 보기 관계선의 FK 글자(BH-model-188 — 목업 drawEdges 723줄 · app.js fkOf 760줄): FK 제약 이름 · ‘FK 제외’ · ‘FK 누락’(이유 툴팁).
 * 판정(물리 FK 성립 · 명명 규칙 이름)은 406c 확장(relations/register)이 넣는다 — 캔버스는 값만 그린다. 바뀌면 구독한 선이 다시 그린다.
 */
import { useSyncExternalStore } from 'react';
import type { RelationSnap } from '@neodb/model-doc';

export interface EdgeFk {
  st: 'ok' | 'ex' | 'miss';
  /** ok일 때 FK 제약 이름 */
  name: string;
  /** 제외 사유 · 누락 이유(툴팁) */
  why: string;
}
export type EdgeFkOf = (r: RelationSnap) => EdgeFk | null;

/** 순수 판정 — noFk(제외 사유)가 먼저, 다음이 누락 이유, 둘 다 없으면 제약 이름(이름을 못 만들면 누락) */
export function edgeFkOf(r: RelationSnap, missing: string | null, name: string | null): EdgeFk | null {
  if (r.kind === 'mn') return null;
  if (r.noFk) return { st: 'ex', name: '', why: r.noFk };
  if (missing) return { st: 'miss', name: '', why: missing };
  return name ? { st: 'ok', name, why: '' } : { st: 'miss', name: '', why: 'FK 제약 이름을 만들 수 없습니다' };
}
export const edgeFkText = (f: EdgeFk): string => (f.st === 'ok' ? f.name : f.st === 'ex' ? 'FK 제외' : 'FK 누락');

const none: EdgeFkOf = () => null;
let cur: EdgeFkOf = none;
const subs = new Set<() => void>();
export function setEdgeFk(f: EdgeFkOf | null) {
  const next = f ?? none;
  if (next === cur) return;
  cur = next;
  subs.forEach((s) => s());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const get = () => cur;
export const useEdgeFk = (): EdgeFkOf => useSyncExternalStore(subscribe, get, get);
