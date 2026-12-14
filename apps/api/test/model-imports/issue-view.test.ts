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
  it('[TP4XLSP-01] 다른 문제 코드 · params 없음은 그대로', () => {
    const r = row({ table: 'EMP_M', where: 'x' }, 'SYSTEM_TABLE_TAKEN');
    expect(issueForViewer(r, new Set())).toBe(r);
    const n = { ...full(), params: null };
    expect(issueForViewer(n, new Set())).toBe(n);
  });
});
