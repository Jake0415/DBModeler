import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS } from '@neodb/domain';
import { actorOf, denyCodeOf, lookupDenyCode, matrixCtx, visibleSystems, type PermId } from '@neodb/rules';
import { AppError } from '../../src/common/errors.js';
import {
  areaIdOrNull, encodeCursor, parseAreaCreate, parseAreaUpdate, parseIfMatch, parseListQuery, parseNamingPreview, parseSystemCreate, parseSystemUpdate,
  parseTypeMapUpdate, schemaFormatFail, systemCodeOrNull,
} from '../../src/catalog/catalog-input.js';

/** 던진 오류의 { code, field } */
function err(fn: () => unknown): { status: number; code: string; field?: string; reason?: string } {
  try { fn(); } catch (e) {
    if (!(e instanceof AppError)) throw e;
    const b = e.getResponse() as { code: string; field?: string; detail?: { reason?: string } };
    return { status: e.getStatus(), code: b.code, field: b.field, reason: b.detail?.reason };
  }
  throw new Error('오류가 나지 않았습니다');
}
const sys = (o: Record<string, unknown> = {}) => ({ code: 'ERP', name: '통합ERP', dbms: 'Oracle', schema: 'erp', ...o });
const NAMING = { table: '%(EntityStdName)', pk: '%(TableName)_PK', fk: '%(ChildTable)_FK%(Seq)', index: '%(TableName)_IX%(Seq)' };

