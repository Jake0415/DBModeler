/**
 * 작업본 기록 포트(T-P2-406r · 406r2 — BH-model-519 ~ 524 · W-4 · W-5 · D-051 · D-053).
 * 화면은 이 포트로만 만난다. 실제 포트(apiCheckpointPort — 406kb API)는 앱 시작(main.tsx)에서 설치하고, 없으면(null) 더 보기 › 작업본 기록 · 패널 탭을 숨긴다(D-051).
 *   list(area, ver) → 시점 요약(새 것부터, 끝에 확정본)
 *   get(area, ver, id) → 시점 문서 + 비교 기준 순번(baseSeq) + 그 시점 뒤 항목별 변경자. 없으면 null(404), 그 밖의 실패는 CheckpointError(목업 문구)
 *   restore(요청) → 실제 포트는 서버(collab 묶음 checkpoint_restore)가 문서를 바꾼다 — 화면은 공동 편집 갱신으로 반영하고 로컬에서 흉내 내지 않는다.
 *     가짜 포트(memoryCheckpointPort — 단위 시험용)만 로컬 checkpointApply로 흉내낸다.
 * 비교 · 종속 규칙은 서버와 같은 model-doc checkpointDiff · checkpointPick · defaultPick(D-053 ③ — 규칙이 다르면 409가 계속 남는다).
 * 비교 창(CompareDialog)은 web Row 꼴을 그리므로 historyCompare가 행을 옮기고, 체크 맞추기(pick)는 checkpointPick을 그대로 쓴다.
 */
import * as Y from 'yjs';
import { MODEL_CHECKPOINT_LISTED, type ModelCheckpointListed } from '@neodb/domain';
import { allPick, canonicalize, checkpointApply, checkpointDiff, checkpointPick, defaultPick, entitiesMap,liveItems, memosMap, newId, relationsMap, viewsMap, type CheckpointRow, type LiveItems, type Snapshot } from '@neodb/model-doc';
import type { Row } from '../recover/compare';
import { docItems, type ItemKind } from '../recover/items';

export type CheckpointKind = ModelCheckpointListed | 'confirmed';
export const CHECKPOINT_KIND_LABEL: Record<CheckpointKind, string> = {
  before_import: '가져오기 직전',
  before_bulk: '일괄 적용 직전',
  before_restore: '되돌리기 직전',
  daily_first: '하루 첫 저장',
  manual: '이름 붙인 시점',
  confirmed: '확정본',
};
export interface CheckpointMeta {
  id: string;
  kind: CheckpointKind;
  /** 종류 배지 — 확정본은 ‘v<n> 확정본’ */
  kindLabel: string;
  label: string;
  at: string | null;
  by: string | null;
  byName: string | null;
  /** 엔터티 · 속성 · 관계 수 — 서버가 세지 못한 시점이면 null */
  n: { E: number; A: number; R: number } | null;
}
export interface CheckpointUser {
  id: string;
  /** 지운 사용자 = null */
  name: string | null;
}
export interface Checkpoint extends CheckpointMeta {
  doc: Snapshot;
  /** 비교할 때 본 작업본 순번(406kb changes.toSeq) — 되돌리기 baseSeq(그 뒤 남이 바꾼 항목이 겹치면 409) */
  baseSeq: number;
  /** 그 시점 뒤 항목을 바꾼 사람(item_changes 키 → 사람, 처음 바꾼 순서) — ‘남이 바꿈’ 판정(BH-model-520) */
  changes: ReadonlyMap<string, readonly CheckpointUser[]>;
}
export interface RestoreReq {
  area: string;
  ver: number;
  cp: Checkpoint;
  /** 보낼 baseSeq — 비교를 만들 때 잡은 collab 반영 순번(세션 appliedSeq — F-624 · T-P2-406s). HTTP toSeq가 아니다 */
  baseSeq: number;
  /** 종속 규칙으로 맞춘 행 키 | 'all'(전체 되돌리기 — 두 번 확인 뒤, 남이 바꾼 항목까지) */
  keys: readonly string[] | 'all';
  /** 지금 문서 — 가짜 포트만 쓴다(실제 포트는 서버가 바꾼다) */
  doc: Y.Doc;
  by: string;
  origin?: unknown;
}
/** n = 바뀐 항목 수 · why = 창에 남길 문구 · again = 그사이 저장본이 바뀜(다시 읽어 비교해 보여 주고 멈춤 — BH-model-521) · plan = 409 RESTORE_PLAN_CHANGED */
/** quiet = 행위자 거절 — 셸이 안내하므로 화면은 why를 보이지 않는다(TP3003-02) */
export type RestoreResult = { ok: true; n: number } | { ok: false; why: string; again?: boolean; plan?: boolean; quiet?: true };

