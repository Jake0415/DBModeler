/**
 * 화면 모델 검증의 표준 판정 입력(T-P2-G6F02 · 조정자 판정 msg_e4726b63b1fb) — 서버 판정 투영(std-align 목록 GET)을 StdJudgeMap으로 바꿔
 * modelCheck judge로 넘긴다. 화면에 사전이 없어 rules stdJudge를 직접 부르지 않는다(D-048 — 판정은 서버 투영이 원본).
 * 문서의 표준 표시는 즉시 반영한다(투영이 다시 만들어지기 전에도 — 목업 modelCheck가 a.s를 그대로 쓰듯): 속성 s = ex + 사유 → 예외 · s = na → 비대상 ·
 * s = req + reqDoc → 신청 중, 엔터티 reqDoc → 용어 신청 중(목업 e.st).
 * 투영이 없거나(실패 · 처음 만드는 중) 읽지 못하면 null — 표준 묶음은 ‘표준 판정 준비 중’(목업에 없는 상태 — 보고).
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

/** 문서 표시를 판정 위에 덮는다 — 예외(사유 있음) · 비대상은 바로, 엔터티 용어 신청 연결은 신청 중으로 */
export function overlayDoc(map: StdJudgeMap, items: ModelCheckItems): StdJudgeMap {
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
      // 신청 중 연결(s = req + reqDoc)도 문서 표시대로 — 반려 · 회수는 신청 직전 확인(ConfirmPanel reqEnded)과 서버 재검사가 막는다
      const mark: StdAttrJudge['s'] | null = a.s === 'ex' && a.exReason?.trim() ? 'ex' : a.s === 'na' ? 'na' : a.s === 'req' && a.reqDoc ? 'req' : null;
      const j: StdAttrJudge | undefined = mark ? { s: mark } : base;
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
  return seq != null && seq < serverSeq;
}

/** 투영 목록 전체(최대 20쪽) — 읽지 못하거나 투영이 실패면 null */
export async function fetchJudge(api: ApiClient, areaId: string, ver: number): Promise<JudgeList | null> {
  const items: JudgeRow[] = [];
  let cursor: string | null = null;
  let head: JudgeList['head'] | null = null;
  for (let i = 0; i < 20; i++) {
    const r: ApiResult<JudgeList> = await api.request<JudgeList>('GET', '/api/v1/areas/{areaId}/versions/{ver}/std-align', {
      path: { areaId, ver },
      query: { limit: 500, ...(cursor ? { cursor } : {}) },
    });
    if (!r.ok) return null;
    head ??= r.data.head;
    items.push(...r.data.items);
    cursor = r.data.nextCursor;
    if (!cursor) break;
  }
  if (!head || head.state === 'failed') return null;
  return { head, items, nextCursor: null };
}
