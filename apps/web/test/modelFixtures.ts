// 모델 화면 시험 자료 — 작은 스냅숏 · 300/500 생성기(perfModel 재사용) · 메모리 포트 도우미 · React Flow용 jsdom 가짜(ResizeObserver · DOMMatrixReadOnly).
import type { Snapshot } from '@neodb/model-doc';
import { memoryPort, installCollabPort, type MemoryPortOptions } from '../src/pages/model/collabPort';
export { makePerfSnapshot } from '../src/pages/model/perfModel';

/** 고객 1 ─< 주문 (비식별 · FK 고객번호) + 상품(속성 없음) + 메모 1 + 전체 보기 위치 */
export function sampleSnapshot(over: Partial<Snapshot> = {}): Snapshot {
  return {
    schemaVer: 1,
    meta: { systemCode: 'ERP', area: 'a1', ver: 3 },
    entities: [
      {
        id: 'e-cust', name: '고객', phys: 'CUST', desc: '고객 기본', ref: null, imp: null,
        attrs: [
          { id: 'a-cno', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: '번호V10', desc: '', imp: null },
          { id: 'a-cnm', name: '고객명', phys: 'CUST_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null },
          { id: 'a-amt', name: '누적금액', phys: 'ACC_AMT', type: 'N', len: 15, scale: 2, pk: false, nn: false, dom: null, desc: '', imp: null },
        ],
      },
      {
        id: 'e-ord', name: '주문', phys: 'ORD', desc: '', ref: null, imp: null,
        attrs: [
          { id: 'a-ono', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 12, scale: null, pk: true, nn: true, dom: null, desc: '', imp: null },
          { id: 'a-ocno', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: false, nn: true, dom: '번호V10', desc: '', imp: null },
        ],
      },
      { id: 'e-prod', name: '상품', phys: 'PROD', desc: '', ref: null, imp: null, attrs: [] },
    ],
    relations: [{ id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', name: '주문하다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'a-ocno', parent: 'a-cno' }] }],
    views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'e-cust', x: 40, y: 40 }, { entity: 'e-ord', x: 400, y: 40 }] }],
    memos: [{ id: 'm-1', text: '검토 메모', view: 'all', x: 40, y: 400, imp: null }],
    ...over,
  };
}

export const emptySnapshot = (): Snapshot => sampleSnapshot({ entities: [], relations: [], views: [], memos: [] });

/** 메모리 포트를 지금 포트로 끼운다 — 돌려준 restore로 원래대로 */
export function useMemoryPort(opts: MemoryPortOptions = {}) {
  const port = memoryPort(opts);
  const restore = installCollabPort(port);
  return { port, control: port.control, restore };
}

/** 캔버스 잰 크기(ResizeObserver 가짜) — 시험이 바꾼다(F-470). 기본 1200 × 800 */
const FLOW_DEFAULT = { width: 1200, height: 800 };
let flowSize = { ...FLOW_DEFAULT };
export function setFlowSize(s: { width: number; height: number }): void {
  flowSize = { ...s };
}
export function resetFlowSize(): void {
  flowSize = { ...FLOW_DEFAULT };
}

/** React Flow가 jsdom에서 그리려면 필요한 가짜 */
export function installFlowFakes(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  // 크기를 재면 바로 알린다(React Flow는 잰 노드만 보이게 그린다)
  g.ResizeObserver = class {
    constructor(private cb: (e: unknown[]) => void) {}
    observe(el: Element) {
      this.cb([{ target: el, contentRect: { ...flowSize } }]);
    }
    unobserve() {}
    disconnect() {}
  };
  for (const [k, v] of [['offsetWidth', 240], ['offsetHeight', 120]] as const)
    Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get: () => v });
  g.DOMMatrixReadOnly = class {
    m22 = 1;
    constructor(t?: string) {
      const s = /scale\(([^)]+)\)/.exec(t ?? '');
      this.m22 = s ? Number(s[1]) : 1;
    }
  };
}
