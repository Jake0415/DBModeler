// 엑셀 정의서 가져오기(SC-36a) 순수 규칙 — 파일 검사 · 이름 자동값 · 영역 이유 · 상태 배지 · 요약 · 아래 줄 · 문제 정렬 · 권한 판정 · 업로드 포트.
// 기준: docs/ux/mockups/import-excel.html(show 405 · foot 409 ~ 416 · ② 419 ~ 425 · counts 429 · preview 441 · readFile 777 ~ 779 · loadSheets 772) · 15-rbac 25줄.
import { describe, expect, it } from 'vitest';
import type { ImportIssue } from '@neodb/api-client';
import { meOf } from './fixtures';
import { area } from './catalogServer';
import { batchOf, issue, planOf, ptable } from './modelImportServer';
import {
  MAX_BYTES,
  T,
  areaReason,
  countsOf,
  createAccess,
  defaultAreaName,
  editAccess,
  failedText,
  fileProblem,
  fkCandLeft,
  footOf,
  issueBadge,
  navOf,
  sortIssues,
  stateBadges,
  stdEstView,
  summaryCards,
  tableCheck,
  tableDups,
  skipBasisOf,
  uploadFailText,
} from '../src/pages/import-excel/importRules';
import { uploadModelImport } from '../src/pages/import-excel/uploadPort';

const TODAY = '2026-12-03';

describe('① 파일 검사 · 이름', () => {
  it('[BH-import-excel-009][BH-import-excel-010] .xlsx만 · 10MB 경계 — 목업 778 · 779줄 문구', () => {
    expect(fileProblem({ name: '인사.csv', size: 10 })).toBe('‘인사.csv’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요');
    expect(fileProblem({ name: '인사.XLSX', size: MAX_BYTES })).toBe('');
    expect(fileProblem({ name: '큰.xlsx', size: MAX_BYTES + 1 })).toBe('‘큰.xlsx’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요');
    expect(MAX_BYTES).toBe(10 * 1024 * 1024);
  });

  it('[BH-import-excel-009][BH-import-excel-010] 서버 400 · 413도 같은 배너 문구', () => {
    expect(uploadFailText('a.xlsx', 'VALIDATION_FILE_TYPE')).toBe(fileProblem({ name: 'a.xlsx.bin', size: 1 }).replace('a.xlsx.bin', 'a.xlsx'));
    expect(uploadFailText('a.xlsx', 'VALIDATION_FILE_TOO_LARGE')).toBe('‘a.xlsx’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요');
    expect(uploadFailText('a.xlsx', 'OTHER')).toBe('');
  });

  it('[BH-import-excel-012] 읽기 실패(failed) — 파일 코드면 목업 해석 실패 문구, 그 밖은 서버 문제 문구', () => {
    expect(failedText('a.xlsx', 'FILE_UNREADABLE', null)).toBe('‘a.xlsx’은(는) 엑셀 파일로 읽을 수 없습니다 — .xlsx로 다시 저장해 올리세요');
    expect(failedText('a.xlsx', 'FILE_READ_TIMEOUT', null)).toContain('엑셀 파일로 읽을 수 없습니다');
    expect(failedText('a.xlsx', 'HEADER_MISSING', '필수 열 ‘컬럼 타입’이 없습니다 — 1행 머리글을 양식대로 두세요')).toBe('‘a.xlsx’ — 필수 열 ‘컬럼 타입’이 없습니다 — 1행 머리글을 양식대로 두세요');
    expect(failedText('a.xlsx', null, null)).toContain('엑셀 파일로 읽을 수 없습니다');
  });

  it('[BH-import-excel-014][BH-import-excel-079] 이름 자동값 — ?name= 우선 · .xlsx · 양식 · 검사결과 꼬리 떼기 · 40자 · 빈 이름이면 ‘엑셀 가져오기’', () => {
    expect(defaultAreaName('인사_양식.xlsx', null)).toBe('인사');
    expect(defaultAreaName('회계-검사결과.xlsx', null)).toBe('회계');
    expect(defaultAreaName('x.xlsx', '급여')).toBe('급여');
    expect(defaultAreaName('양식.xlsx', null)).toBe('엑셀 가져오기');
    expect(defaultAreaName(`${'가'.repeat(50)}.xlsx`, null)).toHaveLength(40);
  });
});

