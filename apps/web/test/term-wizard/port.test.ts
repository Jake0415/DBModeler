// 용어 자동분석 API 포트(T-P3-603) — 미리보기 한도(2,000행)를 넘으면 나눠 부르고 합친다
import { describe, expect, it } from 'vitest';
import { createApiClient } from '@neodb/api-client';
import type { StdAlignWizardPick } from '@neodb/domain';
import { previewWizard } from '../../src/pages/term-wizard/port';

const picks = Array.from({ length: 2001 }, (_, i): StdAlignWizardPick => ({ itemId: `a${i}`, kind: 'attr', action: 'mark_na', why: 'x' }));
function client(fail = -1) {
  const sizes: number[] = [];
  const api = createApiClient({
    fetch: async (_u, init) => {
      const b = JSON.parse(init!.body as string) as { source: string; picks: StdAlignWizardPick[] };
      expect(b.source).toBe('wizard');
      sizes.push(b.picks.length);
      if (sizes.length - 1 === fail) return new Response(JSON.stringify({ code: 'SERVER_INTERNAL', message: 'x' }), { status: 500, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify({ basis: { srcSeq: sizes.length }, changes: b.picks.map((p) => ({ itemId: p.itemId })), review: [{ itemId: b.picks[0]!.itemId }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    },
  });
  return { api, sizes };
}

describe('previewWizard', () => {
  it('2,001행 — 두 번 나눠 부르고 변경 · 재검토를 합친다(기준은 마지막 것)', async () => {
    const { api, sizes } = client();
    const r = await previewWizard(api, 'a1', 4, picks);
    expect(sizes).toEqual([2000, 1]);
    expect(r.ok && [r.data.changes.length, r.data.review.length, r.data.basis.srcSeq]).toEqual([2001, 2, 2]);
  });
  it('어느 하나라도 실패하면 실패', async () => {
    expect((await previewWizard(client(0).api, 'a1', 4, picks)).ok).toBe(false);
    expect((await previewWizard(client(1).api, 'a1', 4, picks)).ok).toBe(false);
  });
});
