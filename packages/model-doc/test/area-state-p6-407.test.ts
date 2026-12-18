// T-P6-407 · D-194 ② — 영역 상태 바뀜 알림 계약(경로 · 본문 · 응답 형식)
import { describe, expect, it } from 'vitest';
import { areaStatePath, parseAreaStateReply, parseAreaStateRequest } from '../src/index.js';

const A = '0b8f7a3e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('T-P6-407 영역 상태 바뀜 알림 계약', () => {
  it('경로 = {prefix}/area-docs/state', () => {
    expect(areaStatePath('/internal/v1')).toBe('/internal/v1/area-docs/state');
  });
  it('본문은 areaId(uuid) 하나만 — 다른 칸 · uuid 아님 · 객체 아님은 null', () => {
    expect(parseAreaStateRequest({ areaId: A })).toEqual({ areaId: A });
    expect(parseAreaStateRequest({ areaId: 'x' })).toBeNull();
    expect(parseAreaStateRequest({ areaId: A, off: true })).toBeNull();
    expect(parseAreaStateRequest([A])).toBeNull();
    expect(parseAreaStateRequest(null)).toBeNull();
  });
  it('응답은 docs(0 이상 정수)', () => {
    expect(parseAreaStateReply({ docs: 2 })).toEqual({ docs: 2 });
    expect(parseAreaStateReply({ docs: -1 })).toBeNull();
    expect(parseAreaStateReply({ docs: 1.5 })).toBeNull();
    expect(parseAreaStateReply({})).toBeNull();
    expect(parseAreaStateReply('x')).toBeNull();
  });
});
