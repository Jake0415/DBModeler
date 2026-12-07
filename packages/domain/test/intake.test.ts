import { describe, expect, it } from 'vitest';
import {
  ERRORS, IMPORT_ISSUE_CODES, IMPORT_ISSUE_LEVELS, IMPORT_TARGETS, INTAKE_BATCH_KINDS, INTAKE_STATUSES, MESSAGES, MODEL_DEF_DRAFT_VER,
  MODEL_DEF_HEADER_SPEC, MODEL_DEF_LIMITS, MODEL_DEF_SKIP_SHEETS, apiError, checkMessage, httpStatusOf, importIssueLevelOf, isFileSha256,
  uploadFileKey, type MessageKey, IMPORT_BASIS_KEYS, basisChanges, importCommitGate, importIssueParams, modelImportFingerprintBody, planSignature, viewPlan,
  type ImportBasis, type ModelDefPlan,
} from '../src/index.js';

// T-P2-301 엑셀 정의서 가져오기 계약 — domain 상수 · 명세 · 오류 코드(목업 import-excel.html 156 ~ 160 · 776 ~ 777줄, 26 §1 · §3-1 · §8)
describe('가져오기 값 목록', () => {
  it('[ARCH-13.7] 묶음 종류 · 상태 · 대상 · 문제 단계 값이 계약과 같다', () => {
    expect(INTAKE_BATCH_KINDS).toEqual(['model_def']);
    expect(INTAKE_STATUSES).toEqual(['reading', 'ready', 'failed', 'applying', 'applied', 'discarded', 'undone']);
    expect(IMPORT_TARGETS).toEqual(['new_area', 'existing_area']);
    // 목업 문제 탭 구분: 오류(막음) · 오류 · 제외 · 건너뜀(이미 있음, 355줄) · 경고
    expect(IMPORT_ISSUE_LEVELS).toEqual(['err', 'excluded', 'skip', 'warn']);
  });

  it('[ARCH-13.7] 문제 코드는 겹치지 않고 단계가 정해져 있다 — 파일 자체 오류는 err', () => {
    const codes = Object.keys(IMPORT_ISSUE_CODES);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) expect(c).toMatch(/^[A-Z]+(_[A-Z0-9]+)*$/);
    for (const c of ['FILE_UNREADABLE', 'HEADER_MISSING', 'NO_DATA', 'SYSTEM_TABLE_TAKEN'] as const) {
      expect(IMPORT_ISSUE_CODES[c].whole, c).toBe(true);
      expect(importIssueLevelOf(c)).toBe('err');
    }
    expect(importIssueLevelOf('SHEET_INDEX_SKIPPED')).toBe('warn');
    expect(importIssueLevelOf('LEGACY_TEMPLATE')).toBe('warn');
    expect(importIssueLevelOf('EXISTING_SKIPPED')).toBe('skip');
    // 행 단위 오류는 기본 err — 막힌 테이블만 빼고 가져오기를 고르면 excluded(26 §8-3)
    expect(IMPORT_ISSUE_CODES.REQUIRED_CELL_EMPTY.whole).toBe(false);
    expect(importIssueLevelOf('REQUIRED_CELL_EMPTY')).toBe('err');
  });

  it('[ARCH-13.7] 목업 문구 — 필수 열 없음 · 인덱스 시트 · 예전 양식 · 데이터 없음이 목업 글자 그대로', () => {
    expect(IMPORT_ISSUE_CODES.HEADER_MISSING.msg).toBe('필수 열 ‘{label}’이 없습니다 — 1행 머리글을 양식대로 두세요');
    expect(IMPORT_ISSUE_CODES.SHEET_INDEX_SKIPPED.msg).toBe('인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요');
    expect(IMPORT_ISSUE_CODES.LEGACY_TEMPLATE.msg).toBe('예전 양식으로 읽었습니다 — 테이블 물리명이 빈 행은 바로 위 테이블에 붙습니다. 표준용어 · 원천 열은 가져오지 않습니다');
    expect(IMPORT_ISSUE_CODES.NO_DATA.msg).toBe('테이블 데이터가 없습니다 — ‘테이블 설계’ 시트에 한 행 이상 쓰세요');
  });
});

