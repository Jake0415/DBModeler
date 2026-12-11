import { readFileSync } from 'node:fs';
import { input } from './fixtures/ddl/model.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOGICAL_TYPES, type Actor, type LogicalType, type Role } from '@neodb/domain';
import {
  ddl, defaultSystemTypeMap, defaultTypeRules, domainPhysType, logicalTypeOf, remappedRules, typeAbbrError, typeActWhy, typeCreateProblems, typeKindText, typeScopeText, typeTargetText, typeDenyCode, typeMapRowCheck, typeMoveProblems, typePhysTargets, typePromoteDenyCode,
  typeRenames, typeRequestDenyCode, typeRequestHandleDenyCode, typeRequestNotices, typeRequestProblems, typeRequestWarning, typeRequestVisible, typeResultNotice, typeRulesError, typeRulesText, typeSample, typeStateOf, typeUsageOf,
  typeVisible, typeVisibleDomains, type RulesCtx, type TypeSystem,
} from '@neodb/rules';

// T-P3-401 데이터 타입 규칙 — 목업 app.js 484 ~ 620 · datatypes.html 과 같은 판정
const JS: LogicalType = { ab: 'JS', name: 'JSON 문서', arg: '', kind: 'add', scope: '공통', status: '사용', phys: { Oracle: 'CLOB', PostgreSQL: 'JSONB' } };
const NV: LogicalType = { ab: 'NV', name: '유니코드 문자', arg: 'n', kind: 'dbms', dbms: 'Oracle', scope: '공통', status: '사용', phys: { Oracle: 'NVARCHAR2(n)' } };
const GEO: LogicalType = { ab: 'GEO', name: '좌표', arg: '', kind: 'add', scope: 'RQMS', status: '사용', phys: { PostgreSQL: 'GEOMETRY' } };
const OLD: LogicalType = { ab: 'OL', name: '옛것', arg: 'n', kind: 'add', scope: '공통', status: '중지', movedTo: 'NV' };
const TYPES = [...DEFAULT_LOGICAL_TYPES, JS, NV, GEO, OLD];
const T = (ab: string) => TYPES.find((t) => t.ab === ab)!;
const SYS: TypeSystem[] = [{ code: 'ERP', name: '통합ERP', dbms: 'Oracle' }, { code: 'RQMS', name: '요구사항관리', dbms: 'PostgreSQL' }];
const sysName = (c: string) => SYS.find((s) => s.code === c)?.name ?? null;
const actor = (id: string, roles: Role[], systems: string[], o: Partial<Actor> = {}): Actor => ({ id, name: id, roles, systems, status: 'active', kind: 'in', ...o }) as Actor;
const LEE = actor('lee', ['da'], ['전체']), ERPDA = actor('erp', ['da'], ['ERP']), PARK = actor('park', ['modeler'], ['ERP']), OUT = actor('out', ['modeler'], ['ERP'], { kind: 'out' }), ADM = actor('adm', ['admin'], ['전체']);
const ctx: RulesCtx = { today: '2026-12-11', org: { finalDict: true, finalModel: {} }, users: [LEE, ERPDA, PARK, OUT, ADM, actor('off', ['da'], ['전체'], { status: 'stopped' })], systemOfArea: () => null };

