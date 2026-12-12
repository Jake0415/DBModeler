/**
 * 열지 않은 영역의 트리 자료(T-P3-706) — 트리에서 펼친(또는 찾는) 영역의 모델을 읽기만 한다.
 * - 확정 · 결재 중: 사본 조회(modelVersionsGetSnapshot) — 볼 수 없으면(404 — §13.2) 직전 확정본, 그것도 없으면 빈 영역.
 * - 작업 중: 작업본은 공동 편집(WS /collab)에만 있다(계약 — edit 사본은 404). 접속자에 보이지 않게(사용자 정보 없이) 잠깐 붙어
 *   한 번 받고 바로 끊는다. 편집은 하지 않는다. 동시에 3개까지.
 * - 준수 표시 · 표준 용어는 서버 판정(std-align)을 입힌다 — 못 읽으면 문서 표시 그대로.
 * 볼 수 있는지는 서버가 정한다 — 여기서 따로 거르지 않는다(R-11).
 */
import type { ApiClient, Area, System } from '@neodb/api-client';
import { liveItems, type LiveItems } from '@neodb/model-doc';
import { judgedKey, withJudged, type Judged } from './objTreeRows';
import type { TreeData } from './treeCmdBus';

const MAX = 3;
const WAIT = 10_000;
let busy = 0;
const queue: Array<() => void> = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (busy >= MAX) await new Promise<void>((r) => queue.push(r));
  busy += 1;
  try {
    return await fn();
  } finally {
    busy -= 1;
    queue.shift()?.();
  }
}

const bodyItems = (b: Record<string, unknown>): LiveItems => ({ entities: [], relations: [], views: [], memos: [], ...(b as Partial<LiveItems>) });

async function snapItems(api: ApiClient, areaId: string, ver: number, signal: AbortSignal, hash?: string): Promise<LiveItems | null> {
  const r = await api.call('modelVersionsGetSnapshot', { path: { areaId, ver }, query: hash ? { hash } : {}, signal });
  if (r.ok) return bodyItems(r.data.body);
  if (r.status === 404) return null;
  throw new Error(r.error.message);
}

/** 작업본(모델 · 지운 항목)을 한 번 읽는다 */
async function workItems(area: Area, uid: string, signal: AbortSignal): Promise<{ it: LiveItems; trash: TreeData['trash'] }> {
  const { countText, delGroups } = await import('../pages/model/trash/groups');
  return withWorkDoc(area, signal, (doc) => ({ it: liveItems(doc), trash: delGroups(doc, { me: uid }).map((g) => ({ grp: g.grp, label: g.label, count: countText(g.n), at: g.at })) }));
}

/** 작업본 모델만 한 번 읽는다(산출물 미리보기 — TP4005-01). 동시에 읽는 수는 트리와 함께 센다 */
export function readWorkItems(area: Area, signal: AbortSignal): Promise<LiveItems> {
  return limited(() => withWorkDoc(area, signal, (doc) => liveItems(doc)));
}

/** 공동 편집 문서에 잠깐 붙어(사용자 정보 없이) 받은 뒤 take로 읽고 바로 끊는다 */
async function withWorkDoc<T>(area: Area, signal: AbortSignal, take: (doc: Parameters<typeof liveItems>[0]) => T): Promise<T> {
  const { collabPort, sessionName } = await import('../pages/model/collabPort');
  if (signal.aborted) throw new Error('aborted');
  const s = collabPort().open(sessionName(area.id, area.version.ver), { systemCode: area.systemCode, area: area.id, ver: area.version.ver }, null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const offs: Array<() => void> = [];
  try {
    await new Promise<void>((res, rej) => {
      const look = () => {
        const st = s.getState();
        if (st.hidden || st.lock) rej(new Error('closed'));
        else if (st.conn === 'online') res();
      };
      timer = setTimeout(() => rej(new Error('timeout')), WAIT);
      const abort = () => rej(new Error('aborted'));
      signal.addEventListener('abort', abort);
      offs.push(() => signal.removeEventListener('abort', abort), s.subscribe(look), s.onEvent((e) => (e.t === 'gone' || e.t === 'login') && rej(new Error(e.t))));
      look();
    });
    return take(s.doc);
  } finally {
    clearTimeout(timer);
    offs.forEach((f) => f());
    s.close();
    s.doc.destroy();
  }
}

/** 서버 판정 — 실패하면 없음(모델 트리와 산출물 작업본 미리보기가 같은 판정을 쓴다 — TP4005-R1) */
export async function judgedOf(api: ApiClient, a: Area, signal: AbortSignal): Promise<Map<string, Judged> | null> {
  const out = new Map<string, Judged>();
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const r = await api.call('stdAlignList', { path: { areaId: a.id, ver: a.version.ver }, query: cursor ? { limit: 500, cursor } : { limit: 500 }, signal }).catch(() => null);
    if (!r?.ok) return null;
    for (const x of r.data.items) if (x.kind === 'attr') out.set(judgedKey(x.entityId, x.itemId), { s: x.s, name: x.name });
    if (!r.data.nextCursor) break;
    cursor = r.data.nextCursor;
  }
  return out;
}

export type AreaModel = Pick<TreeData, 'entities' | 'rels' | 'views' | 'cons' | 'trash'>;
/** 한 사용자 · 한 영역의 자료 전부 */
export const areaModelRoot = (uid: string, areaId: string) => ['shell', 'tree-area', uid, areaId] as const;
export const areaModelKey = (uid: string, a: Area, sys: System | null, basis: TreeBasis) => [...areaModelRoot(uid, a.id), a.version.ver, a.version.state, sys?.rev ?? null, basis?.ver ?? null, basis?.hash ?? null] as const;
/** 읽을 사본(DDL · 산출물 화면이 고른 버전) — null = 영역의 지금 버전 */
export type TreeBasis = NonNullable<TreeData['basis']> | null;

/** sys = 영역의 시스템(물리 제약 이름의 DBMS · 명명 템플릿) */
export function loadAreaModel(api: ApiClient, a: Area, sys: System | null, uid: string, basis: TreeBasis, signal: AbortSignal): Promise<AreaModel> {
  return limited(async () => {
    const model = async (it: LiveItems, judged: Map<string, Judged> | null, trash: TreeData['trash']): Promise<AreaModel> => {
      const [{ viewList }, { treeCons, treeRels }] = await Promise.all([import('../pages/model/views/viewModel'), import('../pages/model/phys/physView')]);
      return { entities: withJudged(it.entities, judged), rels: treeRels(it), views: viewList(it), cons: sys ? treeCons(it, sys) : [], trash };
    };
    if (basis) {
      // 고른 버전을 볼 수 없으면(404) 다른 버전으로 바꿔 보이지 않는다. 준수 표시는 그 사본에 든 것
      const it = await snapItems(api, a.id, basis.ver, signal, basis.hash);
      if (!it) throw new Error('closed');
      return model(it, null, null);
    }
    const v = a.version;
    const edit = v.state === 'edit';
    const { it, trash } = edit
      ? await workItems(a, uid, signal)
      : { it: (await snapItems(api, a.id, v.ver, signal)) ?? (v.baseVer ? await snapItems(api, a.id, v.baseVer, signal) : null) ?? bodyItems({}), trash: null };
    return model(it, it.entities.length ? await judgedOf(api, a, signal) : null, trash);
  });
}