describe('단계 · 아래 줄 버튼', () => {
  it('[BH-import-excel-004][BH-import-excel-028] [이전]은 ① · ④ 숨김, [다음]은 ① · ④ 숨김, [취소]는 ④ 숨김 · ②의 [다음] 글자', () => {
    expect(navOf(1)).toEqual({ back: false, next: false, cancel: true, nextText: '가져오기' });
    expect(navOf(2)).toEqual({ back: true, next: true, cancel: true, nextText: '다음: 검사 · 미리보기' });
    expect(navOf(3)).toEqual({ back: true, next: true, cancel: true, nextText: '가져오기' });
    expect(navOf(4)).toEqual({ back: false, next: false, cancel: false, nextText: '가져오기' });
  });
});

describe('② 영역 이유', () => {
  it('[BH-import-excel-021] 결재 중 · 확정본 · 편집 권한 없음 · 보통', () => {
    expect(areaReason(area({ id: 'a', version: { ver: 2, state: 'review', baseVer: 1, rev: 1, work: null } }), true)).toBe('결재 중');
    expect(areaReason(area({ id: 'a', version: { ver: 2, state: 'confirmed', baseVer: 1, rev: 1, work: null } }), true)).toBe('확정본 — 새 작업 버전을 먼저 시작');
    expect(areaReason(area({ id: 'a' }), false)).toBe('편집 권한 없음');
    expect(areaReason(area({ id: 'a' }), true)).toBe('');
  });
});

describe('권한 — canUser 하나로(9계정)', () => {
  it('[BH-import-excel-060][BH-import-excel-062][F-014] model.edit: 역할 없음 숨김 · 담당 밖 흐리게 · tmod/tbiz 보임, area.create: tbiz 흐리게 + 이유', () => {
    const e = (id: string, sys = 'ERP') => editAccess(meOf(id), sys, TODAY);
    for (const id of ['tda', 'town', 'taud', 'tview', 'tadm']) expect(e(id).state, id).toBe('hidden');
    for (const id of ['tmod', 'tmodin', 'tbiz', 'tmulti']) expect(e(id).state, id).toBe('show');
    expect(e('tmod', 'RQMS')).toEqual({ state: 'dim', reason: T.noRole });
    expect(createAccess(meOf('tbiz'), 'ERP', TODAY)).toEqual({ state: 'dim', reason: T.noCreate });
    expect(createAccess(meOf('tmod'), 'ERP', TODAY).state).toBe('show');
    expect(createAccess(meOf('tmod'), 'RQMS', TODAY)).toEqual({ state: 'dim', reason: T.noCreate });
  });
});

const iss = (lv: ImportIssue['lv'], row: number, msg = `m${row}`, o: Partial<ImportIssue> = {}) => issue({ lv, row, msg, ...o });

