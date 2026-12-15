// 자동 배치 반영 · 한 번에 되돌리기(T-P5-103 · DG-R02 · 목업 model.html 자동 배치 [적용] · Ctrl+Z).
// - applyAutoLayout: 자동 배치 결과 좌표를 갱신 하나로 쓴다 — collab이 그 갱신 하나를 저장 · 방송하므로 접속 중인 모든 사람에게 한 번에 같이 반영된다.
// - createModelUndo: 이 사람(origin)의 편집만 되돌리는 Y.UndoManager. step(fn) 안의 쓰기는 몇 번이든 되돌리기 한 단계 — 자동 배치 · 참조 가져오기가
//   각각 Ctrl+Z 한 번에 통째로 돌아간다. 엔터티 영역 이동은 서버 묶음(collab move_*)이라 이 사람의 되돌리기 대상이 아니다(계약: 실행 취소 경계 —
//   되돌리려면 대상 영역에서 다시 옮긴다). 화면은 이동 묶음 알림을 받으면 clear()로 경계를 만든다.
import * as Y from 'yjs';
import { entitiesMap, viewsMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { RESERVED_VIEWS } from './edits.js';
import { isLive } from './snapshot.js';
import { TOP } from './schema.js';

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * 자동 배치 결과 반영 — 살아 있는 엔터티의 좌표만(정수로 반올림), 같은 자리는 쓰지 않는다. 바뀐 엔터티가 있으면 갱신 하나, 없으면 갱신 없음.
 * 보기가 없으면 던진다(예약 보기 ‘전체’ · ‘물리’는 없으면 같은 갱신에서 만든다). 돌려준 값 = 좌표가 바뀐 엔터티 수.
 */
export function applyAutoLayout(doc: Y.Doc, viewId: string, positions: ReadonlyMap<string, { x: number; y: number }>, origin?: unknown): number {
  const v = viewsMap(doc).get(viewId);
  const reserved = Object.prototype.hasOwnProperty.call(RESERVED_VIEWS, viewId);
  if (!(v instanceof Y.Map) && !reserved) throw new Error(`보기 ${viewId}가 없습니다`);
  if (v instanceof Y.Map && !isLive(v)) throw new Error(`보기 ${viewId}를 지웠습니다`);
  const cur = v instanceof Y.Map ? (v.get('pos') as Y.Map<{ x: number; y: number }>) : null;
  const todo: Array<[string, { x: number; y: number }]> = [];
  for (const [id, p] of positions) {
    if (!p || !fin(p.x) || !fin(p.y) || !isLive(entitiesMap(doc).get(id))) continue;
    const q = { x: Math.round(p.x), y: Math.round(p.y) };
    const c = cur?.get(id);
    if (!c || c.x !== q.x || c.y !== q.y) todo.push([id, q]);
  }
  if (!todo.length) return 0;
  transactAtomic(doc, (w) => {
    let m = viewsMap(w).get(viewId);
    if (!(m instanceof Y.Map)) {
      m = new Y.Map<unknown>();
      m.set('id', viewId); m.set('name', RESERVED_VIEWS[viewId]); m.set('imp', null); m.set('pos', new Y.Map());
      viewsMap(w).set(viewId, m);
    }
    const pos = m.get('pos') as Y.Map<{ x: number; y: number }>;
    for (const [id, q] of todo) pos.set(id, q);
  }, origin);
  return todo.length;
}

export interface ModelUndoOptions {
  /** 이 사람의 편집 출처(화면이 쓰기 함수에 넘기는 origin) — 이 출처의 트랜잭션만 되돌린다 */
  origin: unknown;
  /** 이어진 편집을 한 단계로 합치는 간격(ms, 기본 500 — Y.UndoManager 기본) */
  captureTimeout?: number;
}

export interface ModelUndo {
  /** Ctrl+Z — 되돌렸나 */
  undo(): boolean;
  /** Ctrl+Y · Ctrl+Shift+Z — 다시 했나 */
  redo(): boolean;
  /** fn 안의 쓰기를 되돌리기 한 단계로(앞뒤 편집과 합치지 않는다). fn이 던져도 단계 경계는 남는다 */
  step<T>(fn: () => T): T;
  canUndo(): boolean;
  canRedo(): boolean;
  /** 되돌리기 · 다시 하기 목록 비우기 — 서버 묶음(이동 · 가져오기 등)의 실행 취소 경계 */
  clear(): void;
  destroy(): void;
  readonly manager: Y.UndoManager;
}

/** 이 사람의 편집만 되돌리는 되돌리기 관리자 — 범위 = 문서 최상위 맵 전부(meta 제외) */
export function createModelUndo(doc: Y.Doc, opts: ModelUndoOptions): ModelUndo {
  const scope = TOP.filter((t) => t !== 'meta').map((t) => doc.getMap(t));
  const um = new Y.UndoManager(scope, { trackedOrigins: new Set([opts.origin]), captureTimeout: opts.captureTimeout ?? 500 });
  return {
    undo: () => um.undo() !== null,
    redo: () => um.redo() !== null,
    step<T>(fn: () => T): T {
      const keep = um.captureTimeout;
      um.stopCapturing();
      um.captureTimeout = Number.MAX_SAFE_INTEGER;
      try {
        return fn();
      } finally {
        um.captureTimeout = keep;
        um.stopCapturing();
      }
    },
    canUndo: () => um.canUndo(),
    canRedo: () => um.canRedo(),
    clear: () => um.clear(),
    destroy: () => um.destroy(),
    manager: um,
  };
}
