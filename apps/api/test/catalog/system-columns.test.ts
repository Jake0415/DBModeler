import { describe, expect, it } from 'vitest';
import { DEFAULT_LOGICAL_TYPES, type SystemColumnDef } from '@neodb/domain';
import { AppError } from '../../src/common/errors.js';
import {
  exclOf, parseAddBody, parseCandQuery, parseColName, parseExcl, planAdd, planRemove, syscolLine, syscolsOf, syscolTypeOf, syscolWriteGate, termUsable,
} from '../../src/catalog/system-columns.js';

// T-P5-404 시스템 컬럼 세트 W2 — 순수 판정(본문 · 제외 유형 · 추가 · 빼기 계획 · F-1658 판정 순서 · 도메인 타입)
const code = (f: () => unknown): string | null => {
  try { f(); return null; } catch (e) {
    if (!(e instanceof AppError)) return String(e);
    const r = e.getResponse() as { code: string; field?: string };
    return `${e.getStatus()} ${r.code}${r.field ? ` ${r.field}` : ''}`;
  }
};
const C = (name: string, o: Partial<SystemColumnDef> = {}): SystemColumnDef => ({ termId: null, term: name, name, type: 'DATE', req: false, ...o });
const BASE = [C('REG_DT', { term: '등록일시', req: true }), C('REGR_ID', { term: '등록자ID', type: 'VARCHAR2(20)', req: true })];

describe('시스템 컬럼 — 저장 값 · 제외 유형', () => {
  it('옛 기본 네 줄은 termId null로 읽는다 · 제외 유형은 정해진 순서로', () => {
    expect(syscolsOf([{ term: '등록일시', name: 'REG_DT', type: 'DATE', req: true }])).toEqual([{ termId: null, term: '등록일시', name: 'REG_DT', type: 'DATE', req: true }]);
    expect(syscolsOf([{ termId: 'T1', term: 'a', name: 'A', type: 'DATE', req: false }])[0]!.termId).toBe('T1');
    expect(exclOf(['retired', 'external', 'zzz'])).toEqual(['external', 'retired']);
  });

  it('[BH-settings-162] 제외 유형 — SYSCOL_EXCLUDABLE의 어떤 부분집합이든(D-169 ⑥), 그 밖은 400 field excl', () => {
    expect(parseExcl([])).toEqual([]);
    expect(parseExcl(['virtual', 'external'])).toEqual(['external', 'virtual']);
    expect(parseExcl(['retired'])).toEqual(['retired']);
    for (const bad of [['normal'], ['external', 'external'], 'external', [1], null]) expect(code(() => parseExcl(bad)), JSON.stringify(bad)).toBe('400 VALIDATION_FORMAT excl');
  });
});