describe('권한 — 시스템 전용 타입은 대상 시스템 코드까지(R-27)', () => {
  it('등록 · 수정 — 표준은 type.std, 그 밖은 type.add. 시스템 전용이면 담당 시스템이어야 한다', () => {
    expect(typeDenyCode(ctx, LEE, { kind: 'add', scope: 'RQMS' })).toBeNull();
    expect(typeDenyCode(ctx, ERPDA, { kind: 'add', scope: 'ERP' })).toBeNull();
    expect(typeDenyCode(ctx, ERPDA, { kind: 'add', scope: 'RQMS' })).toBe('FORBIDDEN_SCOPE');
    expect(typeDenyCode(ctx, ERPDA, { kind: 'dbms', scope: '공통' })).toBeNull();
    expect(typeDenyCode(ctx, ERPDA, { kind: 'std', scope: '공통' })).toBeNull();
    for (const u of [PARK, ADM]) for (const kind of ['std', 'add'] as const) expect(typeDenyCode(ctx, u, { kind, scope: 'ERP' })).toBe('FORBIDDEN');
    expect(typeDenyCode(ctx, undefined, { kind: 'add', scope: 'ERP' })).toBe('FORBIDDEN');
    expect(typePromoteDenyCode(ctx, ERPDA, { scope: 'RQMS' })).toBe('FORBIDDEN_SCOPE');
    expect(typePromoteDenyCode(ctx, ERPDA, { scope: '공통' })).toBeNull();
    expect(typePromoteDenyCode(ctx, PARK, { scope: '공통' })).toBe('FORBIDDEN');
  });
  it('요청 — 담당 시스템의 모델러가 보내고, 그 시스템을 맡은 DA가 처리한다', () => {
    expect(typeRequestDenyCode(ctx, PARK, 'ERP')).toBeNull();
    expect(typeRequestDenyCode(ctx, PARK, 'RQMS')).toBe('FORBIDDEN_SCOPE');
    expect(typeRequestDenyCode(ctx, LEE, 'ERP')).toBe('FORBIDDEN');
    expect([LEE, ERPDA, PARK].map((u) => typeRequestHandleDenyCode(ctx, u, 'RQMS'))).toEqual([null, 'FORBIDDEN_SCOPE', 'FORBIDDEN']);
    expect([typeRequestVisible(ctx, LEE, 'park'), typeRequestVisible(ctx, PARK, 'park'), typeRequestVisible(ctx, PARK, 'x')]).toEqual([true, true, false]);
  });
  it('알림 — 요청은 처리할 수 있는 DA(중지 계정 제외), 결과는 요청자. 자기 자신에게는 보내지 않는다', () => {
    const r = { id: 'TR-2026-0001', system: 'RQMS', phys: 'JSON', why: 'w', by: 'park', byName: '박설계' };
    expect(typeRequestNotices(ctx, r, '요구사항관리').map((n) => [n.to, n.kind, n.target])).toEqual([[['lee'], 'dict', { t: 'org' }]]);
    expect(typeRequestNotices(ctx, { ...r, system: 'ERP' }, '통합ERP')[0]!.to).toEqual(['erp', 'lee']);
    expect(typeRequestNotices({ ...ctx, users: [PARK] }, r, 'x')).toEqual([]);
    expect(typeResultNotice(r, { why: '거절' }, '요구사항관리')).toMatchObject({ to: ['park'], title: '타입 추가 요청 TR-2026-0001 거절', target: { t: 'own' } });
    expect(typeResultNotice(r, { ab: 'JS', name: 'JSON' }, '요구사항관리').title).toContain('등록됨 — JS JSON');
  });
});

describe('축약명 검사 — 목업 typeAbbrErr', () => {
  it('[BH-datatypes-026] 비었음', () => expect(typeAbbrError(' ', 'add', TYPES)).toBe('축약명을 입력하세요'));
  it('[BH-datatypes-027] 숫자', () => expect(typeAbbrError('J1', 'add', TYPES)).toBe('숫자는 쓸 수 없습니다 — 도메인 이름의 길이 숫자와 섞입니다'));
  it('[BH-datatypes-028] 영문 대문자 밖', () => expect(typeAbbrError('js', 'add', TYPES)).toBe('영문 대문자만 씁니다'));
  it('[BH-datatypes-029] 표준은 1자', () => expect(typeAbbrError('JN', 'std', TYPES)).toBe('표준 축약명은 영문 대문자 1자입니다'));
  it('[BH-datatypes-030] 추가 · DBMS 전용은 2~3자', () => {
    for (const [ab, kind] of [['J', 'add'], ['JSON', 'dbms']] as const) expect(typeAbbrError(ab, kind, TYPES)).toBe('추가 · DBMS 전용 축약명은 영문 대문자 2~3자입니다(1자는 표준 전용)');
  });
  it('[BH-datatypes-031] 이미 있음 — 사용 중지 · 시스템 전용도, 볼 수 없는 시스템은 이름을 알리지 않는다', () => {
    expect(typeAbbrError('OL', 'add', TYPES, { sysName })).toBe('‘OL’는 이미 있습니다 — 옛것(사용 중지)');
    expect(typeAbbrError('GEO', 'add', TYPES, { sysName })).toBe('‘GEO’는 이미 있습니다 — 좌표 · 요구사항관리 전용');
    expect(typeAbbrError('GEO', 'add', TYPES, { sysName: () => null })).toBe('‘GEO’는 이미 있습니다 — 다른 시스템 전용');
    expect(typeAbbrError('JS', 'add', TYPES, { except: 'JS' })).toBe('');
    expect(typeAbbrError('QQ', 'add', TYPES)).toBe('');
  });
});

