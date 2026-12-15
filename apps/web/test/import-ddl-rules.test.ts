// DDL 가져오기 화면 규칙(T-P5-104 · import.html) — 읽기 미리보기 · 상태 배지 · 점검 칸 · 아래 고정 줄 · 가져올 위치 · 조회 전용 문구 · 파일 검사
import { describe, expect, it } from 'vitest';
import type { Area, ModelImportPlan, PlanTable } from '@neodb/api-client';
import { parseDdl } from '@neodb/rules';
import { MAX_FILE, SAMPLE, T, areaOption, areaReason, checkOf, fileProblem, footOf, isBinary, pinOf, planCounts, readOnlyText, revCountsText, revItemText, samePin, sysOffText, sysStateOf, viewOf } from '../src/pages/import/importDdl';

const ora = (s: string) => viewOf(parseDdl(s, 'Oracle'));

const area = (o: Partial<Area> & { state?: 'edit' | 'review' | 'confirmed' }): Area =>
  ({ id: 'a1', name: '영역', description: '', off: false, owner: null, ownerName: null, rev: 1, reviewStep: null, submittedAt: null, systemCode: 'ERP', tables: 0, ...o, version: { ver: 2, state: o.state ?? 'edit' } }) as unknown as Area;

const pt = (phys: string, action: PlanTable['action'], over: Partial<PlanTable> = {}): PlanTable => ({ phys, action, fileDiff: null, hiddenMatches: 0, issues: [], matches: [], revive: null, reviveChoice: null, ...over });
const plan = (tables: PlanTable[], gate: ModelImportPlan['commitGate'] = 'ok'): ModelImportPlan =>
  ({ batchId: 'b', commitGate: gate, draft: {}, draftVer: 1, planSeq: 1, plannedAt: '', plan: { areaId: null, hiddenRelations: 0, relations: [], tables, target: 'new_area', summary: { blocking: 2, columns: 0, dup: 0, errors: 0, excluded: 0, ok: 0, relations: 0, revived: 0, skipped: 0, warns: 0 } } }) as unknown as ModelImportPlan;

describe('읽기 미리보기(viewOf — rules parseDdl 결과)', () => {
  it('[BH-import-008][BH-import-011][BH-import-012] 예시 DDL — 테이블 3 · 논리명은 여는 괄호 뒤 주석 · PK · FK 수, 상태 ‘읽음’, 요약 ‘테이블 3 · 컬럼 9 · PK 2 · FK 1’', () => {
    const v = ora(SAMPLE);
    expect(v.rows.map((r) => [r.phys, r.logical, r.cols, r.pk, r.fk])).toEqual([
      ['RQRM_D', '요구사항내역', 4, true, 1],
      ['PRJ_M', '프로젝트기본', 4, true, 0],
      ['TMP_LOG', '임시로그', 1, false, 0],
    ]);
    expect(v.errs).toEqual([]);
    expect(v.badge).toEqual({ t: '읽음', cls: 'badge b-success' });
    expect(v.sum).toBe('테이블 3 · 컬럼 9 · PK 2 · FK 1');
  });

  it('[BH-import-010][BH-import-011][RV-R01] CREATE TABLE이 없으면 ‘읽기 실패’ + 오류 줄 ‘1줄: CREATE TABLE 문을 찾지 못했습니다’', () => {
    const v = ora(T.bad);
    expect(v.rows).toEqual([]);
    expect(v.badge.t).toBe('읽기 실패');
    expect(v.errs.some((e) => /^1줄: .*CREATE TABLE 문을 찾지 못했습니다/.test(e))).toBe(true);
    expect(v.sum).toBe('');
  });

  it('[BH-import-009][BH-import-011][RV-R01] 문법 오류 · 모르는 문장 — 줄 번호가 붙은 행, 오류가 먼저, 테이블과 함께면 ‘일부 경고’', () => {
    const v = ora('CREATE TABLE A_M (\n  ID NUMBER NOT NULL,\n  CONSTRAINT A_PK PRIMARY KEY (ID)\n);\nGRANT SELECT ON A_M TO X;\nCREATE TABLE A_M (\n  ID NUMBER\n);');
    expect(v.rows.length).toBeGreaterThan(0);
    expect(v.badge.t).toBe('일부 경고');
    expect(v.errs[0]).toMatch(/^6줄: /);
    expect(v.errs.some((e) => /^5줄: /.test(e))).toBe(true);
  });

  it('[BH-import-023] 주석 논리명 · 원문의 기호(< > & 따옴표)는 글자 그대로 둔다(그리기는 React 텍스트)', () => {
    const v = ora('CREATE TABLE X_M ( -- <b>&"\'\n  ID NUMBER NOT NULL, -- 아이디\n  PRIMARY KEY (ID)\n);');
    expect(v.rows[0]!.logical).toBe('<b>&"\'');
  });

  it('[F-1549] MySQL 큰따옴표 문자열이 든 타입 인수 ENUM("a),", "b")를 거부하지 않는다 — 오류 줄 없이 ‘읽음’', () => {
    const v = viewOf(parseDdl('CREATE TABLE T_M (\n  ID INT NOT NULL,\n  ST ENUM("a),", "b") NOT NULL,\n  PRIMARY KEY (ID)\n);', 'MySQL'));
    expect(v.errs).toEqual([]);
    expect(v.badge.t).toBe('읽음');
    expect(v.rows[0]!.cols).toBe(2);
  });
});

