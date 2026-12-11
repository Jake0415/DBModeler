// T-P3-009 사전 화면 계약 연결 — 필터 팝오버 질의(F-305 · F-819) · 빈 검색 최근 변경(BH-dictionary-031 · 032) · 조건 칩 · 이력 생성 타입(F-823).
import { describe, expect, it } from 'vitest';
import type { DictCheckResult, DictHistoryEntry, DictItemDetail } from '@neodb/api-client';
import { DEFAULT_COND, PAGE_LIMIT, RECENT_LIMIT, condChips, condCount, filterCount, isRecent, nextParam, readCond, recentQuery, searchQuery, writeCond, type Cond } from '../src/pages/dictionary/cond';
import { fromDetailHistory, toRow } from '../src/pages/dict-history/historyRules';
import { impactLine, termImpact } from '../src/pages/dictionary/rowView';
import { chgFields, opRow, sameFieldsOf, withGroupId } from '../src/pages/dictionary/request/change';
import { afterOf, fieldAfter } from '../src/pages/dictionary/request/values';
import { autoAbbr, checkBody, decompAbbr, renameAbbr, toCheckItem } from '../src/pages/dictionary/request/check';
import { addRows, EMPTY_BASKET, replaceChg, type Basket, type BasketRow } from '../src/pages/dictionary/request/basket';
import { detailOf } from './dictServer';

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
  const u = (state: 'edit' | 'review' | 'confirmed', areaName: string, entityName: string, ver = 1, docId: string | null = null) => ({ areaId: 'A', areaName, entityId: 'E', entityName, itemId: 'I', kind: 'attr' as const, name: 'n', phys: 'p', state, systemCode: 'S', ver, docId });
  it('[BH-dictionary-216] 용어만 · 나눔 수는 usageSplit — 작업본은 ‘영역 › 엔터티’, 확정본(과 번호 없는 결재 중)은 ‘영역 v{n}’(같은 것은 한 번, 목업 app.js 688 소문자 — F-1071)', () => {
    const im = termImpact({ kind: 'term', usageSplit: { work: 2, review: 1, confirmed: 3 }, usages: [u('edit', '회계', '전표'), u('edit', '회계', '전표'), u('review', '회계', '전표', 4), u('confirmed', '인사', '사원', 2), u('confirmed', '인사', '부서', 2)] });
    expect(im).toEqual({ work: { n: 2, list: ['회계 › 전표'] }, review: { n: 1, list: ['회계 v4'] }, conf: { n: 3, list: ['인사 v2'] } });
  });
  it('[BH-dictionary-216][F-1069] 결재 중 줄은 결재 문서 번호(목업 app.js 688 r.review.push(x.id)) — 같은 문서는 한 번, 번호가 없는(가려진) 행만 ‘영역 v{n}’', () => {
    const im = termImpact({ kind: 'term', usageSplit: { work: 0, review: 3, confirmed: 0 }, usages: [u('review', '회계', '전표', 2, 'REQ-2026-0101'), u('review', '회계', '분개', 2, 'REQ-2026-0101'), u('review', '인사', '사원', 1, 'REQ-2026-0102'), u('review', '자재', '품목', 3)] });
    expect(im?.review).toEqual({ n: 3, list: ['REQ-2026-0101', 'REQ-2026-0102', '자재 v3'] });
    expect(impactLine('결재 중', im!.review)).toBe('결재 중 3 — REQ-2026-0101, REQ-2026-0102, 자재 v3');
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

describe('적용 범위 · 도메인 신청 값(F-801 · F-693 · F-398)', () => {
  const det = (o: Partial<DictItemDetail>) => detailOf(o.kind ?? 'word', o);
  it('[BH-dictionary-069] 변경 폼 칸에 ‘적용 범위’ — 목업 EDIT_FIELDS 순서, 지금 값은 ‘공통’ 또는 시스템 코드', () => {
    expect(chgFields(det({ kind: 'word' })).map((f) => f.l)).toEqual(['단어명', '영문약어명', '영문명', '형식단어', '적용 범위', '설명', '이음동의어', '금칙어']);
    expect(chgFields(det({ kind: 'term' })).map((f) => f.l)).toEqual(['용어명', '영문약어명', '도메인', '영문명', '적용 범위', '설명']);
    expect(chgFields(det({ kind: 'entity-term' })).map((f) => f.l)).toEqual(['엔터티명', '영문약어명', '영문명', '적용 범위', '설명']);
    expect(chgFields(det({ kind: 'domain' })).map((f) => f.l)).toEqual(['도메인명', '물리 타입', '허용 값', '도메인그룹', '보안 속성', '법정 근거', '적용 범위', '설명']);
    // TP3009-03 · R1-01: 코드는 적용 범위 + 대상 시스템(목업 app.js 1104 code — 코드명 · 영문명 · 설명 · 적용 범위 · 대상 시스템, dictionary.html 541)
    // T-P3-903: 도메인(자체 규격) · 코드값 칸이 더해진다(목업 EDIT_FIELDS code의 코드값 + MD-30 규격)
    expect(chgFields(det({ kind: 'code' })).map((f) => f.l)).toEqual(['코드명', '영문명', '설명', '도메인', '적용 범위', '대상 시스템', '코드값']);
    expect(chgFields(det({ kind: 'code', scope: 'system', targetSystem: 'ERP' })).find((f) => f.l === '적용 범위')).toMatchObject({ cur: 'ERP', ui: 'scope' });
    expect(chgFields(det({ kind: 'code', scope: 'system', targetSystem: 'ERP' })).find((f) => f.l === '대상 시스템')).toMatchObject({ cur: 'ERP', ui: 'sys' });
    expect(chgFields(det({ kind: 'code' })).find((f) => f.l === '대상 시스템')!.cur).toBe('');
    // 같은 값 일괄 변경도 코드끼리면 적용 범위 · 대상 시스템을 고를 수 있다
    expect(sameFieldsOf([det({ kind: 'code' }), det({ kind: 'code', id: 'C-2' })])).toEqual(expect.arrayContaining(['적용 범위', '대상 시스템']));
    const sc = (d: DictItemDetail) => chgFields(d).find((f) => f.l === '적용 범위')!;
    expect(sc(det({ kind: 'word' }))).toMatchObject({ cur: '공통', ui: 'scope' });
    expect(sc(det({ kind: 'word', scope: 'system', targetSystem: 'ERP' })).cur).toBe('ERP');
  });
  it('[BH-dictionary-105] 변경 ‘적용 범위’ → after.scope · targetSystem(공통이면 null)', () => {
    expect(fieldAfter('적용 범위', 'ERP')).toEqual({ scope: 'system', targetSystem: 'ERP' });
    expect(fieldAfter('적용 범위', '공통')).toEqual({ scope: 'common', targetSystem: null });
  });
  it('[BH-dictionary-105] R1-01 — 코드 ‘대상 시스템’만 바꿔도 after.scope · targetSystem(D-073), 비우면 공통 코드', () => {
    const row = (chg: Record<string, [string, string]>) => opRow({ id: 'C-1', kind: 'code', name: '성별코드', ver: 1 }, 'change', chg);
    expect(afterOf(row({ '대상 시스템': ['', 'ERP'] }))).toEqual({ scope: 'system', targetSystem: 'ERP' });
    expect(afterOf(row({ '대상 시스템': ['ERP', ''] }))).toEqual({ scope: 'common', targetSystem: null });
    // 둘 다 바꾸면 대상 시스템이 정한다(목업: 대상 시스템 = 시스템 코드의 그 시스템)
    expect(afterOf(row({ '대상 시스템': ['', 'ERP'], '적용 범위': ['공통', '공통'] }))).toEqual({ scope: 'system', targetSystem: 'ERP' });
    expect(checkBody([{ ...row({ '대상 시스템': ['', 'ERP'] }), key: 'c' }]).items[0]).toMatchObject({ codeScope: 'system', sys: 'ERP', chg: ['scope', 'targetSystem'] });
  });
  it('[BH-dictionary-105] R2-01 — 같은 저장값(scope · targetSystem)을 바꾸는 적용 범위 · 대상 시스템을 합치면 나중에 고른 값이 이긴다(목업 764 ~ 765)', () => {
    const row = (chg: Record<string, [string, string]>) => opRow({ id: 'C-1', kind: 'code', name: '성별코드', ver: 1 }, 'change', chg);
    const merge = (first: BasketRow, next: BasketRow) => addRows({ ...EMPTY_BASKET, id: 'b', items: [first] }, [next]).basket.items[0]!;
    // 대상 시스템 ERP → 적용 범위 CRM(일괄)
    const a = merge(row({ '대상 시스템': ['', 'ERP'] }), row({ '적용 범위': ['공통', 'CRM'] }));
    expect(afterOf(a)).toEqual({ scope: 'system', targetSystem: 'CRM' });
    expect(checkBody([{ ...a, key: 'c' }]).items[0]).toMatchObject({ codeScope: 'system', sys: 'CRM' });
    // 적용 범위 CRM → 대상 시스템 ERP(일괄)
    expect(afterOf(merge(row({ '적용 범위': ['공통', 'CRM'] }), row({ '대상 시스템': ['', 'ERP'] })))).toEqual({ scope: 'system', targetSystem: 'ERP' });
    // 나중에 공통으로 돌리면 공통
    expect(afterOf(merge(row({ '대상 시스템': ['', 'ERP'] }), row({ '적용 범위': ['공통', '공통'] })))).toEqual({ scope: 'common', targetSystem: null });
    expect(afterOf(merge(row({ '적용 범위': ['공통', 'CRM'] }), row({ '대상 시스템': ['', ''] })))).toEqual({ scope: 'common', targetSystem: null });
    // 짝이 아닌 칸은 그대로 합친다
    expect(afterOf(merge(row({ '대상 시스템': ['', 'ERP'], 설명: ['', '가'] }), row({ '적용 범위': ['공통', 'CRM'] })))).toEqual({ description: '가', scope: 'system', targetSystem: 'CRM' });
  });
  it('[BH-dictionary-118] 새 항목 적용 범위(rq-scope)는 신규 after에 scope=system · targetSystem, 없으면 싣지 않는다(기관 공통 기본)', () => {
    const r: BasketRow = { key: 'k', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', scope: { code: 'ERP', name: '통합ERP' } };
    expect(afterOf(r)).toEqual({ scope: 'system', targetSystem: 'ERP' });
    // TP3009-09: 기관 공통을 고르면(scope 없음) 공통을 명시한다 — scope=common · targetSystem=null(D-073)
    expect(afterOf({ ...r, scope: undefined })).toEqual({ scope: 'common', targetSystem: null });
  });
  it('[F-398] 신규 도메인 — dataType은 dictDataTypeOfAb 표준 이름, 그룹은 groupId(문맥 id)', () => {
    const a = afterOf({ key: 'd', kind: 'domain', op: 'add', name: '금액N15', abbr: '', vals: { group: '금액', gid: 'G5', cls: '금액', dataType: 'N', len: '15' } });
    expect(a).toMatchObject({ dataType: 'NUMERIC', length: 15, groupId: 'G5' });
    expect(afterOf({ key: 'd', kind: 'domain', op: 'add', name: 'x', abbr: '', vals: { dataType: 'Q' } })).toEqual({ dataType: 'Q', scope: 'common', targetSystem: null });
  });
  it('[F-398] TP3009-04 — 변경으로 도메인그룹을 바꿔 담으면 after.groupId(고른 그룹 id)', () => {
    const groups = [
      { id: 'G1', name: '번호' },
      { id: 'G5', name: '금액' },
    ];
    const row = withGroupId(opRow({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 1 }, 'change', { 도메인그룹: ['번호', '금액'] }), groups);
    expect(afterOf(row)).toEqual({ groupId: 'G5' });
    // 그룹을 바꾸지 않은 변경 · 모르는 그룹 이름이면 groupId 없음
    const other = withGroupId(opRow({ id: 'D-1', kind: 'domain', name: '금액N15', ver: 1 }, 'change', { 설명: ['', '새 설명'] }), groups);
    expect(afterOf(other)).toEqual({ description: '새 설명' });
    expect(afterOf(withGroupId(opRow({ id: 'D-1', kind: 'domain', name: 'x', ver: 1 }, 'change', { 도메인그룹: ['번호', '없는그룹'] }), groups))).toBeUndefined();
  });
  it('[F-398] R1-02 — 기존 변경 행을 다시 고치거나(단건) 같은 항목 변경을 합치면(일괄) groupId도 새 그룹으로, 그룹을 모르면 이전 id를 버린다', () => {
    const groups = [
      { id: 'G1', name: '번호' },
      { id: 'G5', name: '금액' },
      { id: 'G7', name: '명칭' },
    ];
    const D = { id: 'D-1', kind: 'domain' as const, name: '금액N15', ver: 1 };
    const first = withGroupId(opRow(D, 'change', { 도메인그룹: ['번호', '금액'] }), groups);
    // 일괄 병합(addRows) — 뒤 값이 이긴다
    const b0: Basket = { ...EMPTY_BASKET, id: 'b', items: [first] };
    const m1 = addRows(b0, [withGroupId(opRow(D, 'change', { 도메인그룹: ['번호', '명칭'] }), groups)]).basket.items[0]!;
    expect(afterOf(m1)).toEqual({ groupId: 'G7' });
    const m2 = addRows(b0, [withGroupId(opRow(D, 'change', { 도메인그룹: ['번호', '없는그룹'] }), groups)]).basket.items[0]!;
    expect(afterOf(m2)?.groupId).toBeUndefined();
    // 그룹을 건드리지 않은 변경을 합치면 앞서 고른 그룹 id는 그대로
    const m3 = addRows(b0, [opRow(D, 'change', { 설명: ['', '새'] })]).basket.items[0]!;
    expect(afterOf(m3)).toEqual({ groupId: 'G5', description: '새' });
    // 단건 다시 고치기(replaceChg) — 폼의 바뀐 칸 전체로 바꾸고 그룹 id도 새 행 것으로
    expect(afterOf(replaceChg(first, withGroupId(opRow(D, 'change', { 도메인그룹: ['번호', '명칭'] }), groups)))).toEqual({ groupId: 'G7' });
    expect(afterOf(replaceChg(first, opRow(D, 'change', { 설명: ['', '새'] })))).toEqual({ description: '새' });
    expect(replaceChg(first, opRow(D, 'change', { 설명: ['', '새'] })).key).toBe(first.key);
  });
  it('[F-414] 검사 입력에 적용 범위 — codeScope · sys(신청 · 반영과 같은 finalDictScope 판정), 도메인은 scope=시스템 코드', () => {
    const it1 = toCheckItem({ key: 'k', kind: 'domain', op: 'change', id: 'D-1', name: '금액', abbr: '', chg: { '적용 범위': ['공통', 'ERP'] } });
    expect(it1).toMatchObject({ codeScope: 'system', sys: 'ERP', scope: 'ERP' });
    const it2 = toCheckItem({ key: 'k', kind: 'word', op: 'change', id: 'W-1', name: '고객', abbr: 'CUST', chg: { '적용 범위': ['ERP', '공통'] } });
    expect(it2).toMatchObject({ codeScope: 'common', sys: '' });
  });
});

describe('미리 검사 — 분해 결과 · 바뀐 칸(F-373 · F-798 · F-409)', () => {
  const res = (decomp: DictCheckResult['results'][number]['decomp']): DictCheckResult => ({ blocking: false, policyVer: 1, results: [{ key: 'k', problems: [], decomp }] });
  it('[MD-06][ST-R05] 분해 결과의 결합 약어로 채운다 — 모르는 조각이 있으면 채우지 않는다', () => {
    expect(decompAbbr(res({ abbr: 'CUST_NO', parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '번호', abbr: 'NO', ok: true }], sus: false, unknown: [] }), 'k')).toBe('CUST_NO');
    expect(decompAbbr(res({ abbr: 'CUST_?', parts: [], sus: false, unknown: ['뭐'] }), 'k')).toBeNull();
    expect(decompAbbr(res(null), 'k')).toBeNull();
    expect(decompAbbr(res(undefined), 'zz')).toBeNull();
  });
  it('[F-373] TP3009-05 — 미리 검사로 채운 약어는 이름을 고치면 새 분해로 바뀌고, 사람이 쓴 약어는 두며, 분해가 없으면 옛 자동 약어를 비운다', () => {
    expect(autoAbbr('', '', 'CUST_NO')).toEqual({ abbr: 'CUST_NO', auto: 'CUST_NO' });
    expect(autoAbbr('CUST_NO', 'CUST_NO', 'CUST_NM')).toEqual({ abbr: 'CUST_NM', auto: 'CUST_NM' });
    expect(autoAbbr('CUST_NO', 'CUST_NO', null)).toEqual({ abbr: '', auto: '' });
    expect(autoAbbr('MY_AB', 'CUST_NO', 'CUST_NM')).toEqual({ abbr: 'MY_AB', auto: 'CUST_NO' });
  });
  it('[F-373] R1-04 — 이름이 바뀌는 즉시 이전 자동 약어를 비운다(목업 656 input), 사람이 쓴 약어는 둔다', () => {
    expect(renameAbbr('CUST_NO', 'CUST_NO')).toEqual({ abbr: '', auto: '' });
    expect(renameAbbr('MY_AB', 'CUST_NO')).toEqual({ abbr: 'MY_AB', auto: 'CUST_NO' });
    expect(renameAbbr('', '')).toEqual({ abbr: '', auto: '' });
    expect(renameAbbr('MY_AB', '')).toEqual({ abbr: 'MY_AB', auto: '' });
  });
  it('[MD-06] F-798 — 1음절 의심(sus)이어도 목업(dictionary.html 649)대로 결합 약어를 채운다', () => {
    expect(decompAbbr(res({ abbr: 'A_B', parts: [], sus: true, unknown: [] }), 'k')).toBe('A_B');
  });
  it('[F-409] 변경 행은 바뀐 칸(chg — 신청 값 키)을 함께 보낸다, 신규 · 사용 중지는 없음', () => {
    const body = checkBody([
      { key: 'c', kind: 'word', op: 'change', id: 'W-1', name: '고객', abbr: 'CUST', chg: { 영문명: ['', 'Customer'], '적용 범위': ['공통', 'ERP'], 도메인그룹: ['a', 'b'] } },
      { key: 'a', kind: 'word', op: 'add', name: '새말', abbr: 'NEW' },
    ]);
    expect((body.items[0] as { chg?: string[] }).chg).toEqual(['eng', 'scope', 'targetSystem', 'group']);
    expect('chg' in body.items[1]!).toBe(false);
  });
});