describe('③ 요약 · 상태 · 아래 줄', () => {
  it('[BH-import-excel-049][UIR-05] 상태 배지 — 막는 오류 · 막힌 테이블 · 제외 · 건너뜀 · 경고만 · 문제 없음', () => {
    const b = (p: ReturnType<typeof planOf>, is: ImportIssue[] = []) => stateBadges(p.commitGate, countsOf(p, is)).map((x) => x.t);
    expect(b(planOf({ gate: 'blocked', summary: { blocking: 1 } }))).toEqual(['막는 오류 있음 — 가져올 수 없음']);
    expect(b(planOf({ gate: 'needChoice', summary: { excluded: 2 } }))).toEqual(['막힌 테이블 2 — 빼고 가져오기를 고르거나 고쳐 올리기']);
    expect(b(planOf({ summary: { excluded: 1, skipped: 2 } }))).toEqual(['제외 1 — 빼고 추가', '건너뜀 2']);
    expect(b(planOf({ summary: { skipped: 2 } }))).toEqual(['건너뜀 2 — 이미 있음']);
    expect(b(planOf({ summary: { warns: 3 } }))).toEqual(['경고만 있음']);
    expect(b(planOf())).toEqual(['문제 없음']);
  });

  it('[BH-import-excel-049][UIR-05] 요약 카드 — 등록 가능 · 건너뜀 · 제외(오류 · 중복) · 컬럼 · 만들 관계 · 막는 오류 · 경고, 막히면 등록 가능 0(전체 막힘)', () => {
    const p = planOf({ tables: [ptable({ phys: 'A' }), ptable({ phys: 'B', action: 'skip' }), ptable({ phys: 'C', action: 'exclude' })], summary: { ok: 1, skipped: 1, excluded: 1, errors: 1, dup: 0, columns: 2, relations: 1, warns: 2 } });
    // 컬럼 = 이미 있지 않은 테이블 전부(A 2 · 제외 C 2 — 건너뜀 B 빼고) = 4(목업 449 cols · F-1571, 서버 summary.columns 2와 다름)
    const cards = summaryCards(p.commitGate, countsOf(p, []));
    expect(cards.map((c) => `${c.k}=${c.v}${c.sub ? `(${c.sub})` : ''}`)).toEqual(['등록 가능=1', '건너뜀=1(이미 있음)', '제외=1(오류 1 · 중복 0)', '컬럼=4', '만들 관계=1', '막는 오류=0', '경고=2']);
    const blocked = planOf({ gate: 'needChoice', tables: [ptable({ phys: 'A' }), ptable({ phys: 'C', action: 'exclude' })], summary: { ok: 1, excluded: 1, errors: 2 } });
    const bc = summaryCards(blocked.commitGate, countsOf(blocked, []));
    expect(bc[0]).toMatchObject({ k: '등록 가능', v: 0, sub: '전체 막힘' });
    expect(bc.find((c) => c.k === '제외')).toMatchObject({ v: 2, sub: '오류 1 · 함께 막힘 1', cls: 'bad' });
    expect(bc.find((c) => c.k === '막는 오류')).toMatchObject({ v: 2, cls: 'bad' });
  });

  it('[BH-import-excel-060][BH-import-excel-061][BH-import-excel-062][BH-import-excel-063][BH-import-excel-086] 아래 줄 — 권한 · 막음 · 빈 · 새 영역 권한 · 통과 문구(목업 412 ~ 414줄)', () => {
    const f = (o: Partial<Parameters<typeof footOf>[0]> & { p: ReturnType<typeof planOf>; is?: ImportIssue[] }) =>
      footOf({ target: o.p.plan.target, gate: o.p.commitGate, c: countsOf(o.p, o.is ?? []), canEdit: o.canEdit ?? true, canCreate: o.canCreate ?? true, sysOff: o.sysOff ?? '' });
    expect(f({ p: planOf(), canEdit: false })).toEqual({ why: '모델러가 담당 시스템에서만 가져올 수 있습니다', text: '' });
    expect(f({ p: planOf({ gate: 'blocked', summary: { blocking: 2 } }) }).why).toBe('막는 오류 2건(파일 형식)을 엑셀에서 고친 뒤 다시 올리세요 — [검사 결과 표시된 엑셀 내려받기]로 위치를 확인할 수 있습니다');
    const sysIss = [iss('err', 3, 'x', { code: 'SYSTEM_TABLE_TAKEN', whole: true, tablePhys: 'EMP_M' })];
    expect(f({ p: planOf({ gate: 'blocked', summary: { blocking: 1 } }), is: sysIss }).why).toBe('같은 시스템 다른 업무 영역에 있는 테이블 물리명 1개 — 물리명은 시스템 안에서 유일해야 해서 이 파일은 가져올 수 없습니다. 엑셀에서 물리명을 바꾼 뒤 다시 올리세요');
    expect(f({ p: planOf({ gate: 'needChoice', summary: { excluded: 2 } }) }).why).toBe('막는 오류가 있는 테이블 2개 — 엑셀에서 고쳐 다시 올리거나, 위의 [막힌 테이블만 빼고 가져오기]를 고르세요');
    expect(f({ p: planOf({ gate: 'needChoice', summary: { errors: 3 } }) }).why).toBe('막는 오류가 있는 테이블 0개(오류 3건) — 엑셀에서 고쳐 다시 올리거나, 위의 [막힌 테이블만 빼고 가져오기]를 고르세요');
    expect(f({ p: planOf({ gate: 'empty', tables: [] }) }).why).toBe('가져올 테이블이 없습니다');
    expect(f({ p: planOf({ gate: 'empty', target: 'existing_area', tables: [ptable({ phys: 'A', action: 'skip' })], summary: { skipped: 1 } }) }).why).toBe('추가할 테이블이 없습니다 — 모두 이 시스템에 이미 있습니다');
    expect(f({ p: planOf({ gate: 'empty', target: 'existing_area', tables: [ptable({ phys: 'A', action: 'exclude' })], summary: { excluded: 1 } }) }).why).toBe('추가할 테이블이 없습니다 — 모두 이미 있거나 오류 · 중복으로 빠집니다');
    expect(f({ p: planOf(), canCreate: false }).why).toBe('업무 영역을 만들 권한이 없습니다');
    expect(f({ p: planOf({ target: 'existing_area' }), canCreate: false }).why).toBe('');
    expect(f({ p: planOf({ summary: { ok: 3, skipped: 1, excluded: 2, revived: 1, warns: 4 } }) })).toEqual({
      why: '',
      text: '이미 있는 테이블 1개는 건너뛰고, 막힌 테이블 2개는 빼고 3개를 추가합니다(그중 지운 테이블 1개는 원래 엔터티로 되살림) · 경고 4건은 표시만 하고 가져옵니다',
    });
    expect(f({ p: planOf() }).text).toBe('2개를 추가합니다');
    expect(f({ p: planOf(), sysOff: '이 시스템(통합ERP)은 사용 중지됨 — 가져올 수 없습니다' }).why).toBe('이 시스템(통합ERP)은 사용 중지됨 — 가져올 수 없습니다');
  });

  it('[BH-import-excel-052] 문제 정렬 — 오류 → 오류 · 제외 → 건너뜀 → 경고, 같은 구분은 행 순 · 구분 배지(막힘이 아니면 오류 = 오류 · 제외)', () => {
    const sorted = sortIssues([iss('warn', 2), iss('skip', 9), iss('err', 7), iss('excluded', 1), iss('err', 3)]);
    expect(sorted.map((x) => `${x.lv}${x.row}`)).toEqual(['err3', 'err7', 'excluded1', 'skip9', 'warn2']);
    expect(issueBadge('err', true)).toEqual({ t: '오류', cls: 'b-danger' });
    expect(issueBadge('err', false)).toEqual({ t: '오류 · 제외', cls: 'b-danger' });
    expect(issueBadge('excluded', true)).toEqual({ t: '오류 · 제외', cls: 'b-danger' });
    expect(issueBadge('skip', false)).toEqual({ t: '건너뜀', cls: '' });
    expect(issueBadge('warn', false)).toEqual({ t: '경고', cls: 'b-warning' });
  });

  it('[BH-import-excel-054][BH-import-excel-094][BH-import-excel-093] 테이블 점검 배지', () => {
    expect(tableCheck(ptable({ phys: 'A', action: 'skip' }), false, true)).toEqual({ t: '건너뜀 — 이미 있음', cls: '' });
    expect(tableCheck(ptable({ phys: 'A', action: 'exclude' }), true, true)).toEqual({ t: '오류 — 등록 불가', cls: 'b-danger' });
    expect(tableCheck(ptable({ phys: 'A', action: 'exclude' }), false, true)).toEqual({ t: '오류 — 제외', cls: 'b-danger' });
    expect(tableCheck(ptable({ phys: 'A', action: 'revive', revive: { entityId: 'e', source: 'deleted', ver: null }, reviveChoice: 'revive' }), false, true)).toEqual({ t: '되살림 — 지운 테이블', cls: 'b-info' });
    expect(tableCheck(ptable({ phys: 'A', action: 'revive', revive: { entityId: 'e', source: 'confirmed', ver: 2 }, reviveChoice: 'revive' }), false, true)).toEqual({ t: '되살림 — v2 확정본에 있음', cls: 'b-info' });
    expect(tableCheck(ptable({ phys: 'A', action: 'add', revive: { entityId: 'e', source: 'deleted', ver: null }, reviveChoice: 'new' }), false, true)).toEqual({ t: '새로 추가 — DROP/CREATE 주의', cls: 'b-warning' });
    expect(tableCheck(ptable({ phys: 'A' }), false, true)).toEqual({ t: '정상', cls: 'b-success' });
    expect(tableCheck(ptable({ phys: 'A' }), false, false)).toEqual({ t: 'PK 없음', cls: 'b-warning' });
  });

  it('[BH-import-excel-080][BH-import-excel-082] 중복으로 빠진 테이블 — ‘중복 — 등록 불가|제외’ + 근거 문구(목업 471줄 · 339 · 341 · 353줄 t.dups)', () => {
    const list = [
      iss('err', 2, '엔터티명 부서 — 2행 · 3행 중복(논리명 일치 · A / B)', { n: 1, code: 'DUP_ENTITY_NAME' }),
      iss('err', 4, '필수 칸이 비어 있습니다', { n: 2, code: 'REQUIRED_CELL_EMPTY' }),
      iss('err', 5, '‘A’와 ‘a’가 대소문자만 다릅니다', { n: 3, code: 'CASE_ONLY_DIFF', params: { a: '‘A’와', b: '‘a’가' } }),
      iss('err', 6, '‘A’은 같은 시스템 다른 업무 영역(X)에 있습니다', { n: 4, code: 'SYSTEM_TABLE_TAKEN', params: { table: 'A', where: 'X' } }),
      iss('err', 7, '속성명 사원.번호 — 7행 · 8행 중복(논리명 일치 · X / Y)', { n: 5, code: 'DUP_ATTR_NAME' }),
    ];
    const t = ptable({ phys: 'A', action: 'exclude', issues: [5, 1, 2, 3, 4] });
    const dups = tableDups(t, list);
    expect(dups).toEqual([
      '엔터티명 부서 — 2행 · 3행 중복(논리명 일치 · A / B)',
      // TP4109f-03 — 목업 341 · 353줄 테이블 탭의 짧은 근거
      '대소문자만 다른 테이블명 A / a',
      '테이블명 A — 같은 시스템 다른 업무 영역에 있음',
      '속성명 사원.번호 — 7행 · 8행 중복(논리명 일치 · X / Y)',
    ]);
    expect(tableCheck(t, true, true, dups)).toEqual({ t: '중복 — 등록 불가', cls: 'b-danger' });
    expect(tableCheck(t, false, true, dups)).toEqual({ t: '중복 — 제외', cls: 'b-danger' });
    // 중복 아닌 오류만 — 그대로 ‘오류’
    const e = ptable({ phys: 'B', action: 'exclude', issues: [2] });
    expect(tableDups(e, list)).toEqual([]);
    expect(tableCheck(e, true, true, tableDups(e, list))).toEqual({ t: '오류 — 등록 불가', cls: 'b-danger' });
    // 건너뜀 근거(목업 470줄 — ‘<영역> › <엔터티> <물리명> — <근거>’ 줄마다) — 계획 문제 EXISTING_SKIPPED의 where에서
    const H = '열람 권한 밖의 업무 영역에 같은 이름이 있습니다';
    const sk = [
      iss('skip', 3, 'x', { n: 7, code: 'EXISTING_SKIPPED', params: { table: 'S', name: '사원', where: `대상 › 사원(가) S_M(물리명 일치 · 논리명 일치), ${H}, 대상 확정본 v2 › 사원 S_M(논리명 일치 — 빈 논리명은 물리명으로 저장)` } }),
    ];
    expect(skipBasisOf(ptable({ phys: 'S', action: 'skip', issues: [7] }), sk)).toEqual([
      '대상 › 사원(가) S_M — 물리명 일치 · 논리명 일치',
      H,
      '대상 확정본 v2 › 사원 S_M — 논리명 일치 — 빈 논리명은 물리명으로 저장',
    ]);
    expect(skipBasisOf(ptable({ phys: 'S', action: 'skip', issues: [] }), sk)).toEqual([]);
    // F-1407 — params.matches(구조화 값)가 있으면 한 항목씩: 이름 안의 쉼표 · ‘(물리명 일치)’ · 숨김 안내 문구를 그대로 둔다(where는 보지 않음)
    const mk = [
      iss('skip', 3, 'x', { n: 8, code: 'EXISTING_SKIPPED', params: { table: 'S', name: '사원', where: '깨진 문자열(물리명 일치), 무시', matches: [
        { area: '대상, 둘(물리명 일치)', entity: '사원, 갑(물리명 일치)', table: 'S_M', why: '물리명 일치', hidden: false },
        { area: `${H} 팀`, entity: `${H}, 을`, table: '', why: '논리명 일치 — 빈 논리명은 물리명으로 저장', hidden: false },
        { area: '', entity: '', table: '', why: '', hidden: true },
      ] } }),
    ];
    expect(skipBasisOf(ptable({ phys: 'S', action: 'skip', issues: [8] }), mk)).toEqual([
      '대상, 둘(물리명 일치) › 사원, 갑(물리명 일치) S_M — 물리명 일치',
      `${H} 팀 › ${H}, 을 — 논리명 일치 — 빈 논리명은 물리명으로 저장`,
      H,
    ]);
    // matches가 비었거나 모양이 틀리면 where 해석으로(옛 응답 뒤 호환)
    const bad = [iss('skip', 3, 'x', { n: 9, code: 'EXISTING_SKIPPED', params: { table: 'S', where: '대상 › 사원 S_M(물리명 일치)', matches: [{ area: 1 }] } })];
    expect(skipBasisOf(ptable({ phys: 'S', action: 'skip', issues: [9] }), bad)).toEqual(['대상 › 사원 S_M — 물리명 일치']);
    // 건너뜀(이미 있음)은 중복 문구가 있어도 건너뜀
    expect(tableCheck(ptable({ phys: 'C', action: 'skip', issues: [1] }), true, true, ['x'])).toEqual({ t: '건너뜀 — 이미 있음', cls: '' });
  });
});

