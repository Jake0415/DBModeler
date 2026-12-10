import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE, DBMS_NAME_MAX } from '@neodb/domain';
import { namesFor, namingPreview, namingTemplateErrors, physName } from '@neodb/rules';

// T-P2-401 명명 템플릿(PH-R03) — 목업 settings.html 104 ~ 106줄(테이블 · PK · FK 패턴과 미리보기) · system.html 34줄
describe('physName — 템플릿 치환', () => {
  it('[PH-R03] 기본 템플릿이 목업 값과 같다(테이블 · PK · FK) + 인덱스 패턴', () => {
    expect(DEFAULT_NAMING_TEMPLATE).toEqual({
      table: '%(EntityStdName)%(ClassSuffix)',
      pk: '%(TableName)_PK',
      fk: '%(ChildTable)_%(ParentTable)_FK%(Seq)',
      index: '%(TableName)_IX%(Seq2)',
    });
    expect(DBMS_NAME_MAX).toEqual({ Oracle: 30, Tibero: 30, PostgreSQL: 63, MySQL: 64 });
  });

  it('[PH-R03] 표준 물리명 · 분류어 접미 · 주제영역 약어를 치환한다', () => {
    expect(physName('%(EntityStdName)%(ClassSuffix)', { entityStdName: 'DLVRBL', classSuffix: '_M' })).toEqual({ name: 'DLVRBL_M', warn: null, unknown: [] });
    expect(physName('%(AreaAbbr)_%(EntityStdName)%(ClassSuffix)', { entityStdName: 'DLVRBL', classSuffix: '_M', areaAbbr: 'RQ' }).name).toBe('RQ_DLVRBL_M');
    expect(physName('%(ChildTable)_%(ParentTable)_FK%(Seq)', { childTable: 'DLVRBL_M', parentTable: 'RQRM_D', seq: 1 }).name).toBe('DLVRBL_M_RQRM_D_FK1');
    expect(physName('%(EntityStdName)%(ClassSuffix)', { entityStdName: 'DLVRBL' }).name).toBe('DLVRBL'); // 빈 값은 빈 문자열
  });

  it('[PH-R03] 모르는 자리표시는 그대로 남기고 unknown · 경고로 알린다', () => {
    const r = physName('%(EntityStdName)_%(Foo)', { entityStdName: 'EMP' });
    expect(r.name).toBe('EMP_%(Foo)');
    expect(r.unknown).toEqual(['Foo']);
    expect(r.warn).toBe('모르는 자리표시: %(Foo)');
  });

  it('[PH-R03] DBMS 이름 길이 상한을 넘으면 경고만(막지 않음 — 막음은 게이트 B)', () => {
    const long = 'A'.repeat(31);
    const r = physName('%(EntityStdName)', { entityStdName: long }, 'Oracle');
    expect(r.name).toBe(long);
    expect(r.warn).toBe('이름 31자 — Oracle 상한 30자를 넘습니다');
    expect(physName('%(EntityStdName)', { entityStdName: long }, 'PostgreSQL').warn).toBeNull();
    expect(physName('%(EntityStdName)', { entityStdName: 'B'.repeat(64) }, 'PostgreSQL').warn).toBe('이름 64자 — PostgreSQL 상한 63자를 넘습니다');
  });
});

it('[BH-model-291] Seq2 = 두 자리 순번(1 → 01 · 12 → 12 · 100 → 100), 사용자 템플릿의 %(Seq)는 그대로', () => {
  expect(physName('%(TableName)_IX%(Seq2)', { tableName: 'ORD', seq: 1 })).toEqual({ name: 'ORD_IX01', warn: null, unknown: [] });
  expect(physName('%(TableName)_IX%(Seq2)', { tableName: 'ORD', seq: 12 }).name).toBe('ORD_IX12');
  expect(physName('%(TableName)_IX%(Seq2)', { tableName: 'ORD', seq: 100 }).name).toBe('ORD_IX100');
  expect(physName('%(TableName)_IX%(Seq)', { tableName: 'ORD', seq: 1 }).name).toBe('ORD_IX1');
  expect(physName('%(TableName)_IX%(Seq2)', { tableName: 'ORD' }).name).toBe('ORD_IX'); // 순번 없으면 빈 문자열
  expect(namesFor({ ...DEFAULT_NAMING_TEMPLATE, index: '%(TableName)_IX%(Seq)' }, { entityStdName: 'ORD', indexCount: 2 }).filter((x) => x.kind === 'index').map((x) => x.name)).toEqual(['ORD_IX1', 'ORD_IX2']);
  expect(namingTemplateErrors(DEFAULT_NAMING_TEMPLATE)).toEqual([]);
});

