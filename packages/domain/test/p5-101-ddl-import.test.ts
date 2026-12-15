import { describe, expect, it } from 'vitest';
import {
  DBMS_LIST, DDL_DIALECTS, DDL_NOTE_CODES, DDL_NOTE_CODE_LIST, DDL_REVERSE_KINDS, ENTITY_MOVE_DENY, ENTITY_MOVE_DENY_REASONS, ERROR_CODES, REF_IMPORT_DENY_REASONS, REF_IMPORT_MSG,
  IMPORT_CHANGE_BATCH_KIND, IMPORT_ISSUE_CODES, INTAKE_BATCH_KINDS, MODEL_BATCH_KINDS, MODEL_CHECKPOINT_KINDS,
  ddlLogical, ddlNoteMsg, ddlReverseCheck, entityMoveGate, httpStatusOf, importCheckpointLabel, refImportCandidates, refImportJudge, stdAlignHref,
  type DdlParsedColumn, type DdlParsedTable, type MoveAreaState, type RefHereArea, type RefSourceArea,
} from '../src/index.js';

const col = (name: string, over: Partial<DdlParsedColumn> = {}): DdlParsedColumn => ({
  name, type: 'VARCHAR2', typeText: 'VARCHAR2(10)', len: '10', scale: null, notNull: false, defaultValue: null, comment: null, note: null, pk: false, line: 2, ...over,
});
const table = (name: string, columns: DdlParsedColumn[], over: Partial<DdlParsedTable> = {}): DdlParsedTable => ({
  schema: null, name, comment: null, note: null, columns, pk: null, uniques: [], checks: [], fks: [], dropped: [], line: 1, ...over,
});

describe('DDL 가져오기 계약 — 방언 · 알림 줄 코드', () => {
  it('[RV-R03] 방언은 시스템 DBMS 목록 4종과 같다(Oracle · Tibero · PostgreSQL · MySQL)', () => {
    expect([...DDL_DIALECTS]).toEqual([...DBMS_LIST]);
    expect([...DDL_DIALECTS]).toEqual(['Oracle', 'Tibero', 'PostgreSQL', 'MySQL']);
  });

  it('[RV-R03] 모르는 문장 · 읽지 않는 구문은 경고, 문법 오류 · 닫히지 않음 · 테이블 없음은 오류', () => {
    expect(DDL_NOTE_CODES.DDL_UNKNOWN_STATEMENT.lv).toBe('warn');
    expect(DDL_NOTE_CODES.DDL_UNSUPPORTED.lv).toBe('warn');
    expect(DDL_NOTE_CODES.DDL_SYNTAX.lv).toBe('err');
    expect(DDL_NOTE_CODES.DDL_UNCLOSED.lv).toBe('err');
    expect(DDL_NOTE_CODES.DDL_NO_TABLE.msg).toBe('CREATE TABLE 문을 찾지 못했습니다');
    expect(DDL_NOTE_CODE_LIST).toContain('DDL_DUP_TABLE');
  });

  it('[RV-R03] 문구 자리표시를 채우고, 없는 값은 그대로 둔다', () => {
    expect(ddlNoteMsg('DDL_UNKNOWN_STATEMENT', { head: 'CREATE SEQUENCE SQ_A' })).toBe('읽지 않는 문장이라 건너뜁니다 — CREATE SEQUENCE SQ_A');
    expect(ddlNoteMsg('DDL_SYNTAX', { expected: '‘)’' })).toBe('문법 오류 — ‘)’ 자리에 ‘{got}’이(가) 있습니다');
  });

  it('[RV-R03] 논리명 = COMMENT > 줄 뒤 주석 > 물리명', () => {
    expect(ddlLogical({ name: 'A', comment: '가', note: '나' })).toBe('가');
    expect(ddlLogical({ name: 'A', comment: ' ', note: '나' })).toBe('나');
    expect(ddlLogical({ name: 'A', comment: null, note: null })).toBe('A');
  });
});

