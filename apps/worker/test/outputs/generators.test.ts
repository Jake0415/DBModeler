import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
const ctx = { dbms: 'Oracle' as const, domainName: (d: string) => (d === 'DOM_PII' ? '주민등록번호' : null), personal: new Set(['DOM_PII']), encrypted: new Set(['DOM_PII']) };

let dir: string;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-gen-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('[OUT-R04] T-P3-502 산출물 생성기 — 목업 카드 열 순서', () => {
  it('[OUT-R04] 열 머리 = 목업 미리보기 열(준수 · 용어 · 개인정보 · 검토 · 변경)', () => {
    expect(GEN_HEADERS.compliance).toEqual(['엔터티', '대상', '미준수', '예외', '비대상', '준수율']);
    expect(GEN_HEADERS.term_usage).toEqual(['용어', '물리명', '도메인', '사용 위치 수']);
    expect(GEN_HEADERS.pii_cols).toEqual(['테이블.컬럼', '개인정보', '암호화', '출처']);
    expect(GEN_HEADERS.model_review).toEqual(['구분', '위치', '내용']);
    expect(GEN_HEADERS.change_log).toEqual(['구분', '대상', '변경']);
  });

  it('[OUT-R04] 표준 준수검사 결과 — 요약 준수율 · 엔터티별(참조 · 지운 항목 제외) · 속성별 상태 · 예외 사유 목록', () => {
    const s = complianceSheets(MODEL, ctx);
    expect(s.map((x) => x.name)).toEqual(['요약', '엔터티별', '속성별', '예외 사유']);
    expect(s[0]!.rows[0]![0]).toMatch(/^준수율 \d+%/);
    expect(s[1]!.rows).toEqual([['부서', '2', '1', '0', '0', '50%'], ['사원', '3', '0', '1', '0', '100%']]);
    expect(s[2]!.rows.map((r) => r.slice(0, 4))).toContainEqual(['사원', '주민번호', 'RRN', '예외']);
    expect(s[2]!.rows.map((r) => r[1])).not.toContain('지운칸');
    expect(s[3]!.rows).toEqual([['사원', '주민번호', 'RRN', '기관 예외']]);
  });

  it('[OUT-R04] 용어 사용 현황 — 표준(ok) 속성을 용어별로, 사용 위치 수 많은 순 + 사용 위치 시트', () => {
    const s = termUsageSheets(MODEL, ctx);
    expect(s[0]!.rows).toEqual([['등록일시', 'REG_DT', '—', '2'], ['사원번호', 'EMP_NO', '—', '1']]);
    expect(s[1]!.headers).toEqual(['용어', '테이블', '컬럼']);
    expect(s[1]!.rows).toContainEqual(['등록일시', 'DEPT', 'REG_DT']);
  });

  it('[R-14] 개인정보 컬럼 목록 — 개인정보 도메인 컬럼, 암호화 · 출처(도메인 상속)', () => {
    expect(piiSheets(MODEL, ctx)[0]!.rows).toEqual([['EMP.RRN', '개인정보', '암호화', '도메인 상속(주민등록번호)']]);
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
