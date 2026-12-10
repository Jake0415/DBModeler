// 행위자 헤더 장치(e2e/fixtures/actor-header.ts · T-P3-027)가 실제 서버 전역 가드(T-P3-002)와 맞물리는지 — 시험 계정으로 API에 직접 쓴다.
// 쓰기 본문은 일부러 비워 검증(400)에서 멈추게 한다 — 409가 아니면 가드를 통과한 것(데이터는 만들지 않는다).
import { expect, test, type APIResponse } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { testPassword } from '../fixtures/dict-data';
import { ACTOR_HEADER, setActorHeaderAuto } from '../fixtures/actor-header';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

resetScenarioBeforeAll();

const reasonOf = async (r: APIResponse) => {
  const b = (await r.json()) as { code?: string; detail?: { reason?: string } };
  return `${b.code ?? ''}:${b.detail?.reason ?? ''}`;
};

test('[T-P3-027][F-721] 자동 헤더 — 로그인한 계정의 직접 쓰기는 가드를 통과하고, 끄면 409 missing', async ({ baseURL }) => {
  const ctx = await apiAs(baseURL!, 'tmod');
  try {
    const on = await ctx.post('/api/v1/approvals', { data: {} });
    expect(on.status(), await on.text()).not.toBe(409);
    setActorHeaderAuto(ctx, false);
    const offRes = await ctx.post('/api/v1/approvals', { data: {} });
    expect(offRes.status()).toBe(409);
    expect(await reasonOf(offRes)).toBe('SESSION_ACTOR_MISMATCH:missing');
    // 끈 문맥에서 시험이 다른 계정 헤더를 넣으면 그대로 나가 mismatch(쿠키 바꿔치기 시험이 자동 헤더에 가려지지 않는다)
    const swapped = await ctx.post('/api/v1/approvals', { data: {}, headers: { [ACTOR_HEADER]: 'tda' } });
    expect(swapped.status()).toBe(409);
    expect(await reasonOf(swapped)).toBe('SESSION_ACTOR_MISMATCH:mismatch');
  } finally {
    await ctx.dispose();
  }
});

test('[T-P3-027][F-721] 같은 문맥이 다른 계정으로 다시 로그인하면 새 계정 헤더 — 가드 통과', async ({ baseURL }) => {
  const ctx = await apiAs(baseURL!, 'tmod');
  try {
    expect((await ctx.post('/api/v1/approvals', { data: {} })).status()).not.toBe(409);
    const relog = await apiAs(baseURL!, 'tda'); // 다른 문맥 — 같은 계정 집합에서 쿠키가 섞이지 않는지
    try {
      expect((await relog.post('/api/v1/approvals', { data: {} })).status()).not.toBe(409);
    } finally {
      await relog.dispose();
    }
    const r = await ctx.post('/api/v1/auth/login', { data: { id: 'tda', password: testPassword() } });
    expect(r.status()).toBe(200);
    const after = await ctx.post('/api/v1/approvals', { data: {} });
    expect(after.status(), await after.text()).not.toBe(409);
  } finally {
    await ctx.dispose();
  }
});
