/**
 * 계층 자동 배치 — elkjs layered(스파이크 23 §6 ⑤: 별도 작업자(Worker)에서 계산해 편집을 막지 않는다 · [취소] · 보기 전환 때 취소).
 * 엔진은 주입식: 브라우저는 workerEngine()(elk-api + elk-worker), 시험은 elkjs/lib/elk.bundled.js(동기 엔진 — jsdom에는 Worker가 없다).
 * 결과(위치)는 화면이 한 번의 transactAtomic(edits.setPositions)으로 쓴다.
 */
import type { LiveItems } from '@neodb/model-doc';
import { snap, type Layout } from './toFlow';

interface ElkNode {
  id: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  children?: ElkNode[];
  edges?: Array<{ id: string; sources: string[]; targets: string[] }>;
  layoutOptions?: Record<string, string>;
}
export interface LayoutEngine {
  layout(graph: ElkNode): Promise<ElkNode>;
  terminate?(): void;
}

export const CANCELLED = '자동 배치를 취소했습니다';
/** 끝난 토스트(목업 model.html 2363) — 통합 보기(A)는 논리 배치에 저장하고 물리 배치는 그대로라 그 말을 덧붙인다(TP5105-10) */
export const layoutDoneText = (layout: Layout): string =>
  `계층 자동 배치를 적용했습니다${layout === 'A' ? ' · 논리 배치에 저장(물리 배치는 그대로)' : ''} · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기`;

export async function runLayout(
  engine: LayoutEngine,
  items: LiveItems,
  sizeOf: (id: string) => { w: number; h: number },
  signal?: AbortSignal,
): Promise<Map<string, { x: number; y: number }>> {
  const ids = new Set(items.entities.map((e) => e.id));
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '48',
      'elk.layered.spacing.nodeNodeBetweenLayers': '96',
    },
    children: items.entities.map((e) => {
      const s = sizeOf(e.id);
      return { id: e.id, width: s.w, height: s.h };
    }),
    edges: items.relations.filter((r) => ids.has(r.from) && ids.has(r.to) && r.from !== r.to).map((r) => ({ id: r.id, sources: [r.from], targets: [r.to] })),
  };
  const out = await new Promise<ElkNode>((resolve, reject) => {
    const cancel = () => {
      engine.terminate?.();
      reject(new Error(CANCELLED));
    };
    if (signal?.aborted) return cancel();
    signal?.addEventListener('abort', cancel, { once: true });
    engine.layout(graph).then(resolve, reject);
  });
  const pos = new Map<string, { x: number; y: number }>();
  for (const c of out.children ?? []) pos.set(c.id, { x: snap((c.x ?? 0) + 40), y: snap((c.y ?? 0) + 40) });
  return pos;
}

/** 브라우저 엔진 — elk-worker를 별도 작업자로. 취소하면 작업자를 끝낸다(다음 배치는 새 엔진) */
export async function workerEngine(): Promise<LayoutEngine> {
  const [{ default: ELK }, { default: workerUrl }] = await Promise.all([import('elkjs/lib/elk-api.js'), import('elkjs/lib/elk-worker.min.js?url')]);
  const elk = new ELK({ workerUrl });
  return { layout: (g) => elk.layout(g as never) as unknown as Promise<ElkNode>, terminate: () => elk.terminateWorker() };
}

let factory: () => Promise<LayoutEngine> = workerEngine;
/** 지금 쓰는 엔진 — 시험은 동기 엔진(elk.bundled)을 끼운다 */
export const layoutEngine = (): Promise<LayoutEngine> => factory();
export function setLayoutEngineFactory(f: () => Promise<LayoutEngine>): () => void {
  const prev = factory;
  factory = f;
  return () => {
    factory = prev;
  };
}
