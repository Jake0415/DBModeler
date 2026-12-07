import { describe, expect, it } from 'vitest';
import {
  ERRORS, IMPORT_ISSUE_CODES, IMPORT_ISSUE_LEVELS, IMPORT_TARGETS, INTAKE_BATCH_KINDS, INTAKE_STATUSES, MESSAGES, MODEL_DEF_DRAFT_VER,
  MODEL_DEF_HEADER_SPEC, MODEL_DEF_LIMITS, MODEL_DEF_SKIP_SHEETS, apiError, checkMessage, httpStatusOf, importIssueLevelOf, isFileSha256,
  uploadFileKey, type MessageKey,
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