describe('업로드 포트(F-435 — api-client FormData 통과 전)', () => {
  it('[SC-36a][UIR-04] 같은 출처 fetch + FormData(필드 먼저 · 파일 끝) · Idempotency-Key · 202 = 묶음, 오류 = toApiError', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const okFetch: typeof fetch = async (input, init = {}) => {
      seen.push({ url: String(input), init });
      return new Response(JSON.stringify(batchOf({ id: 'imp-9' })), { status: 202 });
    };
    const file = new File(['PK'], '인사.xlsx');
    const r = await uploadModelImport({ system: 'ERP', file, target: 'new_area', areaName: '인사', idempotencyKey: 'k1' }, okFetch);
    expect(r.ok && r.data.id).toBe('imp-9');
    expect(seen[0]!.url).toBe('/api/v1/systems/ERP/model-imports');
    expect(seen[0]!.init.method).toBe('POST');
    expect(seen[0]!.init.credentials).toBe('same-origin');
    expect(new Headers(seen[0]!.init.headers).get('idempotency-key')).toBe('k1');
    expect(new Headers(seen[0]!.init.headers).get('content-type')).toBeNull();
    const keys: string[] = [];
    (seen[0]!.init.body as FormData).forEach((_v, k) => keys.push(k));
    expect(keys).toEqual(['target', 'areaName', 'file']);

    const bad: typeof fetch = async () => new Response(JSON.stringify({ code: 'VALIDATION_FILE_TOO_LARGE', message: '올리지 않았습니다. 파일이 너무 큽니다. 줄여서 올리세요' }), { status: 413 });
    const r2 = await uploadModelImport({ system: 'ERP', file, target: 'existing_area', areaId: 'e_hr', idempotencyKey: 'k2' }, bad);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect([r2.status, r2.error.code]).toEqual([413, 'VALIDATION_FILE_TOO_LARGE']);
    const net: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    const r3 = await uploadModelImport({ system: 'ERP', file, target: 'new_area', areaName: 'x', idempotencyKey: 'k3' }, net);
    expect(r3.ok ? 0 : r3.status).toBe(0);
  });
  it('[F-444] 헤더 뒤 본문 전송이 끊기면(res.text 예외) 네트워크 결과(status 0 · reason network)로 — 같은 키 재시도 경로', async () => {
    const file = new File(['PK'], '인사.xlsx');
    const cut: typeof fetch = async () => {
      const body = new ReadableStream({
        start(c) {
          c.error(new TypeError('network error'));
        },
      });
      return new Response(body, { status: 202 });
    };
    const r = await uploadModelImport({ system: 'ERP', file, target: 'new_area', areaName: '인사', idempotencyKey: 'k4' }, cut);
    expect(r.ok).toBe(false);
    if (!r.ok) expect([r.status, r.error.code, (r.error.detail as { reason?: string }).reason]).toEqual([0, 'SERVER_INTERNAL', 'network']);
  });
});