describe('시스템 컬럼 — 추가 · 빼기 요청', () => {
  it('추가 본문 — termId · req 필수, 모르는 칸 400', () => {
    expect(parseAddBody({ termId: 'T1', req: true })).toEqual({ termId: 'T1', req: true });
    expect(code(() => parseAddBody({ req: true }))).toBe('400 VALIDATION_REQUIRED_INPUT termId');
    expect(code(() => parseAddBody({ termId: 3, req: true }))).toBe('400 VALIDATION_FORMAT termId');
    expect(code(() => parseAddBody({ termId: 'x'.repeat(65), req: true }))).toBe('400 VALIDATION_FORMAT termId');
    expect(code(() => parseAddBody({ termId: 'T1' }))).toBe('400 VALIDATION_REQUIRED_INPUT req');
    expect(code(() => parseAddBody({ termId: 'T1', req: 'y' }))).toBe('400 VALIDATION_FORMAT req');
    expect(code(() => parseAddBody({ termId: 'T1', req: true, x: 1 }))).toBe('400 VALIDATION_MALFORMED x');
    expect(code(() => parseAddBody([]))).toBe('400 VALIDATION_MALFORMED');
  });

  it('컬럼명 · 검색어', () => {
    expect(parseColName(' reg_dt ')).toBe('reg_dt');
    expect(code(() => parseColName(''))).toBe('400 VALIDATION_MALFORMED name');
    expect(code(() => parseColName('X'.repeat(31)))).toBe('400 VALIDATION_MALFORMED name');
    expect(parseCandQuery(' 등록 일시 ')).toBe('등록일시');
    expect(parseCandQuery('REG')).toBe('reg');
    expect(parseCandQuery(undefined)).toBe('');
    expect(code(() => parseCandQuery('가'.repeat(101)))).toBe('400 VALIDATION_FORMAT q');
    expect(code(() => parseCandQuery(['a']))).toBe('400 VALIDATION_MALFORMED q');
  });

  it('[BH-settings-160] 추가 계획 — 끝에 더함 · 같은 컬럼명(대소문자 무시)은 쓰지 않음 · 30줄 넘으면 400 field cols', () => {
    const p = planAdd(BASE, C('MDFCN_DT', { termId: 'T9', term: '수정일시' }), []);
    expect(p).toMatchObject({ write: true, col: { name: 'MDFCN_DT' } });
    expect(p.write && p.next.map((c) => c.name)).toEqual(['REG_DT', 'REGR_ID', 'MDFCN_DT']);
    expect(planAdd(BASE, C('reg_dt'), [])).toEqual({ write: false });
    const full = Array.from({ length: 30 }, (_, i) => C(`C${i}`));
    // 세트 검증은 계획이 아니라 쓰기 판정(syscolWriteGate)에서 — 리비전 판정 뒤(F-1658 · TP5404-02)
    const over = planAdd(full, C('C30'), []);
    expect(over).toMatchObject({ write: true, invalid: 'tooMany' });
    expect(code(() => syscolWriteGate(over, 5, 5))).toBe('400 VALIDATION_FORMAT cols');
  });

  it('[F-1658][TP5404-02] 판정 순서 — 중복 → 리비전 → 추가 후 세트 검증: 30개 + 옛 If-Match면 400이 아니라 409', () => {
    const full = Array.from({ length: 30 }, (_, i) => C(`C${i}`));
    const over = planAdd(full, C('C30'), []);
    expect(code(() => syscolWriteGate(over, 5, 4))).toBe('409 CONFLICT_STALE_REVISION');
    expect(syscolWriteGate(planAdd(full, C('c0'), []), 5, 4)).toBe(false);
  });

  it('[BH-settings-161] 빼기 계획 — 없으면 쓰지 않음(대소문자 무시)', () => {
    const p = planRemove(BASE, 'regr_id');
    expect(p.write && p.next.map((c) => c.name)).toEqual(['REG_DT']);
    expect(p.write && p.col.name).toBe('REGR_ID');
    expect(planRemove(BASE, 'NOPE')).toEqual({ write: false });
  });

  it('[F-1658] 판정 순서 — 무변경이면 옛 If-Match여도 지금 값(첫 응답 유실 재시도), 바꿀 것이 있을 때만 If-Match 다르면 409', () => {
    expect(syscolWriteGate({ write: false }, 5, 4)).toBe(false);
    expect(syscolWriteGate({ write: false }, 5, 5)).toBe(false);
    const w = planRemove(BASE, 'REG_DT');
    expect(syscolWriteGate(w, 5, 5)).toBe(true);
    expect(code(() => syscolWriteGate(w, 5, 4))).toBe('409 CONFLICT_STALE_REVISION');
  });
});

describe('시스템 컬럼 — 후보 용어 · 타입', () => {
  it('[BH-settings-051] 사용 중 · 영문 약어가 컬럼명 규칙에 맞는 용어만', () => {
    expect(termUsable({ status: 'active', abbr: 'REG_DT' })).toBe(true);
    expect(termUsable({ status: 'retired', abbr: 'REG_DT' })).toBe(false);
    expect(termUsable({ status: 'active', abbr: 'reg_dt' })).toBe(false);
    expect(termUsable({ status: 'active', abbr: '' })).toBe(false);
    expect(termUsable({ status: 'active', abbr: 'A'.repeat(31) })).toBe(false);
  });

  it('도메인 → 기본 DBMS(Oracle) 표준 타입 표기 — 이름 끝 축약 · 데이터타입 원문 · 고르지 못하면 원문', () => {
    expect(syscolTypeOf({ name: '아이디V20', dataType: 'VARCHAR', length: 20, scale: null }, DEFAULT_LOGICAL_TYPES)).toBe('VARCHAR2(20)');
    expect(syscolTypeOf({ name: '일시D', dataType: 'DATE', length: null, scale: null }, DEFAULT_LOGICAL_TYPES)).toBe('DATE');
    expect(syscolTypeOf({ name: '이상한', dataType: 'WEIRD', length: 3, scale: null }, DEFAULT_LOGICAL_TYPES)).toBe('WEIRD(3)');
  });

  it('감사 한 줄', () => {
    expect(syscolLine(C('REG_DT', { term: '등록일시', req: true }))).toBe('등록일시(REG_DT DATE NOT NULL)');
    expect(syscolLine(C('MDFR_ID', { term: '수정자ID', type: 'VARCHAR2(20)' }))).toBe('수정자ID(MDFR_ID VARCHAR2(20))');
  });
});