describe('엑셀 정의서 머리글 명세(목업 156 ~ 160줄)', () => {
  it('[ARCH-13.7] 14키 · 라벨 · 필수 4개 · 건너뛰는 시트', () => {
    expect(MODEL_DEF_HEADER_SPEC.keys).toEqual([
      'table_name', 'table_logical_name', 'table_description', 'column_name', 'column_logical_name', 'data_type', 'length', 'scale',
      'pk_yn', 'required', 'default_value', 'description', 'fk_ref_table', 'fk_ref_column',
    ]);
    expect(MODEL_DEF_HEADER_SPEC.required).toEqual(['table_name', 'column_name', 'column_logical_name', 'data_type']);
    expect(MODEL_DEF_HEADER_SPEC.labels.data_type).toBe('컬럼 타입');
    expect(MODEL_DEF_HEADER_SPEC.labels.required).toBe('필수');
    expect(MODEL_DEF_SKIP_SHEETS).toEqual(['ERD', '작성가이드', '검사 요약']);
  });

  it('[ARCH-13.7] 별칭 — NOT NULL → 필수, 예전 양식 열(NULL 허용 여부는 뜻이 반대)', () => {
    const a = MODEL_DEF_HEADER_SPEC.aliases;
    expect(a['NOT NULL']).toBe('required');
    expect(a.not_null).toBe('required');
    expect(a['NULL 허용 여부']).toBe('nullable');
    expect(a['표준용어명']).toBe('std_term');
    expect(a['표준용어 영문약어명']).toBe('std_abbr');
    expect(a['원천 테이블']).toBe('src_table');
    expect(a['원천 컬럼']).toBe('src_col');
    expect(MODEL_DEF_HEADER_SPEC.legacyKeys).toEqual(['std_term', 'std_abbr', 'src_table', 'src_col']);
    expect(MODEL_DEF_HEADER_SPEC.inverted).toEqual({ nullable: 'required' });
    // 라벨 자체도 별칭 — 라벨과 키 둘 다 받는다
    for (const k of MODEL_DEF_HEADER_SPEC.keys) expect(a[MODEL_DEF_HEADER_SPEC.labels[k]]).toBe(k);
  });

  it('[ARCH-13.7] 초안 모양 버전은 1부터', () => {
    expect(MODEL_DEF_DRAFT_VER).toBeGreaterThanOrEqual(1);
  });
});

describe('입력 근거 고정(§13.7)', () => {
  it('[ARCH-13.7] 한도 — 10MiB(목업 777줄) · 압축 해제 100MiB(26 §2 ③) · 행 · 셀 · 처리 시간 상한', () => {
    expect(MODEL_DEF_LIMITS).toEqual({ fileBytes: 10 * 1024 * 1024, unzippedBytes: 100 * 1024 * 1024, rows: 100_000, cells: 2_000_000, readMs: 120_000 });
  });

  it('[ARCH-13.7] 파일 해시 형식 · 불변 저장 키 uploads/<yyyy>/<mm>/<sha256>.xlsx(인프라 03 §6.2)', () => {
    const h = 'a'.repeat(64);
    expect(isFileSha256(h)).toBe(true);
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), `${'a'.repeat(63)}g`, '']) expect(isFileSha256(bad)).toBe(false);
    expect(uploadFileKey(h, new Date('2026-03-05T23:30:00Z'))).toBe(`uploads/2026/03/${h}.xlsx`);
    expect(() => uploadFileKey('xyz', new Date())).toThrow();
  });
});

describe('가져오기 오류 코드', () => {
  it('[ARCH-13.7] 새 코드 4개 — HTTP 상태 · 문구 키가 ERROR_DEFS · messages 둘 다 있다', () => {
    expect(httpStatusOf('VALIDATION_FILE_TYPE')).toBe(400);
    expect(httpStatusOf('VALIDATION_FILE_TOO_LARGE')).toBe(413);
    expect(httpStatusOf('IMPORT_PLAN_CHANGED')).toBe(409);
    expect(httpStatusOf('IMPORT_BLOCKED')).toBe(409);
    for (const c of ['VALIDATION_FILE_TYPE', 'VALIDATION_FILE_TOO_LARGE', 'IMPORT_PLAN_CHANGED', 'IMPORT_BLOCKED'] as const) {
      const key = ERRORS[c].key as MessageKey;
      expect(Object.keys(MESSAGES)).toContain(key);
      expect(checkMessage(key), c).toEqual([]);
    }
  });

  it('[ARCH-13.7] 파일 형식 · 크기 문구는 목업(776 · 777줄)과 같다', () => {
    expect(apiError('VALIDATION_FILE_TYPE', { file: '정의서.xls' }).message).toBe('‘정의서.xls’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요');
    expect(apiError('VALIDATION_FILE_TOO_LARGE', { file: '큰.xlsx' }).message).toBe('‘큰.xlsx’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요');
  });
});

