import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { domainSecurityLookup } from '@neodb/rules';
import {
  changeLogSheets, complianceSheets, GEN_HEADERS, modelReviewSheets, pickModel, piiSheets, sheetsHtml, termUsageSheets, writeSheetsXlsx, type GenModel,
} from '../../src/outputs/generators.js';

// T-P3-502 — 산출물 생성기(목업 outputs.html 카드 내용 · 열 순서: compute() 167 ~ 178줄)

const attr = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o });
const MODEL: GenModel = {
  entities: [
    { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [
      attr('a1', '사원번호', 'EMP_NO', { pk: true, nn: true, type: 'N' }), attr('a2', '주민번호', 'RRN', { dom: 'DOM_PII' }), attr('a3', '등록일시', 'REG_DT'), attr('a9', '지운칸', 'GONE', { del: { at: 'x' } }),
    ] },
    { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, attrs: [attr('b1', '부서명', 'DEPT_NM', { type: null }), attr('b2', '등록일시', 'REG_DT')] },
    { id: 'e3', name: '참조', phys: 'REF_T', desc: '', ref: { area: 'x', id: 'y' }, attrs: [attr('c1', '참조칸', 'REF_C')] },
  ],
  relations: [{ id: 'r1', from: 'e2', to: 'e1', kind: 'mn', name: '', card: '', opt: '', onDelete: '', imp: null, fk: [] }],
  extra: { attrs: { a1: { s: 'ok', term: 't1' }, a2: { s: 'ex', exReason: '기관 예외' }, a3: { s: 'ok', term: 't2' }, b1: { s: 'unreg' }, b2: { s: 'ok', term: 't2' } } },
};
const ctx = { dbms: 'Oracle' as const, domainName: (d: string) => (d === 'DOM_PII' ? '주민등록번호' : null), privacy: domainSecurityLookup([{ id: 'DOM_PII', name: '주민등록번호', personal: true, encrypted: true }]) };

