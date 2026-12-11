/** 표의 검사(한 요청)에 함께 싣는 바구니 행 — 결과는 쓰지 않고, 표의 행이 ‘같이 신청하는 것’을 알게 한다(목업 ctxB). */
import type { BasketRow } from '../dictionary/request/basket';

/**
 * 새 분류 · 새 도메인(있는 것으로 치기) + 도메인 변경(코드값이 바뀔 규격으로 검사되게 — F-1216).
 * isBk = 바구니 표를 보는 중 — 추가 행은 이미 표에 있다. editIds = 표에서 고치는 중인 항목 — 표의 값이 바구니보다 먼저다.
 */
export function batchExtras(items: readonly BasketRow[], isBk: boolean, editIds: readonly string[]): BasketRow[] {
  return items.filter((x) => {
    if (x.kind === 'class') return x.op === 'add' && !isBk;
    if (x.kind !== 'domain') return false;
    return x.op === 'add' ? !isBk : x.op === 'change' && !!x.id && !editIds.includes(x.id);
  });
}
