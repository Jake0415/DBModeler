import { describe, expect, it } from 'vitest';
import type { ModelDefPlan } from '@neodb/domain';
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
const plan = (areas: string[]) => ({ tables: [{ phys: 'EMP_M', matches: areas.map((a) => ({ areaId: a, entityId: 'e', source: 'working', ver: null, samePhys: true, fileDiff: null })) }] }) as unknown as ModelDefPlan;
const WHERE3 = `비밀 영역 › 비밀사원 EMP_M(물리명 일치), 공개 영역 › 사원 emp_m(물리명 일치 · 논리명 일치), ${H}`;
const full = () => row({ table: 'EMP_M', name: '사원', where: WHERE3, matches: [mX, mY, mH] });

describe('issueForViewer — 조회자 권한으로 건너뜀 근거 다시 가리기', () => {
  it('[TP4XLSP-01][R2-01] 조회자가 X를 못 보면 matches · where · msg 어디에도 X의 영역명 · 엔터티명 · 물리명이 없다(숨김 항목은 한 번만)', () => {
    const r = issueForViewer(full(), new Set([Y]), plan([X, Y, Z]));
    expect(r.params!.matches).toEqual([mH, mY]);
    expect(r.params!.where).toBe(`${H}, 공개 영역 › 사원 emp_m(물리명 일치 · 논리명 일치)`);
    expect(r.msg).toBe(`EMP_M(사원) — 이미 있음 · 건너뜀: ${H}, 공개 영역 › 사원 emp_m(물리명 일치 · 논리명 일치)`);
    const body = JSON.stringify(r);
    for (const s of ['비밀 영역', '비밀사원', X, 'EMP_M(물리명 일치)']) expect(body).not.toContain(s);
  });
  it('[TP4XLSP-01] 조회자가 모두 보면 행을 그대로(업로더 본인 · 같은 권한) — 저장 원본은 바꾸지 않는다', () => {
    const src = full();
    const r = issueForViewer(src, new Set([X, Y, Z]), plan([X, Y, Z]));
    expect(r).toBe(src);
    const hid = issueForViewer(src, new Set(), plan([X, Y, Z]));
    expect(hid.params!.matches).toEqual([mH]);
    expect(hid.params!.where).toBe(H);
    expect(src.params!.where).toBe(WHERE3); // 원본 그대로
  });
  it('[TP4XLSP-01] 영역 id 없는 옛 행(matches만 · where만) — 계획의 일치 영역을 조회자가 다 보면 그대로, 하나라도 못 보면 숨김 안내만', () => {
    const old = row({ table: 'EMP_M', name: '사원', where: '공개 영역 › 사원 emp_m(물리명 일치)', matches: [{ ...mY, areaId: undefined }] });
    expect(issueForViewer(old, new Set([X, Y]), plan([X, Y]))).toBe(old);
    expect(issueForViewer(old, new Set([Y]), plan([X, Y])).params!.matches).toEqual([mH]);
    const older = row({ table: 'EMP_M', name: '사원', where: '공개 영역 › 사원 emp_m(물리명 일치)' });
    expect(issueForViewer(older, new Set([X, Y]), plan([X, Y]))).toBe(older);
    const o2 = issueForViewer(older, new Set([Y]), plan([X, Y]));
    expect(o2.params!.where).toBe(H);
    expect(o2.msg).toBe(`EMP_M(사원) — 이미 있음 · 건너뜀: ${H}`);
    expect(issueForViewer(older, new Set([X, Y]), null).params!.where).toBe(H); // 계획 없음 = 판정 못 함 → 가림
  });
  it('[TP4XLSP-01] 다른 문제 코드 · params 없음은 그대로', () => {
    const r = row({ table: 'EMP_M', where: 'x' }, 'SYSTEM_TABLE_TAKEN');
    expect(issueForViewer(r, new Set(), null)).toBe(r);
    const n = { ...full(), params: null };
    expect(issueForViewer(n, new Set(), null)).toBe(n);
  });
});
