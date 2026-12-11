// 코드 · 코드값 신청 폼 순수 함수(T-P3-903) — 규격 필수(F-1184) · 줄 입력 · 전후 비교 · 바구니 행 ↔ 폼 · 신청 값
import { describe, expect, it } from 'vitest';
import type { DictItemDetail } from '@neodb/api-client';
import {
  C0,
  OWN_SPEC,
  codeChange,
  codeDiffLines,
  codeDomains,
  codeFormOf,
  codeFormOfItem,
  codeHelp,
  codeRow,
  codeSpecWhy,
  codeValueLines,
  specOf,
  specText,
  type CodeForm,
} from '../src/pages/dictionary/request/codeForm';
import { addRows, basketBlock, EMPTY_BASKET, replaceChg, type BasketRow } from '../src/pages/dictionary/request/basket';
import { afterOf } from '../src/pages/dictionary/request/values';
import { rulesCheckPort, toCheckItem, withBasketDomains } from '../src/pages/dictionary/request/check';
import { redoRows } from '../src/pages/dictionary/request/redo';
import { chgFields } from '../src/pages/dictionary/request/change';

const SYS = [{ code: 'RQMS', name: '요구사항관리' }];
const f = (x: Partial<CodeForm> = {}): CodeForm => ({ ...C0, name: '시험코드', abbr: 'zqcd', dom: '코드C2', sys: 'RQMS', vals: '01 하나\n02 둘 (미사용)', ...x });
const val = (value: string, meaning: string, sort: number, x = {}) => ({ value, meaning, sort, parentValue: null, status: 'active' as const, validFrom: null, validTo: null, ...x });
const detail = (x: Partial<DictItemDetail> = {}, values = [val('01', '문서', 1), val('02', '코드', 2, { parentValue: '01', validFrom: '2026-01-01' })]) =>
  ({
    id: 'C-O001', kind: 'code', src: 'org', name: '산출물유형', abbr: 'DLVRBL_TY', eng: '', ver: 2, status: 'active', description: '', scope: 'system', targetSystem: 'RQMS',
    synonyms: [], forbidden: [], pending: [], usageTotal: 0, relations: { terms: { items: [], total: 0 }, domain: { id: 'D-1', name: '코드C2' } },
    code: { codeType: '기관', values, scope: 'system', targetSystem: 'RQMS', structure: 'flat', orgName: '', partial: false },
    ...x,
  }) as unknown as DictItemDetail;

describe('코드 규격 — 도메인 또는 자체 규격(F-1184)', () => {
  it('도메인도 자체 규격도 없으면 이유, 있으면 null', () => {
    expect(codeSpecWhy(f({ dom: '' }))).toBe('도메인을 고르거나 자체 규격(타입 · 길이)을 정하세요');
    expect(codeSpecWhy(f({ dom: OWN_SPEC, ownType: 'CHAR', ownLen: '' }))).toBe('자체 규격의 길이를 1 ~ 4,000 정수로 쓰세요');
    expect(codeSpecWhy(f({ dom: OWN_SPEC, ownType: 'CHAR', ownLen: '4001' }))).not.toBeNull();
    expect(codeSpecWhy(f({ dom: OWN_SPEC, ownType: 'CHAR', ownLen: '2' }))).toBeNull();
    expect(codeSpecWhy(f())).toBeNull();
  });
  it('바구니에서도 막는다 — 규격 없는 새 코드 · 규격을 지운 변경은 신청할 수 없다', () => {
    const add: BasketRow = { key: 'a', kind: 'code', op: 'add', name: '가', abbr: 'A', codeVals: [{ value: '1', meaning: '가', sort: 1 }] };
    expect(basketBlock([add])).toBe('코드 ‘가’에 도메인도 자체 규격(타입 · 길이)도 없습니다 — [고치기]로 정하세요');
    expect(basketBlock([{ ...add, dom: '코드C2' }])).toBeNull();
    expect(basketBlock([{ ...add, vals: { ownType: 'CHAR', ownLen: '2' } }])).toBeNull();
    expect(basketBlock([{ key: 'b', kind: 'code', op: 'change', id: 'C-O001', name: '나', chg: { 도메인: ['코드C2', ''] } }])).toContain('나');
    expect(basketBlock([{ key: 'b', kind: 'code', op: 'change', id: 'C-O001', name: '나', chg: { 도메인: ['코드C2', '자체 규격 CHAR(3)'] } }])).toBeNull();
  });
  it('자체 규격 글 ↔ 값', () => {
    expect(specText('VARCHAR', 20)).toBe('자체 규격 VARCHAR(20)');
    expect(specOf('자체 규격 VARCHAR(20)')).toEqual({ ownType: 'VARCHAR', ownLength: 20 });
    expect(specOf('코드C2')).toBeNull();
  });
  it('도메인 목록 — 코드 · 여부 · 구분 도메인만, 바구니의 새 도메인 포함', () => {
    const dict = ['코드C2', '명V100', '여부C1', '구분C1', '코드C10'].map((name, i) => ({ id: `D${i}`, kind: 'domain' as const, name, abbr: '', ver: 1, status: (name === '구분C1' ? 'retired' : 'active') as 'active' | 'retired' }));
    expect(codeDomains(dict, [{ key: 'x', kind: 'domain', op: 'add', name: '코드C7' }])).toEqual(['코드C2', '코드C7', '코드C10', '여부C1']);
  });
});