// T-P2-301 수정 1(Sol 리뷰 TP2301-01 ~ 05)
describe('수정 1 — 적용 판정 · 대안 · 근거 · 계획 서명 · 멱등 지문', () => {
  const sum = (o: Partial<{ ok: number; excluded: number; blocking: number; errors: number }>) => ({ ok: 0, excluded: 0, blocking: 0, errors: 0, ...o });

  it('[ARCH-13.7][TP2301-01] 기존 영역은 막힌 테이블을 자동으로 빼고 정상 테이블을 적용, 새 영역은 빼고 가져오기 선택이 필요', () => {
    expect(importCommitGate('existing_area', sum({ ok: 1, excluded: 1, errors: 1 }), { skipBlocked: false })).toBe('ok');
    expect(importCommitGate('new_area', sum({ ok: 1, excluded: 1, errors: 1 }), { skipBlocked: false })).toBe('needChoice');
    expect(importCommitGate('new_area', sum({ ok: 1, excluded: 1, errors: 1 }), { skipBlocked: true })).toBe('ok');
    expect(importCommitGate('existing_area', sum({ ok: 1, blocking: 1 }), { skipBlocked: true })).toBe('blocked');
    expect(importCommitGate('existing_area', sum({ ok: 0, excluded: 2 }), { skipBlocked: false })).toBe('empty');
  });

  it('[ARCH-13.7][TP2301-02] 논리명 · 설명 경고 — 채택한 첫 행(firstRow)과 비교 행(batch_issues.row · value)을 구분, 목업 316 · 317줄 문구', () => {
    expect(IMPORT_ISSUE_CODES.TABLE_LOGICAL_DIFFERS.msg).toBe('‘{table}’의 논리명이 {firstRow}행(‘{first}’)과 다릅니다 — {firstRow}행 값으로 가져옵니다');
    expect(IMPORT_ISSUE_CODES.TABLE_DESC_DIFFERS.msg).toBe('‘{table}’의 설명이 {firstRow}행과 다릅니다 — {firstRow}행 값으로 가져옵니다');
    expect(importIssueParams('TABLE_LOGICAL_DIFFERS')).toEqual(['table', 'firstRow', 'first', 'value']);
    expect(importIssueParams('TABLE_DESC_DIFFERS')).toEqual(['table', 'firstRow', 'value']);
    expect(importIssueParams('HEADER_MISSING')).toEqual(['label']);
  });

  it('[ARCH-13.7][TP2301-03] 근거 — 템플릿 id · 버전 · 타입 매핑 rev가 바뀌면 다른 칸 목록에 나온다', () => {
    const b: ImportBasis = { namingTemplateId: 'default', namingTemplateVer: 3, typeMapRev: 7, editionVer: null, rulesVer: null, dictRev: null };
    expect(IMPORT_BASIS_KEYS).toEqual(['namingTemplateId', 'namingTemplateVer', 'typeMapRev', 'editionVer', 'rulesVer', 'dictRev']);
    expect(basisChanges(b, { ...b })).toEqual([]);
    expect(basisChanges(b, { ...b, namingTemplateId: 'gov', typeMapRev: 8 })).toEqual(['namingTemplateId', 'typeMapRev']);
    expect(basisChanges(b, { ...b, namingTemplateVer: 4 })).toEqual(['namingTemplateVer']);
  });

  const A1 = 'a1', A2 = 'a2';
  const plan = (over: Partial<ModelDefPlan> = {}): ModelDefPlan => ({
    target: 'existing_area',
    tables: [
      { phys: 'EMP_M', action: 'add', matches: [], revive: null, issues: [], fileDiff: [] },
      { phys: 'DEPT_M', action: 'skip', matches: [{ areaId: A1, entityId: 'e1', source: 'working', ver: null }, { areaId: A2, entityId: 'e9', source: 'confirmed', ver: 4 }], revive: null, issues: [3], fileDiff: ['컬럼 추가 X'] },
      { phys: 'EMP_H', action: 'revive', matches: [], revive: { source: 'deleted', entityId: 'e5', ver: null }, issues: [], fileDiff: [] },
    ],
    parentLinks: [{ child: 'EMP_M', parentAreaId: A2, parentEntityId: 'e9', columns: ['DEPT_CD'] }],
    refCandidates: [{ phys: 'CMM_CODE', areaId: A2, entityId: 'e7' }],
    summary: { ok: 2, excluded: 0, dup: 0, skipped: 1, revived: 1, columns: 10, relations: 1, blocking: 0, errors: 0, warns: 0 },
    ...over,
  });

  it('[ARCH-13.7][TP2301-04] 계획 서명 — 일치 대상 전체 · 되살리기 출처까지 비교, 순서 · 요약 수 · 문제 번호는 무시', () => {
    const p = plan();
    expect(planSignature({ ...p, tables: [...p.tables].reverse(), summary: { ...p.summary, warns: 9 } })).toBe(planSignature(p));
    const t = p.tables.map((x) => ({ ...x, issues: [99] }));
    expect(planSignature({ ...p, tables: t })).toBe(planSignature(p));
    const moreMatch = p.tables.map((x) => (x.phys === 'DEPT_M' ? { ...x, matches: [...x.matches, { areaId: 'a3', entityId: 'e2', source: 'working' as const, ver: null }] } : x));
    expect(planSignature({ ...p, tables: moreMatch })).not.toBe(planSignature(p));
    const otherSrc = p.tables.map((x) => (x.phys === 'EMP_H' ? { ...x, revive: { source: 'confirmed' as const, entityId: 'e5', ver: 4 } } : x));
    expect(planSignature({ ...p, tables: otherSrc })).not.toBe(planSignature(p));
  });

  it('[ARCH-13.7][TP2301-04] 응답 모양 — 열람 범위 밖 일치 · 부모 연결 · 참조 후보는 빼고 개수만', () => {
    const v = viewPlan(plan(), new Set([A1]));
    const dept = v.tables.find((x) => x.phys === 'DEPT_M')!;
    expect(dept.matches).toEqual([{ areaId: A1, entityId: 'e1', source: 'working', ver: null }]);
    expect(dept.hiddenMatches).toBe(1);
    expect(v.parentLinks).toEqual([]);
    expect(v.refCandidates).toEqual([]);
    expect(viewPlan(plan(), new Set([A1, A2])).tables.find((x) => x.phys === 'DEPT_M')!.hiddenMatches).toBe(0);
  });

  it('[ARCH-13.7][TP2301-05] 올리기 멱등 지문 본문 — 파일 해시 + 정규화한 대상, 같은 키 다른 파일은 다른 지문', () => {
    const h = 'c'.repeat(64);
    expect(modelImportFingerprintBody({ fileSha256: h, areaName: ' 인사관리 ' })).toEqual({ fileSha256: h, target: 'new_area', areaId: null, areaName: '인사관리' });
    expect(modelImportFingerprintBody({ fileSha256: h, target: 'new_area', areaId: 'X', areaName: '인사관리'.normalize('NFD') })).toEqual(modelImportFingerprintBody({ fileSha256: h, areaName: '인사관리' }));
    expect(modelImportFingerprintBody({ fileSha256: h, target: 'existing_area', areaId: ' AB-CD ', areaName: '무시' })).toEqual({ fileSha256: h, target: 'existing_area', areaId: 'ab-cd', areaName: null });
    expect(modelImportFingerprintBody({ fileSha256: 'd'.repeat(64), areaName: '인사관리' })).not.toEqual(modelImportFingerprintBody({ fileSha256: h, areaName: '인사관리' }));
    expect(() => modelImportFingerprintBody({ fileSha256: 'XYZ' })).toThrow();
    expect(() => modelImportFingerprintBody({ fileSha256: h, target: 'merge' })).toThrow(/대상/);
  });
});