describe('등록 · 수정 검사 — 목업 tProbs', () => {
  const inp = (o: object = {}) => ({ kind: 'add' as const, dbms: null, scope: '공통', ab: 'QQ', name: '새 타입', arg: '' as const, phys: { Oracle: 'QTYPE', PostgreSQL: 'QTYPE' }, why: '사유', ...o });
  const run = (o: object = {}, c: object = {}) => typeCreateProblems(inp(o), { types: TYPES, systems: SYS, sysName, ...c }).map((p) => `${p.level}|${p.text}`);
  it('문제 없음', () => expect(run()).toEqual([]));
  it('[BH-datatypes-032] 쓰는 곳이 있으면 축약명을 바꾸지 못한다', () => expect(run({ ab: 'QX' }, { old: JS, used: true })).toContain('block|쓰는 곳이 있는 축약명은 바꾸지 않습니다 — [새 축약명으로 옮기기]를 쓰세요'));
  it('[BH-datatypes-033] 쓰는 곳이 있으면 인자를 바꾸지 못한다', () => {
    const msg = 'block|쓰는 곳이 있으면 인자를 바꿀 수 없습니다 — 도메인 이름의 길이 해석이 달라집니다';
    expect(run({ ab: 'JS', arg: 'n', phys: {} }, { old: JS, used: true })).toContain(msg);
    expect(run({ ab: 'JS', arg: 'n', phys: {} }, { old: JS, used: false })).not.toContain(msg);
  });
  it('[BH-datatypes-034] 이름이 비었음', () => expect(run({ name: ' ' })).toEqual(['block|논리 타입 이름을 입력하세요']));
  it('[BH-datatypes-035] 같은 이름 — 사용 중지한 이름은 다시 쓸 수 있다', () => {
    expect(run({ name: 'JSON 문서' })).toEqual(['block|같은 이름의 타입이 있습니다']);
    expect(run({ name: '옛것' })).toEqual([]);
    expect(run({ ab: 'JS', name: 'JSON 문서' }, { old: JS, used: true })).toEqual([]);
  });
  it('[BH-datatypes-036] 사유가 비었음', () => expect(run({ why: '' })).toEqual(['block|변경 사유를 입력하세요']));
  it('[BH-datatypes-037] 물리 타입 형식 · 길이 없는 인자의 괄호', () => {
    expect(run({ phys: { Oracle: '한글', PostgreSQL: 'QQ(n)' } })).toEqual(['block|Oracle: 형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)', 'block|PostgreSQL: 이 논리 타입은 길이를 쓰지 않습니다 — 괄호를 빼세요']);
  });
  it('[BH-datatypes-038] 같은 물리 타입을 다른 타입이 씀 — 길이 없는 타입부터 찾는다, 저장은 된다', () => {
    expect(run({ phys: { Oracle: 'clob', PostgreSQL: 'QTYPE' } })).toEqual(['warn|Oracle clob는 이미 L(대용량 문자)가 씁니다 — 기존 타입을 쓰는 것이 맞는지 확인하세요']);
  });
  it('[BH-datatypes-039] 필요한 DBMS 칸이 비었음', () => expect(run({ phys: {} })).toEqual(['warn|Oracle · PostgreSQL 물리 타입이 비어 ‘매핑 없음’으로 남습니다']));
  it('필요한 DBMS — 종류 · 범위별(BH-datatypes-024)', () => {
    expect(typePhysTargets({ kind: 'dbms', dbms: 'Tibero', scope: '공통' }, SYS)).toEqual(['Tibero']);
    expect(typePhysTargets({ kind: 'add', dbms: null, scope: 'RQMS' }, SYS)).toEqual(['PostgreSQL']);
    expect(typePhysTargets({ kind: 'add', dbms: null, scope: '공통' }, SYS)).toEqual(['Oracle', 'PostgreSQL']);
    expect(typePhysTargets({ kind: 'std', dbms: null, scope: '공통' }, SYS)).toHaveLength(4);
    expect(typePhysTargets({ kind: 'add', dbms: null, scope: 'NONE' }, SYS)).toEqual([]);
  });
});