describe('새 코드 — 폼 → 바구니 행 → 신청 값', () => {
  it('[BH-dictionary-127] 코드명 · 영문 코드명이 비면 그 칸', () => {
    expect(codeRow(f({ name: ' ' }), SYS)).toEqual({ error: '코드명을 입력하세요', field: 'cd-name' });
    expect(codeRow(f({ abbr: '' }), SYS)).toEqual({ error: '영문 코드명을 입력하세요', field: 'cd-abbr' });
    expect(codeRow(f({ dom: '' }), SYS)).toMatchObject({ field: 'cd-dom' });
    expect(codeRow(f({ scope: 'system', sys: '' }), SYS)).toMatchObject({ field: 'cd-sys' });
  });
  it('코드값 검사는 rules — 없음 · 길이 · 중복 · 이름 없음이면 담지 않는다', () => {
    expect(codeRow(f({ vals: '' }), SYS)).toEqual({ error: '코드값을 한 줄에 하나씩 입력하세요', field: 'cd-vals' });
    expect(codeRow(f({ vals: '1 하나' }), SYS)).toMatchObject({ field: 'cd-vals', error: expect.stringContaining('길이 2자와 다른 값: 1') });
    expect(codeRow(f({ vals: '01 하나\n01 둘' }), SYS)).toMatchObject({ error: '코드값 중복: 01' });
    expect(codeRow(f({ vals: '01' }), SYS)).toMatchObject({ error: '이름이 빈 코드값: 01' });
  });
  it('앞자리 0 · (미사용)을 지키고 신청 값 after에 그대로 싣는다', () => {
    const r = codeRow(f({ ctype: '법정' }), SYS);
    if (!('row' in r)) throw new Error(r.error);
    expect(r.row).toMatchObject({ kind: 'code', op: 'add', name: '시험코드', abbr: 'ZQCD', dom: '코드C2', scope: { code: 'RQMS', name: '요구사항관리' } });
    expect(afterOf(r.row)).toEqual({
      codeType: '법정', scope: 'system', targetSystem: 'RQMS',
      values: [{ value: '01', meaning: '하나', sort: 1 }, { value: '02', meaning: '둘', sort: 2, status: 'retired' }],
    });
    expect(toCheckItem(r.row)).toMatchObject({ dom: '코드C2', codeScope: 'system', sys: 'RQMS', vals: [{ v: '01', nm: '하나' }, { v: '02', nm: '둘' }] });
    expect(toCheckItem(r.row)).not.toHaveProperty('ownType');
  });
  it('자체 규격 — dom 없이 ownType · ownLength, 값 길이는 그 규격으로', () => {
    const r = codeRow(f({ scope: 'common', dom: OWN_SPEC, ownType: 'VARCHAR', ownLen: '3', vals: 'A 가\nABC 나' }), SYS);
    if (!('row' in r)) throw new Error(r.error);
    expect(r.row.dom).toBeUndefined();
    expect(r.row.scope).toBeUndefined();
    expect(afterOf(r.row)).toMatchObject({ ownType: 'VARCHAR', ownLength: 3, scope: 'common' });
    expect(toCheckItem(r.row)).toMatchObject({ ownType: 'VARCHAR', ownLength: 3 });
    expect(codeRow(f({ dom: OWN_SPEC, ownType: 'NUMERIC', ownLen: '2', vals: 'A 가' }), SYS)).toMatchObject({ error: expect.stringContaining('숫자 2자리까지') });
  });
  it('도메인의 사전 값(타입 · 허용값)을 알면 그것으로 검사한다', () => {
    const dom = { id: 'D', kind: 'domain' as const, name: '코드V5', abbr: '', ver: 1, status: 'active' as const, dataType: 'VARCHAR', length: 5, allowed: '' };
    expect(codeRow(f({ dom: '코드V5', vals: '1 가' }), SYS, [dom])).toHaveProperty('row');
    expect(codeRow(f({ dom: '코드V5', vals: '1 가' }), SYS, [])).toHaveProperty('error');
  });
  it('입력 도움말 — 빈 값 안내 · 정상 · 문제', () => {
    expect(codeHelp(f({ vals: '' }))).toEqual({ tone: '', text: '값을 입력하면 길이 · 중복을 바로 확인합니다 · 앞자리 0은 그대로 보존' });
    expect(codeHelp(f())).toEqual({ tone: 'ok', text: '코드값 2개 · 길이 · 중복 정상' });
    expect(codeHelp(f({ vals: '1 가' })).tone).toBe('bad');
  });
  it('바구니 행 ↔ 폼, 복사해서 신규', () => {
    const r = codeRow(f({ ctype: '기관' }), SYS);
    if (!('row' in r)) throw new Error(r.error);
    expect(codeFormOf(r.row)).toEqual({ ...f({ abbr: 'ZQCD', ctype: '기관', scope: 'system' }), ownType: C0.ownType, ownLen: '', base: r.row.codeVals });
    const own = codeRow(f({ dom: OWN_SPEC, ownType: 'CHAR', ownLen: '2' }), SYS);
    if (!('row' in own)) throw new Error(own.error);
    expect(codeFormOf(own.row)).toMatchObject({ dom: OWN_SPEC, ownType: 'CHAR', ownLen: '2' });
    expect(codeFormOfItem(detail())).toMatchObject({ name: '산출물유형', abbr: 'DLVRBL_TY', dom: '코드C2', scope: 'system', sys: 'RQMS', ctype: '기관', vals: '01 문서\n02 코드' });
  });
});

