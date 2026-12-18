/**
 * 물리 기준(T-P3-015a — BH-model-500 · 501 · 508 · 525, 목업 app.js 1973 ~ 2016 syncDiff · physicalModel, model.html 2634 ~ 2643 · 2764)의 순수 함수와 호출.
 * 문서 pm(model-doc PhysBasis)은 해시만 갖는다 — 본문은 GET phys-basis로 읽어(loadPhysBasis) 논리 변경 대기(syncListOf)와 물리 보기(physItems)를 만든다.
 */
import * as Y from 'yjs';
import { physModelOf, toDdlExtra, viewsMap, type AttrSnap, type EntitySnap, type LiveItems, type RelationSnap } from '@neodb/model-doc';
import { syncDiff, type ModelCheckModel, type SyncDiffItem } from '@neodb/rules';
import type { ApiClient } from '@neodb/api-client';
import { actorRefused } from '../../../session/actor';
import { failureSentence } from '../../../session/failure';

/** 마지막 [물리에 반영] 본문 — model-doc Snapshot 가운데 물리 모델에 쓰는 칸 */
export interface PhysBase {
  entities: readonly EntitySnap[];
  relations: readonly RelationSnap[];
}
type Model = Pick<LiveItems, 'entities' | 'relations'>;

/** rules modelCheck opts.phys 입력 */
export const physCheckModel = (b: PhysBase): ModelCheckModel => physModelOf(b) as unknown as ModelCheckModel;

/** 물리에 반영하지 않은 논리 변경 — 기준이 없으면 0건 */
export function syncListOf(items: Model, base: PhysBase | null): SyncDiffItem[] {
  if (!base) return [];
  return syncDiff({ entities: items.entities, relations: items.relations, extra: toDdlExtra(items) } as unknown as ModelCheckModel, physCheckModel(base));
}

/** 띠 글(목업 2638) — 굵은 머리 · 나머지 */
export function pendingText(list: readonly SyncDiffItem[]): [string, string] {
  const n = (k: SyncDiffItem['kind']) => list.filter((d) => d.kind === k).length;
  const kinds = ([['엔터티', n('E')], ['속성', n('A')], ['관계', n('R')]] as const).filter(([, c]) => c).map(([t, c]) => `${t} ${c}`);
  return [`논리 변경 ${list.length}건 대기`, ` — 물리에 자동 반영하지 않습니다(${kinds.join(' · ')}). 반영 전에는 확정 신청이 막힙니다.`];
}

export interface PhysItems {
  /** 물리 보기에 그릴 것(마지막 반영 모델) */
  items: LiveItems;
  /** 엔터티 id → 논리에서 바뀐(반영 전 값을 그리는) 속성 id */
  pendAttrs: ReadonlyMap<string, ReadonlySet<string>>;
  /** 엔터티 id → 논리에서 지운 속성 id(삭제 대기) */
  ghostAttrs: ReadonlyMap<string, ReadonlySet<string>>;
  /** 논리에서 지운 엔터티 · 관계(삭제 대기) */
  ghostEnts: EntitySnap[];
  ghostRels: RelationSnap[];
}

/** 속성의 물리를 정하는 칸(목업 SIG_A) — 반영 전에는 기준 값 */
const SIG = ['name', 'phys', 'type', 'len', 'scale', 'pk', 'nn', 'defaultValue'] as const;
const sig = (a: AttrSnap) => Object.fromEntries(SIG.map((k) => [k, a[k]]));
/** 왼쪽 호박색 줄(목업 nodeHTML pend)로 볼 칸 — 기본값은 빼고 */
const pended = (a: AttrSnap, b: AttrSnap) => SIG.some((k) => k !== 'defaultValue' && a[k] !== b[k]);
const sameSig = (a: AttrSnap, b: AttrSnap) => SIG.every((k) => a[k] === b[k]);

