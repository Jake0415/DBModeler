import { describe, expect, it } from 'vitest';
import { candReviewBlindText as domainBlind } from '@neodb/domain';
import * as ctx from '../../src/notify/context.js';

/*
 * T-P5-002 — F-1528(같은 이름의 단어 · 용어 후보를 후보 ID 기준으로 센다) · F-1530(열람권 없는 받는 사람 문구를 domain 것으로).
 * groupCandReview = loadCandReview가 DB 행을 영역별로 묶는 순수 부분(같은 행 모양 — area_id · area_name · system_code · cand_id · name).
 */
describe('[F-1528] 재검토 알림 후보 집계 — 후보 ID 기준', () => {
  it('[TP4G6S9-07] 같은 영역에서 같은 이름의 단어 후보와 용어 후보가 함께 반영되면 두 건으로 센다(이름은 둘 다 싣는다)', () => {
    const g = ctx.groupCandReview([
      { area_id: 'a1', area_name: '인사', system_code: 'ERP', cand_id: 'c-word', name: '고객' },
      { area_id: 'a1', area_name: '인사', system_code: 'ERP', cand_id: 'c-term', name: '고객' },
      { area_id: 'a1', area_name: '인사', system_code: 'ERP', cand_id: 'c-word', name: '고객' }, // 같은 후보의 다른 발생 위치
      { area_id: 'a1', area_name: '인사', system_code: 'ERP', cand_id: 'c-2', name: '가나' },
    ]);
    expect(g).toEqual([{ areaId: 'a1', areaName: '인사', live: { systemCode: 'ERP' }, names: ['가나', '고객', '고객'] }]);
    expect(domainBlind({ areaId: 'a1', areaName: '인사', names: g[0]!.names }).title).toBe('후보였던 3건이 표준이 됐습니다. 인사 재검토 가능');
  });

  it('영역별로 나누고 영역 id 순', () => {
    const g = ctx.groupCandReview([
      { area_id: 'b', area_name: '나', system_code: 'S', cand_id: 'c1', name: '갑' },
      { area_id: 'a', area_name: '가', system_code: 'S', cand_id: 'c1', name: '갑' },
    ]);
    expect(g.map((x) => [x.areaId, x.names])).toEqual([['a', ['갑']], ['b', ['갑']]]);
  });
});

describe('[F-1530] 열람권 없는 받는 사람 문구 — domain candReviewBlindText(옛 worker 글과 같다)', () => {
  it('worker는 자기 함수를 두지 않고 domain 것을 쓴다 · 글 · 링크가 옛 worker 글과 같다(800자 자름 포함)', () => {
    expect('candReviewBlindText' in ctx).toBe(false);
    const names = Array.from({ length: 300 }, (_, i) => `후보${i}`);
    const t = domainBlind({ areaId: 'a/1', areaName: '인사관리', names });
    // 옛 apps/worker/src/notify/context.ts 73줄 글(옮기기 전) — 제목 · 본문 · 링크
    expect(t.title).toBe('후보였던 300건이 표준이 됐습니다. 인사관리 재검토 가능');
    const joined = names.join(', ');
    expect(t.body).toBe(`${joined.slice(0, 799)}… · [표준 맞추기]에서 다시 판정하세요`);
    expect(t.href).toBe('/standardize?area=a%2F1');
  });
});