describe('fkCandLeft — 관계 없는 FK 후보 컬럼 수(목업 import-excel build cand 602줄)', () => {
  const withCand = (p: ReturnType<typeof planOf>, cands: Record<string, Record<string, { table: string; column: string | null }>>) => {
    for (const t of p.draft.tables) for (const c of t.columns) c.fkCand = cands[t.phys]?.[c.phys] ?? null;
    return p;
  };
  it('[BH-import-excel-073] 가져온 테이블(추가 · 되살림)의 참조 열 중 만들 관계(new · take)가 덮지 않은 것만 센다', () => {
    const p = withCand(
      planOf({
        tables: [ptable({ phys: 'EMP_M' }), ptable({ phys: 'DEPT_M', action: 'revive' }), ptable({ phys: 'OLD_M', action: 'skip' })],
        relations: [{ child: 'EMP_M', columns: [{ col: 'NM', parentCol: 'DEPT_M_ID' }], parentAreaId: null, parentEntityId: null, parentKind: 'file', parentPhys: 'DEPT_M', status: 'new', take: true }],
      }),
      {
        EMP_M: { NM: { table: 'DEPT_M', column: 'DEPT_M_ID' }, EMP_M_ID: { table: 'CUST_M', column: null } },
        DEPT_M: { NM: { table: 'X_M', column: 'X_ID' } },
        OLD_M: { NM: { table: 'EMP_M', column: 'EMP_M_ID' } },
      },
    );
    // OLD_M(건너뜀)의 후보 · EMP_M.NM(관계로 덮임)은 빼고 EMP_M.EMP_M_ID · DEPT_M.NM = 2
    expect(fkCandLeft(p)).toBe(2);
  });
  it('[BH-import-excel-073] 관계가 다른 영역 참조로 안 잡히면(take false) · 건너뜀(skip)이면 여전히 후보 — 대소문자는 가리지 않음', () => {
    const p = withCand(
      planOf({
        tables: [ptable({ phys: 'EMP_M' })],
        relations: [
          { child: 'emp_m', columns: [{ col: 'nm', parentCol: 'X' }], parentAreaId: 'z', parentEntityId: 'e', parentKind: 'other', parentPhys: 'X_M', status: 'new', take: false },
          { child: 'EMP_M', columns: [{ col: 'EMP_M_ID', parentCol: 'X' }], parentAreaId: null, parentEntityId: null, parentKind: 'file', parentPhys: 'X_M', status: 'skip', take: true },
        ],
      }),
      { EMP_M: { NM: { table: 'X_M', column: 'X' }, EMP_M_ID: { table: 'X_M', column: 'X' } } },
    );
    expect(fkCandLeft(p)).toBe(2);
    p.plan.relations[0]!.take = true;
    expect(fkCandLeft(p)).toBe(1);
  });
  it('[BH-import-excel-073] 참조 열이 없으면 0', () => {
    expect(fkCandLeft(planOf())).toBe(0);
  });
});