describe('점검 칸 · 계획 수(서버 계획 덧입히기)', () => {
  const row = { phys: 'A', logical: 'A', cols: 1, pk: true, fk: 0, line: 1 };
  it('[BH-import-012][BH-import-025][BH-import-024] 계획 없음 = 정상 / PK 없음, 건너뜀 · 되살림 · 새로 추가 · 오류', () => {
    expect(checkOf(row, undefined, false).t).toBe('정상');
    expect(checkOf({ ...row, pk: false }, undefined, false).t).toBe('PK 없음');
    expect(checkOf(row, pt('A', 'skip'), false).t).toBe('건너뜀 — 이미 있음');
    expect(checkOf(row, pt('A', 'exclude'), false).t).toBe('오류 — 제외');
    expect(checkOf(row, pt('A', 'exclude'), true).t).toBe('오류 — 등록 불가');
    expect(checkOf(row, pt('A', 'revive', { revive: { entityId: 'e', source: 'deleted', ver: null } }), false).t).toBe('되살림 — 지운 테이블');
    expect(checkOf(row, pt('A', 'revive', { revive: { entityId: 'e', source: 'confirmed', ver: 3 } }), false).t).toBe('되살림 — v3 확정본에 있음');
    expect(checkOf(row, pt('A', 'add', { revive: { entityId: 'e', source: 'deleted', ver: null } }), false).t).toBe('새로 추가 — DROP/CREATE 주의');
    expect(checkOf(row, pt('A', 'add'), false).t).toBe('정상');
  });
  it('planCounts — 추가(add + revive) · 되살림 · 건너뜀 · 제외', () => {
    expect(planCounts(plan([pt('A', 'add'), pt('B', 'revive'), pt('C', 'skip'), pt('D', 'exclude')]))).toEqual({ all: 4, ok: 2, rev: 1, skip: 1, out: 1 });
  });
});

