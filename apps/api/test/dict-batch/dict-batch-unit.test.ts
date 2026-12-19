import { createHmac } from 'node:crypto';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/common/errors.js';
import {
  encodeListCursor, parseBasket, parseExport, parseFixes, parseListQuery, parseMapping, parseRevalidate, parseRowsQuery, parseSubmit,
} from '../../src/dict-batch/dict-batch-input.js';
import { dictUploadKey, displayName, editSheet, rowSig, sniffType } from '../../src/dict-batch/dict-batch-files.js';
import { JS_TRIM_CHARS, batchToken, domainRefsOf, grpKey, judgementChanged, keepPick, toRequestItems, undoRestoresTop } from '../../src/dict-batch/dict-batch.service.js';
import type { RowRow } from '../../src/dict-batch/dict-batch.sql.js';
import { attachment, colName, writeXlsx, xlsxParts } from '../../src/dict-batch/xlsx-write.js';
import type { DictBatchCtx, DictRowInput, DictRowJudgement } from '@neodb/rules';
import { defaultCheckPolicy } from '@neodb/domain';
import { judgeBatchRows } from '../../src/dict-batch/dict-batch-ctx.js';

/** 던진 오류의 code · field */
function err(fn: () => unknown): { code: string; field?: string } {
  try { fn(); } catch (e) {
    if (e instanceof AppError) { const r = e.getResponse() as { code: string; field?: string }; return { code: r.code, ...(r.field ? { field: r.field } : {}) }; }
    throw e;
  }
  throw new Error('던지지 않음');
}

