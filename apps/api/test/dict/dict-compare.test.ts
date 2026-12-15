import { describe, expect, it, vi } from 'vitest';
import { DICT_COMPARE_CSV_HEADERS, DICT_COMPARE_TEXT, dictCompareCsvTitle, dictCompareFileName, type Actor } from '@neodb/domain';
import { dictComparePoints } from '@neodb/rules';
import { compareCsv, comparePoints, defaultPointA, isoMicros, microIso, resolvePoint, toCompareChange } from '../../src/dict/dict-compare.js';
import { DictCompareService } from '../../src/dict/dict-compare.service.js';

/*
 * T-P5-301 — 사전 시점 비교(SC-16 W2) 순수 함수 · 서비스 재검사. 비교 계산 자체는 @neodb/rules dictCompare(402 시험) — 여기는 앱이 붙이는 부분만:
 * 시점 값 풀기(400 VALIDATION_FORMAT) · 기본 A(현재 제정 차수 공표, 없으면 start) · DB 행 → DictCompareChange(칸별 전후 · seq) · CSV(머리 · 첫 줄 · 결과 이름).
 */
const NOW = new Date('2026-12-15T03:00:00.000Z');
const PUBS = [{ round: 1, at: '2026-11-01T01:00:00.000Z' }, { round: 2, at: '2026-12-01T01:00:00.000Z' }];
const POINTS = dictComparePoints(PUBS, NOW);

describe('[SC-16] 사전 시점 비교 — 시점 값', () => {
  it('[SC-16] 목록 값(start · now · pub<n> · d7 · d30)은 목록의 시각 · 이름, ISO 날짜-시각은 UTC로 풀고 이름은 한국 시각', () => {
    expect(resolvePoint('pub1', 'a', POINTS, '비교')).toEqual({ v: 'pub1', at: '2026-11-01T01:00:00.000Z', label: '제정 1차 공표' });
    expect(resolvePoint('start', 'a', POINTS, '비교')).toEqual({ v: 'start', at: '1970-01-01T00:00:00.000Z', label: '처음(기록 시작)' });
    expect(resolvePoint('now', 'b', POINTS, '비교').at).toBe(NOW.toISOString());
    expect(resolvePoint('2026-12-03T09:00+09:00', 'b', POINTS, '비교')).toEqual({ v: '2026-12-03T09:00+09:00', at: '2026-12-03T00:00:00.000Z', label: '2026-12-03 09:00' });
  });

  it('[SC-16] 틀린 값 · 없는 차수 · 문자열 아님 · 여러 개는 400 VALIDATION_FORMAT(field a | b) — 비교 · 내려받기 문구가 다르다', () => {
    for (const [v, f] of [['pub9', 'a'], ['yesterday', 'b'], ['2026-12-03', 'a'], [['now', 'now'], 'b'], [3, 'a'], ['2026-13-40T99:00Z', 'b']] as const) {
      let err: { getStatus(): number; getResponse(): unknown } | undefined;
      try { resolvePoint(v as unknown, f, POINTS, '비교'); } catch (e) { err = e as typeof err; }
      expect(err?.getStatus(), String(v)).toBe(400);
      expect(err?.getResponse(), String(v)).toEqual({ code: 'VALIDATION_FORMAT', message: '비교하지 않았습니다. 시점 값이 올바르지 않습니다 — 목록에서 고르세요', field: f });
    }
    try { resolvePoint('x', 'b', POINTS, '내려받기'); expect.unreachable(); } catch (e) {
      expect((e as { getResponse(): unknown }).getResponse()).toEqual({ code: 'VALIDATION_FORMAT', message: '내려받지 않았습니다. 시점 값이 올바르지 않습니다 — 목록에서 고르세요', field: 'b' });
    }
  });

  it('[SC-16] 기본 A = 현재(가장 큰) 제정 차수 공표, 공표가 없으면 start', () => {
    expect(defaultPointA(POINTS)).toBe('pub2');
    expect(defaultPointA(dictComparePoints([], NOW))).toBe('start');
  });
});

