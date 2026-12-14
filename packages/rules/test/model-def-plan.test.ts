import { describe, expect, it } from 'vitest';
import { DEFAULT_IMPORT_CHOICES, importCommitGate, MODEL_DEF_HEADER_SPEC, planSignature, viewPlan, type ImportChoices } from '@neodb/domain';
import { checkModelDef, modelDefIssueMsg, type SheetRows } from '../src/model-def-check.js';
import { draftDiff, firstIssueRows, planModelDef, systemTypeNames, typeFamily, type ModelDefPlanInput, type PlanArea, type PlanEntity } from '../src/model-def-plan.js';

// T-P2-302 추가 계획 — 목업 import-excel.html check() 대상 판정(M-4 · W-3 · W-8 · R2-06 · Q-F4 · F-013).
const NEW14 = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
const sheet = (rows: string[][]): SheetRows => ({ name: '테이블 설계', rows: [{ n: 1, cells: NEW14 }, ...rows.map((cells, i) => ({ n: i + 2, cells }))] });
const FILE = [
  ['EMP_M', '사원', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
  ['EMP_M', '사원', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', '', '', '', 'DEPT_M', 'DEPT_CD'],
  ['DEPT_M', '부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
  ['CODE_M', '코드', '', 'CD', '코드', 'VARCHAR2', '5', '', 'Y', 'Y', '', '', 'CMM_CODE', 'CD'],
];
const ent = (id: string, phys: string, name: string, attrs: Array<[string, string, boolean]> = [['a1', 'ID', true]]): PlanEntity => ({
  id, phys, name, desc: '', ref: false, attrs: attrs.map(([aid, p, pk]) => ({ id: aid, phys: p, name: p, type: 'VARCHAR2', len: 5, scale: null, pk, nn: pk, desc: '' })),
});
const area = (areaId: string, name: string, o: Partial<PlanArea> = {}): PlanArea => ({ areaId, name, visible: true, working: { ver: 1, entities: [], deleted: [] }, confirmed: null, ...o });
const TARGET = 'aaaaaaaa-0000-4000-8000-000000000001', OTHER = 'aaaaaaaa-0000-4000-8000-000000000002', HIDDEN = 'aaaaaaaa-0000-4000-8000-000000000003';

function input(rows: string[][], o: Partial<ModelDefPlanInput> = {}, choices: Partial<ImportChoices> = {}): ModelDefPlanInput {
  const c = checkModelDef([sheet(rows)]);
  return {
    draft: c.draft, fileIssues: c.issues.map((i, k) => ({ n: k + 1, code: i.code, lv: i.lv, whole: i.whole, tables: i.tables })),
    target: 'new_area', areaId: null, areas: [], dbms: 'Oracle', dbmsLabel: 'Oracle 19c', typeNames: ['VARCHAR2', 'NUMBER', 'DATE'],
    choices: { ...DEFAULT_IMPORT_CHOICES, ...choices }, ...o,
  };
}
const byPhys = (r: ReturnType<typeof planModelDef>) => Object.fromEntries(r.plan.tables.map((t) => [t.phys, t.action]));

describe('planModelDef — 새 영역', () => {
  it('[RV-R02] 다른 영역 물리명 = SYSTEM_TABLE_TAKEN 전체 막음(범위 밖 이름 숨김) · 엔터티명은 경고', () => {
    const r = planModelDef(input(FILE, {
      areas: [
        area(OTHER, '인사', { working: { ver: 1, entities: [ent('e1', 'DEPT_M', '조직')], deleted: [] } }),
        area(HIDDEN, '비밀', { visible: false, working: { ver: 1, entities: [ent('e2', 'DEPT_M', '부서2'), ent('e3', 'X_M', '코드')], deleted: [] } }),
      ],
    }));
    const taken = r.issues.find((i) => i.code === 'SYSTEM_TABLE_TAKEN')!;
    expect(taken).toMatchObject({ lv: 'err', whole: true, tablePhys: 'DEPT_M' });
    expect(modelDefIssueMsg('SYSTEM_TABLE_TAKEN', taken.params)).toBe('‘DEPT_M’은 같은 시스템 다른 업무 영역(인사 › 조직 외 열람 권한 밖 영역)에 있습니다. 물리명은 시스템 안에서 유일해야 합니다');
    expect(JSON.stringify(r.issues)).not.toContain('비밀');
    const w = r.issues.find((i) => i.code === 'ENTITY_NAME_OTHER_AREA')!;
    expect(w.params).toEqual({ name: '코드', where: '열람 권한 밖의 업무 영역', matches: [{ areaId: '', area: '', entity: '', table: '', why: '', hidden: true }] });
    expect(byPhys(r).DEPT_M).toBe('exclude');
    expect(r.plan.tables.find((t) => t.phys === 'DEPT_M')!.matches.map((m) => m.areaId)).toEqual([OTHER, HIDDEN]);
    expect(r.plan.summary.blocking).toBe(1);
    expect(importCommitGate('new_area', r.plan.summary, DEFAULT_IMPORT_CHOICES)).toBe('blocked');
    // 응답 모양 — 범위 밖 일치는 개수만
    const v = viewPlan(r.plan, new Set([OTHER]));
    expect(v.tables.find((t) => t.phys === 'DEPT_M')!.hiddenMatches).toBe(1);
  });

  it('[RV-R02] 막힌 테이블 — 선택 없으면 needChoice(err), skipBlocked면 그 테이블만 exclude(excluded)', () => {
    const rows = [...FILE, ['BAD_M', '나쁨', '', '', '', '', '']];
    const a = planModelDef(input(rows));
    expect(byPhys(a).BAD_M).toBe('exclude');
    expect(a.fileLevels.find((f) => f.lv !== 'warn')!.lv).toBe('err');
    expect(importCommitGate('new_area', a.plan.summary, DEFAULT_IMPORT_CHOICES)).toBe('needChoice');
    const b = planModelDef(input(rows, {}, { skipBlocked: true }));
    expect(b.fileLevels.filter((f) => f.lv === 'excluded').length).toBeGreaterThan(0);
    expect(b.plan.summary).toMatchObject({ ok: 3, excluded: 1, blocking: 0 });
    expect(importCommitGate('new_area', b.plan.summary, { skipBlocked: true })).toBe('ok');
    // 막힌 테이블을 부모로 쓰는 관계는 빠진다(파일 부모 = 추가되는 테이블만)
    expect(b.plan.relations.find((r) => r.child === 'EMP_M')).toMatchObject({ parentKind: 'file', parentPhys: 'DEPT_M', status: 'new', take: true, columns: [{ col: 'DEPT_CD', parentCol: 'DEPT_CD' }] });
  });

  it('[RV-R02] 다른 영역 확정본 부모 = other 관계 — asReference로 고르기 전에는 take false + 경고, 고르면 take', () => {
    const areas = [area(OTHER, '공통', { confirmed: { ver: 2, entities: [ent('c1', 'CMM_CODE', '공통코드', [['ca', 'CD', true]])] } })];
    const a = planModelDef(input(FILE, { areas }));
    const rel = a.plan.relations.find((r) => r.child === 'CODE_M')!;
    expect(rel).toMatchObject({ parentKind: 'other', parentAreaId: OTHER, parentEntityId: 'c1', take: false });
    expect(modelDefIssueMsg('REF_OTHER_NOT_TAKEN', a.issues.find((i) => i.code === 'REF_OTHER_NOT_TAKEN')!.params)).toContain('공통 › CMM_CODE을(를) 참조로 가져오지 않습니다');
    const b = planModelDef(input(FILE, { areas }, { asReference: ['CMM_CODE'] }));
    expect(b.plan.relations.find((r) => r.child === 'CODE_M')!.take).toBe(true);
    expect(b.issues.some((i) => i.code === 'REF_OTHER_NOT_TAKEN')).toBe(false);
    expect(planSignature(a.plan)).not.toBe(planSignature(b.plan));
  });

  it('[RV-R02][TP2302-04] 열람 범위 밖 영역의 부모는 asReference로 골라도 take 불가 · 관계 없음 · 문제에 원본 타입 · 컬럼명이 남지 않는다', () => {
    const secret = ent('s1', 'CMM_CODE', '비밀코드', [['sa', 'SECRET_KEY1', true], ['sb', 'SECRET_KEY2', true]]);
    secret.attrs[0]!.type = 'NUMBER';
    const areas = [area(HIDDEN, '비밀영역', { visible: false, confirmed: { ver: 3, entities: [secret] } })];
    const r = planModelDef(input(FILE, { areas }, { asReference: ['CMM_CODE'] }));
    expect(r.plan.relations.filter((x) => x.child === 'CODE_M')).toEqual([]);
    const w = r.issues.filter((i) => i.tablePhys === null && i.code === 'REF_OTHER_UNAVAILABLE');
    expect(w).toHaveLength(1);
    expect(modelDefIssueMsg('REF_OTHER_UNAVAILABLE', w[0]!.params)).toContain('열람 권한 밖');
    const text = JSON.stringify(r);
    for (const leak of ['SECRET_KEY', 'NUMBER', '비밀', 's1']) expect(text).not.toContain(leak);
    // 같은 이름이 볼 수 있는 영역 확정본에도 있으면 그쪽을 부모로
    const vis = planModelDef(input(FILE, { areas: [...areas, area(OTHER, '공통', { confirmed: { ver: 1, entities: [ent('c1', 'CMM_CODE', '공통코드', [['ca', 'CD', true]])] } })] }, { asReference: ['CMM_CODE'] }));
    expect(vis.plan.relations.find((x) => x.child === 'CODE_M')).toMatchObject({ parentAreaId: OTHER, parentEntityId: 'c1', take: true });
  });

  it('[RV-R02] 참조 문제 = 경고(관계 없음) — 없는 테이블 · 없는 컬럼 · PK 아님 · 짝 없음', () => {
    const r = planModelDef(input([
      ['A_M', '가', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y'],
      ['A_M', '가', '', 'X1', '하나', 'VARCHAR2', '5', '', '', '', '', '', 'NONE_M', 'K'],
      ['A_M', '가', '', 'X2', '둘', 'VARCHAR2', '5', '', '', '', '', '', 'A_M', 'ZZ'],
      ['A_M', '가', '', 'X3', '셋', 'VARCHAR2', '5', '', '', '', '', '', 'A_M', 'X1'],
      ['A_M', '가', '', 'X4', '넷', 'VARCHAR2', '5', '', '', '', '', '', 'A_M', ''],
      ['A_M', '가', '', 'X5', '다섯', 'NUMBER', '5', '', '', '', '', '', 'A_M', 'K'],
    ]));
    expect(r.issues.map((i) => i.code)).toEqual(['REF_TABLE_NOT_FOUND', 'REF_COLUMN_NOT_FOUND', 'REF_NOT_PK', 'REF_PAIR_INCOMPLETE', 'REF_TYPE_MISMATCH']);
    expect(r.issues.every((i) => i.lv === 'warn')).toBe(true);
    expect(r.plan.relations).toEqual([]);
    expect(modelDefIssueMsg('REF_TABLE_NOT_FOUND', r.issues[0]!.params)).toBe('참조 테이블 ‘NONE_M’이 이 파일에도 같은 시스템의 다른 영역에도 없습니다 — 관계 없이 컬럼만 가져옵니다(모델 검증에서 ‘관계 없는 FK 후보’로 다시 봅니다)');
  });

  it('[RV-R02] 타입 매핑 · 이름 길이 · 예약어 = 경고(DBMS 따라)', () => {
    const r = planModelDef(input([['USER', '사용자', '', 'C_' + 'X'.repeat(40), '긴', 'TEXTY', '', '', 'Y', 'Y']]));
    expect(r.issues.map((i) => i.code)).toEqual(['TYPE_NOT_MAPPED', 'NAME_TOO_LONG', 'RESERVED_WORD']);
    expect(modelDefIssueMsg('TYPE_NOT_MAPPED', r.issues[0]!.params)).toBe('‘TEXTY’는 이 시스템(Oracle 19c)의 데이터타입 매핑에 없는 타입입니다 — 그대로 가져옵니다');
    expect(modelDefIssueMsg('NAME_TOO_LONG', r.issues[1]!.params)).toBe('30자를 넘습니다(Oracle 이름 길이)');
  });
});

describe('planModelDef — 기존 영역(추가만)', () => {
  const tgtArea = (o: Partial<PlanArea> = {}) => area(TARGET, '대상', o);

  it('[RV-R02] 이미 있음 = skip(EXISTING_SKIPPED · 덮어쓰지 않음 · 차이 목록), 범위 밖 영역은 이름 숨김', () => {
    const r = planModelDef(input(FILE, {
      target: 'existing_area', areaId: TARGET,
      areas: [tgtArea({ working: { ver: 1, entities: [ent('t1', 'EMP_M', '사원', [['x', 'EMP_NO', true]])], deleted: [] } }), area(HIDDEN, '비밀', { visible: false, working: { ver: 1, entities: [ent('h1', 'CODE_M', '숨은코드')], deleted: [] } })],
    }));
    expect(byPhys(r)).toEqual({ EMP_M: 'skip', DEPT_M: 'add', CODE_M: 'skip' });
    const sk = r.issues.filter((i) => i.code === 'EXISTING_SKIPPED');
    expect(sk.map((i) => i.lv)).toEqual(['skip', 'skip']);
    expect(modelDefIssueMsg('EXISTING_SKIPPED', sk[0]!.params)).toBe('EMP_M(사원) — 이미 있음 · 건너뜀: 대상 › 사원 EMP_M(물리명 일치 · 논리명 일치)');
    expect(sk[1]!.params.where).toBe('열람 권한 밖의 업무 영역에 같은 이름이 있습니다');
    const emp = r.plan.tables.find((t) => t.phys === 'EMP_M')!;
    expect(emp.matches[0]).toMatchObject({ areaId: TARGET, entityId: 't1', source: 'working', samePhys: true });
    expect(emp.matches[0]!.fileDiff).toContain('컬럼 추가 DEPT_CD(부서코드) — 파일에만 있음');
    expect(r.plan.summary).toMatchObject({ ok: 1, skipped: 2 });
    // 관계: EMP_M은 건너뛰므로 skip
    expect(r.plan.relations.find((x) => x.child === 'EMP_M')!.status).toBe('skip');
  });

  it('[RV-R02] F-1407 — EXISTING_SKIPPED params.matches = 일치 항목 구조화 값(이름에 쉼표 · 괄호 · 근거 문구 · 숨김 안내가 있어도 그대로, 범위 밖은 hidden · 이름 비움 · 한 번만)', () => {
    const H = '열람 권한 밖의 업무 영역에 같은 이름이 있습니다';
    const r = planModelDef(input(FILE, {
      target: 'existing_area', areaId: TARGET,
      areas: [
        area(TARGET, '대상, 둘(물리명 일치)', { working: { ver: 1, entities: [ent('t1', 'EMP_M', '사원, 갑(물리명 일치)')], deleted: [] } }),
        area(OTHER, `${H} 팀`, { working: { ver: 1, entities: [ent('o1', 'emp_m', `${H}, 을`)], deleted: [] } }),
        area(HIDDEN, '비밀', { visible: false, working: { ver: 1, entities: [ent('h1', 'EMP_M', '숨은사원'), ent('h2', 'X_M', '사원')], deleted: [] } }),
      ],
    }));
    const sk = r.issues.find((i) => i.code === 'EXISTING_SKIPPED' && i.params.table === 'EMP_M')!;
    expect(sk.params.matches).toEqual([
      { areaId: TARGET, area: '대상, 둘(물리명 일치)', entity: '사원, 갑(물리명 일치)', table: 'EMP_M', why: '물리명 일치', hidden: false },
      { areaId: OTHER, area: `${H} 팀`, entity: `${H}, 을`, table: 'emp_m', why: '물리명 일치', hidden: false },
      { areaId: '', area: '', entity: '', table: '', why: '', hidden: true },
    ]);
    // TP4XLSP-01 — 응답 때 조회자 권한으로 다시 가리려고 보이는 항목은 영역 id를 함께 둔다(범위 밖은 id도 비움)
    // 기존 where · 문구는 그대로(서버 메시지 호환)
    expect(sk.params.where).toBe(`대상, 둘(물리명 일치) › 사원, 갑(물리명 일치) EMP_M(물리명 일치), ${H} 팀 › ${H}, 을 emp_m(물리명 일치), ${H}`);
    // 저장 행(batch_issues)에도 그대로 실린다
    const row = firstIssueRows([], r).find((x) => x.code === 'EXISTING_SKIPPED' && (x.params as { table?: string }).table === 'EMP_M')!;
    expect(row.params!.matches).toEqual(sk.params.matches);
    expect(row.msg).toContain(`EMP_M(사원) — 이미 있음 · 건너뜀: 대상, 둘(물리명 일치) › 사원, 갑(물리명 일치) EMP_M(물리명 일치)`);
  });

  it('[RV-R02] 되살리기 — 지운 테이블은 원래 id로(기본), new를 고르면 새로 추가', () => {
    const areas = [tgtArea({ working: { ver: 1, entities: [], deleted: [{ ...ent('d1', 'DEPT_M', '옛부서'), delAt: '2026-12-01T00:00:00Z' }] } })];
    const a = planModelDef(input(FILE, { target: 'existing_area', areaId: TARGET, areas }));
    const t = a.plan.tables.find((x) => x.phys === 'DEPT_M')!;
    expect(t).toMatchObject({ action: 'revive', revive: { source: 'deleted', entityId: 'd1', ver: null }, reviveChoice: 'revive' });
    expect(a.plan.summary.revived).toBe(1);
    const b = planModelDef(input(FILE, { target: 'existing_area', areaId: TARGET, areas }, { revive: { DEPT_M: 'new' } }));
    expect(b.plan.tables.find((x) => x.phys === 'DEPT_M')).toMatchObject({ action: 'add', reviveChoice: 'new' });
    expect(planSignature(a.plan)).not.toBe(planSignature(b.plan));
  });

  it('[RV-R02] 대상 확정본에만 있는 테이블도 되살리기 후보(confirmed)', () => {
    const areas = [tgtArea({ confirmed: { ver: 1, entities: [ent('c9', 'CODE_M', '코드')] } })];
    const r = planModelDef(input(FILE, { target: 'existing_area', areaId: TARGET, areas }));
    expect(r.plan.tables.find((x) => x.phys === 'CODE_M')!.revive).toEqual({ source: 'confirmed', entityId: 'c9', ver: 1 });
  });

  it('[RV-R02] 막힌 테이블은 자동으로 빠지고(excluded) 적용 가능(R2-06)', () => {
    const r = planModelDef(input([...FILE, ['BAD_M', '나쁨', '', 'C', '', 'VARCHAR2', '1', '', 'Y']], { target: 'existing_area', areaId: TARGET, areas: [tgtArea()] }));
    expect(byPhys(r).BAD_M).toBe('exclude');
    expect(r.fileLevels.find((f) => f.lv !== 'warn')!.lv).toBe('excluded');
    expect(importCommitGate('existing_area', r.plan.summary, DEFAULT_IMPORT_CHOICES)).toBe('ok');
  });

  it('[RV-R02] 대상 기존 엔터티가 부모면 target 관계(기존 부모 연결)', () => {
    const areas = [tgtArea({ working: { ver: 1, entities: [ent('t7', 'CMM_CODE', '공통코드', [['k', 'CD', true]])], deleted: [] } })];
    const r = planModelDef(input(FILE, { target: 'existing_area', areaId: TARGET, areas }));
    expect(r.plan.relations.find((x) => x.child === 'CODE_M')).toMatchObject({ parentKind: 'target', parentAreaId: TARGET, parentEntityId: 't7', take: true, status: 'new' });
  });

  it('[BH-import-excel-083][D-145] 논리명 일치로 건너뛴 부모 → 대상 영역의 그 기존 엔터티로 target 관계(물리명이 달라도)', () => {
    const areas = [tgtArea({ working: { ver: 1, entities: [ent('t8', 'EMP_KEEP', '사원대상', [['k', 'EMP_NO', true]])], deleted: [] } })];
    const rows = [
      ['NEW_M', '사원대상', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['CH_M', '자식', '', 'CH_ID', '자식아이디', 'VARCHAR2', '10', '', 'Y', 'Y'],
      ['CH_M', '자식', '', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', '', '', '', '', 'NEW_M', 'EMP_NO'],
    ];
    const r = planModelDef(input(rows, { target: 'existing_area', areaId: TARGET, areas }));
    expect(byPhys(r)).toMatchObject({ NEW_M: 'skip', CH_M: 'add' });
    expect(r.plan.relations.find((x) => x.child === 'CH_M')).toMatchObject({
      parentKind: 'target', parentAreaId: TARGET, parentEntityId: 't8', parentPhys: 'EMP_KEEP', take: true, status: 'new', columns: [{ col: 'EMP_NO', parentCol: 'EMP_NO' }],
    });
    expect(r.issues.some((i) => i.code === 'REF_TABLE_NOT_FOUND')).toBe(false);
  });

  it('[RV-R02] 같은 입력 = 같은 계획 · 계획 문제 번호는 파일 문제 다음부터', () => {
    const i = input([...FILE, ['USER', '예약', '', 'K', '키', 'VARCHAR2', '1', '', 'Y']], { target: 'existing_area', areaId: TARGET, areas: [tgtArea()] });
    const a = planModelDef(i), b = planModelDef(i);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const maxFile = Math.max(0, ...i.fileIssues.map((f) => f.n));
    expect(a.issues[0]!.n).toBe(maxFile + 1);
  });
});

describe('F-1480 — 다른 영역 정보를 구조화 값(params.matches)으로도', () => {
  const B = { areaId: '', area: '', entity: '', table: '', why: '', hidden: true };
  it('[TP4XLSR-01] SYSTEM_TABLE_TAKEN · ENTITY_NAME_OTHER_AREA — 영역 id · 이름 · 엔터티 · 테이블(범위 밖은 hidden · 한 번만), where 문자열은 그대로이고 modelDefAreaWhere(matches)와 같다', async () => {
    const { modelDefAreaWhere } = await import('../src/model-def-plan.js');
    const r = planModelDef(input(FILE, {
      areas: [
        area(OTHER, '인사', { working: { ver: 1, entities: [ent('e1', 'DEPT_M', '조직'), ent('e4', 'Y_M', '사원')], deleted: [] }, confirmed: { ver: 2, entities: [ent('e1', 'DEPT_M', '조직')] } }),
        area(HIDDEN, '비밀', { visible: false, working: { ver: 1, entities: [ent('e2', 'DEPT_M', '부서2'), ent('e3', 'X_M', '코드'), ent('e5', 'X2_M', '코드')], deleted: [] } }),
      ],
    }));
    const taken = r.issues.find((i) => i.code === 'SYSTEM_TABLE_TAKEN')!;
    expect(taken.params.where).toBe('인사 › 조직, 인사 확정본 v2 › 조직 외 열람 권한 밖 영역');
    expect(taken.params.matches).toEqual([
      { areaId: OTHER, area: '인사', entity: '조직', table: 'DEPT_M', why: '', hidden: false },
      B,
      { areaId: OTHER, area: '인사 확정본 v2', entity: '조직', table: 'DEPT_M', why: '', hidden: false },
    ]);
    expect(modelDefAreaWhere(taken.params.matches as never)).toBe(taken.params.where);
    const names = r.issues.filter((i) => i.code === 'ENTITY_NAME_OTHER_AREA');
    expect(names.map((i) => i.params)).toEqual([
      { name: '사원', where: '인사 › 사원', matches: [{ areaId: OTHER, area: '인사', entity: '사원', table: 'Y_M', why: '', hidden: false }] },
      { name: '코드', where: '열람 권한 밖의 업무 영역', matches: [B] },
    ]);
    for (const i of names) expect(modelDefAreaWhere(i.params.matches as never)).toBe(i.params.where);
    expect(JSON.stringify(r.issues)).not.toContain('비밀');
    expect(JSON.stringify(r.issues)).not.toContain(HIDDEN);
  });

  it('[TP4XLSR-01] 다른 영역 부모의 REF_* — matches(영역 id · 이름 · 엔터티 · 테이블) + refTable(파일이 적은 참조 테이블), 파일 · 대상 부모는 붙이지 않는다', async () => {
    const { modelDefHiddenRefWhy } = await import('../src/model-def-plan.js');
    const C = (id: string, nm: string, ...a: Array<[string, string, boolean]>) => ent(id, 'CMM_CODE', nm, a);
    const m = (nm: string) => ({ areaId: OTHER, area: '공통', entity: nm, table: 'CMM_CODE', why: '', hidden: false });
    // 확정본 없음(작업본만) → REF_OTHER_UNAVAILABLE(영역 이름이 why에)
    const un = planModelDef(input(FILE, { areas: [area(OTHER, '공통', { working: { ver: 1, entities: [C('w1', '공통코드', ['wa', 'CD', true])], deleted: [] } })] }));
    const u = un.issues.find((i) => i.code === 'REF_OTHER_UNAVAILABLE')!;
    expect(u.params).toEqual({ why: '공통에 확정본이 없어 참조할 수 없습니다', refTable: 'CMM_CODE', matches: [m('공통코드')] });
    // 확정본 부모를 고르지 않음 → REF_OTHER_NOT_TAKEN
    const nt = planModelDef(input(FILE, { areas: [area(OTHER, '공통', { confirmed: { ver: 2, entities: [C('c1', '공통코드', ['ca', 'CD', true])] } })] }));
    expect(nt.issues.find((i) => i.code === 'REF_OTHER_NOT_TAKEN')!.params).toEqual({ area: '공통', parent: 'CMM_CODE', refTable: 'CMM_CODE', matches: [m('공통코드')] });
    // 다른 영역 부모의 구조 문제(PK 아님 · 없는 컬럼)도 영역 정보를
    const pk = planModelDef(input(FILE, { areas: [area(OTHER, '공통', { confirmed: { ver: 2, entities: [C('c1', '공통코드', ['ca', 'CD', false])] } })] }));
    expect(pk.issues.find((i) => i.code === 'REF_NOT_PK')!.params).toMatchObject({ refTable: 'CMM_CODE', matches: [m('공통코드')] });
    const nc = planModelDef(input(FILE, { areas: [area(OTHER, '공통', { confirmed: { ver: 2, entities: [C('c1', '공통코드', ['ca', 'ZZ', true])] } })] }));
    expect(nc.issues.find((i) => i.code === 'REF_COLUMN_NOT_FOUND')!.params).toMatchObject({ refTable: 'CMM_CODE', matches: [m('공통코드')] });
    // 범위 밖 영역에만 있음 → 숨김 항목 하나 · why = modelDefHiddenRefWhy
    const hid = planModelDef(input(FILE, { areas: [area(HIDDEN, '비밀', { visible: false, confirmed: { ver: 1, entities: [C('s1', '비밀코드', ['sa', 'CD', true])] } })] }));
    const h = hid.issues.find((i) => i.code === 'REF_OTHER_UNAVAILABLE')!;
    expect(h.params).toEqual({ why: modelDefHiddenRefWhy('CMM_CODE'), refTable: 'CMM_CODE', matches: [B] });
    expect(modelDefHiddenRefWhy('CMM_CODE')).toBe('참조 테이블 ‘CMM_CODE’는 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다');
    expect(modelDefHiddenRefWhy()).toBe('참조 테이블이 열람 권한 밖의 업무 영역에 있어 참조로 가져올 수 없습니다');
    // 파일 부모의 참조 문제 = 빈 matches(다른 영역 정보 없음이 확실 — API가 출처 없는 옛 행과 구별, TP4XLSR 수정 1) · refTable 없음
    const own = planModelDef(input([['A_M', '가', '', 'K', '키', 'VARCHAR2', '5', '', 'Y', 'Y'], ['A_M', '가', '', 'X3', '셋', 'VARCHAR2', '5', '', '', '', '', '', 'A_M', 'X3']]));
    const op = own.issues.find((i) => i.code === 'REF_NOT_PK')!.params;
    expect(op).toMatchObject({ matches: [] });
    expect(op).not.toHaveProperty('refTable');
  });
});

describe('도우미', () => {
  it('[RV-R02] systemTypeNames · typeFamily · draftDiff', () => {
    expect(systemTypeNames({ V: [{ lo: 1, hi: 4000, t: 'VARCHAR2(n)' }, { lo: 4001, hi: null, t: 'CLOB' }], D: [{ lo: null, hi: null, t: 'DATE' }] })).toEqual(['CLOB', 'DATE', 'VARCHAR2']);
    expect([typeFamily('VARCHAR2(5)'), typeFamily('NUMBER'), typeFamily('TIMESTAMP(3)'), typeFamily('BLOB')]).toEqual(['S', 'N', 'D', '']);
    const t = checkModelDef([sheet([['A_M', '가', '', 'K', '키', 'NUMBER', '5', '', 'Y', 'Y']])]).draft.tables[0]!;
    expect(draftDiff(t, ent('e', 'A_M', '나', [['k', 'K', false], ['z', 'Z', false]]))).toEqual([
      '테이블 논리명 나 → 파일 가', 'K 타입 VARCHAR2(5) → 파일 NUMBER(5)', 'K PK 아니오 → 파일 예', 'K 필수 아니오 → 파일 예', 'K 논리명 K → 파일 키', '컬럼 빠짐 Z(Z) — 파일에 없음',
    ]);
  });
});

describe('저장 행 변환', () => {
  it('[RV-R02] 첫 계획 행 → 재계획 입력(파일 문제만, 막는 테이블 포함) → 재계획 행(파일 문제 유지 · 단계 바뀜 · 계획 문제 갈아 끼움)', async () => {
    const { firstIssueRows, planFileIssuesOf, replanIssueRows } = await import('../src/model-def-plan.js');
    const rows0 = [...FILE, ['BAD_M', '나쁨', '', 'C', '', 'VARCHAR2', '1', '', 'Y'], ['USER', '예약', '', 'K', '키', 'VARCHAR2', '1', '', 'Y']];
    const c = checkModelDef([sheet(rows0)]);
    const i1 = input(rows0);
    const r1 = planModelDef(i1);
    const rows = firstIssueRows(c.issues, r1);
    expect(rows.map((r) => r.n)).toEqual(rows.map((_, k) => k + 1));
    const req = rows.find((r) => r.code === 'REQUIRED_CELL_EMPTY')!;
    expect(req).toMatchObject({ lv: 'err', msg: '컬럼 논리명이 비어 있습니다', params: { label: '컬럼 논리명', tables: ['BAD_M'] }, tablePhys: 'BAD_M' });
    const fi = planFileIssuesOf(rows);
    expect(fi.some((f) => f.code === 'RESERVED_WORD')).toBe(false);
    expect(fi.find((f) => f.code === 'REQUIRED_CELL_EMPTY')!.tables).toEqual(['BAD_M']);
    const r2 = planModelDef({ ...i1, fileIssues: fi, choices: { ...i1.choices, skipBlocked: true } });
    const rows2 = replanIssueRows(rows, r2);
    expect(rows2.find((r) => r.code === 'REQUIRED_CELL_EMPTY')!.lv).toBe('excluded');
    expect(rows2.filter((r) => r.code === 'RESERVED_WORD')).toHaveLength(1);
    expect(rows2.map((r) => r.n)).toEqual(rows.map((r) => r.n));
  });
});