/** 반영 순번을 아직 모를 때(첫 seq 알림 전 · 새 provider) 되돌리기를 흐리게 하는 이유 — 목업에 맞는 문구가 없어 정함(F-624) */
export const RESTORE_SYNCING = '동기화 중이라 되돌릴 수 없습니다';
/** baseSeq를 toSeq보다 낮춰 보냈는데 409 저장본 바뀜이면 — 문구는 F-622와 함께 정리 */
export const PLAN_CHANGED_LAGGING = '다른 사람 편집을 아직 받지 못했을 수 있습니다 — 잠시 뒤 다시 하세요';
/** 목록 · 조회 실패(403 · 5xx 등) — message = 목업 문구 */
export class CheckpointError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'CheckpointError';
  }
}
export interface CheckpointPort {
  list(area: string, ver: number): Promise<CheckpointMeta[]>;
  get(area: string, ver: number, id: string): Promise<Checkpoint | null>;
  restore(req: RestoreReq): Promise<RestoreResult>;
}

export const countOf = (s: LiveItems) => ({ E: s.entities.length, A: s.entities.reduce((n, e) => n + e.attrs.length, 0), R: s.relations.length });
/** 지운 사용자 표시 */
export const GONE_USER = '(지운 사용자)';
/** 고른 것이 아무것도 바뀌지 않음(가짜 포트 · 서버 rejected) */
export const NOTHING_RESTORED = '되돌린 항목이 없습니다 — 대상이 지금 작업본에 없습니다';

/* ---------- 시점 비교(서버와 같은 규칙) ---------- */
const KIND: Record<CheckpointRow['kind'], ItemKind> = { entity: 'E', attr: 'A', relation: 'R', memo: 'M', view: 'V', layout: 'P' };
const OP: Record<CheckpointRow['op'], Row['op']> = { revive: 'add', del: 'del', set: 'mod', cover: 'mod' };

export interface HistoryCompare {
  /** 서버와 같은 비교 행 */
  cpRows: CheckpointRow[];
  /** 비교 창 행 — 남이 바꿈 · 지운 항목에 보관된 값이 더 나중이면 기본 해제(both) */
  rows: Row[];
  /** 기본 선택(defaultPick — 남이 바꾼 행과 그에 딸린 행 해제) */
  initial: string[];
  /** 체크 맞추기 — checkpointPick 그대로 */
  pick(keys: Iterable<string>, lone: readonly string[]): { keys: string[]; notes: Record<string, string> };
  /** 행 키 → 비교 설명에 보이는 것의 서명(종류 · 이름 · 칸 · 그 시점 값 · 지금 값) — 다시 비교할 때 선택 이어받기 판정(TP2406r2-R1-03) */
  sigs: ReadonlyMap<string, string>;
}