describe('옮기기 · 올리기', () => {
  const D = ['내용JS', '금액N15,2', '위치GEO'];
  it('바뀌는 도메인 이름 — 축약명만 바뀌고 길이 · 소수점 기호는 그대로', () => {
    expect(typeRenames(D, 'JS', 'JN', TYPES)).toEqual([{ from: '내용JS', to: '내용JN' }]);
    expect(typeRenames(['금액N15,2', '비율N5_2'], 'N', 'M', TYPES)).toEqual([{ from: '금액N15,2', to: '금액M15,2' }, { from: '비율N5_2', to: '비율M5_2' }]);
  });
  const run = (o: object) => typeMoveProblems({ type: JS, to: 'JN', why: 'w', promote: false, domains: D, known: D, types: TYPES, sysName, ...o }).map((p) => p.text);
  it('[BH-datatypes-049] 새 이름이 이미 있는 도메인과 같다', () => expect(run({ known: [...D, '내용JN'] })).toEqual(['도메인 내용JN이 이미 있습니다 — 다른 축약명을 고르세요']));
  it('축약명 규칙 · 사유 · 올리기는 1자 · DBMS 전용은 올릴 수 없다', () => {
    expect(run({})).toEqual([]);
    expect(run({ to: '', why: '' })).toEqual(['축약명을 입력하세요', '변경 사유를 입력하세요']);
    expect(run({ promote: true })).toEqual(['표준 축약명은 영문 대문자 1자입니다']);
    expect(run({ promote: true, to: 'J' })).toEqual([]);
    expect(run({ type: NV, promote: true, to: 'J' })).toEqual(['DBMS 전용 타입은 표준으로 올릴 수 없습니다 — 모든 DBMS의 물리 타입이 필요']);
  });
  it('옮긴 축약명은 새 타입으로 이어 읽는다 — 확정 사본을 고치지 않아도 물리 타입이 나온다. 고리는 멈춘다', () => {
    expect(logicalTypeOf(TYPES, 'OL')?.ab).toBe('NV');
    expect(logicalTypeOf(TYPES, 'ZZ')).toBeUndefined();
    const loop = [{ ...OLD, ab: 'AA', movedTo: 'BB' }, { ...OLD, ab: 'BB', movedTo: 'AA' }];
    expect(logicalTypeOf(loop, 'AA')?.ab).toBe('BB');
    expect(logicalTypeOf([{ ...OLD, movedTo: 'ZZ' }], 'OL')?.ab).toBe('OL');
  });
});

describe('옮긴 축약명의 DDL · 화면 글', () => {
  it('타입을 옮겨도 이미 만든 모델의 DDL이 같다', () => {
    const before = input('Oracle', { typeMap: { code: 'ERP', rules: {} } }); // 시스템 매핑이 있으면 사용 중지한 타입은 ‘매핑 없음’이다
    const V = DEFAULT_LOGICAL_TYPES.find((t) => t.ab === 'V')!;
    const moved = DEFAULT_LOGICAL_TYPES.filter((t) => t.ab !== 'V').concat([{ ...V, status: '중지', movedTo: 'W' }, { ...V, ab: 'W', phys: { Oracle: 'VARCHAR2(n)' } }]);
    expect(ddl(before).text).toContain('VARCHAR2(');
    expect(ddl({ ...before, types: moved }).text).toBe(ddl(before).text);
  });
  it('종류 · 범위 · 대상 글', () => {
    expect([typeKindText(NV), typeKindText(JS)]).toEqual(['DBMS 전용 · Oracle', '추가']);
    expect([typeScopeText(JS, sysName), typeScopeText(GEO, sysName), typeScopeText(GEO, () => null)]).toEqual(['기관 공통', '요구사항관리 전용', '다른 시스템 전용']);
    expect([typeTargetText(JS), typeTargetText(JS, 'JN')]).toEqual(['JS · JSON 문서', 'JS → JN · JSON 문서']);
  });
});

