// T-P5-407 F-1688 — 보안 속성 직접 지정 · 도메인으로 되돌림 감사(collab 저장이 남김)가 감사 목록 ‘모델’ 종류 칩에 든다.
import { describe, expect, it } from 'vitest';
import { ATTR_SECURITY_AUDIT } from '@neodb/domain';
import { actsOfKind, kindOfAct } from '../../src/audit/kinds';

describe('[T-P5-407] 보안 직접 지정 감사 act → model 종류', () => {
  it('[BH-model-557][BH-model-558] 직접 지정 · 되돌림 = model, 모델 칩 질의에도 든다', () => {
    for (const act of [ATTR_SECURITY_AUDIT.set, ATTR_SECURITY_AUDIT.reset]) expect(kindOfAct(act), act).toBe('model');
    expect(actsOfKind('model')).toEqual(expect.arrayContaining([ATTR_SECURITY_AUDIT.set, ATTR_SECURITY_AUDIT.reset]));
  });
});
