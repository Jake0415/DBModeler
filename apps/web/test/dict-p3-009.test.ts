// T-P3-009 사전 화면 계약 연결 — 필터 팝오버 질의(F-305 · F-819) · 빈 검색 최근 변경(BH-dictionary-031 · 032) · 조건 칩 · 이력 생성 타입(F-823).
import { describe, expect, it } from 'vitest';
import type { DictHistoryEntry } from '@neodb/api-client';
import { DEFAULT_COND, PAGE_LIMIT, RECENT_LIMIT, condChips, condCount, filterCount, isRecent, nextParam, readCond, recentQuery, searchQuery, writeCond, type Cond } from '../src/pages/dictionary/cond';
import { fromDetailHistory, toRow } from '../src/pages/dict-history/historyRules';
import { impactLine, termImpact } from '../src/pages/dictionary/rowView';

const C = (o: Partial<Cond>): Cond => ({ ...DEFAULT_COND, ...o });

describe('필터 팝오버 질의(F-305 · F-819)', () => {
  it('[BH-dictionary-219] 주소 fcha · 상태 · 그룹 · 적용 범위 · 변경일 · 길이 · 도메인 연결 · 원본 폐기를 읽고 같은 주소로 쓴다(왕복)', () => {
    const s = '?fcha=8&st=%EC%8B%A0%EC%B2%AD+%EC%A4%91&dg=G1&fscope=ERP&since=7&flen=0-10&fdom=y&disc=1&ret=1';
    const r = readCond(s);
    expect(r.cond).toEqual(C({ fcha: '8', st: 'pending', dg: 'G1', fscope: 'ERP', since: '7', flen: '0-10', fdom: 'y', disc: true }));
    const back = writeCond('?ret=1', r.cond, '');
    expect(readCond(back)).toEqual(r);
    const p = new URLSearchParams(back);
    expect(p.get('st')).toBe('신청 중'); // 목업 condState — 상태 칩 글자 그대로
    expect(p.get('ret')).toBe('1');
  });
  it('[BH-dictionary-219] 꼴이 틀린 값은 버린다(서버 400 대신 전체) — fcha 0 · 글자, since 3, flen 거꾸로, fdom x', () => {
    expect(readCond('?fcha=0&since=3&flen=20-10&fdom=x&st=zz&disc=2').cond).toEqual(DEFAULT_COND);
    expect(readCond('?fcha=abc').cond.fcha).toBeUndefined();
    expect(readCond('?st=pending').cond.st).toBe('pending'); // 계약 값도 읽는다
  });
  it('[BH-dictionary-219] 목록 질의에 계약 칸으로 싣는다 — fcha는 정수, disc는 "1", 빈 값은 보내지 않는다', () => {
    expect(searchQuery(C({ fcha: '8', st: 'retired', dg: 'G1', fscope: 'only-sys', since: '30', flen: '11-100', fdom: 'n', disc: true }))).toEqual({
      limit: PAGE_LIMIT,
      fcha: 8,
      st: 'retired',
      dg: 'G1',
      fscope: 'only-sys',
      since: '30',
      flen: '11-100',
      fdom: 'n',
      disc: '1',
    });
    expect(searchQuery(C({ all: true }))).toEqual({ limit: PAGE_LIMIT });
  });
  it('[BH-dictionary-219] 조건 칩 — 목업 LBL 글자(제정 차수: 8차에 제정 · 상태 · 그룹 이름 · 적용 범위 · 원본 폐기 포함), 필터 단추 수는 검색어 · 종류를 빼고 센다', () => {
    const c = C({ q: '고객', src: 'org', st: 'unused', dg: 'G1', fscope: 'ERP', fcha: '8', since: '7', flen: '101-99999', fdom: 'y', disc: true });
    expect(condChips(c, { groups: { G1: '금액' }, systems: { ERP: '통합ERP' } }).map(([, l]) => l)).toEqual([
      '검색: 고객',
      '출처: 기관',
      '상태: 안 씀(모델에서)',
      '도메인그룹: 금액',
      '변경일: 최근 7일',
      '길이: 101 이상',
      '도메인 연결: 연결됨',
      '적용 범위: 통합ERP 전용 + 기관 공통',
      '제정 차수: 8차에 제정',
      '원본 폐기 포함',
    ]);
    expect(filterCount(c)).toBe(9);
    expect(condChips(C({ st: 'retired', fscope: 'only-sys', dg: 'GX' }), {}).map(([, l]) => l)).toEqual(['상태: 사용 중지', '도메인그룹: GX', '적용 범위: 시스템 전용만']);
  });
});

