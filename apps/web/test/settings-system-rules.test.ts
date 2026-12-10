// 설정 › 시스템(SC-41) 순수 함수 — 코드 정리 · 등록 · 정보 입력 검사 · 바뀐 칸 · 타입 매핑 요약 · 명명 미리보기(F-282) · 오류 갈래
import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING_TEMPLATE, formatMessage } from '@neodb/domain';
import { namingPreview } from '@neodb/rules';
import {
  ADMIN_ONLY,
  DBMS_OPTIONS,
  dbmsLabel,
  infoErrors,
  infoPatch,
  namingChanges,
  normalizeCode,
  previewLine,
  regErrors,
  savedToastText,
  sysFailure,
  sysSavedToast,
  typeMapSummary,
  verSchema,
} from '../src/pages/settings/system/sysRules';

const L = [
  { code: 'RQMS', name: '요구사항관리' },
  { code: 'ERP', name: '통합ERP' },
];
const ok = { name: '산출물관리', code: 'DLV', description: '', dbms: 'Oracle', dbmsVersion: '19c', schema: 'DLV', ok: true };

describe('저장 알림(목업 settings.html 499)', () => {
  it('정책 변경이 있으면 문장 + 적용 안내, 없으면 탭 이름, 둘 다 없으면 바뀐 설정 없음', () => {
    expect(savedToastText(['자기 승인: 허용 → 비허용'], ['기관'])).toBe('저장했습니다 — 자기 승인: 허용 → 비허용. 다음 신청부터 적용되고 감사 로그에 남았습니다');
    expect(savedToastText([], ['기관', '시스템'])).toBe('저장했습니다 — 기관, 시스템');
    expect(savedToastText([], [])).toBe('바뀐 설정이 없습니다');
  });
  it('시스템 탭 — 모델 확정 최종 승인을 보냈으면 결재선 문장(켬 · 끔), 명명 템플릿만이면 ‘시스템’', () => {
    expect(sysSavedToast({ finalModel: true })).toBe('저장했습니다 — 결재선: 모델 확정 최종 승인 켬. 다음 신청부터 적용되고 감사 로그에 남았습니다');
    expect(sysSavedToast({ finalModel: false })).toContain('모델 확정 최종 승인 끔');
    expect(sysSavedToast({})).toBe('저장했습니다 — 시스템');
  });
});

describe('시스템 등록 창 — 입력 검사', () => {
  it('[BH-settings-055] 코드 — 영문 대문자 · 숫자만 남기고 대문자로, 10자로 자름', () => {
    expect(normalizeCode('ab-c_12 3')).toBe('ABC123');
    expect(normalizeCode('abcdefghijklmn')).toBe('ABCDEFGHIJ');
    expect(normalizeCode('한글x1')).toBe('X1');
  });
  it('[BH-settings-056] 이름 비움 → ‘시스템 이름을 입력하세요’', () => {
    expect(regErrors({ ...ok, name: '  ' }, L)).toEqual([['name', '시스템 이름을 입력하세요']]);
  });
  it('[BH-settings-057] 사용 중인 시스템과 같은 이름', () => {
    expect(regErrors({ ...ok, name: '통합ERP' }, L)).toEqual([['name', '사용 중인 시스템에 같은 이름이 있습니다']]);
  });
  it('[BH-settings-058] 다른 시스템의 코드와 같은 이름', () => {
    expect(regErrors({ ...ok, name: 'RQMS' }, L)).toEqual([['name', '다른 시스템의 코드와 같은 이름은 쓸 수 없습니다']]);
  });
  it('[BH-settings-059] 코드 형식 — 영문 대문자로 시작하는 2~10자', () => {
    for (const code of ['', 'A', '1AB', 'ABCDEFGHIJK']) expect(regErrors({ ...ok, code }, L)).toEqual([['code', '코드는 영문 대문자로 시작하는 2~10자입니다']]);
  });
  it('[BH-settings-060] 이미 있는 코드', () => {
    expect(regErrors({ ...ok, code: 'ERP' }, L)).toEqual([['code', '같은 코드의 시스템이 있습니다(사용 중지한 시스템 포함 — 코드는 다시 쓸 수 없습니다)']]);
  });
  it('[BH-settings-061] 다른 시스템의 이름과 같은 코드', () => {
    expect(regErrors({ ...ok, code: 'HR' }, [...L, { code: 'X1', name: 'HR' }])).toEqual([['code', '다른 시스템의 이름과 같은 코드는 쓸 수 없습니다']]);
  });
  it('[BH-settings-062] 기본 스키마 비움', () => {
    expect(regErrors({ ...ok, schema: ' ' }, L)).toEqual([['schema', '기본 스키마를 입력하세요']]);
  });
  it('[BH-settings-063] DBMS 고정 확인 체크 없음', () => {
    expect(regErrors({ ...ok, ok: false }, L)).toEqual([['ok', 'DBMS를 바꿀 수 없다는 것을 확인해 주세요']]);
  });
  it('[BH-settings-056] 여러 오류는 칸 순서대로(첫 오류 칸에 포커스), 올바르면 없음', () => {
    expect(regErrors({ ...ok, name: '', code: '', schema: '', ok: false }, L).map(([f]) => f)).toEqual(['name', 'code', 'schema', 'ok']);
    expect(regErrors(ok, L)).toEqual([]);
  });
});