describe('쓰는 곳 — 볼 수 있는 것만 센다(R-28)', () => {
  const attrs = [
    { system: 'ERP', areaName: '영업', entity: '주문', attr: '원문', type: 'JS', domain: null },
    { system: 'RQMS', areaName: '요구', entity: '요청', attr: '본문', type: 'JS', domain: null },
    { system: 'ERP', areaName: '영업', entity: '주문', attr: '내용', type: 'L', domain: '내용JS' },
    { system: 'ERP', areaName: '영업', entity: '주문', attr: '비고', type: 'V', domain: null },
    { system: null, areaName: '지움', entity: 'x', attr: 'y', type: 'JS', domain: null },
  ];
  const run = (u: Actor, t: LogicalType) => typeUsageOf(ctx, u, t, { domains: [{ name: '내용JS', system: null }, { name: '명V100', system: null }], attrs, types: TYPES });
  it('기관 전체 열람', () => expect(run(LEE, JS)).toEqual({ domains: ['내용JS'], attrs: 3, direct: ['영업 · 주문.원문', '요구 · 요청.본문'], partial: false }));
  it('담당 시스템만 — 남의 것은 수에도 넣지 않고 ‘일부만 셌다’만 알린다(있는지 없는지와 상관없이 같은 값)', () => {
    expect(run(OUT, JS)).toEqual({ domains: ['내용JS'], attrs: 2, direct: ['영업 · 주문.원문'], partial: true });
    expect(run(OUT, T('C'))).toEqual({ domains: [], attrs: 0, direct: [], partial: true });
  });
  it('표준 타입을 바로 고른 것은 속성 수에는 들어가고 ‘표준 외’ 목록에는 없다', () => expect(run(LEE, T('V'))).toEqual({ domains: ['명V100'], attrs: 1, direct: [], partial: false }));
  it('[R-28] 남의 시스템 전용 도메인은 이름도 수도 나오지 않는다 — 있든 없든 같은 값', () => {
    const domains = [{ name: '내용JS', system: null }, { name: '영업JS', system: 'ERP' }, { name: '비밀JS', system: 'RQMS' }];
    const at = (u: Actor, ds: typeof domains) => typeUsageOf(ctx, u, JS, { domains: ds, attrs: [], types: TYPES });
    expect(at(LEE, domains).domains).toEqual(['내용JS', '영업JS', '비밀JS']);
    expect(at(OUT, domains)).toEqual({ domains: ['내용JS', '영업JS'], attrs: 0, direct: [], partial: true });
    expect(at(OUT, domains)).toEqual(at(OUT, domains.slice(0, 2)));
    expect(typeVisibleDomains(ctx, OUT, domains)).toEqual(['내용JS', '영업JS']); // 미리보기의 바뀌는 이름 · 겹치는 이름도 이것으로 거른다
  });
  it('옮긴 축약명을 쓰는 곳은 새 타입이 쓰는 곳이다 — 새 타입의 [사용 중지]가 풀리지 않는다', () => {
    const JN: LogicalType = { ...JS, ab: 'JN' }, JX: LogicalType = { ...JS, ab: 'JX' };
    const types = [...TYPES.filter((t) => t.ab !== 'JS'), { ...JS, status: '중지' as const, movedTo: 'JN' }, { ...JN, status: '중지' as const, movedTo: 'JX' }, JX];
    const src = { domains: [{ name: '내용JS', system: null }, { name: '본문JX', system: null }], attrs, types };
    const now = typeUsageOf(ctx, LEE, JX, src);
    expect(now).toEqual({ domains: ['내용JS', '본문JX'], attrs: 3, direct: ['영업 · 주문.원문', '요구 · 요청.본문'], partial: false });
    expect(typeActWhy(ctx, LEE, JX, { domains: 0, attrs: typeUsageOf(ctx, LEE, JX, { ...src, domains: [] }).attrs }).stop).toBe('쓰는 곳(도메인 0 · 속성 3)이 있어 사용 중지할 수 없습니다');
    expect(typeActWhy(ctx, LEE, JX, { domains: now.domains.length, attrs: now.attrs })).toMatchObject({ move: '', stop: '쓰는 곳(도메인 2 · 속성 3)이 있어 사용 중지할 수 없습니다' });
    for (const ab of ['JS', 'JN']) { // 옛 타입은 쓰는 곳이 없고 다시 쓸 수 없다
      const t = types.find((x) => x.ab === ab)!, u = typeUsageOf(ctx, LEE, t, src);
      expect([u.domains, u.attrs]).toEqual([[], 0]);
      expect(typeActWhy(ctx, LEE, t, { domains: 0, attrs: 0 }).reuse).toBe('옮긴 축약명은 다시 쓰지 않습니다');
    }
  });
  it('남의 시스템 전용 타입은 목록에 싣지 않는다', () => {
    expect([typeVisible(ctx, LEE, GEO), typeVisible(ctx, OUT, GEO), typeVisible(ctx, OUT, JS)]).toEqual([true, false, true]);
  });
});