describe('[RV-R03] 리버스 결과 점검 — PK 없음 · 타입 없음 · 매핑 없는 타입 · 표준 미매핑', () => {
  const std = (n: string) => (n === '사원번호' ? 'ok' : n === '사원명' ? 'comb' : 'unreg') as 'ok' | 'comb' | 'unreg';
  const tables = [
    table('EMP', [col('EMP_NO', { comment: '사원번호', pk: true }), col('EMP_NM', { note: '사원명' }), col('X', { type: null, typeText: null, len: null, line: 4 })], { pk: { name: null, cols: ['EMP_NO'], line: 3 } }),
    table('LOG', [col('MSG', { type: 'CLOB', comment: '사원번호', line: 9 })], { line: 8 }),
  ];
  const r = ddlReverseCheck(tables, { typeNames: ['varchar2', 'NUMBER'], std });

  it('종류별 항목과 수 — 테이블 순 · 컬럼 순', () => {
    expect(r.items.map((x) => `${x.kind}:${x.table}.${x.column ?? ''}`)).toEqual([
      'std_unmapped:EMP.EMP_NM', 'no_type:EMP.X', 'std_unmapped:EMP.X', 'no_pk:LOG.', 'type_unmapped:LOG.MSG',
    ]);
    expect(r.counts).toEqual({ no_pk: 1, no_type: 1, type_unmapped: 1, std_unmapped: 2 });
    expect(Object.keys(r.counts)).toEqual([...DDL_REVERSE_KINDS]);
  });

  it('표준 미매핑은 comb · unreg를 구분하고, 표준 맞추기 연결 정보(컬럼 수 · 테이블)를 준다', () => {
    expect(r.items.filter((x) => x.kind === 'std_unmapped').map((x) => [x.column, x.std, x.logical])).toEqual([['EMP_NM', 'comb', '사원명'], ['X', 'unreg', 'X']]);
    expect(r.stdAlign).toEqual({ columns: 2, tables: ['EMP'] });
    expect(stdAlignHref('a 1')).toBe('/standardize?area=a%201&f=todo');
  });

  it('PK는 표 수준(pk) 또는 컬럼 pk 표시 어느 쪽이든 있으면 PK 없음이 아니다 · 줄 번호를 단다', () => {
    const t = table('T', [col('A', { pk: true, comment: '사원번호' })]);
    expect(ddlReverseCheck([t], { typeNames: ['VARCHAR2'], std }).items).toEqual([]);
    expect(r.items.find((x) => x.kind === 'no_pk')!.line).toBe(8);
  });
});