describe('[T-P2-404] 입력 해석 — 시스템', () => {
  it('등록: 앞뒤 공백 정리 · 기본값(설명 · 판 빈 글자, finalModel 켬)', () => {
    expect(parseSystemCreate(sys({ name: '  통합ERP ', schema: ' erp ' }))).toEqual({ code: 'ERP', name: '통합ERP', description: '', dbms: 'Oracle', dbmsVersion: '', schema: 'erp', finalModel: true });
  });
  it('등록 거부: 코드 형식 · 빈 이름 · 빈 스키마 · DBMS 없음/모름 · 모르는 칸 · 본문 아님 · 상한', () => {
    expect(err(() => parseSystemCreate(sys({ code: 'erp' })))).toMatchObject({ status: 400, code: 'VALIDATION_FORMAT', field: 'code' });
    expect(err(() => parseSystemCreate(sys({ code: '1ERP' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'code' });
    expect(err(() => parseSystemCreate(sys({ code: 'ABCDEFGHIJK' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'code' });
    expect(err(() => parseSystemCreate(sys({ code: '' })))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'code' });
    expect(err(() => parseSystemCreate(sys({ name: ' ' })))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'name' });
    expect(err(() => parseSystemCreate(sys({ schema: undefined })))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'schema' });
    expect(err(() => parseSystemCreate(sys({ dbms: undefined })))).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'dbms' });
    expect(err(() => parseSystemCreate(sys({ dbms: 'DB2' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'dbms' });
    expect(err(() => parseSystemCreate(sys({ x: 1 })))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'x' });
    expect(err(() => parseSystemCreate([]))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(err(() => parseSystemCreate(sys({ name: 'a'.repeat(101) })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'name' });
    expect(err(() => parseSystemCreate(sys({ name: 'a\u0000' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'name' });
    expect(err(() => parseSystemCreate(sys({ finalModel: 'yes' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'finalModel' });
  });
  it('수정: 본문에 dbms가 있으면 400 VALIDATION_FORMAT(field dbms) · 빈 본문 400 · 깨진 템플릿 400 · 정상', () => {
    expect(err(() => parseSystemUpdate({ dbms: 'Oracle' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'dbms', reason: 'DBMS는 등록 뒤 바꿀 수 없습니다' });
    expect(err(() => parseSystemUpdate({}))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(err(() => parseSystemUpdate({ naming: { ...NAMING, table: '%(Bad)' } }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'naming.table', reason: '모르는 자리표시: %(Bad)' });
    expect(err(() => parseSystemUpdate({ naming: { ...NAMING, pk: '  ' } }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'naming.pk' });
    expect(err(() => parseSystemUpdate({ naming: { table: 'x' } }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'naming.pk' });
    expect(err(() => parseSystemUpdate({ naming: { ...NAMING, extra: 'x' } }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'naming.extra' });
    expect(err(() => parseSystemUpdate({ naming: 'x' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'naming' });
    expect(err(() => parseSystemUpdate({ name: '' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'name' });
    expect(parseSystemUpdate({ name: ' 새 ', finalModel: false, description: 'd', dbmsVersion: '19c', schema: 's', naming: NAMING })).toEqual({ name: '새', finalModel: false, description: 'd', dbmsVersion: '19c', schema: 's', naming: NAMING });
  });
});

describe('[F-415][T-P3-008] 시스템 기본 스키마 = DDL 식별자 규칙(@neodb/rules identProblem — 따옴표 없는 식별자 · DBMS 길이 · 예약어)', () => {
  it('등록: 식별자 꼴 · 길이(Oracle 30바이트 · PostgreSQL 63바이트 · MySQL 64자) · 예약어가 틀리면 400 field schema + 이유', () => {
    expect(parseSystemCreate(sys({ schema: 'erp_main' })).schema).toBe('erp_main');
    expect(err(() => parseSystemCreate(sys({ schema: '1erp' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schema', reason: expect.stringContaining('식별자') });
    expect(err(() => parseSystemCreate(sys({ schema: 'erp main' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schema' });
    expect(err(() => parseSystemCreate(sys({ schema: 'a'.repeat(31) })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schema', reason: expect.stringContaining('30') });
    expect(parseSystemCreate(sys({ dbms: 'PostgreSQL', schema: 'a'.repeat(63) })).schema).toHaveLength(63);
    expect(err(() => parseSystemCreate(sys({ schema: '가'.repeat(11) })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schema' }); // 33바이트
    expect(err(() => parseSystemCreate(sys({ schema: 'select' })))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schema', reason: expect.stringContaining('예약어') });
  });
  it('수정: 지금 DBMS로 같은 판정(schemaFormatFail — 서비스가 시스템 DBMS를 넣어 부른다)', () => {
    expect(schemaFormatFail('erp', 'Oracle')).toBeNull();
    expect(schemaFormatFail('123', 'MySQL')).toMatchObject({ response: expect.objectContaining({ field: 'schema' }) });
  });
});

describe('[T-P2-404] 입력 해석 — 영역 · 타입 매핑 · 미리보기 · 공통', () => {
  it('영역 만들기: 이름 앞뒤 공백 정리 뒤 비면 400 · 담당 null 기본', () => {
    expect(parseAreaCreate({ name: ' 인사 ' })).toEqual({ name: '인사', description: '', owner: null });
    expect(err(() => parseAreaCreate({ name: '   ' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'name' });
    expect(err(() => parseAreaCreate({ name: 'a', owner: 3 }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'owner' });
    expect(err(() => parseAreaCreate({ name: 'a', owner: ' ' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'owner' }); // F-331 — 빈 담당은 해제가 아니라 400
  });
  it('영역 수정: 빈 본문 400 · 담당 null 허용 · 모르는 칸 400', () => {
    expect(err(() => parseAreaUpdate({}))).toMatchObject({ code: 'VALIDATION_MALFORMED' });
    expect(parseAreaUpdate({ owner: null })).toEqual({ owner: null });
    expect(parseAreaUpdate({ name: ' x ', description: ' d ' })).toEqual({ name: 'x', description: 'd' });
    expect(err(() => parseAreaUpdate({ off: true }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'off' });
  });
  it('타입 매핑: 규칙 모양 · 사유 필수', () => {
    const rules = { VC: [{ lo: 1, hi: null, t: 'VARCHAR2(n)' }] };
    expect(parseTypeMapUpdate({ rules, reason: ' r ' })).toEqual({ rules, reason: 'r' });
    expect(err(() => parseTypeMapUpdate({ rules }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
    expect(err(() => parseTypeMapUpdate({ reason: 'r' }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'rules' });
    expect(err(() => parseTypeMapUpdate({ rules: [], reason: 'r' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'rules' });
    expect(err(() => parseTypeMapUpdate({ rules: { VC: 'x' }, reason: 'r' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'VC' });
    expect(err(() => parseTypeMapUpdate({ rules: { VC: [{ lo: -1, hi: null, t: 'X' }] }, reason: 'r' }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'VC' });
    expect(err(() => parseTypeMapUpdate({ rules: { VC: [{ lo: 1, hi: null, t: 'X', z: 1 }] }, reason: 'r' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'VC' });
  });
  it('미리보기: 템플릿 필수 · 표본 모양 · 비우면 null(서버가 고름)', () => {
    expect(parseNamingPreview({ template: NAMING })).toEqual({ template: NAMING, samples: null });
    expect(parseNamingPreview({ template: NAMING, samples: [{ entityStdName: ' C ', classSuffix: '_M', areaAbbr: 'A', parents: ['P'], indexCount: 2 }] }).samples)
      .toEqual([{ entityStdName: 'C', classSuffix: '_M', areaAbbr: 'A', parents: ['P'], indexCount: 2 }]);
    expect(err(() => parseNamingPreview({}))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'template' });
    expect(err(() => parseNamingPreview({ template: NAMING, samples: [{}] }))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'samples.0.entityStdName' });
    expect(err(() => parseNamingPreview({ template: NAMING, samples: [{ entityStdName: 'C', indexCount: 11 }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'samples.0.indexCount' });
    expect(err(() => parseNamingPreview({ template: NAMING, samples: [{ entityStdName: 'C', parents: [1] }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'samples.0.parents' });
    expect(err(() => parseNamingPreview({ template: NAMING, samples: [{ entityStdName: 'C', classSuffix: 1 }] }))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'samples.0.classSuffix' });
    expect(err(() => parseNamingPreview({ template: NAMING, samples: 'x' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'samples' });
  });
  it('If-Match · 목록 질의 · 경로 값', () => {
    expect(parseIfMatch('3')).toBe(3);
    expect(parseIfMatch('W/"12"')).toBe(12);
    expect(err(() => parseIfMatch(undefined))).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
    expect(err(() => parseIfMatch('abc'))).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'If-Match' });
    expect(parseListQuery({})).toEqual({ limit: 50, cursor: null });
    expect(parseListQuery({ limit: '200', cursor: encodeCursor('ERP') })).toEqual({ limit: 200, cursor: 'ERP' });
    expect(err(() => parseListQuery({ limit: '201' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'limit' });
    expect(err(() => parseListQuery({ limit: 'x' }))).toMatchObject({ field: 'limit' });
    expect(err(() => parseListQuery({ cursor: 'garbage' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    expect(err(() => parseListQuery({ q: 'x' }))).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'q' });
    expect(systemCodeOrNull('ERP')).toBe('ERP');
    expect(systemCodeOrNull('erp')).toBeNull();
    expect(areaIdOrNull('00000000-0000-4000-8000-00000000000A')).toBe('00000000-0000-4000-8000-00000000000a');
    expect(areaIdOrNull('x')).toBeNull();
  });
});

/*
 * 9개 시험 계정 × operation 권한 기대 표 — 서비스가 실행 직전 부르는 판정(denyCodeOf · lookupDenyCode · visibleSystems)과 같은 입력.
 * 기대는 지시서 권한 영향 표(시스템 등록 admin · 영역 만들기 modeler · da · admin · 영역 정보 modeler · admin · 타입 매핑 da).
 */
describe('[T-P2-404] 9개 시험 계정 권한 기대 표', () => {
  const NINE = ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'taud', 'tview', 'tbiz'] as const;
  const actors = TEST_ACCOUNTS.map((a) => actorOf(a));
  const ctx = matrixCtx(actors);
  const me = (id: string) => actors.find((a) => a.id === id)!;
  const row = (pid: PermId, system?: string) => Object.fromEntries(NINE.map((id) => [id, denyCodeOf(ctx, me(id), pid, system ? { system } : undefined) ?? 'ok']));

  it('[R-20] 시스템 등록 · 정보(settings) — Admin만', () => {
    expect(row('settings')).toEqual({ tadm: 'ok', tda: 'FORBIDDEN', tda2: 'FORBIDDEN', tmod: 'FORBIDDEN', tmodin: 'FORBIDDEN', town: 'FORBIDDEN', taud: 'FORBIDDEN', tview: 'FORBIDDEN', tbiz: 'FORBIDDEN' });
  });
  it('[R-19][R-20] 영역 만들기(area.create, ERP) — 모델러 · DA(담당) · Admin, 담당 밖 FORBIDDEN_SCOPE', () => {
    expect(row('area.create', 'ERP')).toEqual({ tadm: 'ok', tda: 'ok', tda2: 'FORBIDDEN_SCOPE', tmod: 'ok', tmodin: 'ok', town: 'FORBIDDEN', taud: 'FORBIDDEN', tview: 'FORBIDDEN', tbiz: 'FORBIDDEN' });
  });
  it('[R-20] 영역 이름 · 설명 · 담당(area.info, ERP) — 모델러(담당) · Admin, DA 403', () => {
    expect(row('area.info', 'ERP')).toEqual({ tadm: 'ok', tda: 'FORBIDDEN', tda2: 'FORBIDDEN', tmod: 'ok', tmodin: 'ok', town: 'FORBIDDEN', taud: 'FORBIDDEN', tview: 'FORBIDDEN', tbiz: 'FORBIDDEN' });
  });
  it('타입 매핑 수정(type.map, ERP) — DA(담당)만, Admin 403', () => {
    expect(row('type.map', 'ERP')).toEqual({ tadm: 'FORBIDDEN', tda: 'ok', tda2: 'FORBIDDEN_SCOPE', tmod: 'FORBIDDEN', tmodin: 'FORBIDDEN', town: 'FORBIDDEN', taud: 'FORBIDDEN', tview: 'FORBIDDEN', tbiz: 'FORBIDDEN' });
  });
  it('[R-11] 조회(model.view) — 목록 거르기 · 직접 조회 범위 밖 403 FORBIDDEN_SCOPE · 범위 안 없음 404', () => {
    expect(row('model.view')).toEqual(Object.fromEntries(NINE.map((id) => [id, 'ok'])));
    expect(visibleSystems(ctx, me('tmod'), 'model.view', ['ERP', 'RQMS', 'HR'])).toEqual(['ERP']);
    expect(visibleSystems(ctx, me('tmodin'), 'model.view', ['ERP', 'RQMS', 'HR'])).toEqual(['ERP', 'RQMS', 'HR']);
    expect(lookupDenyCode(ctx, me('tmod'), 'model.view', { system: 'RQMS' }, true)).toBe('FORBIDDEN_SCOPE');
    expect(lookupDenyCode(ctx, me('tmod'), 'model.view', { system: 'NOPE' }, false)).toBe('FORBIDDEN_SCOPE');
    expect(lookupDenyCode(ctx, me('tmodin'), 'model.view', { system: 'NOPE' }, false)).toBe('NOT_FOUND');
    expect(lookupDenyCode(ctx, me('tadm'), 'area.create', { system: 'NOPE' }, false)).toBe('NOT_FOUND');
    const stopped = actors.find((a) => a.id === 'tstop')!;
    expect(denyCodeOf(ctx, stopped, 'model.view')).toBe('FORBIDDEN');
  });
});
