import { describe, expect, it } from 'vitest';
import { modelDefIssueMsg, type IssueRow } from '@neodb/rules';
import { issueForViewer } from '../../src/model-imports/issue-view.js';

// TP4XLSP-01(치명) — 문제 목록 응답은 지금 조회자의 영역별 열람 권한으로 EXISTING_SKIPPED 근거(matches · where · msg)를 다시 가린다(26 §2 R2-01).
const X = 'aaaaaaaa-0000-4000-8000-00000000000a', Y = 'aaaaaaaa-0000-4000-8000-00000000000b', Z = 'aaaaaaaa-0000-4000-8000-00000000000c';
const H = '열람 권한 밖의 업무 영역에 같은 이름이 있습니다';
const mX = { areaId: X, area: '비밀 영역', entity: '비밀사원', table: 'EMP_M', why: '물리명 일치', hidden: false };
const mY = { areaId: Y, area: '공개 영역', entity: '사원', table: 'emp_m', why: '물리명 일치 · 논리명 일치', hidden: false };
const mH = { areaId: '', area: '', entity: '', table: '', why: '', hidden: true };
const row = (params: Record<string, unknown>, code = 'EXISTING_SKIPPED'): IssueRow => ({
  n: 3, lv: 'skip', whole: false, sheet: 'S', row: 2, col: '테이블', code, msg: modelDefIssueMsg(code as 'EXISTING_SKIPPED', params as never), params, tablePhys: null,
});
const WHERE3 = `비밀 영역 › 비밀사원 EMP_M(물리명 일치), 공개 영역 › 사원 emp_m(물리명 일치 · 논리명 일치), ${H}`;
const full = () => row({ table: 'EMP_M', name: '사원', where: WHERE3, matches: [mX, mY, mH] });