describe('[ERD-06] 엔터티 다른 영역으로 옮기기 판정', () => {
  const A = (over: Partial<MoveAreaState> = {}): MoveAreaState => ({ areaId: 'a1', name: '고객', systemCode: 'S1', canEdit: true, archived: false, lock: 'edit', workDone: false, ...over });
  const B = (over: Partial<MoveAreaState> = {}) => A({ areaId: 'a2', name: '주문', ...over });
  const ent = { id: 'e1', ref: false };
  const gate = (over: Partial<Parameters<typeof entityMoveGate>[0]> = {}) => entityMoveGate({ from: A(), to: B(), entity: ent, sourceSaved: true, ...over });

  it('두 영역 모두 편집 가능 · 작업 중 · 원본 저장 확인이면 옮긴다', () => {
    expect(gate()).toEqual({ ok: true });
  });

  it('막는 이유마다 오류 코드는 ERROR_CODES 안이고 HTTP 상태가 맞다(결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE · 권한 403 · 원본 저장 409)', () => {
    for (const r of ENTITY_MOVE_DENY_REASONS) expect(ERROR_CODES as readonly string[], r).toContain(ENTITY_MOVE_DENY[r].code);
    expect(httpStatusOf(ENTITY_MOVE_DENY.review.code)).toBe(409);
    expect(ENTITY_MOVE_DENY.review.code).toBe('LOCK_HELD');
    expect(ENTITY_MOVE_DENY.confirmed.code).toBe('CONFLICT_STATE');
    expect(httpStatusOf(ENTITY_MOVE_DENY.no_edit.code)).toBe(403);
    expect(ENTITY_MOVE_DENY.source_unsaved.code).toBe('CONFLICT_STALE_REVISION');
  });

  it('대상 영역 결재 중 · 확정본 · 작업 완료 · 권한 없음 — 목업 문구 그대로', () => {
    expect(gate({ to: B({ lock: 'review' }) })).toMatchObject({ ok: false, reason: 'review', side: 'target', code: 'LOCK_HELD', msg: '결재가 진행 중입니다 — 회수한 뒤 옮깁니다' });
    expect(gate({ to: B({ lock: 'confirmed' }) })).toMatchObject({ reason: 'confirmed', side: 'target', msg: '확정본입니다 — 그 영역에서 새 작업 버전을 먼저 시작합니다' });
    expect(gate({ to: B({ workDone: true }) })).toMatchObject({ reason: 'work_done', side: 'target', msg: '대상 영역 ‘주문’이(가) 작업 완료로 표시돼 있습니다 — 그 영역에서 작업 완료를 푼 뒤 다시 옮기세요' });
    expect(gate({ to: B({ canEdit: false }) })).toMatchObject({ reason: 'no_edit', side: 'target', code: 'FORBIDDEN', msg: '편집 권한이 없습니다' });
  });

  it('원본 쪽 — 권한 · 결재 중 · 작업 완료 · 저장 확인 안 됨', () => {
    expect(gate({ from: A({ canEdit: false }) })).toMatchObject({ reason: 'no_edit', side: 'source' });
    expect(gate({ from: A({ lock: 'review' }) })).toMatchObject({ reason: 'review', side: 'source', code: 'LOCK_HELD' });
    expect(gate({ from: A({ workDone: true }) })).toMatchObject({ reason: 'work_done', side: 'source', msg: '이 영역이 작업 완료로 표시돼 있습니다 — [작업 완료 풀기] 뒤 다시 옮기세요' });
    expect(gate({ sourceSaved: false })).toMatchObject({ reason: 'source_unsaved', side: 'source', msg: '연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요' });
    expect(gate({ from: A({ archived: true }) })).toMatchObject({ reason: 'archived', side: 'source', code: 'CONFLICT_STATE' });
  });

  it('엔터티 없음 · 대상 없음 · 참조 엔터티 · 같은 영역 · 다른 시스템', () => {
    expect(gate({ entity: null })).toMatchObject({ reason: 'not_found', side: 'source', code: 'NOT_FOUND' });
    expect(gate({ to: null })).toMatchObject({ reason: 'not_found', side: 'target' });
    expect(gate({ entity: { id: 'e1', ref: true } })).toMatchObject({ reason: 'ref_entity' });
    expect(gate({ to: A() })).toMatchObject({ reason: 'same_area', code: 'VALIDATION_FORMAT' });
    expect(gate({ to: B({ systemCode: 'S2' }) })).toMatchObject({ reason: 'other_system' });
  });

  it('순서 — 권한이 상태보다 먼저, 상태가 작업 완료 · 저장 확인보다 먼저', () => {
    expect(gate({ to: B({ canEdit: false, lock: 'review' }) })).toMatchObject({ reason: 'no_edit' });
    expect(gate({ to: B({ lock: 'confirmed', workDone: true }), sourceSaved: false })).toMatchObject({ reason: 'confirmed' });
    expect(gate({ to: B({ workDone: true }), sourceSaved: false })).toMatchObject({ reason: 'work_done' });
  });
});