describe('dict-batch 요청 해석(계약 조각 요청 모양)', () => {
  it('[T-P3-103] 고치기 — 형식 · 칸 · 중복 행은 400 VALIDATION_FORMAT, 맞으면 그대로', () => {
    expect(parseFixes({ source: 'auto', preview: true, edits: [{ n: 1, values: { name: '고객', abbr: 'CUST' }, pick: null, choice: 'file', unuseWhy: '안 씀' }] }))
      .toEqual({ source: 'auto', preview: true, edits: [{ n: 1, values: { name: '고객', abbr: 'CUST' }, pick: null, choice: 'file', unuseWhy: '안 씀' }] });
    expect(parseFixes({ source: 'cell', edits: [{ n: 2, pick: 1 }] }).preview).toBe(false);
    expect(err(() => parseFixes(null)).code).toBe('VALIDATION_FORMAT');
    expect(err(() => parseFixes({ source: 'x', edits: [] })).field).toBe('source');
    expect(err(() => parseFixes({ source: 'cell', edits: [] })).field).toBe('edits');
    expect(err(() => parseFixes({ source: 'cell', preview: 1, edits: [{ n: 1 }] })).field).toBe('preview');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 0 }] })).field).toBe('edits[0].n');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1 }, { n: 1 }] })).field).toBe('edits[1].n');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1, values: { zz: 'a' } }] })).field).toBe('edits[0].values.zz');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1, values: [] }] })).field).toBe('edits[0].values');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1, pick: -1 }] })).field).toBe('edits[0].pick');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1, choice: 'drop' }] })).field).toBe('edits[0].choice');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1, unuseWhy: 3 }] })).field).toBe('edits[0].unuseWhy');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1, extra: 1 }] })).field).toBe('edits[0].extra');
    expect(err(() => parseFixes({ source: 'cell', edits: [1] })).field).toBe('edits[0]');
    expect(err(() => parseFixes({ source: 'cell', edits: [{ n: 1 }], more: 1 })).field).toBe('more');
  });

  it('[T-P3-103] 열 매핑 — 종류 명세 밖 키 · 열 번호 아님은 400, null은 가져오지 않음', () => {
    expect(parseMapping({ overrides: { '03': 'name', 4: null } }, 'word')).toEqual({ 3: 'name', 4: null });
    expect(err(() => parseMapping({ overrides: { 0: 'dom' } }, 'word')).field).toBe('overrides');
    expect(err(() => parseMapping({ overrides: { a: 'name' } }, 'word')).field).toBe('overrides');
    expect(err(() => parseMapping({ overrides: [] }, 'word')).field).toBe('overrides');
    expect(err(() => parseMapping('x', 'word')).field).toBe('overrides');
    expect(err(() => parseMapping({ overrides: {}, x: 1 }, 'word')).field).toBe('x');
  });

  it('[T-P3-103] 신청 — 토큰 · 사유 · 경고 확인 필수, 참조 중복 제거', () => {
    const t = 'a'.repeat(64);
    expect(parseSubmit({ token: t, why: ' 사유 ', ackWarn: false, cc: ['u1', 'u1'] })).toEqual({ token: t, why: '사유', cc: ['u1'], ackWarn: false });
    expect(err(() => parseSubmit({ why: 'x', ackWarn: true }))).toEqual({ code: 'VALIDATION_REQUIRED_INPUT', field: 'token' });
    expect(err(() => parseSubmit({ token: 'zz', why: 'x', ackWarn: true }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'token' });
    expect(err(() => parseSubmit({ token: t, why: '', ackWarn: true }))).toEqual({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    expect(err(() => parseSubmit({ token: t, why: 3, ackWarn: true }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'why' });
    expect(err(() => parseSubmit({ token: t, why: 'x' }))).toEqual({ code: 'VALIDATION_REQUIRED_INPUT', field: 'ackWarn' });
    expect(err(() => parseSubmit({ token: t, why: 'x', ackWarn: 'y' }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'ackWarn' });
    expect(err(() => parseSubmit({ token: t, why: 'x', ackWarn: true, cc: [1] }))).toEqual({ code: 'VALIDATION_FORMAT', field: 'cc' });
    expect(err(() => parseSubmit(null)).code).toBe('VALIDATION_FORMAT');
  });

  it('[T-P3-103] 바구니 · 다시 검증 · 편집용 내려받기 본문', () => {
    expect(parseBasket({ n: 3 })).toBe(3);
    expect(err(() => parseBasket({ n: -1 })).code).toBe('VALIDATION_MALFORMED');
    expect(parseRevalidate(undefined)).toEqual({ holds: false });
    expect(parseRevalidate({ holds: true })).toEqual({ holds: true });
    expect(err(() => parseRevalidate({ holds: 'y' })).code).toBe('VALIDATION_MALFORMED');
    expect(parseExport({ kind: 'term', scope: 'filter', q: ' 고객 ', filters: { a: 1 } })).toEqual({ kind: 'term', scope: 'filter', q: '고객', filters: { a: 1 } });
    expect(parseExport({ kind: 'code', scope: 'blank' })).toEqual({ kind: 'code', scope: 'blank', q: null, filters: {} });
    expect(err(() => parseExport({ kind: 'code', scope: 'all' })).field).toBe('scope');
    expect(err(() => parseExport({ kind: 'code', scope: 'org', q: 'x'.repeat(101) })).field).toBe('q');
    expect(err(() => parseExport({ kind: 'code', scope: 'org', filters: [] })).field).toBe('filters');
    expect(err(() => parseExport({ kind: 'code', scope: 'org', z: 1 })).field).toBe('z');
    expect(err(() => parseExport(null)).field).toBe('kind');
  });

  it('[T-P3-103] 조회 질의 — 행 쪽(분류 여러 개 · 키셋 커서 · 한도) · 목록(who · 종류 · 커서 왕복)', () => {
    expect(parseRowsQuery({ st: ['err', 'new'], q: ' 고객 ', cursor: '200', limit: '1000' })).toEqual({ st: ['err', 'new'], q: '고객', after: 200, limit: 1000 });
    expect(parseRowsQuery({ st: 'err,pick' }).st).toEqual(['err', 'pick']);
    expect(parseRowsQuery({})).toEqual({ st: [], q: null, after: 0, limit: 200 });
    expect(err(() => parseRowsQuery({ st: 'bad' })).field).toBe('st');
    expect(err(() => parseRowsQuery({ cursor: 'x' })).field).toBe('cursor');
    expect(err(() => parseRowsQuery({ limit: '1001' })).field).toBe('limit');
    expect(err(() => parseRowsQuery({ q: 'x'.repeat(101) })).field).toBe('q');
    const c = encodeListCursor('2026-12-10T01:02:03.123456Z', '5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19');
    expect(parseListQuery({ who: 'all', kind: 'term', cursor: c, limit: '10' })).toEqual({ who: 'all', kind: 'term', cursor: { at: '2026-12-10T01:02:03.123456Z', id: '5b2f0c1e-8a7d-4c3b-9e21-6d4f8a0b7c19' }, limit: 10 });
    expect(parseListQuery({})).toEqual({ who: 'me', kind: null, cursor: null, limit: 50 });
    expect(err(() => parseListQuery({ who: 'x' })).field).toBe('who');
    expect(err(() => parseListQuery({ kind: 'x' })).field).toBe('kind');
    expect(err(() => parseListQuery({ cursor: 'eA' })).field).toBe('cursor');
  });
});

describe('xlsx 작성기 · 파일 판정 · 행 서명', () => {
  it('[T-P3-103] 엑셀이 읽는 xlsx — 글자 · 숫자 · 숨김 열 · 시트 이름 · 제어 문자 제거', async () => {
    const buf = writeXlsx([{ name: '목록/1', rows: [['이름', '값', '숨김'], ['고객<&>', 3, 'h'], [null, undefined, 'a\u0001b']], hidden: [2] }, { name: '두번째', rows: [] }]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as never);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['목록 1', '두번째']);
    const ws = wb.worksheets[0]!;
    expect(ws.getRow(2).values).toEqual([undefined, '고객<&>', 3, 'h']);
    expect(ws.getCell('C3').value).toBe('ab');
    expect(ws.getColumn(3).hidden).toBe(true);
    expect(xlsxParts([{ name: 'a', rows: [] }]).map(([p]) => p)).toContain('xl/worksheets/sheet1.xml');
    expect([colName(0), colName(25), colName(26), colName(701)]).toEqual(['A', 'Z', 'AA', 'ZZ']);
    expect(attachment('단어 "1".xlsx')).toBe(`attachment; filename="__ _1_.xlsx"; filename*=UTF-8''${encodeURIComponent('단어 "1".xlsx')}`);
  });

  it('[T-P3-103] 올린 파일 판정 — 확장자 + 첫 바이트(xlsx zip · xls OLE · csv 글자), 표시 이름 · 저장 키', () => {
    expect(sniffType('a.XLSX', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).toBe('xlsx');
    expect(sniffType('a.xlsx', Buffer.from('abcdefgh'))).toBeNull();
    expect(sniffType('a.xls', Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe('xls');
    expect(sniffType('a.xls', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).toBeNull();
    expect(sniffType('a.csv', Buffer.from('용어명,'))).toBe('csv');
    expect(sniffType('a.csv', Buffer.from([0x41, 0x00]))).toBeNull();
    expect(sniffType('a.txt', Buffer.from('x'))).toBeNull();
    expect(displayName('..\\dir/단어\u0007.xlsx')).toBe('단어.xlsx');
    expect(displayName('')).toBe('upload.xlsx');
    expect(dictUploadKey('a'.repeat(64), 'csv', new Date(Date.UTC(2026, 0, 5)))).toBe(`uploads/2026/01/${'a'.repeat(64)}.csv`);
    expect(() => dictUploadKey('nothex', 'csv', new Date())).toThrow();
  });

  it('[T-P3-103][MD-08] 행 서명 = HMAC-SHA256(DICT_ROW_SIG_KEY, 기준본|항목|버전) 소문자 hex 64 · 키 없으면 빈 칸 · 편집 시트 숨김 열', () => {
    const env = { DICT_ROW_SIG_KEY: 'k' } as NodeJS.ProcessEnv;
    const sig = rowSig({ baselineId: 'BL-20261210-0930', itemId: 'W-1', ver: 2 }, env);
    expect(sig).toBe(createHmac('sha256', 'k').update('BL-20261210-0930|W-1|2').digest('hex'));
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(rowSig({ baselineId: 'B', itemId: 'W', ver: 1 }, {} as NodeJS.ProcessEnv)).toBe('');
    const sh = editSheet('term', [{ values: { name: '고객번호', abbr: 'CUST_NO', dom: '번호V20' }, id: 'T-1', ver: 3, pending: 'REQ-2026-0001' }, { values: { name: '신규' }, id: null, ver: null }], null);
    expect(sh.rows[0]).toEqual(['용어명', '용어 영문약어명', '도메인명', '설명', '진행 중 신청', '항목 ID', '버전', '기준본', '행 서명']);
    expect(sh.rows[1]).toEqual(['고객번호', 'CUST_NO', '번호V20', '', 'REQ-2026-0001', 'T-1', 3, '', '']);
    expect(sh.hidden).toEqual([5, 6, 7, 8]);
  });
});

describe('결재 항목 → 신청 항목 · 고른 후보 · 토큰', () => {
  const row = (r: number, values: Record<string, string>, st = 'new') => ({ n: r - 1, r, st, itemId: null, itemVer: null, curVer: null, parts: null, values, choice: null, pick: null, unuseWhy: null, warn: null, waitDoc: null, word: null }) as never;

  it('[T-P3-103][TP3101-03] 단어 · 도메인 · 용어 · 미사용 — after는 반영 칸(apply.sql pickAfter), 변경 · 미사용 ver = 판정 현재 버전', () => {
    expect(toRequestItems('word', [{ key: 'r2', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', eng: 'customer', desc: '설명', rows: [2] }], [row(2, { name: '고객', abbr: 'CUST', eng: 'customer', desc: '설명' })], {}))
      .toEqual([{ key: 'r2', kind: 'word', op: 'add', name: '고객', abbr: 'CUST', after: { description: '설명', eng: 'customer' } }]);
    expect(toRequestItems('domain', [{ key: 'r3', kind: 'domain', op: 'change', id: 'D-1', ver: 3, name: '금액N18,2', rows: [3] }], [row(3, { name: '금액N18,2', type: 'N', len: '18', scale: '2' }, 'chg')], {}))
      .toEqual([{ key: 'r3', kind: 'domain', op: 'change', itemId: 'D-1', itemVer: 3, name: '금액N18,2', abbr: '', after: { name: '금액N18,2', dataType: 'N', length: 18, scale: 2 } }]);
    expect(toRequestItems('term', [{ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', parts: ['고객', '번호'], rows: [2] }], [row(2, { name: '고객번호' })], {}))
      .toEqual([{ key: 'r2', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', dom: '번호V20', parts: ['고객', '번호'], after: {} }]);
    expect(toRequestItems('word', [{ key: 'rn9', kind: 'word', op: 'retire', id: 'W-9', ver: 4, name: '옛말', why: '안 씀', rows: [] }], [], {}))
      .toEqual([{ key: 'rn9', kind: 'word', op: 'retire', itemId: 'W-9', itemVer: 4, name: '옛말', abbr: '', after: { retireWhy: '안 씀' } }]);
  });

  it('[F-1205] 도메인그룹 칸 — 분류 이름이면 classId + 그 분류의 groupId, 그룹 이름이면 groupId(분류 연결은 끊음), 모르는 이름 · 쓰지 않는 분류 · 그룹은 싣지 않는다', () => {
    const refs = domainRefsOf({
      classes: [{ id: 'DC-1', name: '금액', fw: '금액', group: 'G-1', active: true }, { id: 'DC-2', name: '옛분류', fw: '', group: 'G-1', active: false }, { name: '아이디없음', fw: '', group: 'G-1', active: true },
        // 같은 이름의 활성 분류가 다른 그룹에 또 있으면 판정(dict-check domainRefOf)과 같은 첫 분류(TP6G7C1-03)
        { id: 'DC-3', name: '금액', fw: '금액', group: 'G-3', active: true }] as never,
      groups: [{ id: 'G-1', name: '수치', active: true }, { id: 'G-2', name: '옛그룹', active: false }],
    });
    const after = (dg: string) => toRequestItems('domain', [{ key: 'r3', kind: 'domain', op: 'add', name: `${dg}N18,2`, rows: [3] }], [row(3, { dg, type: 'N', len: '18', scale: '2' })], {}, {}, {}, refs)[0]!.after;
    expect(after('금액')).toEqual({ dataType: 'N', length: 18, scale: 2, classId: 'DC-1', groupId: 'G-1' });
    expect(after('수치')).toEqual({ dataType: 'N', length: 18, scale: 2, classId: '', groupId: 'G-1' });
    for (const dg of ['없는이름', '옛분류', '옛그룹', '아이디없음', '']) expect(after(dg), dg).toEqual({ dataType: 'N', length: 18, scale: 2 });
    expect(domainRefsOf({})).toEqual({ classes: [], groups: [] });
  });

  it('[T-P3-103][TP3101-04] 코드값 — 코드 그룹 하나 = 항목 하나, 값 목록 = 저장 값 + 파일 행 병합(반영은 목록을 통째로 바꾼다)', () => {
    const got = toRequestItems('code', [{ key: 'code:성별코드', kind: 'code', op: 'change', id: 'C-1', ver: 2, name: '성별코드', vals: [{ v: 'M', nm: '남자', ord: 0 }, { v: 'U', nm: '모름', ord: 3 }], rows: [2, 3] }], [],
      { 성별코드: { vals: [{ v: 'M', nm: '남', ord: 1 }, { v: 'F', nm: '여', ord: 2 }] } });
    expect(got).toEqual([{ key: 'code:성별코드', kind: 'code', op: 'change', itemId: 'C-1', itemVer: 2, name: '성별코드', abbr: '', after: { values: [{ value: 'M', meaning: '남자', sort: 1, parentValue: null }, { value: 'F', meaning: '여', sort: 2, parentValue: null }, { value: 'U', meaning: '모름', sort: 3, parentValue: null }] } }]);
  });

  it('[T-P3-103][TP3103-02] 코드값 병합 — 저장 값의 상위 코드값(parentValue)을 보존한다(고친 값 · 고치지 않은 값 모두), 새 값은 null', () => {
    const got = toRequestItems('code', [{ key: 'code:지역코드', kind: 'code', op: 'change', id: 'C-2', ver: 1, name: '지역코드', vals: [{ v: 'B', nm: '나나', ord: 2 }, { v: 'C', nm: '다', ord: 3 }], rows: [2, 3] }], [],
      { 지역코드: { vals: [{ v: 'A', nm: '가', ord: 1 }, { v: 'B', nm: '나', ord: 2 }] } }, { 지역코드: { A: null, B: 'A' } });
    expect(got[0]!.after).toEqual({ values: [
      { value: 'A', meaning: '가', sort: 1, parentValue: null }, { value: 'B', meaning: '나나', sort: 2, parentValue: 'A' }, { value: 'C', meaning: '다', sort: 3, parentValue: null },
    ] });
  });

  it('[MD-09] 고른 후보 행은 분류 pick 유지(후보 목록은 앞 판정 것) — 고르지 않았거나 후보가 없으면 그대로', () => {
    const j = { st: 'new', cands: null } as unknown as DictRowJudgement;
    expect(keepPick(j, 1, ['a', 'b'])).toMatchObject({ st: 'pick', cands: ['a', 'b'] });
    expect(keepPick(j, null, ['a', 'b'])).toBe(j);
    expect(keepPick(j, 0, ['a'])).toBe(j);
    expect(keepPick({ ...j, st: 'err' }, 1, ['a', 'b']).st).toBe('err');
  });

  it('[T-P3-103][TP3103-03] 기존 용어(변경 chg)에 고른 후보 — 분류 chg 그대로(결재 항목 변경 · 기존 ID), 후보 목록만 남긴다', () => {
    const j = { st: 'chg', cands: null, itemId: 'T-1', curVer: 3 } as unknown as DictRowJudgement;
    expect(keepPick(j, 0, ['a', 'b'])).toMatchObject({ st: 'chg', cands: ['a', 'b'], itemId: 'T-1', curVer: 3 });
  });

  it('[T-P3-103][TP3103-04][TP3103-05] 저장 판정 ↔ 재판정 차이 — 분류 · 신청 값(병합 · 약어) · 현재 사전 값(old)', () => {
    const stored = { st: 'chg', name: '잔액', abbr: 'BAL', eng: 'balance', descr: null, old: { eng: 'bal' } } as unknown as RowRow;
    const j = (o: Partial<DictRowJudgement>) => ({ st: 'chg', values: { name: '잔액', abbr: 'BAL', eng: 'balance' }, old: { eng: 'bal' }, ...o }) as DictRowJudgement;
    expect(judgementChanged('word', stored, j({}))).toBe(false);
    expect(judgementChanged('word', stored, j({ st: 'waitDiff' }))).toBe(true);
    expect(judgementChanged('word', stored, j({ values: { name: '잔액', abbr: 'BAL', eng: 'bal2' } }))).toBe(true);
    expect(judgementChanged('word', stored, j({ old: { eng: 'bal', desc: '' } }))).toBe(true);
    expect(judgementChanged('word', stored, j({ old: { eng: 'bal' }, values: { name: '잔액', abbr: 'BAL', eng: 'balance', desc: '' } }))).toBe(false);
  });

  it('[T-P3-103][F-979] 토큰 = sha256(dictBatchTokenBody) — 보정 판 · 사전 세대 · 검수 기준 판이 바뀌면 달라진다', () => {
    const b = { fileSha256: 'A'.repeat(64), kind: 'word' as const, mode: 'roundtrip' as const, baselineId: null, fixRev: 0 };
    const t = batchToken(b, { checkVer: 3, dictRev: 10 });
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    expect(batchToken({ ...b, fileSha256: 'a'.repeat(64) }, { checkVer: 3, dictRev: 10 })).toBe(t);
    expect(batchToken({ ...b, fixRev: 1 }, { checkVer: 3, dictRev: 10 })).not.toBe(t);
    expect(batchToken(b, { checkVer: 3, dictRev: 11 })).not.toBe(t);
    expect(batchToken(b, { checkVer: 4, dictRev: 10 })).not.toBe(t);
  });
});

describe('[TP3103-R1-02] judgeBatchRows — 미사용 코드값은 신규로 두지 않는다(07 §7.2 명시적 재활성화만)', () => {
  const ctx = { dict: [], policy: defaultCheckPolicy(), classes: [], groups: [], types: [], open: [], codes: { 등급: { id: 'C-1', len: 1, vals: [{ v: 'A', nm: '에이', ord: 1 }] } } } as unknown as DictBatchCtx;
  const code = (n: number, v: string, nm: string): DictRowInput => ({ kind: 'code', n, r: n + 1, values: { grp: '등급', v, nm, ord: String(n) } });
  const retired = new Map([['등급', new Map([['X', '엑스'], ['Y', '와이']])]]);
  it('같은 이름 = 동일(신청 안 함) · 다른 이름 = 오류(코드값 칸) · 사용 중 값 · 없는 값은 rules 판정 그대로', () => {
    const js = judgeBatchRows([code(1, 'A', '에이2'), code(2, 'X', '엑스'), code(3, 'Y', '와이2'), code(4, 'Z', '제트')], ctx, retired);
    expect(js.map((j) => j.st)).toEqual(['chg', 'same', 'err', 'new']);
    expect(js[1]).toMatchObject({ rule: null, bad: null, old: null });
    expect(js[2]).toMatchObject({ rule: 'X-CHECK', bad: 'v' });
    expect(js[2]!.why).toContain('재활성화');
  });
  it('이미 오류(길이)인 행은 그대로 · 미사용 목록이 없으면 rules 결과 그대로', () => {
    expect(judgeBatchRows([code(1, 'XX', '엑스')], ctx, new Map([['등급', new Map([['XX', '엑스']])]]))[0]).toMatchObject({ st: 'err', rule: 'CV-LEN' });
    expect(judgeBatchRows([code(1, 'X', '엑스')], ctx)[0]!.st).toBe('new');
  });
});

describe('[T-P3-G6F1] 수정 4 · 08 코드 그룹 키 — 보정의 SQL 거르기와 신청 준비의 JS trim이 같은 문자를 지운다', () => {
  it('[S-23] JS_TRIM_CHARS = U+0000 ~ U+FFFF 중 JS trim이 지우는 문자 전부(더도 덜도 아님)', () => {
    const set = new Set(JS_TRIM_CHARS);
    const trimmed: number[] = [];
    for (let c = 0; c <= 0xffff; c++) if (String.fromCharCode(c).trim() === '') trimmed.push(c);
    expect([...set].map((x) => x.charCodeAt(0)).sort((a, b) => a - b)).toEqual(trimmed);
    expect(set.size).toBe(JS_TRIM_CHARS.length);
  });

  it('[S-23] grpKey — U+00A0 · U+3000 · 탭 · U+FEFF · U+2028로 감싼 그룹명도 같은 키, 가운데 공백 · 빈 값은 그대로', () => {
    const ch = (...cps: number[]) => String.fromCharCode(...cps);
    for (const g of [`${ch(0xa0)}등급`, `${ch(0x3000)}등급${ch(9)}`, `${ch(0x2003)}등급${ch(0xfeff, 0x2028)}`, ' 등급 ']) expect(grpKey(g)).toBe('등급');
    expect(grpKey(`등${ch(0xa0)}급`)).toBe(`등${ch(0xa0)}급`);
    expect([grpKey(null), grpKey(undefined), grpKey(ch(0xa0, 0x3000))]).toEqual(['', '', '']);
  });
});

describe('[TP4002c-R03][TP4002c-R05] 결재 대기 행 되돌리기 — 요청 그대로(이력에 없는 이름을 빼기 전)를 편집 전 상태 덩어리와 비교(undoRestoresTop)', () => {
  // 건수N9 · CNT_N9(이름 유지 꺼짐) → 분류 수량(수량N9 · QTY_N9): 맨 끝 기록 칸 = 편집 전 상태 덩어리
  const prev = JSON.stringify([['CNT_N9', 1, '건수N9', 0, ['건수N9', '건수', 'N', '9', '', 0]]]);
  const row0 = { n: 1, name: '수량N9', abbr: 'QTY_N9', dg: '수량', type: 'N', len: '9', scale: null, descr: '9자리', fixed: { dg: '건수', '@abbrAuto': '1', '@abbrPrev': prev } } as unknown as RowRow;
  it('앞 분류 · 약어만(이름 없음) — 덩어리와 같다', () => {
    expect(undoRestoresTop('domain', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9' } }, true)).toBe(true);
    expect(undoRestoresTop('domain', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9', name: '건수N9' } }, true)).toBe(true);
  });
  it('이력에 없는 이름이 섞이면(이름 유지가 꺼진 행이어도) 다르다 — 이름을 빼고 비교하지 않는다', () => {
    expect(undoRestoresTop('domain', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9', name: '엉뚱N9' } }, true)).toBe(false);
    expect(undoRestoresTop('domain', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9', name: '' } }, true)).toBe(false);
  });
  it('실행 취소가 아니거나 · 코드값 묶음 · 선택이 섞이면 다르다', () => {
    expect(undoRestoresTop('domain', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9' } }, false)).toBe(false);
    expect(undoRestoresTop('code', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9' } }, true)).toBe(false);
    expect(undoRestoresTop('domain', row0, { n: 1, values: { dg: '건수', abbr: 'CNT_N9' }, choice: 'keep' }, true)).toBe(false);
  });
});
