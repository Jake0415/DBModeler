// 비대상 지정 창의 ‘같은 이름 패턴을 표준 제외 규칙에 추가 신청’(BH-standardize-035 · TP3056-02).
// 고른 컬럼 이름 패턴을 제안 값 한도(500자) 안 묶음으로 나눠 검수 기준 제안 여러 건으로 보낸다 — 잘린 채 성공 안내를 띄우지 않는다.
import { naPatternChunks } from '@neodb/rules';
import type { ApiError } from '@neodb/api-client';
import type { ToastType } from '../../shell/Toast';
import { failureSentence } from '../../session/failure';

export type NaRuleSend = (want: string) => Promise<{ ok: true } | { ok: false; error: ApiError }>;
export interface NaRuleResult { total: number; sent: number; tooLong: number; error: ApiError | null }

/** 목업 안내(standardize.html 399줄) — 모든 묶음이 가고 빠진 이름이 없을 때만 */
export const NA_RULE_DONE = '같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설정 › 표준 제외 규칙]에서 검토합니다';

/** 묶음마다 차례로 보낸다. 하나가 실패하면 멈춘다(같은 이유로 뒤 묶음도 실패하므로) */
export async function sendNaRule(rows: ReadonlyArray<{ phys: string | null; name: string }>, send: NaRuleSend): Promise<NaRuleResult | null> {
  const { chunks, tooLong } = naPatternChunks(rows);
  if (!chunks.length && !tooLong.length) return null;
  let sent = 0;
  for (const want of chunks) {
    const r = await send(want);
    if (!r.ok) return { total: chunks.length, sent, tooLong: tooLong.length, error: r.error };
    sent++;
  }
  return { total: chunks.length, sent, tooLong: tooLong.length, error: null };
}

/** 결과 → 알림 한 줄. 성공 안내는 전부 갔을 때만 */
export function naRuleToast(r: NaRuleResult): { text: string; type: ToastType } {
  if (r.error) {
    const head = r.sent > 0 ? `표준 제외 규칙 추가 신청을 ${r.total}건 중 ${r.sent}건만 보냈습니다` : '표준 제외 규칙 추가 신청을 보내지 못했습니다';
    return { text: failureSentence(head, r.error), type: 'danger' };
  }
  if (r.tooLong > 0) {
    const head = r.sent > 0 ? `표준 제외 규칙 추가 신청에서 컬럼 ${r.tooLong}개를 빼고 보냈습니다` : '표준 제외 규칙 추가 신청을 보내지 못했습니다';
    return { text: `${head}. 컬럼 ${r.tooLong}개의 이름이 500자를 넘어 이름 패턴에 넣을 수 없습니다. 그 컬럼은 DA에게 [설정 › 표준 제외 규칙]에서 직접 더해 달라고 요청하세요`, type: 'danger' };
  }
  return { text: NA_RULE_DONE, type: 'info' };
}
