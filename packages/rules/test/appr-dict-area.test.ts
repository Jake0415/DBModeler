import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS, type ApprovalDoc, type LineStep, type Step } from '@neodb/domain';
import { actorOf, canUserSeeDoc, docMatchesVisibility, docVisibility, lineFor, matrixCtx, type RulesCtx } from '@neodb/rules';

/**
 * T-P2-G6F18 4(F-729 · BH-approvals-163) — 사전 신청 문서에 area(표준 맞추기에서 낸 용어 신청의 영역)가 생겨도 열람 판정은 그대로다.
 * 사전 문서는 기관 전체(canUser view · sys 범위가 dict면 참, area 범위(업무 검토)는 모델 문서만) · docVisibility의 areas 절은 늘 types: ['model']과 함께 · lineFor(dict)는 area를 보지 않는다.
 * 판정 함수를 바꾸지 않는다 — 이 시험이 그 사실을 고정한다(area가 판정에 끼어들면 깨진다).
 */
const users = TEST_ACCOUNTS.map((a) => actorOf(a));
const ctx: RulesCtx = { ...matrixCtx(users), org: { finalDict: true, finalModel: {} } };
const STEPS: Step[] = ['da', 'final', 'done', 'rejected', 'withdrawn'];
const AREAS = ['e_hr', 'zz'];

function dictDocs(): ApprovalDoc[] {
  const out: ApprovalDoc[] = [];
  let n = 0;
  for (const step of STEPS) for (const req of ['tmod', 'tmulti', 'tda']) for (const cc of [[], ['tview']]) for (const line of [['da', 'final'], ['da']] as LineStep[][]) {
    out.push({ id: `D${n++}`, type: 'dict', step, req, cc, line, hist: step === 'done' ? [{ step: 'da', act: 'DA 승인', whoId: 'tda' }] : [] });
  }
  return out;
}

describe('[T-P2-G6F18] 사전 신청 문서의 area — 열람 판정 영향 없음', () => {
  it('[BH-approvals-163] canUserSeeDoc · docVisibility — area 없음과 area(아는 영역 · 모르는 영역) 답이 모든 시험 계정 × 문서에서 같다', () => {
    let seen = 0;
    for (const d of dictDocs()) for (const u of users) {
      const want = canUserSeeDoc(ctx, u, d);
      const vis = docVisibility(ctx, u);
      if (want) seen++;
      for (const area of AREAS) {
        const withArea = { ...d, area };
        expect(canUserSeeDoc(ctx, u, withArea), `${u.id} ${d.id} ${area}`).toBe(want);
        expect(docMatchesVisibility(vis, withArea, ctx.systemOfArea), `${u.id} ${d.id} ${area} vis`).toBe(want);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('[BH-approvals-163] 사전 결재선(lineFor)은 area와 상관없다', () => {
    for (const area of [undefined, ...AREAS]) expect(lineFor(ctx, 'dict', area)).toEqual(['da', 'final']);
  });
});