/** 지금 논리 모델 + 기준 → 물리 보기(목업 physicalModel · physEntity · physGhosts) */
export function physItems(now: LiveItems, base: PhysBase): PhysItems {
  const own = base.entities.filter((e) => !e.ref);
  const pe = new Map(own.map((e) => [e.id, e])), pr = new Map(base.relations.map((r) => [r.id, r]));
  const pendAttrs = new Map<string, Set<string>>(), ghostAttrs = new Map<string, Set<string>>();
  const put = (m: Map<string, Set<string>>, eid: string, aid: string) => m.set(eid, (m.get(eid) ?? new Set()).add(aid));
  const entities: EntitySnap[] = [];
  for (const e of now.entities) {
    if (e.ref) {
      entities.push(e);
      continue;
    }
    const b = pe.get(e.id);
    if (!b) continue; // 논리에서 추가 — 반영 전에는 물리에 없음
    const cur = new Map(e.attrs.map((a) => [a.id, a]));
    const attrs = b.attrs.map((x) => {
      const a = cur.get(x.id);
      if (!a) {
        put(ghostAttrs, e.id, x.id);
        return x;
      }
      if (pended(a, x)) put(pendAttrs, e.id, x.id);
      return sameSig(a, x) ? a : ({ ...a, ...sig(x) } as AttrSnap);
    });
    const same = attrs.length === e.attrs.length && attrs.every((a, i) => a === e.attrs[i]) && e.name === b.name && e.phys === b.phys && JSON.stringify(e.uks ?? []) === JSON.stringify(b.uks ?? []);
    if (same) entities.push(e);
    else {
      const { uks: _uks, ...rest } = e;
      entities.push({ ...rest, name: b.name, phys: b.phys, attrs, ...(b.uks ? { uks: b.uks } : {}) });
    }
  }
  const ids = new Set(now.entities.map((e) => e.id)), rids = new Set(now.relations.map((r) => r.id));
  return {
    items: { ...now, entities, relations: now.relations.filter((r) => pr.has(r.id)).map((r) => ({ ...r, ...pr.get(r.id)! })) },
    pendAttrs,
    ghostAttrs,
    ghostEnts: own.filter((e) => !ids.has(e.id)),
    ghostRels: base.relations.filter((r) => !rids.has(r.id)),
  };
}

/** 삭제 대기 테이블의 자리(목업 ghostPlace) — 물리 · 전체 보기는 늘, 사용자 보기는 지울 때 그 보기에 놓여 있던 것만(지워도 보기의 자리는 남아 있다) */
export function ghostPlace(doc: Y.Doc, viewId: string, id: string): { x: number; y: number } | null {
  const at = (v: string) => {
    const pos = viewsMap(doc).get(v)?.get('pos');
    const p = pos instanceof Y.Map ? (pos.get(id) as { x?: unknown; y?: unknown } | undefined) : undefined;
    return p && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : null;
  };
  if (viewId === 'phys') return at('phys') ?? at('all') ?? { x: 60, y: 60 };
  if (viewId === 'all') return at('all') ?? { x: 60, y: 60 };
  return at(viewId);
}

/* ---------- 서버 ---------- */
export async function loadPhysBasis(api: ApiClient, areaId: string, ver: number, hash: string, signal?: AbortSignal): Promise<PhysBase> {
  const r = await api.call('modelVersionsGetPhysBasis', { path: { areaId, ver }, ...(signal ? { signal } : {}) });
  if (!r.ok) throw new Error(r.error.message);
  // 문서 pm과 다른 기준(그사이 또 바뀜)은 쓰지 않는다 — 다시 읽기
  if (r.data.basis?.hash !== hash || !r.data.model) throw new Error('물리 기준이 바뀌었습니다');
  return r.data.model as unknown as PhysBase;
}

/**
 * 이 버전에 이미 저장된 기준(해시 · 본문) — 기준 없음 null · 읽지 못함(오류 · 취소) undefined.
 * 처음 기준 요청이 기한을 넘긴 뒤 서버 저장은 끝났을 수 있어 [다시 불러오기]가 새 요청 전에 확인한다(TP6G6R1-01).
 * 본문은 지금 문서와 대조하는 데 쓴다 — 본문 없이 온 기준은 model null(TP6G6R1-RR1-01)
 */
