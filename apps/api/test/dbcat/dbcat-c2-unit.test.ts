import { describe, expect, it } from 'vitest';
import { dbcatMatch, type DbcatData, type LogicalType } from '@neodb/domain';
import { AppError } from '../../src/common/errors.js';
import { basisOf, daysBetween, DBCAT_STALE_DAYS, kstDay, matchDto, sourceIdOf } from '../../src/dbcat/dbcat-match.service.js';
import { modelTables, physTypeText, type TypeCtx } from '../../src/dbcat/dbcat-model.js';
import { columnKeys } from '../../src/dbcat/dbcat-dict.js';
import { checkExInput } from '../../src/dbcat/dbcat-sources.service.js';
import type { BasisModel } from '../../src/outputs/basis.js';

// T-P5-204 단위 — C2 서버의 순수 도우미(쿼리 검사 · 수집 경과일 · 모델 → 비교 테이블 · 응답 모양 · 제외 규칙 입력)
const code = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof AppError ? { status: e.getStatus(), body: e.getResponse() } : String(e); } return null; };

describe('쿼리 검사', () => {
  it('기준 모델 — 없으면 기본값 · conf · work · 그 밖 400 VALIDATION_FORMAT(field basis) · 배열 400 VALIDATION_MALFORMED', () => {
    expect(basisOf(undefined)).toBe('conf');
    expect(basisOf('', null)).toBeNull();
    expect(basisOf('work')).toBe('work');
    expect(code(() => basisOf('CONF'))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'basis' } });
    expect(code(() => basisOf(['conf', 'work']))).toMatchObject({ status: 400, body: { code: 'VALIDATION_MALFORMED', field: 'basis' } });
  });
  it('원천 — 형식(SRC-<시스템>-<OP|QA|DV>)이 틀리면 400 VALIDATION_FORMAT(field sourceId)', () => {
    expect(sourceIdOf(undefined)).toBeNull();
    expect(sourceIdOf('SRC-RQMS-QA')).toBe('SRC-RQMS-QA');
    expect(code(() => sourceIdOf('SRC-rqms-OP'))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'sourceId' } });
    expect(code(() => sourceIdOf(['a']))).toMatchObject({ status: 400, body: { code: 'VALIDATION_MALFORMED' } });
  });
});

describe('수집 경과일(05-c2 §7 ‘수집 n일 지남’)', () => {
  it('한국 시각 날짜로 센다 — 자정 넘김 · 14일은 지남 아님 · 15일은 지남', () => {
    expect(kstDay(new Date('2026-12-14T15:30:00Z'))).toBe('2026-12-15');
    expect(daysBetween(new Date('2026-12-14T14:59:00Z'), new Date('2026-12-14T15:01:00Z'))).toBe(1);
    const now = new Date('2026-12-15T03:00:00Z');
    expect(daysBetween(new Date('2026-12-01T03:00:00Z'), now)).toBe(14);
    expect(daysBetween(new Date('2026-11-30T03:00:00Z'), now) > DBCAT_STALE_DAYS).toBe(true);
    expect(14 > DBCAT_STALE_DAYS).toBe(false);
  });
});

const TYPES = [
  { ab: 'V', name: '가변문자', kind: 'std', arg: 'n', scope: 'common', status: '사용', phys: { Oracle: 'VARCHAR2', Tibero: 'VARCHAR2', PostgreSQL: 'VARCHAR', MySQL: 'VARCHAR' } },
  { ab: 'N', name: '숫자', kind: 'std', arg: 'p,s', scope: 'common', status: '사용', phys: { Oracle: 'NUMBER', Tibero: 'NUMBER', PostgreSQL: 'NUMERIC', MySQL: 'DECIMAL' } },
] as unknown as LogicalType[];
const T: TypeCtx = { dbms: 'Oracle', code: 'RQMS', map: {}, types: TYPES };
const a = (id: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name: phys, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '', ...o });