describe('아래 고정 줄(footOf)', () => {
  const v = ora(SAMPLE);
  const base = { view: v, plan: null, sysOff: '', canImport: true, isNew: true, canCreate: true, areaWhy: '' };
  it('[BH-import-013] 테이블이 있으면 n = 테이블 수 + PK 없는 테이블 경고 문구', () => {
    expect(footOf(base)).toEqual({ why: '', text: '3개를 추가합니다 · PK 없는 테이블 1개는 경고와 함께 가져옵니다', n: 3 });
  });
  it('[BH-import-013][BH-import-003] 읽기 전 · 결과 없음은 n 0, 권한 없음은 n은 있으나 막음은 화면이(조회 전용)', () => {
    expect(footOf({ ...base, view: null }).n).toBe(0);
    expect(footOf({ ...base, view: ora(T.bad) }).n).toBe(0);
    expect(footOf({ ...base, canImport: false }).why).toBe('');
  });
  it('[BH-import-028] 대상 시스템 막음 문구가 먼저', () => {
    expect(footOf({ ...base, sysOff: '요청한 시스템(X)은 … — 가져올 수 없습니다' })).toEqual({ why: '요청한 시스템(X)은 … — 가져올 수 없습니다', text: '', n: 0 });
  });
  it('[BH-import-017] 새 영역 권한 없음 · 기존 영역 편집 불가 이유', () => {
    expect(footOf({ ...base, canCreate: false }).why).toBe(T.noCreate);
    expect(footOf({ ...base, isNew: false, areaWhy: '결재 중' }).why).toBe(`${T.locked}(결재 중)`);
  });
  it('[BH-import-025][BH-import-026] 계획이 있으면 계획 수 — 건너뜀 · 제외 · 되살림 문구, 모두 건너뜀이면 막음, 막는 오류는 막음', () => {
    expect(footOf({ ...base, plan: plan([pt('RQRM_D', 'skip'), pt('PRJ_M', 'revive'), pt('TMP_LOG', 'exclude')]) })).toEqual({
      why: '',
      text: '이미 있는 테이블 1개는 건너뛰고, 오류 테이블 1개는 빼고 1개를 추가합니다(그중 지운 테이블 1개는 원래 엔터티로 되살림) · PK 없는 테이블 1개는 경고와 함께 가져옵니다',
      n: 1,
    });
    expect(footOf({ ...base, plan: plan([pt('A', 'skip')]) }).why).toBe(T.allSkip);
    expect(footOf({ ...base, plan: plan([pt('A', 'exclude')]) }).why).toBe(T.noTable);
    expect(footOf({ ...base, plan: plan([pt('A', 'add')], 'blocked') }).why).toBe('막는 오류가 있어 가져올 수 없습니다 — 2건');
  });
});

describe('가져올 위치 · 조회 전용 · 파일', () => {
  it('[BH-import-015] 영역 한 줄 ‘이름 · v버전’ + 편집할 수 없으면 ‘ (이유)’', () => {
    expect(areaOption(area({ name: '고객' }), '')).toBe('고객 · v2');
    expect(areaOption(area({ name: '고객' }), '결재 중')).toBe('고객 · v2 (결재 중)');
    expect(areaReason(area({}), true)).toBe('');
    expect(areaReason(area({ state: 'review' }), true)).toBe('결재 중');
    expect(areaReason(area({ state: 'confirmed' }), true)).toBe('확정본 — 새 작업 버전을 먼저 시작');
    expect(areaReason(area({ off: true }), true)).toBe('사용 중지 · 보관 중');
    expect(areaReason(area({}), false)).toBe('편집 권한 없음');
  });
  it('[BH-import-003][BH-import-004] 조회 전용 — 모델러 아님 / 모델러인데 담당 시스템 아님(조사 이/가)', () => {
    expect(readOnlyText(false, '통합ERP')).toBe('DDL 가져오기는 모델러 역할만 할 수 있습니다.');
    expect(readOnlyText(true, '통합ERP')).toBe('내 담당 시스템에 통합ERP가 없어 가져오기를 할 수 없습니다.');
    expect(readOnlyText(true, '요구사항관리')).toBe('내 담당 시스템에 요구사항관리가 없어 가져오기를 할 수 없습니다.');
  });
  it('[BH-import-006] 2MB 넘는 파일 · 텍스트가 아닌 파일', () => {
    expect(fileProblem({ size: MAX_FILE })).toBe('');
    expect(fileProblem({ size: MAX_FILE + 1 })).toBe('2MB를 넘는 파일은 읽지 않습니다');
    expect(isBinary('a\u0000b')).toBe(true);
    expect(isBinary('CREATE TABLE')).toBe(false);
  });
});