export async function savedPhysBasis(api: ApiClient, areaId: string, ver: number, signal?: AbortSignal): Promise<{ hash: string; model: PhysBase | null } | null | undefined> {
  try {
    const r = await api.call('modelVersionsGetPhysBasis', { path: { areaId, ver }, ...(signal ? { signal } : {}) });
    if (!r.ok) return undefined;
    return r.data.basis ? { hash: r.data.basis.hash, model: (r.data.model as unknown as PhysBase | null) ?? null } : null;
  } catch {
    return undefined;
  }
}

/** text null = 화면이 알리지 않음(행위자 거절 — 셸이 안내) */
export type ReflectResult = { ok: true; hash: string | null; seq: number; same: boolean } | { ok: false; text: string | null };
/**
 * 반영 응답의 순번을 ‘내가 확인한 순번’으로 삼을 수 있나 — 내 쓰기가 known 바로 다음일 때만.
 * 사이에 남의 저장이 끼었거나, 쓰기가 없던 응답(same — 그 순번은 남의 저장)이면 null: 확정 신청이 ‘그사이 바뀜’으로 막혀야 한다(TP315A-02).
 */
export const adoptSeq = (r: ReflectResult, known: number): number | null => (r.ok && !r.same && r.seq === known + 1 ? r.seq : null);
export const BASIS_CHANGED = '그사이 다른 사람이 물리에 반영했습니다 — 최신 상태를 확인한 뒤 다시 하세요';

/** [물리에 반영] · 실행 취소(undoTo — null = 반영 전) */
export async function reflectPhys(api: ApiClient, areaId: string, ver: number, expectHash: string | null, undoTo?: string | null, signal?: AbortSignal): Promise<ReflectResult> {
  const r = await api.call('modelVersionsReflectPhys', { path: { areaId, ver }, body: { expectHash, ...(undoTo !== undefined ? { undoTo } : {}) }, ...(signal ? { signal } : {}) });
  if (r.ok) return { ok: true, hash: r.data.basis?.hash ?? null, seq: r.data.seq, same: r.data.same };
  if (actorRefused(r)) return { ok: false, text: null };
  if (r.error.code === 'CONFLICT_STALE_REVISION') return { ok: false, text: BASIS_CHANGED };
  return { ok: false, text: failureSentence('물리에 반영하지 않았습니다', r.status > 0 && r.status < 500 ? r.error : undefined) };
}

/* ---------- 기준 잡기 ---------- */
/**
 * 처음 기준(목업 2764 ‘사본에 물리 모델이 없으면 지금과 같은 것으로 시작’) — 기준이 없는 작업 버전을 편집할 수 있는 사람이 열면 지금 저장본을 기준으로 삼는다.
 * 작업 완료 버전은 건드리지 않는다(반영 RPC가 작성 상태를 ‘작업 중’으로 적는다). 작성 기록이 없는 버전(가져온 직후 · 첫 저장 전)은 잡는다 —
 * 목업 2924 ‘물리 모델 없이 연 작업본은 동기화된 상태로 시작’: 그러지 않으면 가져온 뒤 첫 편집이 기준에 섞여 물리 반영 대기로 잡히지 않는다(TP6R03-01).
 * 이 경우 반영 RPC가 그 버전을 ‘작업 중’으로 적는다(가져오기 = 작업 시작). 내용 없는 새 영역(ents 0)은 그대로 둔다.
 */
export const canStartBasis = (i: { editable: boolean; work: string | null; hash: string | null; ents: number; online: boolean; waiting: boolean }): boolean =>
  i.editable && i.work !== 'done' && i.hash === null && i.ents > 0 && i.online && !i.waiting;

/**
 * 물리 · 통합 보기에서 한 내 편집은 물리 편집이다(목업 686 — 기준도 함께 옮김). 기준은 저장본 통째로만 옮길 수 있어(계약)
 * 대기 중인 논리 변경이 없고 내 편집만 있을 때 저장 뒤 기준을 다시 잡는다. 그 밖에는 논리 변경처럼 대기로 남는다.
 */
export interface Take {
  take: boolean;
}
export const autoTake = {
  start: (): Take => ({ take: false }),
  /** pending = 이 편집 전의 대기 수 */
  edit: (t: Take, e: { local: boolean; layout: 'L' | 'P' | 'A'; pending: number }): Take => ({ take: e.local && e.layout !== 'L' && (t.take || e.pending === 0) }),
};