describe('[SC-16] 사전 시점 비교 — 행 · CSV', () => {
  it('[SC-16] DB 행 → 비교 입력: 칸별 전후는 변경 내역과 같은 이름표(빈 값 그대로) · seq · 신청 번호', () => {
    const c = toCompareChange({
      at: '2026-12-03T00:00:00.000Z', item: '고객번호', itemId: 'T000101', kind: 'term', act: 'change', docId: 'REQ-0012', seq: 7,
      before: { name: '고객번호', description: '고객 식별 번호' }, after: { name: '고객번호', description: '고객을 구별하는 번호' },
    });
    expect(c).toMatchObject({ at: '2026-12-03T00:00:00.000Z', seq: 7, itemId: 'T000101', item: '고객번호', kind: 'term', act: 'change', docId: 'REQ-0012' });
    expect(c.fields).toEqual([['설명', '고객 식별 번호', '고객을 구별하는 번호']]);
  });

  it('[SC-16] CSV — BOM · 첫 줄 ‘시점 비교: <A> → <B>’ · 머리 DICT_COMPARE_CSV_HEADERS · 결과 이름 · 종류 이름 · 한국 시각 · 수식 막기', () => {
    const a = POINTS.find((p) => p.v === 'pub1')!, b = POINTS.find((p) => p.v === 'now')!;
    const csv = compareCsv(a, b, [
      { item: '=고객번호', itemId: 'T000101', kind: 'term', res: 'added_retired', n: 2, det: '정의: (빈 값) → 번호', last: '2026-12-03T00:00:00.000Z', docs: ['REQ-0012', 'REQ-0015'] },
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(`${String.fromCharCode(0xfeff)}${dictCompareCsvTitle('제정 1차 공표', '지금')}`);
    expect(lines[1]).toBe(DICT_COMPARE_CSV_HEADERS.join(','));
    expect(lines[2]).toBe(`"'=고객번호",T000101,용어,추가 후 사용 중지,정의: (빈 값) → 번호,2,2026-12-03 09:00,REQ-0012 · REQ-0015`);
    expect(lines[3]).toBe('');
    expect(dictCompareFileName(1)).toBe('표준사전_시점비교_1건.csv');
  });
});

describe('[SC-16] 사전 시점 비교 — 빈 값 · 마이크로초', () => {
  const viewer = { id: 'u2', name: '보기', roles: [], systems: [], status: 'active' } as unknown as Actor;
  const fakeDb = { execute: async () => ({ rows: [] }) } as never;
  it('[SC-16] ?a= · ?b=(빈 값)는 기본값이 아니라 400 VALIDATION_FORMAT(field) — 생략일 때만 기본값', async () => {
    const svc = new DictCompareService(fakeDb);
    for (const [q, field] of [[{ a: '' }, 'a'], [{ b: '' }, 'b']] as const) {
      await expect(svc.compare(viewer, q), field).rejects.toMatchObject({ status: 400, response: { code: 'VALIDATION_FORMAT', field } });
    }
    const ok = await svc.compare(viewer, {});
    expect([ok.a.v, ok.b.v]).toEqual(['start', 'now']);
  });

  it('[SC-16] 공표 조회 중 새 공표가 생겨도 기본 비교는 조회 직후의 지금까지 순서 오류 없이 읽는다(TP5301-06)', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(NOW.getTime());
    try {
      const execute = vi.fn().mockResolvedValue({ rows: [] }).mockImplementationOnce(async () => {
        await Promise.resolve();
        clock.mockReturnValue(NOW.getTime() + 2);
        return { rows: [{ round: 1, at: '2026-12-15T03:00:00.001500Z' }] };
      });
      const result = await new DictCompareService({ execute } as never).compare(viewer, {});
      expect(result.why).toBe('');
      expect(result.a).toMatchObject({ v: 'pub1', at: '2026-12-15T03:00:00.001500Z' });
      expect(result.b).toMatchObject({ v: 'now', at: '2026-12-15T03:00:00.002999Z' });
    } finally {
      clock.mockRestore();
    }
  });

  it('[SC-16] 시점은 마이크로초까지 — 소수 6자리를 버리지 않고(시각대 보정 포함) 견준다', () => {
    expect(isoMicros('2026-06-01T00:00:00.000100Z') < isoMicros('2026-06-01T00:00:00.000900Z')).toBe(true);
    expect(isoMicros('2026-06-01T09:00:00.0001+09:00')).toBe(isoMicros('2026-06-01T00:00:00.000100Z'));
    expect(isoMicros('2026-06-01T09:00+09:00')).toBe(isoMicros('2026-06-01T00:00:00.000Z'));
    expect(microIso(isoMicros('2026-06-01T00:00:00.000100Z'))).toBe('2026-06-01T00:00:00.000100Z');
    expect(microIso(isoMicros('2026-06-01T00:00:00.5Z'))).toBe('2026-06-01T00:00:00.500Z');
    expect(resolvePoint('2026-06-01T09:00:00.000900+09:00', 'b', POINTS, '비교').at).toBe('2026-06-01T00:00:00.000900Z');
  });

  it('[SC-16] 1970 이전 시각도 마이크로초를 0 ~ 999로 정규화해 되돌린다(TP5301-05)', () => {
    expect(isoMicros('1969-12-31T23:59:59.000100Z')).toBe(-999900n);
    expect(microIso(isoMicros('1969-12-31T23:59:59.000100Z'))).toBe('1969-12-31T23:59:59.000100Z');
    expect(microIso(isoMicros('1969-12-31T23:59:59.999999Z'))).toBe('1969-12-31T23:59:59.999999Z');
    expect(microIso(-1n)).toBe('1969-12-31T23:59:59.999999Z');
    expect(resolvePoint('1969-12-31T23:59:59.000100Z', 'a', POINTS, '비교').at).toBe('1969-12-31T23:59:59.000100Z');
  });

  it('[SC-16] 시점 목록 — ‘지금’은 요청마다 한 번 구한 마이크로초 값 그대로 · 정렬은 마이크로초 순(같은 밀리초 안 이름순 아님, TP5301-05)', () => {
    const nowUs = isoMicros('2026-12-15T03:00:00.123456Z');
    const pubs = [{ round: 1, at: '2026-11-01T01:00:00.000900Z' }, { round: 2, at: '2026-11-01T01:00:00.000100Z' }];
    const P = comparePoints(pubs, nowUs);
    expect(P.find((p) => p.v === 'now')!.at).toBe('2026-12-15T03:00:00.123456Z');
    expect(resolvePoint('now', 'b', P, '비교').at).toBe(microIso(nowUs));
    expect(P.map((p) => p.v)).toEqual(['start', 'pub2', 'pub1', 'd30', 'd7', 'now']);
    for (let i = 1; i < P.length; i++) expect(isoMicros(P[i - 1]!.at) <= isoMicros(P[i]!.at)).toBe(true);
  });
});

describe('[SC-16] 사전 시점 비교 — 서비스 재검사(가드 뒤 권한)', () => {
  const stopped = { id: 'u1', name: '중지', roles: ['modeler'], systems: [], status: 'stopped' } as unknown as Actor;
  it('[SC-16] dict.view를 쓸 수 없는 계정(중지)은 비교 · 내려받기 모두 DB를 읽기 전에 403 FORBIDDEN', async () => {
    const svc = new DictCompareService(null as never);
    for (const go of [() => svc.compare(stopped, {}), () => svc.download(stopped, { a: 'start', b: 'now' }, null)]) {
      await expect(go()).rejects.toMatchObject({ status: 403, response: { code: 'FORBIDDEN' } });
    }
    expect(DICT_COMPARE_TEXT.noDownload).toBe('내려받을 변경이 없습니다');
  });
});