describe('상세 버튼을 막는 이유 — 목업 blkEdit · blkMove · blkStop', () => {
  const none = { domains: 0, attrs: 0 }, some = { domains: 2, attrs: 3 };
  it('권한 있음', () => {
    expect(typeActWhy(ctx, LEE, JS, none)).toEqual({ edit: '', move: '쓰는 곳이 없어 [수정]에서 바로 바꿀 수 있습니다', promote: '', stop: '', reuse: null });
    expect(typeActWhy(ctx, LEE, JS, some)).toMatchObject({ move: '', stop: '쓰는 곳(도메인 2 · 속성 3)이 있어 사용 중지할 수 없습니다' });
    expect(typeActWhy(ctx, LEE, T('V'), some).promote).toBeNull();
    expect(typeActWhy(ctx, LEE, NV, none).promote).toBe('DBMS 전용 타입은 표준으로 올릴 수 없습니다 — 모든 DBMS의 물리 타입이 필요');
  });
  it('권한 없음 · 담당 밖 · 사용 중지', () => {
    expect(typeActWhy(ctx, PARK, T('V'), some)).toMatchObject({ edit: '표준 타입은 DA만 고칩니다', move: '표준 타입은 DA만 고칩니다', stop: '표준 타입은 DA만 고칩니다' });
    expect(typeActWhy(ctx, PARK, JS, none)).toMatchObject({ edit: '타입 등록 권한(DA)이 필요합니다', promote: '표준으로 올리기는 DA' });
    expect(typeActWhy(ctx, ERPDA, GEO, none).edit).toBe('담당 시스템 밖이라 할 수 없습니다');
    expect(typeActWhy(ctx, LEE, OLD, none)).toEqual({ edit: '사용 중지한 타입입니다', move: '사용 중지한 타입입니다', promote: '사용 중지한 타입입니다', stop: null, reuse: '옮긴 축약명은 다시 쓰지 않습니다' });
    expect(typeActWhy(ctx, LEE, { ...OLD, movedTo: undefined }, none).reuse).toBe('');
  });
});

