import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS, type Actor } from '@neodb/domain';
import { canUser, encodeSearchCursor } from '@neodb/rules';
import { baseCtx } from '../../src/auth/guards.js';
import { keepWords, parseItemParams, parseSearchQuery } from '../../src/dict/dict.query.js';

/** 400 응답 본문 — 던진 AppError에서 */
function errOf(fn: () => unknown): { status: number; body: { code: string; message: string; field?: string } } {
  try { fn(); } catch (e) {
    if (e instanceof HttpException) return { status: e.getStatus(), body: e.getResponse() as never };
    throw e;
  }
  throw new Error('예외가 나지 않았습니다');
}

describe('[T-P2-102] 사전 검색 입력 판정(parseSearchQuery)', () => {
  it('[ST-R03] 빈 검색 = 전체(상한 없음) · 기본 쪽 1 · 50건 · 종류 · 출처 전체', () => {
    const s = parseSearchQuery({});
    expect(s.plan).toEqual({ mode: 'all', countCap: null });
    expect(s.page).toEqual({ ok: true, kind: 'offset', offset: 0, limit: 50 });
    expect([s.kind, s.src]).toEqual(['all', 'all']);
    expect(parseSearchQuery({ q: '   ' }).plan.mode).toBe('all');
  });

  it('[ST-R03] 검색어가 있으면 1,000건 상한 · 2글자 이하 앞부분 · 3글자 이상 부분 일치', () => {
    expect(parseSearchQuery({ q: '고객' }).plan).toMatchObject({ mode: 'prefix', countCap: 1000 });
    expect(parseSearchQuery({ q: '고객번' }).plan).toMatchObject({ mode: 'contains', countCap: 1000 });
  });

  it('검색어 101자 → 400 VALIDATION_FORMAT field q(계약 예시 문구)', () => {
    const e = errOf(() => parseSearchQuery({ q: '가'.repeat(101) }));
    expect(e.status).toBe(400);
    expect(e.body).toEqual({ code: 'VALIDATION_FORMAT', message: '검색하지 않았습니다. 검색어는 100자까지입니다. 검색어를 줄여 다시 입력하세요', field: 'q' });
    expect(parseSearchQuery({ q: '가'.repeat(100) }).plan.mode).toBe('contains');
  });

  it('제어 문자 → 400 VALIDATION_FORMAT field q', () => {
    expect(errOf(() => parseSearchQuery({ q: 'a\u0000b' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'q' });
  });

  it('깨진 cursor → 400 VALIDATION_MALFORMED field cursor(계약 예시 문구)', () => {
    const e = errOf(() => parseSearchQuery({ cursor: '!!!' }));
    expect(e.status).toBe(400);
    expect(e.body).toEqual({ code: 'VALIDATION_MALFORMED', message: '검색하지 않았습니다. 목록 위치(cursor)를 읽을 수 없습니다. 처음 쪽부터 다시 검색하세요', field: 'cursor' });
    expect(errOf(() => parseSearchQuery({ cursor: 'eyJ4Ijox' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
  });

  it('[F-287] page ≥ 2 + cursor → 400 VALIDATION_FORMAT field cursor, page 1 + cursor는 키셋(TP2102-02 — id 칸 = 종류:id)', () => {
    const cursor = encodeSearchCursor({ name: '가', id: 'word:W-C0001' });
    expect(errOf(() => parseSearchQuery({ page: '2', cursor })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
    expect(parseSearchQuery({ page: '1', cursor }).page).toEqual({ ok: true, kind: 'keyset', after: { name: '가', id: 'word:W-C0001' }, limit: 50 });
    expect(parseSearchQuery({ cursor }).after).toEqual({ name: '가', kind: 'word', id: 'W-C0001' });
    expect(parseSearchQuery({}).after).toBeNull();
  });

  it('[D-032] 검색어 + cursor → 400 VALIDATION_FORMAT field cursor(순위는 cursor에 담지 못한다)', () => {
    const cursor = encodeSearchCursor({ name: '가', id: 'W-C0001' });
    const e = errOf(() => parseSearchQuery({ q: '고객', cursor }));
    expect(e.status).toBe(400);
    expect(e.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
    expect(e.body.message).toMatch(/^검색하지 않았습니다\. .+\. 처음 쪽부터 다시 검색하세요$/);
  });

  it('10,000건 넘는 page → 400 VALIDATION_FORMAT field page · limit 밖 → field limit', () => {
    expect(parseSearchQuery({ page: '200', limit: '50' }).page).toMatchObject({ kind: 'offset', offset: 9950 });
    expect(errOf(() => parseSearchQuery({ page: '201', limit: '50' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'page' });
    expect(errOf(() => parseSearchQuery({ limit: '201' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'limit' });
    expect(errOf(() => parseSearchQuery({ page: '0' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'page' });
    // [F-406][T-P3-008] 쪽 상한만 detail { reason: 'pageCap', cap } — 일반 쪽 형식 오류(page=0)에는 없다
    expect(errOf(() => parseSearchQuery({ page: '201', limit: '50' })).body).toMatchObject({ detail: { reason: 'pageCap', cap: 10000 } });
    expect((errOf(() => parseSearchQuery({ page: '0' })).body as { detail?: unknown }).detail).toBeUndefined();
  });

  it('모르는 kind · src → 400 VALIDATION_FORMAT field kind · src', () => {
    expect(errOf(() => parseSearchQuery({ kind: 'table' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'kind' });
    expect(errOf(() => parseSearchQuery({ src: 'user' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'src' });
    expect(parseSearchQuery({ kind: 'entity-term', src: 'common' })).toMatchObject({ kind: 'entity-term', src: 'common' });
  });

  it('[D-085] match — 기본 auto(지금 계획 그대로) · contains = 2글자도 포함 일치 · 모르는 값 400 field match', () => {
    expect(parseSearchQuery({ q: '번호' }).plan).toMatchObject({ mode: 'prefix' });
    expect(parseSearchQuery({ q: '번호', match: 'auto' }).plan).toEqual(parseSearchQuery({ q: '번호' }).plan);
    expect(parseSearchQuery({ q: '번호', match: 'contains' }).plan).toMatchObject({ mode: 'contains', match: 'contains', countCap: 1000 });
    expect(errOf(() => parseSearchQuery({ match: 'prefix' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'match' });
    expect(errOf(() => parseSearchQuery({ match: ['contains', 'auto'] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'match' });
  });

  it('[T-P3-008 · F-305 · F-819] 필터 팝오버 조건 — 생략 = 전체 · disc 기본 뺀다 · sort 기본 rank', () => {
    expect(parseSearchQuery({}).cond).toEqual({ st: null, dg: null, fscope: null, fcha: null, since: null, flen: null, fdom: null, disc: false, sort: 'rank' });
    expect(parseSearchQuery({ st: 'mine', dg: 'G1', fscope: 'only-sys', fcha: '8', since: '30', flen: '0-10', fdom: 'n', disc: '1', sort: 'recent' }).cond).toEqual({
      st: 'mine', dg: 'G1', fscope: 'only-sys', fcha: 8, since: 30, flen: { lo: 0, hi: 10 }, fdom: 'n', disc: true, sort: 'recent',
    });
  });

  it('[T-P3-008] 필터 조건 틀린 값 → 400 VALIDATION_FORMAT field 그 칸 · 두 번 주면 VALIDATION_MALFORMED', () => {
    for (const [k, v] of [['st', 'x'], ['fcha', '0'], ['fcha', ''], ['since', '9'], ['flen', '10-1'], ['fdom', 'x'], ['disc', '2'], ['sort', 'name'], ['dg', 'a b']] as const) {
      expect(errOf(() => parseSearchQuery({ [k]: v })).body, `${k}=${v}`).toMatchObject({ code: 'VALIDATION_FORMAT', field: k });
    }
    expect(errOf(() => parseSearchQuery({ fcha: ['1', '2'] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'fcha' });
  });

  it('[F-934] disc 빈 값은 계약대로 400(0 · 1 · 생략만) — 규칙 파서는 빈 값을 생략으로 보지만 서버는 계약을 따른다', () => {
    expect(errOf(() => parseSearchQuery({ disc: '' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'disc' });
    expect(parseSearchQuery({ disc: '0' }).cond.disc).toBe(false);
  });

  it('[T-P3-008] sort=recent + cursor → 400 VALIDATION_FORMAT field cursor(최근 변경 순은 page로만)', () => {
    const cursor = encodeSearchCursor({ name: '고객', id: 'term:T-1' });
    expect(errOf(() => parseSearchQuery({ sort: 'recent', cursor })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'cursor' });
  });

  it('같은 칸을 두 번 주면(배열) → 400 VALIDATION_MALFORMED field 그 칸', () => {
    expect(errOf(() => parseSearchQuery({ q: ['a', 'b'] })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
  });

  it('[F-302] 6단어 이상은 앞 5단어만 남긴다(넘는 단어 버림 — 붙이지 않음)', () => {
    expect(keepWords('a b c d e f g')).toBe('a b c d e');
    expect(keepWords('고객 번호')).toBe('고객 번호');
    const s = parseSearchQuery({ q: '하나 둘 셋 넷 다섯 여섯' });
    const plan = s.plan as Extract<typeof s.plan, { anyOf: unknown }>;
    expect(plan.q).toBe('하나 둘 셋 넷 다섯');
    expect(plan.anyOf[1]!.map((c) => c.word)).toEqual(['하나', '둘', '셋', '넷', '다섯']);
    expect(JSON.stringify(plan)).not.toContain('여섯');
  });
});

describe('[T-P2-102] 사전 상세 경로 판정(parseItemParams)', () => {
  it('종류 5개는 통과', () => {
    for (const k of ['word', 'domain', 'term', 'entity-term', 'code']) expect(parseItemParams(k, 'X-1')).toEqual({ kind: k, id: 'X-1' });
  });
  it('[F-287] 모르는 kind → 400 VALIDATION_FORMAT field kind(계약 예시 문구)', () => {
    const e = errOf(() => parseItemParams('table', 'X'));
    expect(e.status).toBe(400);
    expect(e.body).toEqual({ code: 'VALIDATION_FORMAT', message: '열지 않았습니다. 사전 항목 종류를 알 수 없습니다. 목록에서 항목을 다시 고르세요', field: 'kind' });
  });
  it('id 64자 넘음 → 400 VALIDATION_FORMAT field id', () => {
    expect(errOf(() => parseItemParams('word', 'x'.repeat(65))).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'id' });
  });
});

describe('[T-P2-102] dict.view — 시험 계정 판정(canUser, PERMS 역할 *)', () => {
  const NINE = ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'town2', 'taud', 'tview'];
  it('9개 시험 계정(조회만 포함) 모두 허용 · 역할 때문에 막히는 계정 없음', () => {
    for (const id of NINE) {
      const a = TEST_ACCOUNTS.find((x) => x.id === id)!;
      const until = a.untilDays === undefined ? undefined : new Date(Date.now() + a.untilDays * 86_400_000).toISOString().slice(0, 10);
      const actor = { id, name: a.name, roles: [...a.roles], systems: [...a.systems], status: 'active', kind: a.kind, until } as Actor;
      expect(canUser(baseCtx(), actor, 'dict.view'), id).toBe(true);
    }
  });
  it('사용 중지 · 기한 지남은 rules가 막는다(세션 단계에서 이미 401)', () => {
    const stopped = { id: 'tstop', name: 's', roles: ['modeler'], systems: ['ERP'], status: 'stopped' } as Actor;
    expect(canUser(baseCtx(), stopped, 'dict.view')).toBe(false);
  });
});