describe('issueForViewer — 조회자 권한으로 건너뜀 근거 다시 가리기', () => {
  it('[TP4XLSP-01][R2-01] 조회자가 X를 못 보면 matches · where · msg 어디에도 X의 영역명 · 엔터티명 · 물리명이 없다(숨김 항목은 한 번만)', () => {
    const r = issueForViewer(full(), new Set([Y]));
    expect(r.params!.matches).toEqual([mH, mY]);
    expect(r.params!.where).toBe(`${H}, 공개 영역 › 사원 emp_m(물리명 일치 · 논리명 일치)`);
    expect(r.msg).toBe(`EMP_M(사원) — 이미 있음 · 건너뜀: ${H}, 공개 영역 › 사원 emp_m(물리명 일치 · 논리명 일치)`);
    const body = JSON.stringify(r);
    for (const s of ['비밀 영역', '비밀사원', X, 'EMP_M(물리명 일치)']) expect(body).not.toContain(s);
  });
  it('[TP4XLSP-01] 조회자가 모두 보면 행을 그대로(업로더 본인 · 같은 권한) — 저장 원본은 바꾸지 않는다', () => {
    const src = full();
    const r = issueForViewer(src, new Set([X, Y, Z]));
    expect(r).toBe(src);
    const hid = issueForViewer(src, new Set());
    expect(hid.params!.matches).toEqual([mH]);
    expect(hid.params!.where).toBe(H);
    expect(src.params!.where).toBe(WHERE3); // 원본 그대로
  });
  it('[TP4XLSP-01][TP4XLSP-R101] 영역 id 없는 옛 행(matches에 areaId 없음 · where만)은 계획 · 조회자 권한과 상관없이 항상 숨김 안내만(빈 계획 일치 목록 · 계획 없음 · 모두 봄 포함)', () => {
    const OLDW = '공개 영역 › 사원 emp_m(물리명 일치)';
    const old = row({ table: 'EMP_M', name: '사원', where: OLDW, matches: [{ ...mY, areaId: undefined }] });
    const older = row({ table: 'EMP_M', name: '사원', where: OLDW });
    for (const src of [old, older]) {
      for (const vis of [new Set([X, Y]), new Set<string>()]) {
        const r = issueForViewer(src, vis);
        expect(r.params!.where).toBe(H);
        expect(r.msg).toBe(`EMP_M(사원) — 이미 있음 · 건너뜀: ${H}`);
        if (src === old) expect(r.params!.matches).toEqual([mH]);
        const body = JSON.stringify(r);
        for (const s of ['공개 영역', 'emp_m', '물리명 일치']) expect(body).not.toContain(s);
      }
    }
    expect(old.params!.where).toBe(OLDW); // 저장 원본 그대로
  });
  it('[TP4XLSP-R101] 새 행 안에 영역 id 없는 항목이 섞여도 그 항목만 가리고, 영역 id 있고 조회자가 보는 항목은 그대로', () => {
    const mixed = row({ table: 'EMP_M', name: '사원', where: 'x', matches: [{ ...mX, areaId: undefined }, mY] });
    const r = issueForViewer(mixed, new Set([X, Y]));
    expect(r.params!.matches).toEqual([mH, mY]);
    expect(JSON.stringify(r)).not.toContain('비밀');
  });
  it('[TP4XLSP-01][TP4XLSR-02] 다른 영역과 상관없는 문제 코드 · 파일 부모 참조 문제 · params 없음은 그대로', () => {
    const r = row({ type: '‘TEXTY’는', dbms: 'Oracle 19c' }, 'TYPE_NOT_MAPPED');
    expect(issueForViewer(r, new Set())).toBe(r);
    // 파일 · 대상 부모 = 계획이 빈 matches를 단다(TP4XLSR 수정 1) — 다른 영역 정보 없음이 확실하므로 그대로
    const f = row({ ref: '‘A_M.X3’이', matches: [] }, 'REF_NOT_PK');
    expect(issueForViewer(f, new Set())).toBe(f);
    // 부모와 상관없는 참조 문제(쌍 불완전 · 어디에도 없는 테이블 — 파일이 적은 이름뿐)는 옛 행이어도 그대로
    const pi = row({ field: '참조 컬럼' }, 'REF_PAIR_INCOMPLETE');
    expect(issueForViewer(pi, new Set())).toBe(pi);
    const tn = row({ table: '‘NONE_M’이', inTarget: '' }, 'REF_TABLE_NOT_FOUND');
    expect(issueForViewer(tn, new Set())).toBe(tn);
    const n = { ...full(), params: null };
    expect(issueForViewer(n, new Set())).toBe(n);
  });
});

