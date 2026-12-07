// F-416 — 엑셀 정의서 가져오기 감사 act(apps/api model-imports)가 감사 목록 ‘모델’ 종류 칩에 든다(kinds.ts ACT_KIND 한 곳).
import { describe, expect, it } from 'vitest';
import { actsOfKind, kindOfAct } from '../../src/audit/kinds';

describe('[F-416] 모델 엑셀 가져오기 감사 act → model 종류', () => {
  const ACTS = ['모델 엑셀 올리기', '모델 엑셀 가져오기', '모델 엑셀 가져오기 버리기', '모델 엑셀 가져오기 취소'];
  it('올리기 · 가져오기(반영) · 버리기 · 가져오기 취소 = model, 모델 칩 질의(act IN …)에도 든다', () => {
    for (const act of ACTS) expect(kindOfAct(act), act).toBe('model');
    expect(actsOfKind('model')).toEqual(expect.arrayContaining(ACTS));
  });
});