describe('모델 → 비교 테이블(목업 modelTables)', () => {
  it('지운 엔터티 · 속성 · 참조 엔터티는 빼고, 온전한 FK 짝의 자식 속성만 FK, 물리 타입은 시스템 DBMS로', () => {
    const m = {
      entities: [
        { id: 'p', name: '부모', phys: 'P_T', desc: '', attrs: [a('p1', 'P_ID', { pk: true }), a('p2', 'GONE', { del: { at: 'x' } })] },
        { id: 'c', name: '자식', phys: 'C_T', desc: '', attrs: [a('c1', 'C_ID', { pk: true, type: 'N', len: 5 }), a('c2', 'P_ID')] },
        { id: 'r', name: '참조', phys: 'R_T', desc: '', ref: { area: 'x', id: 'y' }, attrs: [] },
        { id: 'd', name: '지움', phys: 'D_T', desc: '', del: { at: 'x' }, attrs: [] },
      ],
      relations: [
        { id: 'r1', from: 'p', to: 'c', kind: 'id', onDelete: '', fk: [{ child: 'c2', parent: 'p1' }] },
        { id: 'r2', from: 'p', to: 'c', kind: 'id', onDelete: '', fk: [], del: { at: 'x' } },
      ],
    } as unknown as BasisModel;
    const t = modelTables(m, T);
    expect(t.map((x) => x.t)).toEqual(['P_T', 'C_T']);
    expect(t[0]!.cols.map((c) => c.c)).toEqual(['P_ID']);
    expect(t[1]!.cols).toEqual([
      { c: 'C_ID', n: 'C_ID', raw: physTypeText({ type: 'N', len: 5, scale: null }, T), pk: true, nn: false, fk: false },
      { c: 'P_ID', n: 'P_ID', raw: physTypeText({ type: 'V', len: 10, scale: null }, T), pk: false, nn: false, fk: true },
    ]);
    expect(physTypeText({ type: null, len: null, scale: null }, T)).toBe('');
    expect(physTypeText({ type: 'ZZ', len: 1, scale: null }, T)).toBe('');
  });
  it('응답 모양 — 계약 밖 칸(m · d · mcols)을 내보내지 않고, 영역 미배정은 ver · label 없음', () => {
    const data: DbcatData = {
      tables: [{ s: 'S', t: 'A', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' }, { s: 'S', t: 'B', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' }],
      columns: [{ s: 'S', t: 'A', i: 1, c: 'X', dt: 'VARCHAR2', len: 10, cu: '', p: null, sc: null, nl: 'Y', df: '', cm: '' }, { s: 'S', t: 'B', i: 1, c: 'Y', dt: 'DATE', len: 7, cu: '', p: null, sc: null, nl: 'Y', df: '', cm: '' }],
      cons: [],
    };
    const res = dbcatMatch({ id: 'CAT-S-OP-1', data }, { id: 'SRC-S-OP', dbms: 'Oracle', schemas: ['S'] }, {
      areas: [{ area: 'a1', name: '영역', ver: 1, label: 'v1 확정본', basis: 'conf', seq: null, tables: [{ t: 'A', cols: [{ c: 'X', raw: 'VARCHAR2(10)', pk: false, nn: false, fk: false }] }] }], noConf: [],
    }, 'conf');
    const dto = matchDto(res, '00000000-0000-0000-0000-000000000001');
    expect(dto.rows.every((r) => !('m' in r) && !('d' in r))).toBe(true);
    expect(dto.tables.every((t) => !('mcols' in t))).toBe(true);
    expect(dto.areas).toEqual([{ area: 'a1', name: '영역', ver: 1, label: 'v1 확정본', tables: 1, same: 1, total: 1, rate: 100 }, { area: null, name: '영역 미배정', tables: 1, same: 0, total: 1, rate: 0 }]);
    expect(dto.used).toEqual([{ area: 'a1', name: '영역', ver: 1, label: 'v1 확정본', basis: 'conf', seq: null }]);
  });
});

describe('사전 입력 범위', () => {
  it('판 컬럼 이름(대문자) · 이름 조각만 사전에서 찾는다', () => {
    const k = columnKeys({ tables: [], cons: [], columns: [{ c: 'rq_id' }, { c: 'RQ_NM' }, { c: '_X__Y_' }] } as unknown as DbcatData);
    expect(k.names.sort()).toEqual(['RQ_ID', 'RQ_NM', '_X__Y_']);
    expect(k.parts.sort()).toEqual(['ID', 'NM', 'RQ', 'X', 'Y']);
  });
});

describe('제외 규칙 입력(계약 DbcatExRulesInput · C2X-11)', () => {
  it('다듬기(공백 · 대문자 · 중복) · 모양 400 VALIDATION_MALFORMED · 글자 규칙 400 VALIDATION_FORMAT(field)', () => {
    expect(checkExInput({ tables: [' tmp_* ', 'TMP_*'], cols: ['reg_dt', ''], views: false })).toEqual({ tables: ['TMP_*'], cols: ['REG_DT'], views: false });
    expect(code(() => checkExInput(null))).toMatchObject({ body: { code: 'VALIDATION_MALFORMED', field: 'body' } });
    expect(code(() => checkExInput({ tables: [], cols: [], views: true, x: 1 }))).toMatchObject({ body: { code: 'VALIDATION_MALFORMED', field: 'x' } });
    expect(code(() => checkExInput({ tables: 'A', cols: [], views: true }))).toMatchObject({ body: { code: 'VALIDATION_MALFORMED', field: 'tables' } });
    expect(code(() => checkExInput({ tables: [], cols: Array(101).fill('A'), views: true }))).toMatchObject({ body: { code: 'VALIDATION_MALFORMED', field: 'cols' } });
    expect(code(() => checkExInput({ tables: [], cols: [], views: 'Y' }))).toMatchObject({ body: { code: 'VALIDATION_MALFORMED', field: 'views' } });
    expect(code(() => checkExInput({ tables: [], cols: ['A*'], views: true }))).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'cols' } });
  });
});