describe('매핑 표', () => {
  it('길이를 받는 타입의 기본 규칙은 0부터 — 저장 검사를 통과한다(F-673 — 목업은 시작 값이 비어 저장이 막힘)', () => {
    expect(defaultTypeRules('Oracle', NV)).toEqual([{ lo: 0, hi: null, t: 'NVARCHAR2(n)' }]);
    expect(typeRulesError(defaultTypeRules('Oracle', NV), NV)).toBe('');
    expect(defaultTypeRules('Oracle', JS)).toEqual([{ lo: null, hi: null, t: 'CLOB' }]);
  });
  it('이 DBMS 기본값으로 — 이 시스템에 쓰는 타입만(시스템 전용 포함, 목업 typeMapDefault(dbms, code))', () => {
    expect(Object.keys(defaultSystemTypeMap('RQMS', 'PostgreSQL', TYPES)).sort()).toEqual(['B', 'C', 'D', 'GEO', 'JS', 'L', 'N', 'T', 'V']);
    expect(Object.keys(defaultSystemTypeMap('ERP', 'Oracle', TYPES))).not.toContain('GEO');
  });
  const row = (rules: unknown[], t: LogicalType) => typeMapRowCheck(rules as never, t);
  it('[BH-datatypes-062] 물리 타입이 비었음', () => expect(row([{ lo: null, hi: null, t: ' ' }], JS)).toEqual({ level: 'block', text: '물리 타입을 입력하세요' }));
  it('[BH-datatypes-063] 형식 · 괄호', () => {
    expect(row([{ lo: null, hi: null, t: '9X' }], JS).text).toBe('형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)');
    expect(row([{ lo: null, hi: null, t: 'X(n)' }], JS).text).toBe('이 논리 타입은 길이를 쓰지 않습니다 — 괄호를 빼세요');
  });
  it('[BH-datatypes-064] 길이 없는 타입에 규칙 둘', () => expect(row([{ lo: null, hi: null, t: 'A' }, { lo: null, hi: null, t: 'B' }], JS).text).toBe('길이가 없는 타입은 규칙을 하나만 둡니다'));
  it('[BH-datatypes-065] 시작 · 끝 값', () => {
    for (const lo of [null, -1, 1.5]) expect(row([{ lo, hi: null, t: 'X(n)' }], NV).text).toBe('1번째 범위: 시작 값을 0 이상 정수로 입력하세요');
    expect(row([{ lo: 5, hi: 4, t: 'X(n)' }], NV).text).toBe('1번째 범위: 끝 값은 시작 값 이상 정수(비우면 끝없음)');
  });
  it('[BH-datatypes-066] 겹침 · 빈 구간', () => {
    expect(row([{ lo: 1, hi: null, t: 'X(n)' }, { lo: 5, hi: null, t: 'Y' }], NV).text).toBe('1번째 범위가 끝없음이라 뒤 범위와 겹칩니다');
    expect(row([{ lo: 1, hi: 10, t: 'X(n)' }, { lo: 10, hi: null, t: 'Y' }], NV).text).toBe('1~2번째 범위가 겹칩니다(10 · 10)');
    expect(row([{ lo: 1, hi: 10, t: 'X(n)' }, { lo: 13, hi: null, t: 'Y' }], NV).text).toBe('11~12 구간에 규칙이 없습니다');
  });
  it('매핑 없음 · 초 아래 자릿수 상한 · 정상(BH-datatypes-067)', () => {
    expect(row([], JS)).toEqual({ level: 'warn', text: '매핑 없음 — DDL 전 점검에서 막음' });
    expect(row([{ lo: 0, hi: 6, t: 'TIMESTAMP(n)' }], T('T'))).toEqual({ level: 'warn', text: '6자리 넘으면 상한으로 줄임' });
    expect(row([{ lo: 0, hi: 9, t: 'TIMESTAMP(n)' }], T('T'))).toEqual({ level: 'ok', text: '' });
  });
  it('감사에 남기는 글 · 예 열 · 시스템별 상태', () => {
    expect(typeRulesText(T('V'), [{ lo: 1, hi: 4000, t: 'VARCHAR2(n)' }, { lo: 4001, hi: null, t: 'CLOB' }])).toBe('1~4000 VARCHAR2(n) / 4001~ CLOB');
    expect([typeRulesText(JS, [{ lo: null, hi: null, t: 'CLOB' }]), typeRulesText(JS, [])]).toEqual(['CLOB', '없음']);
    const erp = { code: 'ERP', dbms: 'Oracle' as const, rules: {} };
    expect([typeSample(T('N'), erp), typeSample(T('V'), erp), typeSample(GEO, erp), typeSample({ ...JS, phys: {} }, erp)]).toEqual([
      { state: 'ok', type: 'NUMBER(15)' }, { state: 'ok', type: 'VARCHAR2(10)' }, { state: 'not_target', type: null }, { state: 'no_map', type: null }]);
    expect(typeStateOf(T('V'), erp).rules).toHaveLength(2);
    expect([typeStateOf(GEO, erp), typeStateOf({ ...JS, phys: {} }, erp), typeStateOf(JS, { ...erp, rules: { JS: [] } })]).toEqual([{ state: 'not_target', rules: [] }, { state: 'no_map', rules: [] }, { state: 'no_map', rules: [] }]);
  });
  it('물리 타입을 고치면 아직 기본값인 시스템의 첫 규칙도 바뀐다(BH-datatypes-044) — 직접 고친 것은 그대로', () => {
    const V = T('V'), cur = [{ lo: 1, hi: 4000, t: 'VARCHAR2(n)' }, { lo: 4001, hi: null, t: 'CLOB' }];
    expect(remappedRules(V, { arg: 'n', phys: { Oracle: 'NVARCHAR2(n)' } }, 'Oracle', cur)).toEqual([{ lo: 1, hi: 4000, t: 'NVARCHAR2(n)' }, cur[1]]);
    expect(remappedRules(V, { arg: 'n', phys: { Oracle: 'NVARCHAR2(n)' } }, 'Oracle', [{ ...cur[0]!, t: 'MINE(n)' }])).toBeNull();
    expect(remappedRules(JS, { arg: '', phys: { Oracle: 'CLOB' } }, 'Oracle', [{ lo: null, hi: null, t: 'CLOB' }])).toBeNull();
    expect(remappedRules(JS, { arg: '', phys: {} }, 'Oracle', [])).toBeNull();
    expect(remappedRules(JS, { arg: '', phys: { MySQL: 'JSON' } }, 'MySQL', [])).toEqual([{ lo: null, hi: null, t: 'JSON' }]);
    expect(remappedRules(JS, { arg: 'n', phys: { Oracle: 'RAW(n)' } }, 'Oracle', [{ lo: null, hi: null, t: 'CLOB' }])).toEqual([{ lo: 0, hi: null, t: 'RAW(n)' }]);
  });
  it('도메인 이름 → 물리 타입(목업 domPhys)', () => {
    expect(domainPhysType('금액N15,2', TYPES, 'Oracle')).toMatchObject({ ab: 'N', type: 'NUMBER(15,2)' });
    expect(domainPhysType('금액', TYPES, 'Oracle')).toEqual({ ab: null, type: null, warn: '도메인 이름을 해석할 수 없음', reason: 'NO_MAP' });
  });
});