describe('참조 가져오기 — 같은 시스템 · 원본 최신 확정본 기준 EntityRef', () => {
  const here: RefHereArea = { areaId: 'h', systemCode: 'S1', refs: [{ area: 'c', id: 'dept' }], own: [{ id: 'emp', phys: 'EMP_M', name: '사원기본' }] };
  const src = (over: Partial<RefSourceArea> = {}): RefSourceArea => ({
    areaId: 'c', name: '공통', systemCode: 'S1', baseVer: 3,
    entities: [{ id: 'dept', name: '부서기본', phys: 'DEPT_M', ref: false }, { id: 'code', name: '공통코드기본', phys: 'CMMN_CD_M', ref: false }, { id: 'x', name: '참조사본', phys: 'X', ref: true }, { id: 'emp2', name: '사원', phys: 'emp_m', ref: false }],
    ...over,
  });

  it('가져올 수 있으면 EntityRef { area, id, ver = 원본 최신 확정본 판 }', () => {
    expect(refImportJudge(here, src(), 'code')).toEqual({ ok: true, ref: { area: 'c', id: 'code', ver: 3 }, localId: 'code' });
  });

  it('확정본 없음 · 확정본에 없음 — 목업 refFrom 문구', () => {
    expect(refImportJudge(here, src({ baseVer: null }), 'code')).toEqual({ ok: false, reason: 'no_confirmed', msg: '공통에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다' });
    expect(refImportJudge(here, src(), 'new1')).toEqual({ ok: false, reason: 'not_in_confirmed', msg: '공통 v3 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다' });
    expect(refImportJudge(here, src(), 'x')).toMatchObject({ reason: 'not_in_confirmed' });
  });

  it('[TP5101-10] 이미 참조 중(원본 영역 + 원본 ID가 같은 참조) · 다른 시스템 · 같은 영역', () => {
    expect(refImportJudge(here, src(), 'dept')).toEqual({ ok: false, reason: 'already_ref', msg: '이미 참조하고 있습니다 — ‘부서기본’' });
    // 물리명만 같은 로컬 엔터티는 막지 않는다(목업 addRef — 같은 시스템 물리명 유일 검사는 확정 · 가져오기 몫)
    expect(refImportJudge(here, src(), 'emp2')).toEqual({ ok: true, ref: { area: 'c', id: 'emp2', ver: 3 }, localId: 'emp2' });
    expect(refImportJudge(here, src({ systemCode: 'S2' }), 'code')).toMatchObject({ reason: 'other_system', msg: REF_IMPORT_MSG.other_system });
    expect(refImportJudge(here, src({ areaId: 'h' }), 'code')).toMatchObject({ reason: 'same_area' });
    expect([...REF_IMPORT_DENY_REASONS].sort()).toEqual(Object.keys(REF_IMPORT_MSG).sort());
  });

  it('후보 목록 — 같은 시스템 다른 영역만, 확정본 없는 영역은 이유만, 참조 사본은 빼고 행마다 판정', () => {
    const list = refImportCandidates(here, [src(), src({ areaId: 'n', name: '신규', baseVer: null }), src({ areaId: 'o', systemCode: 'S2' }), src({ areaId: 'h' })]);
    expect(list.map((a) => a.areaId)).toEqual(['c', 'n']);
    expect(list[1]).toEqual({ areaId: 'n', name: '신규', baseVer: null, reason: 'no_confirmed', msg: '신규에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다', entities: [] });
    expect(list[0]!.entities.map((e) => [e.id, e.ok, e.reason, e.localId])).toEqual([['dept', false, 'already_ref', null], ['code', true, null, 'code'], ['emp2', true, null, 'emp2']]);
  });

  it('[TP5101-10] 로컬 엔터티와 ID가 겹치면 거절하지 않고 참조 사본에 별도 ID(원본영역_원본ID — 목업 model.html 3392 ~ 3395), 그것도 겹치면 _2 …', () => {
    const h: RefHereArea = { areaId: 'h', systemCode: 'S1', refs: [{ area: 'c', id: 'dept', localId: 'dept' }], own: [{ id: 'code', phys: 'MY_CODE', name: '내 코드' }, { id: 'c_x2', phys: 'Z', name: 'z' }] };
    expect(refImportJudge(h, src(), 'code')).toEqual({ ok: true, ref: { area: 'c', id: 'code', ver: 3 }, localId: 'c_code' });
    // 다른 원본 영역의 같은 ID는 ‘이미 참조’가 아니다 — 로컬 ID만 겹치므로 별도 ID
    const d = src({ areaId: 'd', name: '인사', entities: [{ id: 'dept', name: '인사부서', phys: 'HR_DEPT', ref: false }] });
    expect(refImportJudge(h, d, 'dept')).toEqual({ ok: true, ref: { area: 'd', id: 'dept', ver: 3 }, localId: 'd_dept' });
    const x = src({ entities: [{ id: 'x2', name: 'x2', phys: 'X2', ref: false }] });
    const h2: RefHereArea = { ...h, own: [...h.own, { id: 'x2', phys: 'Q', name: 'q' }] };
    expect(refImportJudge(h2, x, 'x2')).toMatchObject({ ok: true, localId: 'c_x2_2' });
    // 참조 사본의 로컬 ID(localId 생략 = 원본 ID)도 겹침으로 센다
    const h3: RefHereArea = { areaId: 'h', systemCode: 'S1', refs: [{ area: 'z', id: 'code' }], own: [] };
    expect(refImportJudge(h3, src(), 'code')).toMatchObject({ ok: true, localId: 'c_code' });
    expect(REF_IMPORT_DENY_REASONS).not.toContain('exists_here');
  });
});