describe('시스템 정보 창', () => {
  const s = { code: 'ERP', name: '통합ERP', description: '전사', dbms: 'Oracle' as const, dbmsVersion: '19c', schema: 'ERP' };
  it('[BH-settings-068] 이름 비움 · 같은 이름 · 다른 시스템 코드와 같은 이름 · 스키마 비움', () => {
    expect(infoErrors({ name: '', schema: '' }, 'ERP', L)).toEqual([
      ['name', '시스템 이름을 입력하세요'],
      ['schema', '기본 스키마를 입력하세요'],
    ]);
    expect(infoErrors({ name: '요구사항관리', schema: 'ERP' }, 'ERP', L)).toEqual([['name', '사용 중인 시스템에 같은 이름이 있습니다']]);
    expect(infoErrors({ name: 'RQMS', schema: 'ERP' }, 'ERP', L)).toEqual([['name', '다른 시스템의 코드와 같은 이름은 쓸 수 없습니다']]);
    expect(infoErrors({ name: '통합ERP', schema: 'ERP' }, 'ERP', L)).toEqual([]);
  });
  it('[BH-settings-069][BH-settings-070] 바뀐 칸만(DBMS는 보내지 않음), 바뀐 것 없음은 null', () => {
    expect(infoPatch(s, { name: ' 통합ERP ', description: '전사', dbmsVersion: '19c', schema: 'ERP' })).toBeNull();
    expect(infoPatch(s, { name: '통합ERP', description: '전사 ERP', dbmsVersion: '21c', schema: 'ERP' })).toEqual({ description: '전사 ERP', dbmsVersion: '21c' });
    expect(infoPatch(s, { name: '통합ERP', description: '전사', dbmsVersion: '19c', schema: 'ERP2' })).not.toHaveProperty('dbms');
  });
});

describe('표시 — DBMS · 버전 · 스키마 · 타입 매핑 요약', () => {
  it('[BH-settings-046] DBMS 이름(MySQL은 ‘MySQL / MariaDB’) · ‘버전 · 기본 스키마’', () => {
    expect(DBMS_OPTIONS.map(([, n]) => n)).toEqual(['Oracle', 'PostgreSQL', 'Tibero', 'MySQL / MariaDB']);
    expect(dbmsLabel('MySQL')).toBe('MySQL / MariaDB');
    expect(verSchema({ dbmsVersion: '19c', schema: 'RQMS' })).toBe('19c · RQMS');
    expect(verSchema({ dbmsVersion: '', schema: 'RQMS' })).toBe('RQMS');
  });
  it('[BH-settings-049] 논리 타입 n개(표준 · 추가 · DBMS 전용) · 매핑 없음 목록 · 정책 판', () => {
    const map = {
      types: [
        { ab: 'V', kind: 'std' },
        { ab: 'N', kind: 'std' },
        { ab: 'JS', kind: 'dbms' },
        { ab: 'X', kind: 'add' },
      ],
      rules: { V: [{ lo: 1, hi: null, t: 'VARCHAR2(n)' }], N: [{ lo: null, hi: null, t: 'NUMBER' }], JS: [] },
      rev: 4,
    };
    expect(typeMapSummary(map)).toEqual({ total: 4, std: 2, add: 2, miss: ['JS', 'X'], ver: 4 });
    expect(typeMapSummary({ ...map, types: map.types.slice(0, 2) }).miss).toEqual([]);
  });
});

