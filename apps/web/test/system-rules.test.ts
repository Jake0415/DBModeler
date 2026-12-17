// 시스템 홈(SC-30) 순수 함수 — 머리 배지 · 요약 · 상태 배지 · 작성 상태 칩 · 주소 · 새 영역 · 영역 정보 · 권한(9계정) · 오류 갈래
import { describe, expect, it } from 'vitest';
import { formatMessage, type WorkReviewStep } from '@neodb/domain';
import type { WorkState } from '@neodb/api-client';
import { meOf, TODAY } from './fixtures';
import {
  AREA_DUP,
  AREA_INFO_DENY,
  CREATE_DENY,
  NAME_REQUIRED,
  WS_CHIPS,
  addAreaAccess,
  areaFailure,
  areaInfoAccess,
  canCreateName,
  createdText,
  excelHref,
  filterByWs,
  infoPatch,
  josa,
  josaM,
  ownerLabel,
  ownerOptions,
  editorsOf,
  noEditorText,
  readAct,
  readWs,
  areaDay,
  areaWork,
  summaryOf,
  sysBadge,
  sysDocTitle,
  verText,
  withWs,
} from '../src/pages/system/areaRules';

const SYS = { code: 'ERP', name: '통합ERP', dbms: 'Oracle' as const, dbmsVersion: '19c', schema: 'ERP', finalModel: true, naming: { table: '%(EntityStdName)%(ClassSuffix)', pk: '%(TableName)_PK', fk: '%(ChildTable)_%(ParentTable)_FK%(Seq)', index: '%(TableName)_IX%(Seq)' } };
const v = (state: 'edit' | 'review' | 'confirmed', ver = 1, baseVer: number | null = null, work: WorkState | null = null) => ({ state, ver, baseVer, rev: 1, work });
const area = (id: string, state: 'edit' | 'review' | 'confirmed' = 'edit', over: Record<string, unknown> = {}) => ({ id, systemCode: 'ERP', name: `영역${id}`, description: '', owner: null as string | null, off: false, rev: 3, version: v(state), tables: 0, reviewStep: (state === 'review' ? 'da' : null) as WorkReviewStep | null, submittedAt: state === 'edit' ? null : '2026-12-05T02:00:00.000Z', ...over });

describe('머리 · 요약', () => {
  it('[BH-system-001] 배지는 ‘DBMS 버전 · 스키마’, 브라우저 제목은 ‘<시스템> · 시스템 홈’', () => {
    expect(sysBadge(SYS)).toBe('Oracle 19c · ERP');
    expect(sysBadge({ ...SYS, dbmsVersion: '' })).toBe('Oracle · ERP');
    expect(sysDocTitle('요구사항관리')).toBe('요구사항관리 · 시스템 홈 · NeoDB');
  });
  it('[BH-system-009][SC-30] 요약 — 영역 수 · 명명 템플릿(테이블) · 최종 승인 사용/안 함, 테이블 · 컬럼은 계약에 없어 ‘—’', () => {
    expect(summaryOf(SYS, 7)).toEqual({ areas: '7', tc: '—', naming: '%(EntityStdName)%(ClassSuffix)', final: '사용' });
    expect(summaryOf({ ...SYS, finalModel: false }, 0).final).toBe('안 함');
  });
});