describe('[TP5101-09] 가져오기 출처별 변경 묶음 종류 · before_import(W-1 · S-20)', () => {
  it('엑셀(model_def) → import_excel · DDL(ddl) → import_ddl — 모든 출처가 있고 값은 MODEL_BATCH_KINDS 안', () => {
    expect(IMPORT_CHANGE_BATCH_KIND).toEqual({ model_def: 'import_excel', ddl: 'import_ddl', dbcat: 'import_dbcat' }); // dbcat — T-P5-208 C3-5
    expect(Object.keys(IMPORT_CHANGE_BATCH_KIND).sort()).toEqual([...INTAKE_BATCH_KINDS].sort());
    for (const v of Object.values(IMPORT_CHANGE_BATCH_KIND)) expect(MODEL_BATCH_KINDS).toContain(v);
  });

  it('before_import 시점 이름표 — 출처별(엑셀 가져오기 전 · DDL 가져오기 전) + 파일 이름', () => {
    expect(importCheckpointLabel('model_def', 'a.xlsx')).toBe('엑셀 가져오기 전 — a.xlsx');
    expect(importCheckpointLabel('ddl', 'b.sql')).toBe('DDL 가져오기 전 — b.sql');
    expect(MODEL_CHECKPOINT_KINDS).toContain('before_import');
  });
});

describe('[TP5101-01] DDL 읽지 못한 줄 — 경고(테이블은 가져옴)', () => {
  it('DDL_TABLE_SYNTAX는 경고 · 테이블 단위(whole 아님), FK 참조 컬럼 수 불일치는 알림 줄 경고', () => {
    expect(IMPORT_ISSUE_CODES.DDL_TABLE_SYNTAX).toMatchObject({ lv: 'warn', whole: false });
    expect(IMPORT_ISSUE_CODES.DDL_TABLE_SYNTAX.msg).toContain('{lines}');
    expect(DDL_NOTE_CODES.DDL_FK_COLS_MISMATCH.lv).toBe('warn');
    expect(ddlNoteMsg('DDL_FK_COLS_MISMATCH', { table: 'c', cols: 'a, b', refTable: 'p', refCols: 'a' })).toBe('FOREIGN KEY c(a, b) → p(a) — 참조 컬럼 수가 FK 컬럼 수와 달라 관계 없이 컬럼만 가져옵니다');
  });
});
