/**
 * 시스템 전체 ERD 열기 · 닫기 한 곳(TP3054-03) — 주소 진입(?sys=1) · 도구 막대 [시스템 전체] · 트리 링크가 모두 이것을 쓴다.
 * 열 때는 목업 b-sys(model.html 2674 ~ 2690)처럼 관계 그리기 · 고르기 · 선택을 풀고 표 보기도 닫는다(2705 closeGrid — 표가 ERD를 덮지 않게).
 */
import type { ModelCtx } from '../registry';
import { setRel } from '../relations/relStore';

export function setSystemView(ctx: ModelCtx, on: boolean): void {
  setRel({ sys: on, menu: false, parent: null, picker: null });
  if (!on) return;
  ctx.actions.setTool('select');
  ctx.actions.select(null);
  if (ctx.g.grid) ctx.g.closeGrid();
}