describe('상태 배지 · 작업 버전', () => {
  it('[BH-system-019][BH-system-076] 상태 배지 — @neodb/rules workLabel 한 배지: 작업 전 · 작업 중 · 작업 완료 · 결재 전 · 검토 중(단계) · 확정 v{n}', () => {
    const W = (st: WorkState['st'], over: Partial<WorkState> = {}): WorkState => ({ ver: 1, st, rev: 1, startAt: '2026-12-01T09:00:00.000Z', ...over });
    expect(areaWork(area('a'))).toEqual({ ws: 'todo', t: '작업 전', cls: 'b-warning', sub: '' });
    expect(areaWork(area('a', 'edit', { tables: 2 }))).toEqual({ ws: 'doing', t: '작업 중', cls: '', sub: '' });
    expect(areaWork(area('a', 'edit', { version: v('edit', 1, null, W('doing')) }))).toEqual({ ws: 'doing', t: '작업 중', cls: '', sub: '시작 12-01' });
    expect(areaWork(area('a', 'edit', { version: v('edit', 1, null, W('done', { doneAt: '2026-12-03T00:00:00.000Z' })) }))).toEqual({ ws: 'done', t: '작업 완료 · 결재 전', cls: 'b-violet', sub: '시작 12-01 · 완료 12-03' });
    expect(areaWork(area('b', 'review', { reviewStep: 'biz' }))).toEqual({ ws: 'review', t: '검토 중(업무 검토)', cls: 'b-info', sub: '완료 12-05' });
    expect(areaWork(area('c', 'confirmed', { version: v('confirmed', 3) }))).toEqual({ ws: 'confirmed', t: '확정 v3', cls: 'b-success', sub: '완료 12-05' });
  });
  it('[BH-system-019] 수정 = 결재 문서 신청일(YYYY-MM-DD), 없으면 ‘—’', () => {
    expect(areaDay(null)).toBe('—');
    expect(areaDay('2026-12-05T02:00:00.000Z')).toBe('2026-12-05');
  });
  it('[BH-system-019] 작업 버전 — ‘v<작업> (v<기준> 확정 기준)’ 또는 ‘(확정본 없음)’', () => {
    expect(verText(v('edit', 1, null))).toEqual({ main: 'v1', sub: '(확정본 없음)' });
    expect(verText(v('edit', 3, 2))).toEqual({ main: 'v3', sub: '(v2 확정 기준)' });
  });
});

