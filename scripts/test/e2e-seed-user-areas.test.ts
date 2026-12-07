import { describe, expect, it } from 'vitest';
import { parseSeedArgs, seedTargetProblems } from '../e2e-seed-user-areas.mjs';

// T-P2-605 · D-044 — E2E 할당 업무 영역 시드의 인자 · 거부 조건(운영 · 다른 DB · 원격 호스트). DB에 가기 전 판정만.
const A = '11111111-1111-4111-8111-111111111111';
const url = (db: string, host = 'localhost') => `postgres://neodb_app:x@${host}:55432/${db}`;

describe('e2e:seed:areas 판정(D-044)', () => {
  it('[FB-7] 인자 — --user · --area(쉼표 · 빈 값 = 비우기) · 틀린 값 거부', () => {
    expect(parseSeedArgs(['--user', 'tbiz', '--area', `${A},${A.toUpperCase()}`])).toEqual({ user: 'tbiz', areas: [A, A.toUpperCase()] });
    expect(parseSeedArgs(['--user', 'tbiz', '--area', ''])).toEqual({ user: 'tbiz', areas: [] });
    expect(parseSeedArgs(['--user', 'tbiz'])).toHaveProperty('error');
    expect(parseSeedArgs(['--user', 'tbiz', '--area', 'e_hr'])).toHaveProperty('error');
    expect(parseSeedArgs(['--who', 'tbiz'])).toHaveProperty('error');
  });

  it('[FB-7] 개발 · worktree · e2e DB(루프백)만 통과', () => {
    for (const db of ['neodb', 'neodb_gate', 'neodb_jake0415_t_p2_605_d24a6bc71016']) expect(seedTargetProblems({}, url(db))).toEqual([]);
    expect(seedTargetProblems({}, url('neodb', '127.0.0.1'))).toEqual([]);
  });

  it('[FB-7] 운영(NODE_ENV=production) · 다른 DB 이름 · TEMPLATE · 원격 호스트 · 주소 아님은 거부', () => {
    expect(seedTargetProblems({ NODE_ENV: 'production' }, url('neodb'))).toEqual([expect.stringContaining('production')]);
    for (const db of ['postgres', 'customer_db', 'neodb_gate_tpl', 'neodb_x_new', 'NeoDB']) expect(seedTargetProblems({}, url(db)).length).toBe(1);
    expect(seedTargetProblems({}, url('neodb', 'db.example.com'))).toEqual([expect.stringContaining('루프백')]);
    expect(seedTargetProblems({}, 'mysql://x/neodb').length).toBe(1);
    expect(seedTargetProblems({}, undefined).length).toBe(1);
  });
});
