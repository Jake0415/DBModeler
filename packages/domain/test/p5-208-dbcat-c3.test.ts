import { describe, expect, it } from 'vitest';
import {
  DBCAT_ARCHIVE_WHY, DBCAT_DDL_EXTS, DBCAT_IMPORT_VERDICTS, DBCAT_IMPORT_WHY, DBCAT_METHOD_TEXT, DBCAT_METHODS, DBCAT_MIXED_FORMAT_WHY, DBCAT_SNAPSHOT_FMTS, ERRORS,
  IMPORT_CHANGE_BATCH_KIND, INTAKE_BATCH_KINDS, MESSAGES, MODEL_BATCH_KINDS,
  dbcatArchiveLabel, dbcatSnapshotFmt, dbcatFileFormat, dbcatImportCands, dbcatImportFileName, dbcatImportSig, dbcatImportSigBody, dbcatImportViewName, dbcatUploadKind,
  type DbcatData, type DbcatImportSigInput,
} from '../src/index.js';

/** T-P5-208 — DB 카탈로그 C3 계약(12-c3-contract §2-1 · §3 · §4 · §5) */
describe('C3 수집 방식 · 파일 형식(§2-1)', () => {
  it('C3 §2-1 .sql · .ddl은 DDL, .csv · .xlsx는 파일 수집 — 대소문자 무시, 그 밖은 형식 아님', () => {
    expect(DBCAT_DDL_EXTS).toEqual(['.sql', '.ddl']);
    expect(dbcatFileFormat('rqms_schema.SQL')).toBe('ddl');
    expect(dbcatFileFormat('a.ddl')).toBe('ddl');
    expect(dbcatFileFormat('t.csv')).toBe('csv');
    expect(dbcatFileFormat('t.XLSX')).toBe('xlsx');
    expect(dbcatFileFormat('t.pdf')).toBeNull();
    expect(DBCAT_METHODS).toEqual(['file', 'ddl', 'conn']);
    expect(DBCAT_METHOD_TEXT.ddl).toBe('DDL 파일');
  });

  it('C3 §2-3 판 형식(TP5208-03) — CSV · 엑셀 · 접속 판은 v1, DDL 판은 method ddl · fmt ddl', () => {
    expect(DBCAT_SNAPSHOT_FMTS).toEqual(['v1', 'ddl']);
    expect(DBCAT_METHODS.map((m) => dbcatSnapshotFmt(m))).toEqual(['v1', 'ddl', 'v1']);
  });

  it('[BH-db-catalog-059] CSV와 DDL을 함께 고르면 막는다(한 판은 한 방식) · 모르는 꼬리는 DBCAT_FILE_TYPE', () => {
    expect(dbcatUploadKind(['a.sql', 'b.ddl'])).toEqual({ ok: true, method: 'ddl' });
    expect(dbcatUploadKind(['t.csv', 'c.xlsx'])).toEqual({ ok: true, method: 'file' });
    expect(dbcatUploadKind(['t.csv', 'a.sql'])).toEqual({ ok: false, code: 'DBCAT_MIXED_FORMAT', why: DBCAT_MIXED_FORMAT_WHY });
    expect(dbcatUploadKind(['t.csv', 'x.pdf'])).toEqual({ ok: false, code: 'DBCAT_FILE_TYPE', file: 'x.pdf' });
    expect(DBCAT_MIXED_FORMAT_WHY).toBe('CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요');
  });
});

describe('C3 오류 코드(§5)', () => {
  it('[BH-db-catalog-059] 코드 · HTTP 상태가 계약 §5 표와 같다', () => {
    const want: Array<[string, number, string]> = [
      ['DBCAT_DDL_INVALID', 422, 'validation'],
      ['DBCAT_MIXED_FORMAT', 422, 'validation'],
      ['DBCAT_IMPORT_FORBIDDEN', 403, 'permission'],
      ['DBCAT_SNAPSHOT_NOT_LATEST', 409, 'conflict'],
      ['DBCAT_IMPORT_STALE', 409, 'conflict'],
      ['DBCAT_IMPORT_EMPTY', 422, 'validation'],
      ['DBCAT_AREA_MISMATCH', 422, 'validation'],
      ['DBCAT_ARCHIVE_FORBIDDEN', 403, 'permission'],
    ];
    for (const [code, status, area] of want) {
      const d = (ERRORS as Record<string, { status: number; area: string; key: string; basis: string }>)[code];
      expect(d, code).toBeDefined();
      expect(d!.status, code).toBe(status);
      expect(d!.area, code).toBe(area);
      expect(d!.basis, code).toContain('12-c3-contract');
    }
  });

  it('C3 §5 문구는 목업 글자 그대로(보관 안내 · 가져오기 막는 이유 · 섞기 토스트)', () => {
    const t = (code: string) => MESSAGES[(ERRORS as Record<string, { key: keyof typeof MESSAGES }>)[code]!.key].text;
    expect(t('DBCAT_MIXED_FORMAT')).toBe(DBCAT_MIXED_FORMAT_WHY);
    expect(t('DBCAT_IMPORT_FORBIDDEN')).toBe(DBCAT_IMPORT_WHY.role);
    expect(t('DBCAT_SNAPSHOT_NOT_LATEST')).toBe(DBCAT_IMPORT_WHY.notLatest);
    expect(t('DBCAT_IMPORT_STALE')).toBe(DBCAT_IMPORT_WHY.stale);
    expect(t('DBCAT_IMPORT_EMPTY')).toBe(DBCAT_IMPORT_WHY.empty);
    expect(t('DBCAT_AREA_MISMATCH')).toBe(DBCAT_IMPORT_WHY.areaMismatch);
    expect(t('DBCAT_ARCHIVE_FORBIDDEN')).toBe(DBCAT_ARCHIVE_WHY.deny);
    expect(t('DBCAT_DDL_INVALID')).toContain('막는 문제 {count}건');
  });

  it('C3-5 가져오기 이력 출처 dbcat(C3-5) — 묶음 종류 · 모델 변경 묶음 종류에 더한다', () => {
    expect(INTAKE_BATCH_KINDS).toContain('dbcat');
    expect(MODEL_BATCH_KINDS).toContain('import_dbcat');
    expect(IMPORT_CHANGE_BATCH_KIND.dbcat).toBe('import_dbcat');
    expect(dbcatImportFileName('CAT-RQMS-OP-3')).toBe('DB 카탈로그 CAT-RQMS-OP-3');
    expect(dbcatImportViewName('CAT-RQMS-OP-3')).toBe('가져온 테이블 (DB 카탈로그 CAT-RQMS-OP-3)');
  });
});