describe('코드 변경 — 고치기 전 목록을 지킨다', () => {
  it('변경 폼 칸에 도메인 · 코드값이 있다(코드값은 줄 글)', () => {
    expect(chgFields(detail()).map((x) => [x.l, x.cur])).toEqual([
      ['코드명', '산출물유형'], ['영문명', ''], ['설명', ''], ['도메인', '코드C2'], ['적용 범위', 'RQMS'], ['대상 시스템', 'RQMS'], ['코드값', '01 문서\n02 코드'],
    ]);
  });
  it('줄로 고쳐도 상위 값 · 유효기간이 남는다', () => {
    const c = codeChange(detail(), { 코드값: '01 문서\n02 프로그램\n99 기타' });
    expect(c.problems).toEqual([]);
    expect(c.codeVals).toEqual([
      { ...val('01', '문서', 1) },
      { ...val('02', '프로그램', 2, { parentValue: '01', validFrom: '2026-01-01' }) },
      { value: '99', meaning: '기타', sort: 3, parentValue: null, status: 'active' },
    ]);
    const row: BasketRow = { key: 'k', kind: 'code', op: 'change', id: 'C-O001', name: '산출물유형', dom: '코드C2', chg: { 코드값: ['x', 'y'] }, codeVals: c.codeVals! };
    expect(afterOf(row)).toEqual({ values: [
      { value: '01', meaning: '문서', sort: 1, validFrom: null, validTo: null },
      { value: '02', meaning: '프로그램', sort: 2, parentValue: '01', validFrom: '2026-01-01', validTo: null },
      { value: '99', meaning: '기타', sort: 3 },
    ] });
    expect(toCheckItem(row).vals).toEqual([{ v: '01', nm: '문서' }, { v: '02', nm: '프로그램', parent: '01' }, { v: '99', nm: '기타' }]);
  });
  it('상위 값을 지우면 · 바꾼 도메인과 길이가 다르면 막는다', () => {
    expect(codeChange(detail(), { 코드값: '02 코드' }).problems).toEqual(['상위 값이 목록에 없음: 02 → 01']);
    expect(codeChange(detail(), { 도메인: '코드C3' }).problems[0]).toContain('길이 3자와 다른 값');
    expect(codeChange(detail(), { 도메인: '' }).problems).toEqual(['도메인을 고르거나 자체 규격(타입 · 길이)을 정하세요']);
    expect(codeChange(detail(), { 코드명: '새 이름' })).toEqual({ problems: [] });
  });
  it('바꾸지 않은 코드값은 검사 목록에 없다 — 화면 검사가 ‘코드값이 없음’으로 막지 않는다', () => {
    const ps = rulesCheckPort({ dict: [{ id: 'C-O001', kind: 'code', name: '산출물유형', abbr: 'DLVRBL_TY', ver: 2, status: 'active' }, { id: 'D', kind: 'domain', name: '코드C2', abbr: '', ver: 1, status: 'active' }] }).check(
      { key: 'k', kind: 'code', op: 'change', id: 'C-O001', name: '산출물유형', abbr: 'DLVRBL_TY', dom: '코드C2', chg: { 설명: ['', '새'] } }, []);
    expect(ps.filter((p) => p.lvl === 'block')).toEqual([]);
  });
  it('도메인 → 자체 규격, 자체 규격 → 도메인(두 칸을 null로)', () => {
    const row: BasketRow = { key: 'k', kind: 'code', op: 'change', id: 'C-O001', name: '산출물유형', dom: '코드C2', chg: { 도메인: ['코드C2', '자체 규격 CHAR(2)'] } };
    expect(afterOf(row)).toEqual({ dom: '', ownType: 'CHAR', ownLength: 2 });
    expect(toCheckItem(row).dom).toBeUndefined();
    expect(afterOf({ ...row, chg: { 도메인: ['자체 규격 CHAR(2)', '코드C2'] } })).toEqual({ dom: '코드C2', ownType: null, ownLength: null });
  });
  it('사전 검사 입력 — 도메인의 타입 · 길이 · 허용값을 싣는다(변경은 바뀐 칸만, 형식 상한을 넘는 값은 뺀다 — T-P3-902)', () => {
    const add: BasketRow = { key: 'd', kind: 'domain', op: 'add', name: '코드V5', abbr: '', vals: { dataType: 'V', len: '5', allow: '1:가, 2:나' } };
    expect(toCheckItem(add)).toMatchObject({ dataType: 'VARCHAR', length: 5, allowed: '1:가, 2:나' });
    const chg: BasketRow = { key: 'd', kind: 'domain', op: 'change', id: 'D', name: '코드C2', abbr: '', chg: { '허용 값': ['', '01:가'] } };
    const it = toCheckItem(chg);
    expect(it).toMatchObject({ allowed: '01:가' });
    expect(it).not.toHaveProperty('length');
    expect(toCheckItem({ ...chg, chg: { '허용 값': ['', '가'.repeat(4001)] } })).not.toHaveProperty('allowed');
  });
  it('같은 바구니의 도메인이 코드값의 규격이다 — 새 도메인 · 허용값 변경(T-P3-902)', () => {
    const ctx = { dict: [{ id: 'D', kind: 'domain' as const, name: '코드C2', abbr: '', ver: 1, status: 'active' as const, dataType: 'CHAR', length: 2, allowed: '' }] };
    const code = (dom: string, v: string): BasketRow => ({ key: 'c', kind: 'code', op: 'add', name: '시험코드', abbr: 'ZQCD', dom, codeVals: [{ value: v, meaning: '가', sort: 1 }] });
    const probs = (r: BasketRow, b: BasketRow[]) => rulesCheckPort(ctx).check(r, [...b, r]).filter((p) => p.f === 'vals').map((p) => p.msg);
    const chg: BasketRow = { key: 'd', kind: 'domain', op: 'change', id: 'D', name: '코드C2', abbr: '', chg: { '허용 값': ['', '01:가, 02:나'] } };
    expect(probs(code('코드C2', '03'), [])).toEqual([]);
    expect(probs(code('코드C2', '03'), [chg])).toEqual(['도메인 코드C2 허용값에 없는 값: 03']);
    expect(probs(code('코드C2', '01'), [chg])).toEqual([]);
    const add: BasketRow = { key: 'n', kind: 'domain', op: 'add', name: '코드V5', abbr: '', vals: { dataType: 'V', len: '5' } };
    expect(probs(code('코드V5', '1'), [add])).toEqual([]);
    expect(withBasketDomains(ctx.dict, [chg, add]).filter((x) => x.kind === 'domain').map((x) => [x.name, x.dataType, x.length, x.allowed])).toEqual([['코드C2', 'CHAR', 2, '01:가, 02:나'], ['코드V5', 'VARCHAR', 5, undefined]]);
  });
  it('전후 비교 — 더함 · 고침 · 사용 중지', () => {
    expect(codeDiffLines('01 문서\n02 코드\n03 표', '01 문서\n02 프로그램\n99 기타')).toEqual([
      { kind: 'edit', text: '02 코드 → 02 프로그램' }, { kind: 'add', text: '99 기타' }, { kind: 'stop', text: '03 표' },
    ]);
    expect(codeDiffLines('01 가\n02 나', '02 나\n01 가')).toEqual([{ kind: 'edit', text: '순서 변경' }]);
    expect(codeDiffLines('01 가\n02 나\n03 다', '01 가\n03 다')).toEqual([{ kind: 'stop', text: '02 나' }]);
  });
  it('다시 고치면 코드값도 새 값으로 — 되돌리면 싣지 않는다, 두 번 담으면 뒤 값', () => {
    const old: BasketRow = { key: 'k', kind: 'code', op: 'change', id: 'C-O001', name: '가', chg: { 코드값: ['a', 'b'] }, codeVals: [{ value: '1', meaning: 'b', sort: 1 }] };
    expect(replaceChg(old, { ...old, chg: { 설명: ['', 'x'] }, codeVals: undefined as never }).codeVals).toBeUndefined();
    const next = { ...old, key: 'n', codeVals: [{ value: '2', meaning: 'c', sort: 1 }] };
    expect(replaceChg(old, next).codeVals).toEqual(next.codeVals);
    expect(addRows({ ...EMPTY_BASKET, items: [old] }, [next]).basket.items[0]!.codeVals).toEqual(next.codeVals);
  });
  it('엑셀에서 온 변경 행은 줄 글을 codeVals에서 만든다', () => {
    expect(codeValueLines({ codeVals: [{ value: '01', meaning: '가', sort: 1 }, { value: '02', meaning: '나', sort: 2, status: 'retired' }] })).toBe('01 가\n02 나 (미사용)');
  });
});