describe('요청 검사', () => {
  it('[BH-datatypes-081] 담당 시스템 없음', () => expect(typeRequestProblems({ system: '', phys: 'A', why: 'b' })).toEqual(['담당 시스템이 없어 요청할 수 없습니다']));
  it('[BH-datatypes-082] 물리 타입이 비었음', () => expect(typeRequestProblems({ system: 'ERP', phys: ' ', why: 'b' })).toEqual(['필요한 물리 타입을 입력하세요']));
  it('[BH-datatypes-083] 이유가 비었음', () => expect(typeRequestProblems({ system: 'ERP', phys: 'A', why: '' })).toEqual(['이유를 입력하세요']));
  it('[BH-datatypes-084] 이미 매핑된 물리 타입 — 보낼 수는 있다', () => {
    const erp = { code: 'ERP', dbms: 'Oracle' as const, rules: {} };
    expect(typeRequestWarning('varchar2(20)', erp, '통합ERP', TYPES)).toBe('통합ERP에는 이미 V(문자(가변))가 VARCHAR2로 매핑돼 있습니다 — 그 타입의 도메인을 쓰면 됩니다');
    expect(typeRequestWarning('SDO_GEOMETRY', erp, '통합ERP', TYPES)).toBe('');
    expect(typeRequestWarning('', erp, '통합ERP', TYPES)).toBe('');
  });
});

describe('목업 원본과 같은 답 — app.js의 소스를 잘라 그대로 돌린다', () => {
  const APP = readFileSync(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url), 'utf8');
  const cut = (from: string, to: string) => { const a = APP.indexOf(from), b = APP.indexOf(to, a); if (a < 0 || b < 0) throw new Error(from); return APP.slice(a, b); };
  const win: Record<string, unknown> = { getTypes: () => TYPES.map((t) => ({ ab: t.ab, n: t.name, arg: t.arg, st: t.status, scope: t.scope })), sysNameOf: (c: string) => sysName(c) };
  new Function('window', `with (window) { ${cut('window.typeAbbrErr = ', 'window.typeVer = ')}; ${cut('const PH_RE = ', '// physical type for (system')} }`)(win);
  it('축약명', () => {
    const f = win.typeAbbrErr as (ab: string, kind: string) => string;
    for (const kind of ['std', 'add', 'dbms'] as const) for (const ab of ['', 'J', 'JN', 'JSON', 'j', 'J1', '가', 'JS', 'OL', 'GEO', 'V']) expect(typeAbbrError(ab, kind, TYPES, { sysName }), `${kind} ${ab}`).toBe(f(ab, kind));
  });
  it('규칙', () => {
    const f = win.typeRulesErr as (r: unknown, t: unknown) => string;
    const lists = [[], [{ lo: 0, hi: null, t: 'X(n)' }], [{ lo: null, hi: null, t: 'X' }], [{ lo: 0, hi: 3, t: 'X' }, { lo: 3, hi: null, t: 'Y' }], [{ lo: 0, hi: 3, t: 'X' }, { lo: 5, hi: null, t: 'Y' }], [{ lo: 0, hi: null, t: '' }]];
    for (const t of [JS, NV, T('N'), T('T')]) for (const l of lists) expect(typeRulesError(l, t)).toBe(f(l, t));
  });
});
