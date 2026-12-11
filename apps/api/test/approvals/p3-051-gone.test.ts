import { describe, expect, it } from 'vitest';
import type { ModelCheckItem } from '@neodb/domain';
import { confirmBlocks } from '../../src/approvals/model-effects.js';
import { RECHECK_ROWS_MAX, recheckRows } from '../../src/approvals/approvals.service.js';

/** T-P3-051 — 결재 중 신청 뒤 삭제된 표준(FB-4 F4-03 · BH-approvals-173): 조회에는 앞에 싣고, 승인은 막지 않는다 */
const it0 = (o: Partial<ModelCheckItem>): ModelCheckItem => ({ grp: 'std', code: 'attrStd', lvl: 'block', e: 'e1', en: '고객', ai: 'a1', a: '고객명', msg: '문구', ...o }) as ModelCheckItem;

describe('신청 뒤 삭제된 표준', () => {
  it('[BH-approvals-173] 승인 재검사 — 연결 끊김(attrGone)은 막지 않고 다른 막음은 그대로 막는다', () => {
    expect(confirmBlocks([it0({ code: 'attrGone' })])).toEqual([]);
    expect(confirmBlocks([it0({ code: 'attrGone' }), it0({ code: 'attrRule' }), it0({ lvl: 'warn' })]).map((i) => i.code)).toEqual(['attrRule']);
  });

  it('[BH-approvals-173] 조회 재검사 줄 — 상한에 잘려도 연결 끊김이 앞에 남는다', () => {
    const rows = recheckRows([...Array.from({ length: RECHECK_ROWS_MAX }, (_, i) => it0({ ai: `x${i}` })), it0({ code: 'attrGone', a: '삭제용어' })]);
    expect(rows).toHaveLength(RECHECK_ROWS_MAX);
    expect(rows[0]).toMatchObject({ code: 'attrGone', a: '삭제용어' });
  });
});