let dir: string;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-gen-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('[OUT-R04] T-P3-502 산출물 생성기 — 목업 카드 열 순서', () => {
  it('[OUT-R04] 열 머리 = 목업 미리보기 열(준수 · 용어 · 개인정보 · 검토 · 변경)', () => {
    expect(GEN_HEADERS.compliance).toEqual(['엔터티', '대상', '미준수', '예외', '비대상', '준수율']);
    expect(GEN_HEADERS.term_usage).toEqual(['용어', '물리명', '도메인', '사용 위치 수']);
    expect(GEN_HEADERS.pii_cols).toEqual(['테이블.컬럼', '개인정보 구분', '암호화', '출처']);
    expect(GEN_HEADERS.model_review).toEqual(['구분', '위치', '내용']);
    expect(GEN_HEADERS.change_log).toEqual(['구분', '대상', '변경']);
  });

  it('[OUT-R04] 표준 준수검사 결과 — 요약 준수율 · 엔터티별(참조 · 지운 항목 제외) · 속성별 상태 · 예외 사유 목록', () => {
    const s = complianceSheets(MODEL, ctx);
    expect(s.map((x) => x.name)).toEqual(['요약', '엔터티별', '속성별', '예외 사유']);
    expect(s[0]!.rows[0]![0]).toMatch(/^준수율 \d+%/);
    // 엔터티 자신도 센다(목업 outputs.html 168 compOf({ E: [e] })) — 두 엔터티 모두 표준 용어 없음 = 미준수 1
    expect(s[1]!.rows).toEqual([['부서', '3', '2', '0', '0', '33%'], ['사원', '4', '1', '1', '0', '75%']]);
    expect(s[2]!.rows.map((r) => r.slice(0, 4))).toContainEqual(['사원', '주민번호', 'RRN', '예외']);
    expect(s[2]!.rows.map((r) => r[1])).not.toContain('지운칸');
    expect(s[3]!.rows).toEqual([['사원', '주민번호', 'RRN', '기관 예외']]);
  });

  it('[OUT-R04] 표준 준수검사 결과 — 엔터티별 대상 · 미준수 · 예외 · 비대상의 합 = 요약(엔터티 예외 · 속성 비대상 포함)', () => {
    const m: GenModel = { ...MODEL, extra: { attrs: { ...(MODEL.extra!.attrs as object), b1: { s: 'na', naReason: '임시' } }, entities: { e1: { ex: true } } } };
    const s = complianceSheets(m, ctx);
    expect(s[1]!.rows).toEqual([['부서', '2', '1', '0', '1', '50%'], ['사원', '4', '0', '2', '0', '100%']]);
    const n = (i: number) => s[1]!.rows.reduce((a, r) => a + Number(r[i]), 0);
    const sum = s[0]!.rows.flat().join('\n');
    expect(sum).toContain(`미준수 ${n(2)}, 예외 ${n(3)},`);
    expect(sum).toContain(`비대상 ${n(4)}`);
    expect(sum).toContain(`대상 ${n(1)} ·`);
  });

  it('[OUT-R04] 용어 사용 현황 — 표준(ok) 속성을 용어별로, 사용 위치 수 많은 순 + 사용 위치 시트', () => {
    const s = termUsageSheets(MODEL, ctx);
    expect(s[0]!.rows).toEqual([['등록일시', 'REG_DT', '—', '2'], ['사원번호', 'EMP_NO', '—', '1']]);
    expect(s[1]!.headers).toEqual(['용어', '테이블', '컬럼']);
    expect(s[1]!.rows).toContainEqual(['등록일시', 'DEPT', 'REG_DT']);
  });

  it('[R-14] 개인정보 컬럼 목록 — 개인정보 도메인 컬럼, 암호화 · 출처(도메인 상속)', () => {
    expect(piiSheets(MODEL, ctx)[0]!.rows).toEqual([['EMP.RRN', '일반 개인정보', '양방향', '도메인 상속(주민등록번호)']]);
  });

  it('[R-14] TP3502-02 — 직접 지정 · 도메인 상속 구분, 암호화 방식 그대로(목업 outputs.html 89 · 172줄) · API piiColumns와 같은 열', () => {
    // 같은 고정 입력이 apps/api/test/outputs/outputs-unit.test.ts PII_SAME에도 있다 — API 결과 = ['EMP.RRN', 'EMP.EMP_NM', 'EMP.REQ_CUST_NM', 'EMP.CARD_NO']
    const PII_SAME: GenModel = { entities: [{ id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [
      attr('a1', '사원번호', 'EMP_NO', { pk: true, nn: true, type: 'N' }), attr('a2', '주민번호', 'RRN', { dom: 'DOM_PII' }), attr('a3', '사원명', 'EMP_NM', { dom: '성명' }),
      attr('a4', '요청고객명', 'REQ_CUST_NM', { sec: '개인정보', secReason: '대외 연계' }), attr('a5', '카드번호', 'CARD_NO', { sec: '개인정보', enc: '단방향(SHA-256)' }),
      attr('a6', '지운칸', 'GONE', { sec: '개인정보', del: { at: 'x' } }), attr('a7', '빈지정', 'NOSEC', { sec: '' }),
    ] }], relations: [] };
    const c2 = { ...ctx, domainName: (d: string) => ({ DOM_PII: '주민등록번호', DOM_NM: '성명', 성명: '성명' } as Record<string, string>)[d] ?? null,
      privacy: domainSecurityLookup([{ id: 'DOM_PII', name: '주민등록번호', personal: true, encrypted: true, encryptMethod: '양방향(ARIA)' }, { id: 'DOM_NM', name: '성명', personal: true, encrypted: false }]) };
    const s = piiSheets(PII_SAME, c2)[0]!;
    expect(s.rows).toEqual([
      ['EMP.RRN', '일반 개인정보', '양방향(ARIA)', '도메인 상속(주민등록번호)'],
      ['EMP.EMP_NM', '일반 개인정보', '없음', '도메인 상속(성명)'],
      ['EMP.REQ_CUST_NM', '일반 개인정보', '없음', '직접 지정 · 사유 있음'],
      ['EMP.CARD_NO', '일반 개인정보', '단방향', '직접 지정'],
    ]);
    expect(s.caption).toBe('개인정보 4 · 암호화 2');
  });

  it('[R-14] T-P3-804 — 구분(고유식별 · 민감) · 속성 직접 지정(sec 객체)은 최종 값으로, 암호화 표시만 있는 옛 속성은 개인정보 컬럼이 아니다', () => {
    const m: GenModel = { entities: [{ id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [
      attr('a1', '주민번호', 'RRN', { dom: 'D1' }), attr('a2', '병력', 'HLTH', { dom: 'D2', sec: { kind: 'sensitive', enc: 'one', basis: null, why: '건강 정보' } }), attr('a3', '비밀번호', 'PWD', { sec: '암호화 대상' }),
    ] }], relations: [] };
    const privacy = domainSecurityLookup([
      { id: 'D1', name: '주민', personal: true, encrypted: true, encryptMethod: '양방향(ARIA)', privacyKind: 'unique' }, { id: 'D2', name: '내용', personal: true, encrypted: false, privacyKind: 'general' },
    ]);
    expect(piiSheets(m, { ...ctx, privacy })[0]!.rows).toEqual([
      ['EMP.RRN', '고유식별정보', '양방향(ARIA)', '도메인 상속(주민)'], ['EMP.HLTH', '민감정보', '단방향', '직접 지정 · 사유 있음'],
    ]);
  });

  it('[OUT-R04] TP3502-03 — 모델 검토는 전체 사본으로 돌린 뒤 선택 엔터티 행만(범위 밖 테이블과의 관계를 ‘관계 없음’으로 보고하지 않는다)', () => {
    const M: GenModel = {
      entities: [
        { id: 'q1', name: '주문', phys: 'ORD', desc: '주문 정보', ref: null, attrs: [attr('x1', '주문번호', 'ORD_NO', { pk: true, nn: true, desc: '주문 번호' })] },
        { id: 'q2', name: '주문상품', phys: 'ORD_ITEM', desc: '주문 상품', ref: null, attrs: [attr('x2', '상품번호', 'ITEM_NO', { pk: true, nn: true, desc: '' })] },
        { id: 'q3', name: '외톨이', phys: 'LONE', desc: '외톨이 표', ref: null, attrs: [attr('x3', '번호', 'LONE_NO', { pk: true, nn: true, desc: '외톨이 번호' })] },
      ],
      relations: [{ id: 'rq', from: 'q1', to: 'q2', kind: 'id', name: '', fk: [] }],
    };
    const rows = modelReviewSheets(M, ctx, ['q1', 'q3'])[0]!.rows;
    expect(rows.filter((r) => r[2]!.includes('관계 없음')).map((r) => r[1])).toEqual(['외톨이']);
    expect(rows.some((r) => r[1]!.startsWith('주문상품'))).toBe(false);
    expect(modelReviewSheets(M, ctx, null)[0]!.rows.some((r) => r[1] === '주문상품.상품번호')).toBe(true);
  });

  it('[MD-32] 모델 검토 결과에 컬럼 코드 그룹 문제(T-P3-902) — 사전을 넘길 때만', () => {
    const M: GenModel = { entities: [{ id: 'q1', name: '주문', phys: 'ORD', desc: '주문 정보', ref: null, attrs: [{ ...attr('x1', '상태', 'ST', { desc: '상태' }), codeId: 'C-없음' } as never] }], relations: [] };
    const look = { code: () => null, domain: () => null, term: () => null };
    const hit = (c: object) => modelReviewSheets(M, { ...ctx, ...c })[0]!.rows.filter((r) => r[2]!.includes('코드 그룹'));
    expect(hit({ codes: look }).map((r) => r[1])).toEqual(['주문.상태']);
    expect(hit({})).toEqual([]);
  });

  it('[OUT-R04] TP3502-04 — 변경 이력: 기본값(extra.attrs[].def)만 바뀐 속성도 변경으로(rules model-diff 공용 기준)', () => {
    const base: GenModel = { entities: [{ id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [attr('a1', '사원번호', 'EMP_NO', { pk: true, nn: true }), attr('a2', '상태', 'ST_CD')] }], relations: [], extra: { attrs: { a2: { def: "'Y'" } } } };
    const cur: GenModel = { ...base, extra: { attrs: { a2: { def: "'N'" } } } };
    expect(changeLogSheets(base, cur, 4)[0]!.rows).toEqual([['변경', '사원.상태', "기본값 'Y' → 'N'"]]);
    const noDef: GenModel = { ...base, extra: {} };
    expect(changeLogSheets(base, noDef, 4)[0]!.rows).toEqual([['변경', '사원.상태', "기본값 'Y' → —"]]);
    // 표에 없는 칸(예: 속성의 다른 칸)만 바뀌어도 공용 기준으로 변경 한 줄
    const other: GenModel = { ...base, entities: [{ ...base.entities[0]!, attrs: [base.entities[0]!.attrs[0]!, { ...base.entities[0]!.attrs[1]!, note: '새 칸' }] }] };
    expect(changeLogSheets(base, other, 4)[0]!.rows).toEqual([['변경', '사원.상태', '속성 변경']]);
    expect(changeLogSheets(base, base, 4)[0]!.rows).toEqual([]);
  });

  it('[OUT-R04] F-1137 — 변경 이력 기본값: 속성 defaultValue를 extra def보다 먼저 · 같은 속성 id의 두 엔터티가 섞이지 않음', () => {
    const two = (d1: string, d2: string): GenModel => ({
      entities: [
        { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [attr('st', '상태', 'ST_CD', { defaultValue: d1 })] },
        { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, attrs: [attr('st', '상태', 'ST_CD', { defaultValue: d2 })] },
      ],
      relations: [],
      extra: { attrs: { st: { def: "'Z'" } } },
    });
    expect(changeLogSheets(two("'Y'", "'Y'"), two("'N'", "'Y'"), 4)[0]!.rows).toEqual([['변경', '사원.상태', "기본값 'Y' → 'N'"]]);
    expect(changeLogSheets(two("'Y'", "'A'"), two("'Y'", "'B'"), 4)[0]!.rows).toEqual([['변경', '부서.상태', "기본값 'A' → 'B'"]]);
    expect(changeLogSheets(two("'Y'", "'Y'"), two("'Y'", "'Y'"), 4)[0]!.rows).toEqual([]);
  });

  it('[OUT-R04][TP6G6B67-02] F-1137 — 변경 이력: defaultValue는 그대로 · 우선순위에서 밀린 extra def만 다름 → 변경 행 없음', () => {
    const two = (def: string): GenModel => ({
      entities: [
        { id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [attr('st', '상태', 'ST_CD', { defaultValue: '1' })] },
        { id: 'e2', name: '부서', phys: 'DEPT', desc: '', ref: null, attrs: [attr('st', '상태', 'ST_CD', { defaultValue: '2' })] },
      ],
      relations: [],
      extra: { attrs: { st: { def } } },
    });
    expect(changeLogSheets(two('9'), two('8'), 4)[0]!.rows).toEqual([]);
  });

  it('[OUT-R04] T-P3-803 — 변경 이력: 개인정보 직접 지정 · 코드 그룹이 바뀌면 이름과 전후 값으로', () => {
    const one = (o: object): GenModel => ({ entities: [{ id: 'e1', name: '사원', phys: 'EMP', desc: '', ref: null, attrs: [{ ...attr('a2', '상태', 'ST_CD'), ...o }] }], relations: [] });
    const sec = { kind: 'unique', enc: 'two', basis: null, why: '주민번호를 담음' };
    expect(changeLogSheets(one({}), one({ sec, codeId: 'C-0001' }), 4)[0]!.rows).toEqual([
      ['변경', '사원.상태', '개인정보 직접 지정 — → 고유식별정보 · 양방향 · 사유: 주민번호를 담음'],
      ['변경', '사원.상태', '코드 그룹 — → C-0001'],
    ]);
    expect(changeLogSheets(one({ sec }), one({ sec: { ...sec, basis: '개인정보 보호법 제24조' } }), 4)[0]!.rows).toEqual([
      ['변경', '사원.상태', '개인정보 직접 지정 고유식별정보 · 양방향 · 사유: 주민번호를 담음 → 고유식별정보 · 양방향 · 근거: 개인정보 보호법 제24조 · 사유: 주민번호를 담음'],
    ]);
  });

  it('[OUT-R04] 모델 검토 결과 — modelCheck 항목(관계 M:N · 물리 정보 등)을 [구분, 위치, 내용]으로', () => {
    const rows = modelReviewSheets(MODEL, ctx)[0]!.rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.length === 3)).toBe(true);
    expect(rows.some((r) => r[2]!.includes('M:N'))).toBe(true);
    expect(rows.some((r) => r[1]!.startsWith('부서'))).toBe(true);
  });

  it('[OUT-R04] 변경 이력 — 직전 확정본 대비 추가 · 삭제 · 변경(안정 id로 짝), 이전 본이 없으면 안내 한 줄', () => {
    const prev: GenModel = { entities: [{ ...MODEL.entities[0]!, attrs: [attr('a1', '사원번호', 'EMP_NO', { pk: true, nn: true, type: 'N', len: 8 })] }, { id: 'e9', name: '옛표', phys: 'OLD', desc: '', ref: null, attrs: [] }], relations: [] };
    const rows = changeLogSheets(prev, MODEL, 4)[0]!.rows;
    expect(rows).toContainEqual(['추가', '부서', '엔터티 추가']);
    expect(rows).toContainEqual(['삭제', '옛표', '엔터티 삭제']);
    expect(rows).toContainEqual(['추가', '사원.주민번호', '속성 추가']);
    expect(rows).toContainEqual(['변경', '사원.사원번호', '타입 N(8) → N(10)']);
    expect(rows.some((r) => r[0] === '추가' && r[2] === '관계 추가')).toBe(true);
    expect(changeLogSheets(null, MODEL, null)[0]!.rows).toEqual([['—', '—', '비교할 이전 확정본 없음']]);
  });

  it('[OUT-R04] 선택한 테이블로 거르기 — 시트 · 행이 그 테이블만(관계는 양 끝이 모두 고른 것일 때만)', () => {
    const m = pickModel(MODEL, ['e1']);
    expect(m.entities.map((e) => e.id)).toEqual(['e1']);
    expect(m.relations).toEqual([]);
    expect(complianceSheets(m, ctx)[1]!.rows.map((r) => r[0])).toEqual(['사원']);
    expect(termUsageSheets(m, ctx)[0]!.rows).toEqual([['등록일시', 'REG_DT', '—', '1'], ['사원번호', 'EMP_NO', '—', '1']]);
    expect(pickModel(MODEL, null)).toBe(MODEL);
  });

  it('[OUT-R04] xlsx · html 쓰기 — 모든 시트 맨 위에 표지 줄(검토용이면 ‘검토용 — 승인 전’), html은 글자 이스케이프', async () => {
    const file = path.join(dir, 'c.xlsx');
    const sheets = complianceSheets(MODEL, ctx);
    await writeSheetsXlsx(file, { title: 'T · v2 제출 사본 — 검토용 · 승인 전', sheets });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['요약', '엔터티별', '속성별', '예외 사유']);
    for (const w of wb.worksheets) expect(String(w.getRow(1).getCell(1).value)).toContain('검토용');
    expect(wb.getWorksheet('엔터티별')!.getRow(2).values).toEqual([undefined, ...GEN_HEADERS.compliance]);
    const html = sheetsHtml({ title: '<b>제목</b>', sheets: [{ name: 's', headers: ['a'], rows: [['<x>&']] }] });
    expect(html).toContain('&lt;x&gt;&amp;');
    expect(html).not.toContain('<b>제목</b>');
    expect(html).toContain('<meta charset="utf-8">');
  });
});
