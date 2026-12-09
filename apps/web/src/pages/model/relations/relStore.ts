/**
 * 406c 화면 상태(모델 화면 한 개 — 열 때 reset) — 관계 종류 · 관계 도구 부모 · 자식 고르기 · 해소 창 · 게이트 A 패널 · 시스템 전체.
 * ModelPage(406)를 덜 고치려고 확장 쪽에 둔다. 값이 바뀌면 구독자(겹침 · 도구 막대)가 다시 그린다.
 */
import { useSyncExternalStore } from 'react';
import type { PlanIssue } from '@neodb/model-doc';
import type { PlanOpts, PlanRow, RelType, Seed } from './relOps';
import type { RelationSnap } from '@neodb/model-doc';
import type { ModelCtx } from '../registry';

export interface DupSpec {
  seeds: Seed[];
  opts: PlanOpts;
  twin: RelationSnap | null;
  /** 팝오버를 붙일 엔터티 · 취소 뒤 초점이 돌아갈 곳(엔터티 id 또는 요소 선택자 '#…') */
  anchor: string;
  back: string;
  cancelLabel: string;
  cancelMsg: string;
  /** 확정 — 적용했으면 null, 문서와 어긋나면 PlanIssue */
  done(rows: PlanRow[]): PlanIssue[] | null;
  cancel?(): void;
}
export interface RelState {
  relType: RelType;
  menu: boolean;
  /** 관계 도구로 고른 부모 */
  parent: string | null;
  /** 키보드 R — 자식 고르기 창의 부모 */
  picker: string | null;
  dup: DupSpec | null;
  /** 게이트 A 점검 패널(아래 단추 글) */
  gate: { label: string; live: boolean } | null;
  /** 이 화면에서 게이트 A 점검을 봤나(다시 묻지 않음 — 339) */
  gateSeen: boolean;
  sys: boolean;
  /** 관계 패널의 지움 확인 띠를 열 관계 */
  relDel: string | null;
  /** 배타 관계 묶기 도구 — 고른 관계선 id(도구가 꺼져 있으면 null — 목업 xorPick) */
  xor: string[] | null;
}
const init = (): RelState => ({ relType: 'nonid', menu: false, parent: null, picker: null, dup: null, gate: null, gateSeen: false, sys: false, relDel: null, xor: null });
let state = init();
const subs = new Set<() => void>();
export const relState = () => state;
export function setRel(p: Partial<RelState>) {
  state = { ...state, ...p };
  subs.forEach((f) => f());
}
export const resetRel = (p: Partial<RelState> = {}) => {
  state = { ...init(), ...p };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useRel = (): RelState => useSyncExternalStore(subscribe, relState, relState);

/* ---------- 쓰기 멈춤(TP2406c-04 · 07) ---------- */
export const DUP_HOLD = { msg: '중복 속성 확인 중입니다 — 창에서 확정하거나 취소한 뒤 하세요', save: '저장 대기 · 중복 속성 확인 중' };
let passing = false;
/** 해소 창의 확정 — 창이 연 멈춤(저장 대기)만 이 호출 동안 푼다(확정 자체는 쓰기). 시스템 전체(조회 전용)는 풀지 않는다(TP2406c-04) */
export function withoutHold<T>(fn: () => T): T {
  passing = true;
  try {
    return fn();
  } finally {
    passing = false;
  }
}
/** 시스템 전체 = 조회 전용 · 해소 창이 열림 = 저장 대기 */
export const holdSource = (sysHold: { msg: string }) => ({
  get: () => (state.sys ? sysHold : state.dup && !passing ? DUP_HOLD : null),
  subscribe,
});

/** 지금 화면 문맥 — 겹침이 그릴 때마다 넣는다(엔터티 클릭 · 선 클릭 가로채기에서 쓴다) */
export const live: { ctx: ModelCtx | null } = { ctx: null };
