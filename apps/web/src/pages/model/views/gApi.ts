/** 406g가 확장 문맥(ModelCtx.g)에 올리는 것 — 도구 막대 [다이어그램 | 표] · 보기 고르기가 쓴다 */
import type { ViewEntry } from './viewModel';

export type ViewAsk = { kind: 'new'; copyOf?: string } | { kind: 'ren'; id: string } | { kind: 'del'; id: string } | { kind: 'place'; eid: string };

export interface GApi {
  /** 표 보기가 열렸나 */
  grid: boolean;
  openGrid(): void;
  closeGrid(): void;
  /** 다이어그램 보기 목록(전체 + 사용자 보기 — 예약 보기 거름) */
  views: ViewEntry[];
  setView(id: string): void;
  /** 작은 창 열기(새 보기 · 복제 · 이름 · 삭제 · 배치) — 편집 판정은 열 때와 확정할 때 */
  ask(a: ViewAsk): void;
  /** 다른 영역 엔터티를 참조로 가져오기(T-P5-105 — 트리 끌어 놓기 · 트리 메뉴 · 시스템 전체 ERD 공통 카드). card = 공통 카드 문구. 가져오면 새 id */
  importRef(src: string, id: string, o?: { at?: { x: number; y: number }; card?: boolean }): Promise<string | null>;
}