/** 시점 ↔ 지금 문서(지운 항목 포함) 비교 — me의 변경은 ‘남이 바꿈’이 아니다 */
export function historyCompare(cp: Checkpoint, doc: Y.Doc, me: string): HistoryCompare {
  const changes = new Map<string, { users: string[] }>();
  const names = new Map<string, string>();
  for (const [k, us] of cp.changes) {
    changes.set(k, { users: us.map((u) => u.id) });
    for (const u of us) names.set(u.id, u.name ?? GONE_USER);
  }
  const cpRows = checkpointDiff(cp.doc, doc, { changes, me });
  const rows: Row[] = cpRows.map((r) => ({
    key: r.key,
    kind: KIND[r.kind],
    op: OP[r.op],
    name: r.name,
    nowName: null,
    both: r.other || r.keep,
    dead: r.dead,
    of: r.of,
    need: r.need,
    group: null,
    guard: [],
    guardIds: [],
    fields: r.fields,
    base: null,
    to: null,
    now: null,
    ...(r.other ? { by: r.by.map((id) => names.get(id) ?? GONE_USER) } : {}),
    ...(r.keep ? { keep: true } : {}),
    ...(r.op === 'cover' ? { cover: true } : {}),
  }));
  return {
    cpRows,
    rows,
    sigs: rowSigs(cpRows, cp.doc, doc),
    initial: defaultPick(cpRows),
    pick: (keys, lone) => {
      const fx = checkpointPick(cpRows, [...keys], { lone });
      return { keys: fx.keys, notes: fx.notes };
    },
  };
}

/**
 * 다시 비교한 창의 처음 선택(TP2406r2-04 · 목업 model.html cpCompare 2535 ~ 2537) — 비교 결과가 그대로인 행은 이전 선택(수동 해제 포함)을 잇고,
 * 달라진 행과 그 행에 딸린 행만 기본 선택부터 다시. 직접 고른 ‘관계만 지움’(lone)도 그대로인 행만 잇는다. 결과는 종속 규칙(checkpointPick)으로 맞춘다.
 */
export function carryPick(prev: { sigs: ReadonlyMap<string, string>; keys: readonly string[]; lone: readonly string[] }, next: HistoryCompare): { keys: string[]; lone: string[] } {
  const by = new Map(next.cpRows.map((r) => [r.key, r]));
  // 칸 이름이 같아도 보이는 값(그 시점 값 · 지금 값)이 달라졌으면 달라진 행(R1-03)
  const fresh = (r: CheckpointRow) => prev.sigs.get(r.key) !== next.sigs.get(r.key);
  const moved = (r: CheckpointRow) => fresh(r) || r.of.some((k) => fresh(by.get(k) ?? r));
  const dflt = new Set(next.initial);
  const picked = new Set(prev.keys);
  const want = next.cpRows.filter((r) => (moved(r) ? dflt.has(r.key) : picked.has(r.key))).map((r) => r.key);
  const lone = prev.lone.filter((k) => {
    const r = by.get(k);
    return !!r && !moved(r);
  });
  return { keys: next.pick(want, lone).keys, lone };
}

/**
 * 지운 표시를 걷어 낸 사본의 항목 — 지운 항목의 보관값(지울 때 값). 덮기 행(W:)이 비교에 쓰는 값과 같다(model-doc checkpointDiff allItems).
 * 원본 문서는 건드리지 않는다.
 */
function keptItems(doc: Y.Doc): Record<string, string> {
  const tmp = new Y.Doc();
  try {
    Y.applyUpdate(tmp, Y.encodeStateAsUpdate(doc));
    tmp.transact(() => {
      const undel = (m: unknown): void => {
        if (m instanceof Y.Map && m.get('del') !== undefined) m.delete('del');
      };
      entitiesMap(tmp).forEach((e) => {
        undel(e);
        const am = e instanceof Y.Map ? e.get('attrs') : undefined;
        if (am instanceof Y.Map) am.forEach(undel);
      });
      for (const m of [relationsMap(tmp), viewsMap(tmp), memosMap(tmp)]) m.forEach(undel);
    });
    return docItems(liveItems(tmp));
  } finally {
    tmp.destroy();
  }
}

/**
 * 행 서명 — 종류 · 남이 바꿈 · 보관값 · 대상 없음 · 이름 · 칸 + 그 시점 값 · 지금 값.
 * 덮기 행(W:)의 ‘지금 값’은 살아 있는 항목이 아니라 비교에 쓴 보관값(지운 항목 포함 — 목업 app.js 2271 · model.html 2535, TP2406r2-R1-03).
 * 값은 비교(model-doc checkpointDiff itemsOf)와 같은 정규화 값(canonicalize — 키 정렬 · NFC)으로 — 유니코드 표현만 바뀌어도 선택이 풀리지 않게(F-631).
 */