describe('빈 검색 = 기관 사전 최근 변경(BH-dictionary-031 · 032 · MS-dictionary-1)', () => {
  it('[BH-dictionary-031] 조건이 하나도 없으면 최근 변경 — sort=recent&src=org&limit=8, 이어 받지 않는다', () => {
    expect(isRecent(DEFAULT_COND)).toBe(true);
    expect(recentQuery()).toEqual({ sort: 'recent', src: 'org', limit: RECENT_LIMIT });
    expect(RECENT_LIMIT).toBe(8);
    expect(nextParam(DEFAULT_COND, { items: Array.from({ length: 8 }), total: 300, nextCursor: 'k' }, { page: 1, cursor: null }, 8, true)).toBeUndefined();
  });
  it('[BH-dictionary-032] [전체 보기](all) · 검색어 · 종류 · 출처 · 필터 · 원본 폐기 중 하나라도 있으면 최근 변경이 아니다', () => {
    for (const o of [{ all: true }, { q: '고객' }, { kind: 'word' as const }, { src: 'common' as const }, { fcha: '8' }, { disc: true }, { st: 'mine' as const }]) expect(isRecent(C(o)), JSON.stringify(o)).toBe(false);
  });
  it('[BH-dictionary-032] 전체 보기는 주소 all=1로 남지만 조건 수(저장한 검색 · 빈 결과 문구)에는 세지 않는다', () => {
    expect(writeCond('', C({ all: true }), '')).toBe('?all=1');
    expect(readCond('?all=1').cond.all).toBe(true);
    expect(condCount(C({ all: true }))).toBe(0);
    expect(condCount(C({ fcha: '8' }))).toBe(1);
  });
});

describe('이력 — 생성 타입 DictHistoryEntry(F-823 · F-826)', () => {
  const h = (o: Partial<DictHistoryEntry>): DictHistoryEntry => ({
    after: null,
    at: '2026-12-01T01:00:00.000Z',
    before: null,
    by: 'u1',
    byName: '김모델',
    docId: 'REQ-1',
    op: 'change',
    title: '설명 변경',
    ver: 2,
    why: null,
    ...o,
  });
  it('[BH-dictionary-085] 사유 · 신청 · 승인 출처 · 공표 차수를 그대로 옮긴다', () => {
    const v = fromDetailHistory(h({ before: { name: '고객', description: '' }, after: { name: '고객', description: '손님' }, why: '설명 보강', origin: 'approved', pub: 3 }), 'word');
    expect(v).toMatchObject({ act: 'change', item: '고객', ver: 2, docId: 'REQ-1', why: '설명 보강', origin: 'approved', pub: 3, byName: '김모델' });
  });
  it('[BH-dictionary-085] 빈 문자열과 NULL 이전 값을 나눠 적는다 — ‘(빈 문자열)’ · ‘(NULL)’', () => {
    const r = toRow(fromDetailHistory(h({ before: { name: '고객', description: '', eng: null }, after: { name: '고객', description: '손님', eng: 'Customer' } }), 'word'));
    const txt = JSON.stringify(r);
    expect(txt).toContain('(빈 문자열)');
    expect(txt).toContain('(NULL)');
  });
  it('[BH-dictionary-085] 추가 · 삭제(before · after가 null)도 이름을 남은 쪽에서 읽는다', () => {
    expect(fromDetailHistory(h({ op: 'add', after: { name: '새말' } }), 'word').item).toBe('새말');
    expect(fromDetailHistory(h({ op: 'delete', before: { name: '옛말' } }), 'word').item).toBe('옛말');
    expect(fromDetailHistory(h({ origin: undefined, pub: undefined }), 'word')).toMatchObject({ origin: null, pub: null });
  });
});

describe('삭제 담기 영향 나눔(F-802 · BH-dictionary-216)', () => {
  const u = (state: 'edit' | 'review' | 'confirmed', areaName: string, entityName: string, ver = 1) => ({ areaId: 'A', areaName, entityId: 'E', entityName, itemId: 'I', kind: 'attr' as const, name: 'n', phys: 'p', state, systemCode: 'S', ver });
  it('[BH-dictionary-216] 용어만 · 나눔 수는 usageSplit — 작업본은 ‘영역 › 엔터티’, 결재 중 · 확정본은 ‘영역 V{n}’(같은 것은 한 번)', () => {
    const im = termImpact({ kind: 'term', usageSplit: { work: 2, review: 1, confirmed: 3 }, usages: [u('edit', '회계', '전표'), u('edit', '회계', '전표'), u('review', '회계', '전표', 4), u('confirmed', '인사', '사원', 2), u('confirmed', '인사', '부서', 2)] });
    expect(im).toEqual({ work: { n: 2, list: ['회계 › 전표'] }, review: { n: 1, list: ['회계 V4'] }, conf: { n: 3, list: ['인사 V2'] } });
  });
  it('[BH-dictionary-216] 쓰는 곳이 없거나 용어가 아니면 확인 창 없음(null) · usageSplit이 없으면 사용처 상태로 센다', () => {
    expect(termImpact({ kind: 'term', usageSplit: { work: 0, review: 0, confirmed: 0 }, usages: [] })).toBeNull();
    expect(termImpact({ kind: 'word', usageSplit: { work: 3, review: 0, confirmed: 0 }, usages: [] })).toBeNull();
    expect(termImpact({ kind: 'term', usages: [u('edit', '회계', '전표'), u('edit', '회계', '분개')] })?.work).toEqual({ n: 2, list: ['회계 › 전표', '회계 › 분개'] });
  });
  it('[BH-dictionary-216] 목록은 앞 5개 + ‘외 n’(목업 termImpactHtml)', () => {
    expect(impactLine('작업본', { n: 7, list: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })).toBe('작업본 7 — a, b, c, d, e 외 2');
    expect(impactLine('결재 중', { n: 0, list: [] })).toBe('결재 중 0');
  });
});
