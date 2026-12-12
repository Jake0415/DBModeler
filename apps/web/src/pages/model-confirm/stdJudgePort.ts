/**
 * 화면 모델 검증의 표준 판정 입력(T-P2-G6F02 · 조정자 판정 msg_e4726b63b1fb) — 서버 판정 투영(std-align 목록 GET)을 StdJudgeMap으로 바꿔
 * modelCheck judge로 넘긴다. 화면에 사전이 없어 rules stdJudge를 직접 부르지 않는다(D-048 — 판정은 서버 투영이 원본).
 * 문서의 표준 표시 가운데 문서만으로 확정되는 것은 즉시 반영한다(투영이 다시 만들어지기 전에도): 속성 s = ex + 사유 → 예외 · s = na → 비대상 ·
 * 엔터티 reqDoc → 용어 신청 중(목업 e.st — 물리명이 없으면 어느 쪽이든 막음, 이유 문구만 다름).
 * s = req + reqDoc(용어 신청 연결)는 덮지 않는다(TPG6F02-01 · D-057) — 서버가 그 문서의 항목(종류 · 이름 · 반려)을 확인한 투영 판정을 그대로 쓴다.
 * 신청 가부에는 지금 저장 순번과 맞고 끝까지 읽은 판정만 쓴다(judgeStateOf — TPG6F02-02). 그 밖은 ‘판정 없음’(다시 조회).
 */
import type { ApiClient, ApiResult } from '@neodb/api-client';
import type { StdAttrJudge, StdJudgeMap } from '@neodb/rules';
import type { ModelCheckItems } from './modelCheckPort';

/** 투영 한 행 중 판정에 쓰는 칸(조각 StdAlignRow) */
export interface JudgeRow {
  itemId: string;
  kind: 'entity' | 'attr';
  entityId: string;
  st: string;
  code: string;
  cand: string | null;
  s: StdAttrJudge['s'];
  gone: boolean;
  xt: string | null;
}
export interface JudgeList {
  head: { state: 'building' | 'fresh' | 'stale' | 'failed'; basis: { srcSeq: number | null } | null; stale: boolean };
  items: JudgeRow[];
  nextCursor: string | null;
  /** 끝까지 읽었나 — 쪽 한도(20쪽) 뒤에도 커서가 남으면 false(TPG6F02-02) */
  complete?: boolean;
}

const own = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;

/** 투영 행 → StdJudgeMap(rules stdJudgeMap과 같은 꼴 — cand는 승인 대기 · 후보 단어만, W-UNREG는 넘기지 않음) */
export function judgeMapOf(rows: readonly JudgeRow[]): StdJudgeMap {
  const attrs = own<StdAttrJudge>();
  const byEnt = own<Record<string, StdAttrJudge>>();
  const entities = own<{ req: boolean }>();
  for (const r of rows) {
    if (r.kind === 'entity') {
      entities[r.entityId] = { req: r.st === 'req' };
      continue;
    }
    const j: StdAttrJudge = { s: r.s };
    if (r.gone) j.gone = true;
    if (r.cand && r.code !== 'W-UNREG') j.cand = r.cand;
    if (r.xt) j.xt = r.xt;
    attrs[r.itemId] = j;
    (byEnt[r.entityId] ??= own<StdAttrJudge>())[r.itemId] = j;
  }
  return { attrs, entities, byEnt };
}

/** 문서 표시를 판정 위에 덮는다 — 예외(사유 있음) · 비대상만 바로. 용어 신청 연결(req)은 투영 판정 그대로(TPG6F02-01) */
export function overlayDoc(map: StdJudgeMap, items: ModelCheckItems, gone?: ReadonlySet<string>): StdJudgeMap {
  const byEnt = own<Record<string, StdAttrJudge>>();
  const attrs = own<StdAttrJudge>();
  const entities = own<{ req: boolean }>();
  for (const [k, v] of Object.entries(map.entities)) entities[k] = v;
  for (const e of items.entities) {
    if (e.ref) continue;
    if (e.reqDoc && e.phys.trim() === '') entities[e.id] = { req: true };
    const src = map.byEnt?.[e.id];
    const out = own<StdAttrJudge>();
    for (const a of e.attrs) {
      const base = src?.[a.id] ?? map.attrs[a.id];
      const mark: StdAttrJudge['s'] | null = a.s === 'ex' && a.exReason?.trim() ? 'ex' : a.s === 'na' ? 'na' : null;
      // gone = 사전에서 삭제된 용어(dict-links — BH-model-536): 표준으로 연결된 속성이면 투영이 따라오기 전에도 연결 끊김
      const j: StdAttrJudge | undefined = mark ? { s: mark } : a.s === 'ok' && gone?.has(a.name) ? { ...base, s: 'ok', gone: true } : base;
      if (!j) continue;
      out[a.id] = j;
      attrs[a.id] = j;
    }
    byEnt[e.id] = out;
  }
  return { attrs, entities, byEnt };
}

/** 투영이 아직 지금 작업본을 따라오지 못했나(다시 읽을까) — 만드는 중 · 세대 대기 · 원본 순번이 화면 저장 순번보다 낮음 */
export function judgeBehind(l: JudgeList | null | undefined, serverSeq: number): boolean {
  if (!l) return false;
  if (l.head.state === 'building' || l.head.state === 'stale' || l.head.stale) return true;
  const seq = l.head.basis?.srcSeq;
  // 원본 순번이 없으면 judgeStateOf가 pending(기다림)으로 보므로 다시 읽는다 — 읽지 않으면 기다림이 풀리지 않는다(F-1280)
  return seq == null || seq < serverSeq;
}

/** 판정 상태 — ready만 신청 가부에 쓴다. pending = 따라오는 중(다시 읽으면 됨) · failed = 읽지 못함 · 끝까지 못 읽음 */
export type JudgeState = 'ready' | 'pending' | 'failed';
export function judgeStateOf(l: JudgeList | null | undefined, serverSeq: number): JudgeState {
  if (!l || l.complete === false) return 'failed';
  if (l.head.state !== 'fresh' || l.head.stale) return 'pending';
  const seq = l.head.basis?.srcSeq;
  return seq != null && seq >= serverSeq ? 'ready' : 'pending';
}

/** 신청 직전에 판정이 따라오기를 기다리는 횟수 · 간격(시험이 줄인다) */
/** 패널이 닫혀 있을 때 판정 다시 읽기 — 저장이 이만큼 멎은 뒤 한 번(F-688 ②) */
export const JUDGE_IDLE_MS = 3000;
export const JUDGE_WAIT = { tries: 4, ms: 1500 };

/** 투영 목록 전체(최대 20쪽 — 커서가 남으면 complete = false) — 읽지 못하거나 투영이 실패면 null */
export async function fetchJudge(api: ApiClient, areaId: string, ver: number, signal?: AbortSignal): Promise<JudgeList | null> {
  const items: JudgeRow[] = [];
  let cursor: string | null = null;
  let head: JudgeList['head'] | null = null;
  for (let i = 0; i < 20; i++) {
    const r: ApiResult<JudgeList> = await api.request<JudgeList>('GET', '/api/v1/areas/{areaId}/versions/{ver}/std-align', {
      path: { areaId, ver },
      query: { limit: 500, ...(cursor ? { cursor } : {}) },
      ...(signal ? { signal } : {}),
    });
    if (!r.ok) return null;
    head ??= r.data.head;
    items.push(...r.data.items);
    cursor = r.data.nextCursor;
    if (!cursor) break;
  }
  if (!head || head.state === 'failed') return null;
  return { head, items, nextCursor: cursor, complete: !cursor };
}