function rowSigs(rows: readonly CheckpointRow[], cp: Snapshot, doc: Y.Doc): Map<string, string> {
  const canon = (o: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, canonicalize(JSON.parse(v))]));
  const C = canon(docItems(cp)), S = canon(docItems(liveItems(doc)));
  const T = rows.some((r) => r.key.startsWith('W:')) ? canon(keptItems(doc)) : {};
  return new Map(
    rows.map((r) => {
      const w = r.key.startsWith('W:');
      const k = w ? r.key.slice(2) : r.key;
      return [r.key, [r.op, r.other ? 1 : 0, r.keep ? 1 : 0, r.dead ? 1 : 0, r.name, r.fields.join(','), C[k] ?? '', (w ? T[k] : S[k]) ?? ''].join('|')];
    }),
  );
}

/* ---------- 가짜 포트(단위 시험용) ---------- */
const listed = new Set<string>(MODEL_CHECKPOINT_LISTED);

export interface MemoryCheckpoint {
  id: string;
  kind: CheckpointKind;
  at: string | null;
  by: string | null;
  byName: string | null;
  label: string;
  doc: Snapshot;
  baseSeq?: number;
  changes?: ReadonlyMap<string, readonly CheckpointUser[]>;
}
/** 가짜 서버 — restored = 받은 되돌리기 요청(서버와 같은 allPick · checkpointApply로 흉내) */
export function memoryCheckpointPort(seed: MemoryCheckpoint[]): CheckpointPort & { restored: Array<{ keys: string[]; all: boolean }> } {
  const meta = (c: MemoryCheckpoint): Checkpoint => ({
    id: c.id,
    kind: c.kind,
    label: c.label,
    at: c.at,
    by: c.by,
    byName: c.byName,
    doc: c.doc,
    kindLabel: c.kind === 'confirmed' ? c.label : CHECKPOINT_KIND_LABEL[c.kind],
    n: countOf(c.doc),
    baseSeq: c.baseSeq ?? 0,
    changes: c.changes ?? new Map(),
  });
  const auto = () => seed.filter((c) => listed.has(c.kind)).sort((a, b) => ((a.at ?? '') < (b.at ?? '') ? 1 : -1));
  const port = {
    restored: [] as Array<{ keys: string[]; all: boolean }>,
    async list() {
      return [...auto(), ...seed.filter((c) => c.kind === 'confirmed')].map((c): CheckpointMeta => {
        const { doc: _d, baseSeq: _s, changes: _c, ...m } = meta(c);
        return m;
      });
    },
    async get(_area: string, _ver: number, id: string) {
      const c = seed.find((x) => x.id === id);
      return c ? meta(c) : null;
    },
    async restore(req: RestoreReq): Promise<RestoreResult> {
      const all = req.keys === 'all';
      const ks = req.keys === 'all' ? allPick(checkpointDiff(req.cp.doc, req.doc)) : [...req.keys];
      port.restored.push({ keys: ks, all });
      const r = checkpointApply(req.doc, req.cp.doc, ks, { grp: newId(), by: req.by, at: new Date().toISOString() }, req.origin);
      return r.done.length ? { ok: true, n: r.done.length } : { ok: false, why: NOTHING_RESTORED };
    },
  };
  return port;
}

/* ---------- 지금 쓰는 포트 ---------- */
/** 실제 포트 — 앱 시작(main.tsx)이 apiCheckpointPort를 설치한다. 없으면(null) 화면은 작업본 기록을 숨긴다 */
let current: CheckpointPort | null = null;
export const checkpointPort = (): CheckpointPort | null => current;
export function installCheckpointPort(p: CheckpointPort | null): () => void {
  const prev = current;
  current = p;
  return () => {
    current = prev;
  };
}