describe('C3 가져오기 후보 · 서명(§3)', () => {
  const data: DbcatData = {
    tables: [
      { s: 'RQMS', t: 'CD_M', ty: 'TABLE', cm: '공통코드', rows: null, an: '', pt: 'N' },
      { s: 'RQMS', t: 'EMP_M', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'RQMS', t: 'V_EMP', ty: 'VIEW', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'RQMS', t: 'LOG_BAK', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'ARCH', t: 'CD_M', ty: 'TABLE', cm: '옛 코드', rows: null, an: '', pt: 'N' },
      { s: 'ARCH', t: 'ZZ_D', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
    ],
    columns: [
      { s: 'RQMS', t: 'CD_M', i: 1, c: 'CD', dt: 'VARCHAR2', len: 20, cu: 'B', p: null, sc: null, nl: 'N', df: '', cm: '' },
      { s: 'RQMS', t: 'CD_M', i: 2, c: 'CD_NM', dt: 'VARCHAR2', len: 100, cu: 'B', p: null, sc: null, nl: 'Y', df: '', cm: '' },
    ],
    cons: [],
  };
  it('C3 §3-1 DB에만 있는 테이블 = TABLE · 제외 규칙 밖 · 시스템 어느 영역에도 같은 물리명 없음 — 앞 스키마 하나만, 나머지는 흐린 줄', () => {
    const c = dbcatImportCands(data, { dbms: 'Oracle', schemas: ['RQMS', 'ARCH'] }, new Set(['EMP_M']));
    expect(c.map((x) => x.key)).toEqual(['RQMS.CD_M', 'ARCH.CD_M', 'ARCH.ZZ_D']);
    expect(c[0]).toEqual({ key: 'RQMS.CD_M', s: 'RQMS', t: 'CD_M', cm: '공통코드', total: 2, dup: '' });
    expect(c[1]!.dup).toBe('같은 이름이 앞 스키마 RQMS에 있어 그 테이블만 가져옵니다');
    // 스키마 순서가 바뀌면 앞 스키마도 바뀐다(C2 스키마 우선순위)
    const r = dbcatImportCands(data, { dbms: 'Oracle', schemas: ['ARCH', 'RQMS'], ex: { tables: [], cols: [], views: true } }, new Set());
    expect(r.map((x) => `${x.key}${x.dup ? '*' : ''}`)).toEqual(['ARCH.CD_M', 'ARCH.ZZ_D', 'RQMS.CD_M*', 'RQMS.EMP_M', 'RQMS.LOG_BAK']);
  });

  it('C3 §3-4 계획 서명 — 테이블 · 관계 순서와 상관없이 같고, 판정 · rev · 부모가 바뀌면 달라진다', () => {
    const base: DbcatImportSigInput = {
      src: 'SRC-RQMS-OP', snap: 'CAT-RQMS-OP-3', sys: 'RQMS', area: 'a1', ver: 2, rev: 7,
      tables: [{ key: 'RQMS.CD_M', verdict: 'add' }, { key: 'RQMS.CD_D', verdict: 'add' }],
      rels: [{ child: 'RQMS.CD_D', k: 'CD_D_FK1', parent: { kind: 'table', key: 'RQMS.CD_M' } }],
    };
    const sig = dbcatImportSig(base);
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(dbcatImportSig({ ...base, tables: [...base.tables].reverse() })).toBe(sig);
    expect(dbcatImportSig({ ...base, rev: 8 })).not.toBe(sig);
    expect(dbcatImportSig({ ...base, tables: [{ key: 'RQMS.CD_M', verdict: 'skip' }, base.tables[1]!] })).not.toBe(sig);
    expect(dbcatImportSig({ ...base, rels: [{ child: 'RQMS.CD_D', k: 'CD_D_FK1', parent: { kind: 'entity', id: 'e9' } }] })).not.toBe(sig);
    expect(JSON.parse(dbcatImportSigBody(base))).toMatchObject({ v: 1, snap: 'CAT-RQMS-OP-3', tables: [['RQMS.CD_D', 'add'], ['RQMS.CD_M', 'add']] });
    expect(DBCAT_IMPORT_VERDICTS).toEqual(['add', 'skip', 'out']);
  });
});

describe('C3 보관(§4 · F-036)', () => {
  it('C3 §4 보관 원천 글 · 안내 문구', () => {
    expect(dbcatArchiveLabel({ arch: { name: '구 민원관리', at: '2026-11-30T00:00:00Z' }, systemCode: 'LEGACY', env: '운영', schemas: ['LEGACY'] })).toBe('구 민원관리(LEGACY) · 운영 · LEGACY');
    expect(DBCAT_ARCHIVE_WHY.empty).toBe('보관된 카탈로그가 없습니다');
    expect(DBCAT_ARCHIVE_WHY.held).toContain('CAT-9');
  });
});