it('[TPG6F38-01] 자리표시 문법 호환 — Seq2만 새로 알아보고, 예전 템플릿(%(Table1) · %(Seq)2)은 예전 그대로', () => {
  // 예전 문법([A-Za-z]+)에서 %(Table1)은 자리표시가 아니라 글자 그대로 — 경고 없음 · 저장 가능
  expect(physName('%(Table1)_X', { tableName: 'ORD' })).toEqual({ name: '%(Table1)_X', warn: null, unknown: [] });
  expect(namingTemplateErrors({ ...DEFAULT_NAMING_TEMPLATE, index: '%(Table1)_IX%(Seq)' })).toEqual([]);
  // %(Seq)2는 예전처럼 Seq 치환 + 글자 2
  expect(physName('%(TableName)_IX%(Seq)2', { tableName: 'ORD', seq: 1 }).name).toBe('ORD_IX12');
  // %(Seq2)는 두 자리
  expect(physName('%(TableName)_IX%(Seq2)', { tableName: 'ORD', seq: 3 }).name).toBe('ORD_IX03');
  // 모르는 글자 자리표시는 예전처럼 경고
  expect(physName('%(Bar)', {}).unknown).toEqual(['Bar']);
});

describe('namingTemplateErrors — 저장 전 검사', () => {
  it('[PH-R03] 빈 패턴 · 모르는 자리표시를 칸별로 알린다', () => {
    expect(namingTemplateErrors(DEFAULT_NAMING_TEMPLATE)).toEqual([]);
    expect(namingTemplateErrors({ ...DEFAULT_NAMING_TEMPLATE, pk: ' ', index: '%(Bar)_IX' })).toEqual([
      { field: 'pk', reason: '패턴을 입력하세요' },
      { field: 'index', reason: '모르는 자리표시: %(Bar)' },
    ]);
  });
});

describe('명명 미리보기 — 바꾸기 전 · 뒤 이름 목록', () => {
  const sample = { entityStdName: 'DLVRBL', classSuffix: '_M', parents: ['RQRM_D'], indexCount: 1 };

  it('[PH-R03] namesFor — 목업 미리보기 ‘DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1’', () => {
    expect(namesFor(DEFAULT_NAMING_TEMPLATE, sample).map((x) => `${x.kind}:${x.name}`)).toEqual([
      'table:DLVRBL_M', 'pk:DLVRBL_M_PK', 'fk:DLVRBL_M_RQRM_D_FK1', 'index:DLVRBL_M_IX01',
    ]);
  });

  it('[PH-R03] namingPreview — 바뀐 이름 표시 · 뒤 이름의 길이 경고', () => {
    const after = { ...DEFAULT_NAMING_TEMPLATE, table: 'TB_%(EntityStdName)%(ClassSuffix)' };
    const rows = namingPreview(DEFAULT_NAMING_TEMPLATE, after, [sample, { entityStdName: 'A'.repeat(27), classSuffix: '_D' }], 'Oracle');
    expect(rows.slice(0, 4)).toEqual([
      { sample: 0, kind: 'table', before: 'DLVRBL_M', after: 'TB_DLVRBL_M', changed: true, warn: null },
      { sample: 0, kind: 'pk', before: 'DLVRBL_M_PK', after: 'TB_DLVRBL_M_PK', changed: true, warn: null },
      { sample: 0, kind: 'fk', before: 'DLVRBL_M_RQRM_D_FK1', after: 'TB_DLVRBL_M_RQRM_D_FK1', changed: true, warn: null },
      { sample: 0, kind: 'index', before: 'DLVRBL_M_IX01', after: 'TB_DLVRBL_M_IX01', changed: true, warn: null },
    ]);
    expect(rows.slice(4)).toEqual([
      { sample: 1, kind: 'table', before: `${'A'.repeat(27)}_D`, after: `TB_${'A'.repeat(27)}_D`, changed: true, warn: '이름 32자 — Oracle 상한 30자를 넘습니다' },
      { sample: 1, kind: 'pk', before: `${'A'.repeat(27)}_D_PK`, after: `TB_${'A'.repeat(27)}_D_PK`, changed: true, warn: '이름 35자 — Oracle 상한 30자를 넘습니다' },
    ]);
    const same = namingPreview(DEFAULT_NAMING_TEMPLATE, DEFAULT_NAMING_TEMPLATE, [sample]);
    expect(same.every((r) => !r.changed && r.warn === null)).toBe(true);
  });
});