describe('리뷰 1 수정 규칙(TP5104-01 · 03 · 05 · 06 · 08)', () => {
  const v = ora(SAMPLE);
  const base = { view: v, sysOff: '', canImport: true, isNew: true, canCreate: true, areaWhy: '' };
  it('[TP5104-01] 낡은 미리보기 — 막는 이유 = 다시 읽기 안내(조회 전용이면 이유 없음), 시스템 막음이 먼저', () => {
    expect(footOf({ ...base, plan: null, stale: true })).toEqual({ why: T.stale, text: '', n: 0 });
    expect(footOf({ ...base, canImport: false, plan: null, stale: true })).toEqual({ why: '', text: '', n: 0 });
    expect(footOf({ ...base, sysOff: '막힘', plan: null, stale: true }).why).toBe('막힘');
  });
  it('[TP5104-03] needChoice — 오류 테이블을 빼고 n개 · [가져오기]가 빼고 가져온다는 안내', () => {
    const f = footOf({ ...base, plan: plan([pt('A', 'add'), pt('B', 'add'), pt('C', 'exclude')], 'needChoice') });
    expect(f.why).toBe('');
    expect(f.n).toBe(2);
    expect(f.text).toContain('오류 테이블 1개는 빼고 2개를 추가합니다 · [가져오기]를 누르면 오류 테이블을 빼고 가져옵니다');
  });
  it('[TP5104-06] 시스템 상태 문구 · 서버 409 사유 읽기', () => {
    expect(sysOffText('통합ERP', 'off')).toBe('이 시스템(통합ERP)은 사용 중지됨 — 가져올 수 없습니다');
    expect(sysOffText('통합ERP', 'deleted')).toBe('이 시스템(통합ERP)은 삭제됨(30일 보관) — 가져올 수 없습니다');
    expect(sysStateOf({ code: 'CONFLICT_STATE', detail: { reason: 'system_off' } })).toBe('off');
    expect(sysStateOf({ code: 'CONFLICT_STATE', detail: { reason: 'system_deleted' } })).toBe('deleted');
    expect(sysStateOf({ code: 'CONFLICT_STATE', detail: { reason: 'state' } })).toBeNull();
    expect(sysStateOf({ code: 'CONFLICT_STATE' })).toBeNull();
    expect(sysStateOf({ code: 'LOCK_HELD', detail: { reason: 'system_off' } })).toBeNull();
  });
  it('[TP5104-05] 고정(영역 · 작업 버전 · 저장본) — 셋 다 같아야 같다', () => {
    const a = area({});
    const p = pinOf(a)!;
    expect(p).toEqual({ areaId: 'a1', ver: 2, rev: a.version.rev });
    expect(samePin(p, { ...p })).toBe(true);
    expect(samePin(p, { ...p, ver: 3 })).toBe(false);
    expect(samePin(p, { ...p, rev: p.rev + 1 })).toBe(false);
    expect(samePin(p, { ...p, areaId: 'a2' })).toBe(false);
    expect(samePin(null, p)).toBe(false);
    expect(pinOf(undefined)).toBeNull();
  });
  it('[TP5104-08][RV-R03] 리버스 점검 줄 · 수', () => {
    const it0 = { table: 'T', column: null, logical: '', type: null, std: null, line: 1 } as const;
    expect(revItemText({ ...it0, kind: 'no_pk' })).toBe('T — PK 없음');
    expect(revItemText({ ...it0, kind: 'no_type', column: 'C' })).toBe('T.C — 타입 없음');
    expect(revItemText({ ...it0, kind: 'type_unmapped', column: 'C', type: 'CLOB' })).toBe('T.C — 타입 매핑 없음(CLOB)');
    expect(revItemText({ ...it0, kind: 'type_unmapped', column: 'C' })).toBe('T.C — 타입 매핑 없음');
    expect(revItemText({ ...it0, kind: 'std_unmapped', column: 'C', std: 'comb' })).toBe('T.C — 표준용어 미매핑(조합 가능)');
    expect(revItemText({ ...it0, kind: 'std_unmapped', column: 'C', std: 'unreg' })).toBe('T.C — 표준용어 미매핑(미등록)');
    expect(revCountsText({ no_pk: 1, no_type: 2, type_unmapped: 3, std_unmapped: 4 })).toBe('PK 없음 1 · 타입 없음 2 · 타입 매핑 없음 3 · 표준용어 미매핑 4');
  });
});