describe('작성 상태 칩 · 주소', () => {
  it('[BH-system-077] 칩 6개 — 전체 + 다섯 상태(system.html 39 순서)', () => {
    expect(WS_CHIPS.map(([, n]) => n)).toEqual(['전체', '작업 전', '작업 중', '작업 완료 · 결재 전', '검토 중', '확정']);
    expect(WS_CHIPS.map(([k]) => k)).toEqual(['', 'todo', 'doing', 'done', 'review', 'confirmed']);
  });
  it('[BH-system-077] ?ws= 로 그 칩, 모르는 값은 전체 · 칩을 바꾸면 주소에 남김(다른 검색 값은 그대로)', () => {
    expect(readWs('?ws=review')).toBe('review');
    expect(readWs('?ws=doing')).toBe('doing');
    expect(readWs('?ws=todo')).toBe('todo');
    expect(readWs('?ws=done')).toBe('done');
    expect(readWs('?ws=edit')).toBe('');
    expect(readWs('')).toBe('');
    expect(withWs('?system=ERP', 'confirmed')).toBe('?system=ERP&ws=confirmed');
    expect(withWs('?system=ERP&ws=review', '')).toBe('?system=ERP');
    expect(withWs('', '')).toBe('');
  });
  it('[BH-system-077] 칩으로 거른 행 — 그 상태의 영역만', () => {
    const L = [area('a'), area('b', 'review'), area('c', 'confirmed'), area('d', 'edit', { tables: 1 }), area('e', 'edit', { version: v('edit', 1, null, { ver: 1, st: 'done', rev: 2, startAt: '2026-12-01T09:00:00.000Z' }) })];
    expect(filterByWs(L, '').map((a) => a.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(filterByWs(L, 'todo').map((a) => a.id)).toEqual(['a']);
    expect(filterByWs(L, 'doing').map((a) => a.id)).toEqual(['d']);
    expect(filterByWs(L, 'done').map((a) => a.id)).toEqual(['e']);
    expect(filterByWs(L, 'review').map((a) => a.id)).toEqual(['b']);
    expect(filterByWs(L, 'confirmed').map((a) => a.id)).toEqual(['c']);
  });
  it('[BH-system-052] ?area=<id>&act=edit 만 창을 연다(move · off는 W1 밖)', () => {
    expect(readAct('?area=a1&act=edit')).toEqual({ area: 'a1', act: 'edit' });
    expect(readAct('?area=a1&act=move')).toEqual({ area: 'a1', act: 'move' });
    expect(readAct('?area=a1&act=off')).toEqual({ area: 'a1', act: 'off' });
    expect(readAct('?area=a1&act=purge')).toBeNull();
    expect(readAct('?act=edit')).toBeNull();
  });
});

describe('새 업무 영역', () => {
  it('[BH-system-010] 공백만 입력하면 비어 있는 것', () => {
    expect(canCreateName('')).toBe(false);
    expect(canCreateName('   ')).toBe(false);
    expect(canCreateName(' 산출물 ')).toBe(true);
  });
  it('[BH-system-015] 엑셀로 만들기 — 이름을 가지고, 비었으면 이름 없이', () => {
    expect(excelHref(' 산출물 관리 ')).toBe('/import-excel?name=%EC%82%B0%EC%B6%9C%EB%AC%BC+%EA%B4%80%EB%A6%AC');
    expect(excelHref('  ')).toBe('/import-excel');
  });
  it('[BH-system-011] 다음 화면 알림 문구', () => {
    expect(createdText('산출물')).toBe('업무 영역 ‘산출물’을(를) 만들었습니다 — v1 작업 버전');
  });
  it('[T-P2-407f D5] 목업 josa(app.js 118) — 한글이 아닌 끝 글자는 받침 없음으로(‘통합ERP가’)', () => {
    expect(josaM('통합ERP', '이/가')).toBe('통합ERP가');
    expect(josaM('요구사항관리', '이/가')).toBe('요구사항관리가');
    expect(josaM('회계팀', '이/가')).toBe('회계팀이');
  });
  it('조사 — 받침 있음/없음 · 한글 아님', () => {
    expect(josa('통합ERP', '이/가')).toBe('통합ERP이(가)');
    expect(josa('요구사항관리', '이/가')).toBe('요구사항관리가');
    expect(josa('인사', '을/를')).toBe('인사를');
    expect(josa('회계팀', '을/를')).toBe('회계팀을');
  });
});

describe('권한 — [+ 업무 영역](area.create) · ⋯ 영역 정보 수정(area.info), 9계정', () => {
  const sysOf = (code: string) => ({ code, name: code === 'ERP' ? '통합ERP' : '요구사항관리' });
  it('[BH-system-005][BH-system-006][BH-system-007] 모델러 · DA(담당) · Admin 보임 · 담당 밖 흐리게 + 이유 · 역할 없음 숨김', () => {
    expect(addAreaAccess(meOf('tmod'), sysOf('ERP'), TODAY)).toEqual({ state: 'show' });
    expect(addAreaAccess(meOf('tmodin'), sysOf('ERP'), TODAY)).toEqual({ state: 'show' });
    expect(addAreaAccess(meOf('tda'), sysOf('ERP'), TODAY)).toEqual({ state: 'show' });
    expect(addAreaAccess(meOf('tadm'), sysOf('RQMS'), TODAY)).toEqual({ state: 'show' });
    expect(addAreaAccess(meOf('tda'), sysOf('RQMS'), TODAY)).toEqual({ state: 'dim', reason: '내 담당 시스템에 요구사항관리가 없어 업무 영역을 만들 수 없습니다' });
    expect(addAreaAccess(meOf('tmodin'), sysOf('RQMS'), TODAY)).toEqual({ state: 'dim', reason: '내 담당 시스템에 요구사항관리가 없어 업무 영역을 만들 수 없습니다' });
    for (const id of ['tbiz', 'town', 'taud', 'tview']) expect(addAreaAccess(meOf(id), sysOf('ERP'), TODAY)).toEqual({ state: 'hidden' });
  });
  it('[BH-system-006] 기한이 지난 모델러는 흐리게 + 기한 이유(역할은 있음)', () => {
    const r = addAreaAccess(meOf('texp'), sysOf('ERP'), TODAY);
    expect(r.state).toBe('dim');
    expect(r.state === 'dim' && r.reason).toContain('사용 기한');
  });
  it('[BH-system-023][BH-system-024] 영역 정보 수정 — 모델러(담당) · Admin 보임, 모델러 담당 밖 흐리게 + 이유, DA · 업무 · 기관 · 감리 · 조회만 숨김(⋯ 없음)', () => {
    const erp = area('a');
    const rq = area('b', 'edit', { systemCode: 'RQMS' });
    expect(areaInfoAccess(meOf('tmod'), erp, TODAY)).toEqual({ state: 'show' });
    expect(areaInfoAccess(meOf('tadm'), rq, TODAY)).toEqual({ state: 'show' });
    expect(areaInfoAccess(meOf('tmodin'), rq, TODAY)).toEqual({ state: 'dim', reason: AREA_INFO_DENY });
    for (const id of ['tda', 'tbiz', 'town', 'taud', 'tview']) expect(areaInfoAccess(meOf(id), erp, TODAY)).toEqual({ state: 'hidden' });
  });
});

describe('영역 정보 수정', () => {
  it('[BH-system-027] 담당 후보 — (정하지 않음) + 지금 담당 + 나(편집 가능할 때) — 후보 목록 계약 없음(F-312)', () => {
    const me = meOf('tmod');
    expect(ownerOptions(null, me, true)).toEqual([
      { value: '', label: '(정하지 않음)' },
      { value: 'tmod', label: '시험 모델러(외주) (나)' },
    ]);
    expect(ownerOptions('kim', me, true).map((o) => o.value)).toEqual(['', 'kim', 'tmod']);
    expect(ownerOptions('tmod', me, true).map((o) => o.value)).toEqual(['', 'tmod']);
    expect(ownerOptions('kim', meOf('tadm'), false).map((o) => o.value)).toEqual(['', 'kim']);
    expect(ownerLabel('tmod', me)).toBe('시험 모델러(외주) (나)');
    expect(ownerLabel('kim', me)).toBe('kim');
  });
  it('[BH-system-030][BH-system-031] 바뀐 칸만 보낸다 — 바뀐 것 없음은 null, 이름은 앞뒤 공백 빼고', () => {
    const a = area('a', 'edit', { name: '인사', description: '설명', owner: 'kim' });
    expect(infoPatch(a, { name: ' 인사 ', description: '설명', owner: 'kim' })).toBeNull();
    expect(infoPatch(a, { name: '인사관리', description: '설명', owner: 'kim' })).toEqual({ name: '인사관리' });
    expect(infoPatch(a, { name: '인사', description: '새 설명', owner: '' })).toEqual({ description: '새 설명', owner: null });
  });
});

describe('오류 갈래 — areasCreate · areasUpdateInfo', () => {
  const err = (status: number, code: string, extra: Record<string, unknown> = {}) => ({ status, error: { code, message: '서버 문구. 원인. 다음', ...extra } as never });
  it('[BH-system-013] 403 FORBIDDEN_SCOPE · FORBIDDEN(만들기) → ‘이 시스템에 업무 영역을 만들 권한이 없습니다’ 토스트', () => {
    expect(areaFailure(err(403, 'FORBIDDEN_SCOPE'), 'create')).toEqual({ kind: 'toast', text: CREATE_DENY });
    expect(areaFailure(err(403, 'FORBIDDEN'), 'create')).toEqual({ kind: 'toast', text: CREATE_DENY });
  });
  it('[BH-system-032] 403(저장) → ‘이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)’', () => {
    expect(areaFailure(err(403, 'FORBIDDEN_SCOPE'), 'save')).toEqual({ kind: 'toast', text: AREA_INFO_DENY });
  });
  it('[BH-system-012][BH-system-026] 403 FORBIDDEN_STALE_PERMISSION → 권한 바뀜 안내', () => {
    expect(areaFailure(err(403, 'FORBIDDEN_STALE_PERMISSION'), 'create')).toEqual({ kind: 'toast', text: formatMessage('error.permission.changed') });
  });
  it('[BH-system-029] 409 이름 중복 → 이름 칸 오류', () => {
    expect(areaFailure(err(409, 'CONFLICT_DUPLICATE', { field: 'name' }), 'save')).toEqual({ kind: 'field', text: AREA_DUP });
    expect(areaFailure(err(409, 'CONFLICT_DUPLICATE'), 'create')).toEqual({ kind: 'field', text: AREA_DUP });
  });
  it('[BH-system-028] 400 이름 필수 → 이름 칸 ‘이름을 입력하세요’', () => {
    expect(areaFailure(err(400, 'VALIDATION_REQUIRED_INPUT', { field: 'name' }), 'save')).toEqual({ kind: 'field', text: NAME_REQUIRED });
  });
  it('409 rev 경합 → 최신 상태를 다시 불러오라는 안내', () => {
    expect(areaFailure(err(409, 'CONFLICT_STALE_REVISION'), 'save')).toEqual({ kind: 'toast', text: formatMessage('error.conflict.staleRevision') });
  });
  it('401 · 변경 전용 세션 → 세션 갈래', () => {
    expect(areaFailure(err(401, 'SESSION_EXPIRED'), 'save')).toEqual({ kind: 'session' });
    expect(areaFailure(err(403, 'SESSION_PASSWORD_CHANGE_REQUIRED'), 'create')).toEqual({ kind: 'session' });
  });
  it('네트워크 · 500 · 404 → §11.2 실패 문구', () => {
    const t = areaFailure(undefined, 'create');
    expect(t.kind === 'toast' && t.text.startsWith('만들지 않았습니다.')).toBe(true);
    const s = areaFailure(err(500, 'SERVER_INTERNAL'), 'save');
    expect(s.kind === 'toast' && s.text.startsWith('저장하지 않았습니다.')).toBe(true);
    const n = areaFailure(err(404, 'NOT_FOUND'), 'save');
    expect(n.kind === 'toast' && n.text.startsWith('저장하지 않았습니다.')).toBe(true);
  });
});

describe('담당 후보 · 무담당 경고(T-P2-G6F07)', () => {
  const u = (id: string, roles: Array<'modeler' | 'biz' | 'da' | 'owner' | 'admin' | 'auditor'>, systems: string[] | undefined, extra: Partial<{ status: string; org: string; name: string }> = {}) => ({
    id,
    name: extra.name ?? `이름-${id}`,
    org: extra.org ?? '',
    roles,
    ...(systems ? { systems } : {}),
    status: extra.status ?? 'active',
  });
  it('[BH-system-027][BH-system-014] 이 시스템을 편집할 수 있는 사용자 = model.edit(모델러 · 업무 담당자) · 그 시스템 담당 · 사용 중지 제외', () => {
    const list = [
      u('m1', ['modeler'], ['ERP']),
      u('m2', ['modeler'], ['RQ']),
      u('b1', ['biz'], ['ERP']),
      u('d1', ['da'], ['ERP']),
      u('a1', ['admin'], ['전체']),
      u('m3', ['modeler'], ['ERP'], { status: 'stopped' }),
      u('m4', ['modeler', 'da'], ['전체']),
    ];
    expect(editorsOf(list, 'ERP', TODAY).map((x) => x.id)).toEqual(['m1', 'b1', 'm4']);
    // 범위로 이미 거른 후보(cc 후보 — 담당 시스템 칸 없음)는 그 시스템 담당으로 본다
    expect(editorsOf([u('c1', ['modeler'], undefined), u('c2', ['owner'], undefined)], 'ERP', TODAY).map((x) => x.id)).toEqual(['c1']);
  });
  it('[BH-system-027] 후보 목록을 알면 ‘(정하지 않음)’ + 편집 가능한 사용자 전체(이름 · 소속) + 지금 담당(목록 밖이어도 값 유지)', () => {
    const me = meOf('tmod');
    const eds = [
      { id: 'tmod', name: '시험 모델러(외주)', org: '외주사' },
      { id: 'tmodin', name: '시험 모델러(내부)', org: '정보화팀' },
      { id: 'tbiz', name: '시험 업무 담당자', org: '' },
    ];
    expect(ownerOptions('old', me, true, eds)).toEqual([
      { value: '', label: '(정하지 않음)' },
      { value: 'tmod', label: '시험 모델러(외주) (나)' },
      { value: 'tmodin', label: '시험 모델러(내부) · 정보화팀' },
      { value: 'tbiz', label: '시험 업무 담당자' },
      { value: 'old', label: 'old' },
    ]);
    // 목록을 모르면(null) 예전처럼 지금 담당 + 나
    expect(ownerOptions('kim', me, true, null).map((o) => o.value)).toEqual(['', 'kim', 'tmod']);
    // 목록에 나가 없어도(cc 후보는 나를 뺌) 편집할 수 있으면 덧붙인다
    expect(ownerOptions(null, me, true, [eds[1]!]).map((o) => o.value)).toEqual(['', 'tmodin', 'tmod']);
  });
  it('[BH-system-014] 무담당 경고 문구(system.html 141 — 을/를)', () => {
    expect(noEditorText('통합ERP')).toBe('통합ERP을(를) 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다');
    expect(noEditorText('요구사항관리')).toBe('요구사항관리를 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다');
  });
});