// TP4XLSR-02(F-1480) — SYSTEM_TABLE_TAKEN · ENTITY_NAME_OTHER_AREA where · REF_*(다른 영역 부모)도 지금 조회자 권한으로 다시 가린다
describe('issueForViewer — 다른 영역 이름(where · why)도 조회자 권한으로', () => {
  const HA = '열람 권한 밖의 업무 영역';
  const a = (areaId: string, area: string, entity: string, table: string) => ({ areaId, area, entity, table, why: '', hidden: false });
  const aX = a(X, '비밀 영역', '비밀부서', 'DEPT_M'), aY = a(Y, '공개 영역', '부서', 'DEPT_M');
  it('[TP4XLSR-02] SYSTEM_TABLE_TAKEN — 못 보는 영역은 숨김 항목 하나로, where는 ‘외 열람 권한 밖 영역’, 모두 못 보면 숨김 문구(msg도 같이)', () => {
    const src = row({ table: 'DEPT_M', where: '비밀 영역 › 비밀부서, 공개 영역 › 부서', matches: [aX, aY], tables: ['DEPT_M'] }, 'SYSTEM_TABLE_TAKEN');
    expect(issueForViewer(src, new Set([X, Y]))).toBe(src);
    const r = issueForViewer(src, new Set([Y]));
    expect(r.params).toEqual({ table: 'DEPT_M', where: '공개 영역 › 부서 외 열람 권한 밖 영역', matches: [mH, aY], tables: ['DEPT_M'] });
    expect(r.msg).toBe('‘DEPT_M’은 같은 시스템 다른 업무 영역(공개 영역 › 부서 외 열람 권한 밖 영역)에 있습니다. 물리명은 시스템 안에서 유일해야 합니다');
    const none = issueForViewer(src, new Set());
    expect(none.params!.where).toBe(HA);
    expect(none.params!.matches).toEqual([mH]);
    for (const x of [r, none]) for (const s of ['비밀 영역', '비밀부서', X]) expect(JSON.stringify(x)).not.toContain(s);
    expect(src.params!.where).toBe('비밀 영역 › 비밀부서, 공개 영역 › 부서'); // 저장 원본 그대로
  });
  it('[TP4XLSR-02] ENTITY_NAME_OTHER_AREA — 같은 규칙(엔터티 · 물리명도 응답에 없음)', () => {
    const src = row({ name: '코드', where: '비밀 영역 › 코드', matches: [a(X, '비밀 영역', '코드', 'SEC_CODE_M')] }, 'ENTITY_NAME_OTHER_AREA');
    expect(issueForViewer(src, new Set([X]))).toBe(src);
    const r = issueForViewer(src, new Set([Y]));
    expect(r.params).toEqual({ name: '코드', where: HA, matches: [mH] });
    expect(r.msg).toBe(`엔터티명 코드이 같은 시스템 다른 업무 영역(${HA})에 있습니다 — 가져온 뒤 이름을 구분하세요`);
    for (const s of ['비밀 영역', 'SEC_CODE_M', X]) expect(JSON.stringify(r)).not.toContain(s);
  });
  it('[TP4XLSR-02][TP4XLSP-R101] 영역 id 없는 옛 행(matches 없음 · areaId 없음)은 항상 숨김 문구 — 이미 숨김이면 그대로', () => {
    for (const code of ['SYSTEM_TABLE_TAKEN', 'ENTITY_NAME_OTHER_AREA'] as const) {
      const old = row({ table: 'DEPT_M', name: '코드', where: '공개 영역 › 부서' }, code);
      const r = issueForViewer(old, new Set([X, Y]));
      expect(r.params!.where).toBe(HA);
      expect(r.msg).not.toContain('공개 영역');
      expect(issueForViewer(r, new Set([X, Y]))).toBe(r);
      const noId = row({ table: 'DEPT_M', name: '코드', where: '공개 영역 › 부서', matches: [{ ...aY, areaId: undefined }] }, code);
      expect(issueForViewer(noId, new Set([X, Y])).params).toMatchObject({ where: HA, matches: [mH] });
    }
  });
  it('[TP4XLSR-02] 다른 영역 부모의 REF_* — 못 보면 REF_OTHER_UNAVAILABLE 숨김 문구로(영역 이름 · 부모 컬럼 · 타입 · 키 이름이 응답에 없음), 보면 그대로', () => {
    const ref = (code: string, p: Record<string, unknown>) => row({ ...p, refTable: 'CMM_CODE', matches: [a(X, '비밀 영역', '비밀코드', 'cmm_code')] }, code);
    const HW = '참조 테이블 ‘CMM_CODE’는 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다';
    const srcs = [
      ref('REF_OTHER_UNAVAILABLE', { why: '비밀 영역에 확정본이 없어 참조할 수 없습니다' }),
      ref('REF_OTHER_NOT_TAKEN', { area: '비밀 영역', parent: 'cmm_code' }),
      ref('REF_NOT_PK', { ref: '‘cmm_code.SECRET_K’이' }),
      ref('REF_COLUMN_NOT_FOUND', { column: '‘CD’가', parent: 'cmm_code' }),
      ref('REF_TYPE_MISMATCH', { type: 'VARCHAR2(5)', parentType: 'SECRET_NUMBER(9)' }),
      ref('REF_TYPE_UNKNOWN', { type: 'VARCHAR2(5)', parentType: 'SECRET_BLOB' }),
      ref('REF_PARTIAL_PK', { parent: 'cmm_code', count: 2, missing: 'SECRET_K2' }),
    ];
    for (const src of srcs) {
      expect(issueForViewer(src, new Set([X]))).toBe(src);
      const r = issueForViewer(src, new Set([Y]));
      expect(r).toMatchObject({ code: 'REF_OTHER_UNAVAILABLE', lv: src.lv, n: src.n, sheet: src.sheet, row: src.row });
      expect(r.params).toEqual({ why: HW, refTable: 'CMM_CODE', matches: [mH] });
      expect(r.msg).toBe(modelDefIssueMsg('REF_OTHER_UNAVAILABLE', { why: HW }));
      expect(r.msg.startsWith(`${HW} — `)).toBe(true);
      for (const s of ['비밀', 'cmm_code', 'SECRET', X]) expect(JSON.stringify(r), `${src.code} ${s}`).not.toContain(s);
    }
    // 이미 숨김으로 만든 행(계획 때 범위 밖)은 그대로
    const hid = row({ why: HW, refTable: 'CMM_CODE', matches: [mH] }, 'REF_OTHER_UNAVAILABLE');
    expect(issueForViewer(hid, new Set())).toBe(hid);
  });
  it('[TP4XLSR-02][TP4XLSP-R101] 영역 정보 없는 옛 REF_OTHER_UNAVAILABLE · REF_OTHER_NOT_TAKEN은 항상 숨김(이름 모름 = 이름 없는 문구), 옛 숨김 문구는 그대로', () => {
    const G = '참조 테이블이 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다';
    for (const old of [row({ why: '공개 영역에 확정본이 없어 참조할 수 없습니다' }, 'REF_OTHER_UNAVAILABLE'), row({ area: '공개 영역', parent: 'CMM_CODE' }, 'REF_OTHER_NOT_TAKEN')]) {
      const r = issueForViewer(old, new Set([X, Y]));
      expect(r.code).toBe('REF_OTHER_UNAVAILABLE');
      expect(r.params).toEqual({ why: G, matches: [mH] });
      expect(JSON.stringify(r)).not.toContain('공개 영역');
    }
    const oldHid = row({ why: '참조 테이블 ‘CMM_CODE’는 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다' }, 'REF_OTHER_UNAVAILABLE');
    expect(issueForViewer(oldHid, new Set())).toBe(oldHid);
  });
  it('[TP4XLSR 수정 1][TP4XLSR-01] 부모 출처(matches · refTable)가 없는 옛 REF_NOT_PK · COLUMN_NOT_FOUND · TYPE_* · PARTIAL_PK는 판정할 수 없으므로 항상 이름 없는 숨김 문구 — 부모 테이블 · 컬럼 · 타입 · 키 이름이 응답 어디에도 없고 lv · 위치는 그대로', () => {
    const G = '참조 테이블이 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다';
    const olds = [
      row({ ref: '‘cmm_code.SECRET_K’이' }, 'REF_NOT_PK'),
      row({ column: '‘CD’가', parent: 'cmm_code' }, 'REF_COLUMN_NOT_FOUND'),
      row({ type: 'VARCHAR2(5)', parentType: 'SECRET_NUMBER(9)' }, 'REF_TYPE_MISMATCH'),
      row({ type: 'VARCHAR2(5)', parentType: 'SECRET_BLOB' }, 'REF_TYPE_UNKNOWN'),
      row({ parent: 'cmm_code', count: 2, missing: 'SECRET_K2' }, 'REF_PARTIAL_PK'),
    ];
    for (const old of olds) {
      for (const vis of [new Set<string>(), new Set([X, Y, Z])]) {
        const r = issueForViewer(old, vis);
        expect(r, old.code).toMatchObject({ code: 'REF_OTHER_UNAVAILABLE', lv: old.lv, n: old.n, sheet: old.sheet, row: old.row, col: old.col, whole: old.whole });
        expect(r.params).toEqual({ why: G, matches: [mH] });
        expect(r.msg).toBe(modelDefIssueMsg('REF_OTHER_UNAVAILABLE', { why: G }));
        for (const s of ['cmm_code', 'SECRET', 'CD', 'NUMBER', 'BLOB']) expect(JSON.stringify(r), `${old.code} ${s}`).not.toContain(s);
      }
    }
  });
});