describe('명명 템플릿 — 바뀐 칸 · 미리보기(F-282)', () => {
  it('[BH-settings-048] 테이블 · PK · FK 템플릿 중 바뀐 칸 수', () => {
    expect(namingChanges(DEFAULT_NAMING_TEMPLATE, { ...DEFAULT_NAMING_TEMPLATE })).toBe(0);
    expect(namingChanges(DEFAULT_NAMING_TEMPLATE, { ...DEFAULT_NAMING_TEMPLATE, table: 'T_%(EntityStdName)', fk: '%(ChildTable)_FK' })).toBe(2);
  });
  it('[BH-settings-048][F-282] 기본 템플릿 미리보기는 목업 settings.html 105줄과 같다 — ‘DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1’', () => {
    const rows = namingPreview(DEFAULT_NAMING_TEMPLATE, DEFAULT_NAMING_TEMPLATE, [{ entityStdName: 'DLVRBL', classSuffix: '_M', parents: ['RQRM_D'] }], 'Oracle');
    expect(previewLine(rows, 'after')).toBe('DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1');
  });
  it('[BH-settings-048] 템플릿을 바꾸면 미리보기 줄도 바뀐다(서버 미리보기 행의 after)', () => {
    const tpl = { ...DEFAULT_NAMING_TEMPLATE, pk: 'PK_%(TableName)' };
    const rows = namingPreview(DEFAULT_NAMING_TEMPLATE, tpl, [{ entityStdName: 'DLVRBL', classSuffix: '_M', parents: ['RQRM_D'] }], 'Oracle');
    expect(previewLine(rows, 'after')).toBe('DLVRBL_M · PK_DLVRBL_M · DLVRBL_M_RQRM_D_FK1');
    expect(previewLine(rows, 'before')).toBe('DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1');
  });
});

describe('오류 갈래 — catalogCreateSystem · catalogUpdateSystem', () => {
  const err = (status: number, code: string, extra: Record<string, unknown> = {}) => ({ status, error: { code, message: '서버. 원인. 다음', ...extra } as never });
  it('[BH-settings-065] 등록 409 중복(다른 탭 선등록) → 코드 칸 ‘다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다’', () => {
    expect(sysFailure(err(409, 'CONFLICT_DUPLICATE', { field: 'code' }), 'reg')).toEqual({ kind: 'field', field: 'code', text: '다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다' });
  });
  it('[BH-settings-070] 정보 저장 409 중복 → ‘다른 탭에서 같은 이름을 먼저 썼습니다 — 다시 열어 확인하세요’', () => {
    expect(sysFailure(err(409, 'CONFLICT_DUPLICATE', { field: 'name' }), 'info')).toEqual({ kind: 'toast', text: '다른 탭에서 같은 이름을 먼저 썼습니다 — 다시 열어 확인하세요' });
  });
  it('[BH-settings-075] 실행 순간 settings 권한 없음(403) → ‘Admin만 할 수 있습니다’', () => {
    for (const a of ['reg', 'info', 'save'] as const) expect(sysFailure(err(403, 'FORBIDDEN'), a)).toEqual({ kind: 'toast', text: ADMIN_ONLY });
    expect(sysFailure(err(403, 'FORBIDDEN_STALE_PERMISSION'), 'save')).toEqual({ kind: 'toast', text: formatMessage('error.permission.changed') });
  });
  it('[BH-settings-056][BH-settings-059][BH-settings-062] 서버 400도 화면 검사와 같은 문구 · 칸', () => {
    expect(sysFailure(err(400, 'VALIDATION_REQUIRED_INPUT', { field: 'name' }), 'reg')).toEqual({ kind: 'field', field: 'name', text: '시스템 이름을 입력하세요' });
    expect(sysFailure(err(400, 'VALIDATION_FORMAT', { field: 'code' }), 'reg')).toEqual({ kind: 'field', field: 'code', text: '코드는 영문 대문자로 시작하는 2~10자입니다' });
    expect(sysFailure(err(400, 'VALIDATION_REQUIRED_INPUT', { field: 'schema' }), 'info')).toEqual({ kind: 'field', field: 'schema', text: '기본 스키마를 입력하세요' });
  });
  it('409 rev 경합 · 401 · 네트워크', () => {
    expect(sysFailure(err(409, 'CONFLICT_STALE_REVISION'), 'save')).toEqual({ kind: 'toast', text: formatMessage('error.conflict.staleRevision') });
    expect(sysFailure(err(401, 'AUTH_REQUIRED'), 'save')).toEqual({ kind: 'session' });
    const n = sysFailure(undefined, 'reg');
    expect(n.kind === 'toast' && n.text.startsWith('등록하지 않았습니다.')).toBe(true);
    const s = sysFailure(err(500, 'SERVER_INTERNAL'), 'save');
    expect(s.kind === 'toast' && s.text.startsWith('저장하지 않았습니다.')).toBe(true);
  });
});