describe('[BH-import-excel-090] 사전 기준 표준 예상 띠(목업 import-excel.html 486 ~ 493 drawStd)', () => {
  const est = { cols: 3, term: 1, comb: 1, unreg: 1, unregWords: ['빙글'], pend: 0 };
  it('막는 오류로 멈춘 계획은 ‘막힘(가져올 컬럼 0개)’, 값이 없거나 가져올 컬럼이 0이면 띠 없음', () => {
    expect(stdEstView(est, true)).toEqual({ kind: 'stop' });
    expect(stdEstView(undefined, false)).toBeNull();
    expect(stdEstView({ ...est, cols: 0 }, false)).toBeNull();
  });
  it('표준률 = 사전 용어 수 / 가져올 컬럼(반올림) · 50% 미만이면 경고 · 미등록 단어는 앞 5개 + 넘으면 ‘ …’', () => {
    expect(stdEstView(est, false)).toEqual({ kind: 'est', rate: 33, low: true, cols: 3, term: 1, comb: 1, unreg: 1, words: '빙글', more: false, pend: 0 });
    const many = stdEstView({ cols: 4, term: 2, comb: 0, unreg: 7, unregWords: ['가', '나', '다', '라', '마'], pend: 2 }, false);
    expect(many).toMatchObject({ rate: 50, low: false, words: '가, 나, 다, 라, 마', more: true, pend: 2 });
  });
});