describe('다시 신청(?redo) — 코드 항목', () => {
  const item = (x: object) => ({ seq: 1, kind: 'code', name: '산출물유형', abbr: 'DLVRBL_TY', ...x }) as never;
  it('새 코드: 코드값 · 자체 규격 · 코드 타입이 돌아온다', () => {
    const [r] = redoRows([item({ op: 'add', after: { ownType: 'CHAR', ownLength: 2, codeType: '기관', scope: 'common', values: [{ value: '01', meaning: '가', sort: 1, status: 'retired' }] } })]);
    expect(r).toMatchObject({ vals: { ownType: 'CHAR', ownLen: '2', ctype: '기관' }, codeVals: [{ value: '01', meaning: '가', sort: 1, status: 'retired' }] });
    expect(afterOf(r!)).toMatchObject({ ownType: 'CHAR', ownLength: 2, codeType: '기관' });
  });
  it('변경: 코드값 칸 · 자체 규격 칸이 돌아온다', () => {
    const [r] = redoRows([item({ op: 'change', itemId: 'C-O001', itemVer: 2, before: { dom: '코드C2' }, after: { dom: '', ownType: 'CHAR', ownLength: 2, values: [{ value: '01', meaning: '가', sort: 1 }] } })]);
    expect(r!.chg).toEqual({ 도메인: ['코드C2', '자체 규격 CHAR(2)'], 코드값: ['', '01 가'] });
    expect(r!.codeVals).toHaveLength(1);
  });
});
