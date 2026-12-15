// @vitest-environment jsdom
// 엑셀 정의서 가져오기 화면(SC-36a, /import-excel) — 올리기 → 읽기 진행 → 가져올 위치 → 검사 · 미리보기 → 반영 → 완료 · 가져오기 취소.
// 가짜 서버(modelImportServer.ts)로 응답만 정한다. 기준: docs/ux/mockups/import-excel.html · docs/ux/26-erd-excel-import.md §2 · §3 · §8.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Area } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { fakeImports, histEntry, issue, planOf, ptable, sentOp, uploadFetch, xlsx, type FakeImports } from './modelImportServer';
import { formatMessage } from '@neodb/domain';
import { IMPORT_NEED, IMPORT_WHAT, T } from '../src/pages/import-excel/importRules';
import { forbiddenPath } from '../src/session/authRedirect';

const AREAS: Area[] = [
  area({ id: 'e_hr', name: '인사관리' }),
  area({ id: 'e_fin', name: '재무회계', version: { ver: 2, state: 'review', baseVer: 1, rev: 1, work: null } }),
  area({ id: 'e_conf', name: '구매', version: { ver: 3, state: 'confirmed', baseVer: 2, rev: 1, work: null } }),
];

function setup(meId = 'tmod', o: { path?: string; areas?: Area[]; prep?: (f: FakeImports) => void } = {}) {
  const cat = fakeCatalog(meOf(meId), [sys({ code: 'ERP', name: '통합ERP' }), sys({ code: 'RQMS', name: '요구사항관리' })], o.areas ?? AREAS);
  const imp = fakeImports(cat.responder);
  o.prep?.(imp);
  vi.stubGlobal('fetch', uploadFetch(imp.responder));
  const r = renderApp(o.path ?? '/import-excel?system=ERP', imp.responder);
  return { cat, imp, r };
}

const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const location = () => screen.getByTestId('location').textContent;
async function pick(f: File) {
  const input = await findEl<HTMLInputElement>('#xi-file');
  Object.defineProperty(input, 'files', { value: [f], configurable: true });
  fireEvent.change(input);
}
const stepNow = () => $('#steps [aria-current="step"]')?.textContent ?? '';
const next = () => fireEvent.click($('#xi-next')!);
/** ① 파일 → ② [다음] → ③ 미리보기까지 */
async function toPreview(f = xlsx()) {
  await pick(f);
  await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
  next();
  await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
  await findEl('#xi-sum .k');
}
const tabs = () => [...document.querySelectorAll('#xi-tabs [role="tab"]')].map((t) => t.textContent);
const rows = (sel: string) => [...document.querySelectorAll(`${sel} tr`)].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? ''));

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('틀 · 머리 · 단계', () => {
  it('[SC-36a][BH-import-excel-001][BH-import-excel-003] 경로 = 현재 시스템 이름(/system?system=) · 제목 · 탭 제목 · 형식 전환 · 단계 4개 중 ① aria-current', async () => {
    setup();
    const crumb = await findEl<HTMLAnchorElement>('#xi-crumb');
    await waitFor(() => expect(crumb.textContent).toBe('통합ERP'));
    expect(crumb.getAttribute('href')).toBe('/system?system=ERP');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('모델 엑셀 가져오기(정의서)');
    expect(document.title).toBe('모델 엑셀 가져오기(정의서) · NeoDB');
    const seg = screen.getByRole('group', { name: '가져올 형식' });
    expect(within(seg).getByRole('button', { name: '모델 엑셀(정의서)' }).getAttribute('aria-pressed')).toBe('true');
    expect([...document.querySelectorAll('#steps .step')].map((s) => s.textContent)).toEqual(['1파일', '2가져올 위치', '3검사 · 미리보기', '4완료']);
    expect(stepNow()).toBe('1파일');
    fireEvent.click($('#to-ddl')!);
    await waitFor(() => expect(location()).toBe('/import'));
  });

  it('[BH-import-excel-004] [취소] = 모델(들어온 영역이면 ?area=) · ①에서 [이전] · [다음] 숨김', async () => {
    setup('tmod', { path: '/import-excel?system=ERP&area=e_hr' });
    const c = await findEl<HTMLAnchorElement>('#xi-cancel');
    expect(c.getAttribute('href')).toBe('/model?area=e_hr');
    expect($('#xi-back')!.hidden).toBe(true);
    expect($('#xi-next')!.hidden).toBe(true);
  });
});

describe('① 올리기', () => {
  it('[BH-import-excel-009][BH-import-excel-010] .xlsx 아님 · 10MB 넘음 → 오류 배너, 단계 그대로 · 업로드 없음', async () => {
    const { imp } = setup();
    await pick(new File(['a'], '인사.csv'));
    expect((await findEl('#xi-ferr')).textContent).toContain('‘인사.csv’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요');
    expect($('#xi-ferr')!.hidden).toBe(false);
    await pick(xlsx('큰.xlsx', 10 * 1024 * 1024 + 1));
    await waitFor(() => expect($('#xi-ferr')!.textContent).toContain('‘큰.xlsx’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요'));
    expect(stepNow()).toContain('파일');
    expect(imp.uploads).toHaveLength(0);
  });

  it('[BH-import-excel-007][BH-import-excel-014][BH-import-excel-003] 클릭 · Enter · Space = 파일 고르기(.xlsx만) → ② 제목 옆 파일 이름 · 이름 자동값 · 제목 초점', async () => {
    setup();
    const drop = await findEl('#xi-drop');
    const input = $<HTMLInputElement>('#xi-file')!;
    expect(input.getAttribute('accept')).toBe('.xlsx');
    const click = vi.spyOn(input, 'click').mockImplementation(() => {});
    fireEvent.click(drop);
    fireEvent.keyDown(drop, { key: 'Enter' });
    fireEvent.keyDown(drop, { key: ' ' });
    expect(click).toHaveBeenCalledTimes(3);
    await pick(xlsx('인사_양식.xlsx'));
    await waitFor(() => expect(stepNow()).toBe('2가져올 위치'));
    expect($('#steps .step.done')?.textContent).toContain('파일');
    expect($('#xi-file-nm2')!.textContent).toBe('— 인사_양식.xlsx');
    expect($<HTMLInputElement>('#xi-new')!.value).toBe('인사');
    await waitFor(() => expect(document.activeElement?.textContent).toContain('어디로 가져올까요?'));
    expect($('#xi-next')!.textContent).toBe('다음: 검사 · 미리보기');
  });

  it('[BH-import-excel-008] 끌어 오는 동안 강조 · 벗어나면 해제 · 놓으면 첫 파일을 읽는다', async () => {
    setup();
    const drop = await findEl('#xi-drop');
    fireEvent.dragOver(drop);
    expect(drop.classList.contains('over')).toBe(true);
    fireEvent.dragLeave(drop);
    expect(drop.classList.contains('over')).toBe(false);
    fireEvent.drop(drop, { dataTransfer: { files: [xlsx('회계.xlsx'), xlsx('b.xlsx')] } });
    await waitFor(() => expect($('#xi-file-nm2')!.textContent).toBe('— 회계.xlsx'));
  });

  it('[BH-import-excel-079] ?name= 이 있으면 새 업무 영역 이름 = 그 값(파일을 읽어도 유지)', async () => {
    setup('tmod', { path: '/import-excel?system=ERP&name=%EA%B8%89%EC%97%AC' });
    await pick(xlsx('인사.xlsx'));
    await waitFor(() => expect($<HTMLInputElement>('#xi-new')!.value).toBe('급여'));
    expect($<HTMLInputElement>('#xi-dst-new')!.checked).toBe(true);
  });
});

describe('② 가져올 위치 · 업로드 · 읽기 진행', () => {
  it('[BH-import-excel-020][BH-import-excel-021] 기존 영역 목록 = 이름 · v버전, 결재 중 · 확정본 흐리게 + (이유) · 추가만 안내', async () => {
    setup();
    await pick(xlsx());
    const sel = await findEl<HTMLSelectElement>('#xi-area');
    const opts = [...sel.options].map((o) => [o.textContent, o.disabled]);
    expect(opts).toEqual([
      ['인사관리 · v1', false],
      ['재무회계 · v2 (결재 중)', true],
      ['구매 · v3 (확정본 — 새 작업 버전을 먼저 시작)', true],
    ]);
    expect($('#xi-cur-f')!.hidden).toBe(true);
    fireEvent.click($('#xi-dst-cur')!);
    await waitFor(() => expect($('#xi-cur-f')!.hidden).toBe(false));
    expect($('#xi-new-f')!.hidden).toBe(true);
    expect($('#xi-mode-add')!.textContent).toBe(`추가만 — ${T.addOnly}`);
  });

  it('[BH-import-excel-022] 들어온 영역이 결재 중이면 경고 띠', async () => {
    setup('tmod', { path: '/import-excel?system=ERP&area=e_fin' });
    await pick(xlsx());
    expect((await findEl('#xi-from-lock')).textContent).toBe('들어온 영역 ‘재무회계’은(는) 결재 중이라 올릴 수 없습니다 — 새 업무 영역이나 다른 영역을 고르세요');
  });

  it('[BH-import-excel-023] 편집할 수 있는 영역이 없으면 ‘기존 업무 영역’ 흐리게 + 이유', async () => {
    setup('tmod', { areas: [AREAS[1]!] });
    await pick(xlsx());
    const r = await findEl<HTMLInputElement>('#xi-dst-cur');
    expect(r.disabled).toBe(true);
    expect($('#xi-area-e')!.textContent).toBe(T.noEditable);
  });

  it('[BH-import-excel-024][BH-import-excel-025] 빈 이름 · 같은 이름(목록 · 서버 409) → 칸 오류 · 초점 · 단계 그대로', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.queue.upload = [{ status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '만들지 않았습니다. 같은 이름이 있습니다. 다른 이름을 쓰세요', field: 'areaName' } }]) });
    await pick(xlsx());
    const name = await findEl<HTMLInputElement>('#xi-new');
    fireEvent.change(name, { target: { value: '  ' } });
    next();
    await waitFor(() => expect($('#xi-new-e')!.textContent).toBe(T.nameRequired));
    expect(name.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(name));
    fireEvent.change(name, { target: { value: '인사관리' } });
    next();
    await waitFor(() => expect($('#xi-new-e')!.textContent).toBe(T.nameDup));
    expect(imp.uploads).toHaveLength(0);
    fireEvent.change(name, { target: { value: '보관된이름' } });
    next();
    await waitFor(() => expect($('#xi-new-e')!.textContent).toBe(T.nameDup));
    expect(imp.uploads).toHaveLength(1);
    expect(stepNow()).toContain('가져올 위치');
  });

  it('[BH-import-excel-026] 기존 영역을 지금 못 올림(서버 LOCK_HELD) → 영역 칸 오류 · 초점', async () => {
    setup('tmod', { prep: (f) => (f.queue.upload = [{ status: 409, body: { code: 'LOCK_HELD', message: '올리지 않았습니다. 결재 중입니다. 결재가 끝난 뒤 하세요' } }]) });
    await pick(xlsx());
    fireEvent.click(await findEl('#xi-dst-cur'));
    next();
    await waitFor(() => expect($('#xi-area-e')!.textContent).toBe(T.areaLocked));
    await waitFor(() => expect(document.activeElement).toBe($('#xi-area')));
  });

  it('[UIR-04][BH-import-excel-011][SC-36a] [다음] = 업로드(대상과 함께) → 읽는 중 진행률(약 1초 간격, 화면 멈춤 없음) → ready면 ③', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.readsLeft = 1) });
    await pick(xlsx('인사_양식.xlsx'));
    next();
    await waitFor(() => expect($('#xi-foot')!.textContent).toBe('‘인사_양식.xlsx’ 읽는 중… 40%'));
    expect($<HTMLProgressElement>('#xi-prog')!.value).toBe(40);
    expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(true);
    expect(imp.uploads[0]!.fields).toEqual({ target: 'new_area', areaName: '인사' });
    expect(imp.uploads[0]!.fileName).toBe('인사_양식.xlsx');
    expect(imp.uploads[0]!.key).toBeTruthy();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'), { timeout: 3000 });
    expect(sentOp(imp, 'get').length).toBeGreaterThanOrEqual(2);
    await waitFor(() => expect(document.activeElement?.id).toBe('xi-h3'));
    expect($('#xi-dst-line')!.textContent).toBe('인사_양식.xlsx → 새 업무 영역 ‘인사’');
  });

  it('[BH-import-excel-012][F-026] 읽기 실패(failed) → ①로 돌아가 오류 배너(파일 코드 = 목업 문구, 그 밖 = 서버 문제 문구)', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.failCode = 'FILE_UNREADABLE') });
    await pick(xlsx('깨짐.xlsx'));
    next();
    await waitFor(() => expect(stepNow()).toContain('파일'));
    expect($('#xi-ferr')!.textContent).toContain('‘깨짐.xlsx’은(는) 엑셀 파일로 읽을 수 없습니다 — .xlsx로 다시 저장해 올리세요');
    imp.failCode = 'HEADER_MISSING';
    imp.issues = [issue({ lv: 'err', whole: true, code: 'HEADER_MISSING', msg: '필수 열 ‘컬럼 타입’이 없습니다 — 1행 머리글을 양식대로 두세요' })];
    await pick(xlsx('머리.xlsx'));
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect($('#xi-ferr')!.textContent).toContain('‘머리.xlsx’ — 필수 열 ‘컬럼 타입’이 없습니다 — 1행 머리글을 양식대로 두세요'));
  });

  it('[BH-import-excel-011][BH-import-excel-028] 읽는 사이 [이전] → 다른 파일 → 앞 묶음은 버림(discard) · 늦게 끝난 앞 묶음 결과는 쓰지 않음', async () => {
    const { imp } = setup('tmod', { prep: (f) => ((f.readsLeft = 50), (f.nextIds = ['imp-old', 'imp-new'])) });
    await pick(xlsx('앞.xlsx'));
    next();
    await waitFor(() => expect($('#xi-foot')!.textContent).toContain('‘앞.xlsx’ 읽는 중…'));
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('파일'));
    imp.readsLeft = 0;
    await pick(xlsx('뒤.xlsx'));
    await waitFor(() => expect(sentOp(imp, 'discard').map((s) => s.id)).toEqual(['imp-old']));
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    expect($('#xi-dst-line')!.textContent).toContain('뒤.xlsx');
    expect(imp.uploads.map((u) => u.fileName)).toEqual(['앞.xlsx', '뒤.xlsx']);
  });

  it('[BH-import-excel-028] ③ [이전] → ② 대상 바꾸기 → [다음] = UpdateChoices(If-Match rev · 대상) — 다시 올리지 않음', async () => {
    const { imp } = setup();
    await toPreview();
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    fireEvent.click($('#xi-dst-cur')!);
    imp.plan = planOf({ target: 'existing_area', areaId: 'e_hr' });
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    const put = sentOp(imp, 'choices');
    expect(put).toHaveLength(1);
    expect(put[0]!.ifMatch).toBe('2');
    expect(put[0]!.body).toMatchObject({ target: 'existing_area', areaId: 'e_hr', choices: { skipBlocked: false } });
    expect(imp.uploads).toHaveLength(1);
    await waitFor(() => expect(tabs()).toContain('추가 계획'));
  });
});

describe('③ 검사 · 미리보기', () => {
  const RULE_MSGS = [
    issue({ lv: 'err', row: 5, col: '테이블 물리명', code: 'TABLE_NAME_NOT_REPEATED', msg: '테이블 물리명은 모든 행에 반복해서 씁니다' }),
    issue({ lv: 'err', row: 6, col: '컬럼 물리명', code: 'DUP_COLUMN_NAME', msg: '컬럼명 EMP_M.EMP_NO — 6행 · 7행 중복(물리명 일치)' }),
    issue({ lv: 'err', row: 8, col: '테이블 물리명', code: 'CASE_ONLY_DIFF', msg: '‘EMP_M’과 ‘emp_m’이 대소문자만 다릅니다' }),
    issue({ lv: 'err', row: 9, col: '테이블 물리명', code: 'DUP_TABLE_NAME', msg: '테이블명 DEPT_M — 9행 · 12행 중복(물리명 일치)' }),
    issue({ lv: 'err', row: 10, col: '컬럼 논리명', code: 'REQUIRED_CELL_EMPTY', msg: '컬럼 논리명이 비어 있습니다' }),
    issue({ lv: 'err', row: 11, col: '컬럼 물리명', code: 'REQUIRED_CELL_EMPTY', msg: '컬럼 물리명이 비어 있습니다' }),
    issue({ lv: 'err', row: 0, whole: true, code: 'NO_DATA', msg: '테이블 데이터가 없습니다 — ‘테이블 설계’ 시트에 한 행 이상 쓰세요', sheet: '' }),
    issue({ lv: 'err', row: 3, whole: true, code: 'SYSTEM_TABLE_TAKEN', msg: '‘EMP_M’은 같은 시스템 다른 업무 영역(인사 › 사원)에 있습니다.', tablePhys: 'EMP_M' }),
    issue({ lv: 'warn', row: 1, sheet: '인덱스', code: 'SHEET_INDEX_SKIPPED', msg: '인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요' }),
    issue({ lv: 'warn', row: 1, code: 'LEGACY_TEMPLATE', msg: '예전 양식으로 읽었습니다 — 테이블 물리명이 빈 행은 바로 위 테이블에 붙습니다. 표준용어 · 원천 열은 가져오지 않습니다' }),
    issue({ lv: 'warn', row: 13, col: '테이블 논리명', code: 'TABLE_LOGICAL_DIFFERS', msg: '‘EMP_M’의 논리명이 2행(‘사원’)과 다릅니다 — 2행 값으로 가져옵니다' }),
    issue({ lv: 'warn', row: 14, col: '길이', code: 'LENGTH_NOT_NUMBER', msg: '길이 · 소수점 자리수가 숫자가 아닙니다 — 원본 그대로 가져옵니다' }),
    issue({ lv: 'warn', row: 15, col: '컬럼 타입', code: 'TYPE_NOT_MAPPED', msg: '‘TEXT’는 이 시스템(Oracle)의 데이터타입 매핑에 없는 타입입니다 — 그대로 가져옵니다' }),
    issue({ lv: 'warn', row: 16, col: '컬럼 물리명', code: 'NAME_TOO_LONG', msg: '30자를 넘습니다(Oracle 이름 길이)' }),
    issue({ lv: 'warn', row: 17, col: 'PK', code: 'FLAG_NOT_YN', msg: '‘네’ — PK는 Y 또는 빈칸으로 쓰세요(아님으로 읽었습니다)' }),
    issue({ lv: 'warn', row: 18, col: '참조 테이블', code: 'REF_PAIR_INCOMPLETE', msg: '참조 테이블과 참조 컬럼을 함께 입력하세요 — 관계 없이 컬럼만 가져옵니다' }),
    issue({ lv: 'warn', row: 19, col: '참조 테이블', code: 'REF_TABLE_NOT_FOUND', msg: '참조 테이블 ‘X_M’이 이 파일에도 같은 시스템의 다른 영역에도 없습니다 — 관계 없이 컬럼만 가져옵니다' }),
    issue({ lv: 'warn', row: 20, col: '컬럼 타입', code: 'REF_TYPE_MISMATCH', msg: '참조 컬럼과 타입이 맞지 않습니다(NUMBER / VARCHAR2) — 관계 없이 컬럼만 가져옵니다' }),
    issue({ lv: 'warn', row: 21, col: '엔터티명', code: 'ENTITY_NAME_OTHER_AREA', msg: '엔터티명 ‘사원’은 같은 시스템 다른 업무 영역(인사 › 사원)에도 있습니다' }),
  ];

  it('[BH-import-excel-016][BH-import-excel-018][BH-import-excel-019][BH-import-excel-029][BH-import-excel-030][BH-import-excel-031][BH-import-excel-032][BH-import-excel-033][BH-import-excel-034][BH-import-excel-035][BH-import-excel-036][BH-import-excel-037][BH-import-excel-038][BH-import-excel-040][BH-import-excel-041][BH-import-excel-043][BH-import-excel-044][BH-import-excel-045][BH-import-excel-046][BH-import-excel-047][BH-import-excel-048][BH-import-excel-081][BH-import-excel-087][BH-import-excel-088][BH-import-excel-091][BH-import-excel-092][BH-import-excel-052] 서버 검사 결과 = 문제 탭 행(구분 · 시트 · 행 · 열 · 내용) — 서버 msg 그대로, 오류 → 경고 순', async () => {
    setup('tmod', { prep: (f) => ((f.issues = RULE_MSGS), (f.plan = planOf({ gate: 'blocked', summary: { blocking: 2, errors: 6, warns: 11 } }))) });
    await toPreview();
    const r6 = rows('#xi-iss');
    // 마지막 칸 = [행 보기](목업 464 · T-P5-010) — 이 시험의 파일은 읽을 수 없는 자리 파일이라 버튼 없이 빈 칸
    expect(r6.every((x) => x.length === 6 && x[5] === '')).toBe(true);
    const r = r6.map((x) => x.slice(0, 5));
    expect(r).toHaveLength(RULE_MSGS.length);
    expect(r[0]).toEqual(['오류', '', '—', '', '테이블 데이터가 없습니다 — ‘테이블 설계’ 시트에 한 행 이상 쓰세요']);
    expect(r[1]).toEqual(['오류', '테이블 설계', '3', '', '‘EMP_M’은 같은 시스템 다른 업무 영역(인사 › 사원)에 있습니다.']);
    expect(r.find((x) => x[4] === '컬럼명 EMP_M.EMP_NO — 6행 · 7행 중복(물리명 일치)')).toEqual(['오류', '테이블 설계', '6', '컬럼 물리명', '컬럼명 EMP_M.EMP_NO — 6행 · 7행 중복(물리명 일치)']);
    expect(r.find((x) => x[1] === '인덱스')).toEqual(['경고', '인덱스', '1', '', '인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요']);
    for (const m of RULE_MSGS) expect(r.some((x) => x[4] === m.msg), m.code).toBe(true);
    expect(r.findIndex((x) => x[0] === '경고')).toBe(8);
  });

  it('[UIR-05][BH-import-excel-049][BH-import-excel-051][BH-import-excel-054][BH-import-excel-055] 요약 카드 · 상태 배지 · 탭(← → Home End) · 테이블 · 관계 탭', async () => {
    const plan = planOf({
      tables: [ptable({ phys: 'EMP_M' }), ptable({ phys: 'DEPT_M' })],
      summary: { relations: 1, warns: 1 },
      relations: [{ child: 'EMP_M', columns: [{ col: 'EMP_M_ID', parentCol: 'DEPT_M_ID' }], parentAreaId: null, parentEntityId: null, parentKind: 'file', parentPhys: 'DEPT_M', status: 'new', take: true }],
    });
    setup('tmod', { prep: (f) => ((f.plan = plan), (f.issues = [issue({ lv: 'warn', msg: '경고 하나' })])) });
    await toPreview();
    expect([...document.querySelectorAll('#xi-sum .k')].map((k) => k.textContent)).toEqual(['등록 가능', '제외', '컬럼', '만들 관계', '막는 오류', '경고']);
    expect([...document.querySelectorAll('#xi-sum .v')].map((k) => k.textContent)).toEqual(['2', '0', '4', '1', '0', '1']);
    expect($('#xi-state')!.textContent).toBe('경고만 있음');
    expect(tabs()).toEqual(['문제 1', '테이블 2', '관계 1']);
    const t0 = $('#xt-iss')!;
    expect(t0.getAttribute('aria-selected')).toBe('true');
    t0.focus();
    fireEvent.keyDown(t0, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement?.id).toBe('xt-tbl'));
    expect($('#xp-tbl')!.hidden).toBe(false);
    expect(rows('#xi-tbl')[0]).toEqual(['EMP_M', 'EMP_M 논리', '2', 'EMP_M_ID', '1', '정상']);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    await waitFor(() => expect(document.activeElement?.id).toBe('xt-rel'));
    expect(rows('#xi-rel')[0]).toEqual(['DEPT_M 논리 DEPT_M', '→', 'EMP_M 논리 EMP_M', 'EMP_M_ID→DEPT_M_ID', '식별', '반드시 있다', '새로 만듦']);
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    await waitFor(() => expect(document.activeElement?.id).toBe('xt-iss'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    await waitFor(() => expect(document.activeElement?.id).toBe('xt-rel'));
    expect($('#xi-foot')!.textContent).toBe('2개를 추가합니다 · 경고 1건은 표시만 하고 가져옵니다');
  });

  it('[BH-import-excel-095][BH-import-excel-063][BH-import-excel-061] 새 영역 막힌 테이블 → [막힌 테이블만 빼고 가져오기] 고르면 UpdateChoices(skipBlocked) 후 다시 그림 · [가져오기] 가능', async () => {
    const blocked = planOf({ gate: 'needChoice', tables: [ptable({ phys: 'EMP_M' }), ptable({ phys: 'BAD_M', action: 'exclude' })], summary: { excluded: 1, errors: 1, ok: 1 } });
    const { imp } = setup('tmodin', { prep: (f) => ((f.plan = blocked), (f.issues = [issue({ lv: 'err', row: 4, tablePhys: 'BAD_M', msg: '컬럼 타입이 비어 있습니다' })])) });
    await toPreview();
    expect($('#xi-state')!.textContent).toBe('막힌 테이블 1 — 빼고 가져오기를 고르거나 고쳐 올리기');
    expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(true);
    expect($('#xi-foot')!.textContent).toBe('막는 오류가 있는 테이블 1개 — 엑셀에서 고쳐 다시 올리거나, 위의 [막힌 테이블만 빼고 가져오기]를 고르세요');
    expect($('#xi-w8')!.textContent).toContain('BAD_M — 컬럼 타입이 비어 있습니다');
    imp.plan = planOf({ tables: blocked.plan.tables, summary: { excluded: 1, errors: 1, ok: 1 } });
    fireEvent.click($('#xi-skipbad')!);
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    expect(sentOp(imp, 'choices')[0]).toMatchObject({ ifMatch: '2', body: { choices: { skipBlocked: true, asReference: [], revive: {} } } });
    expect($('#xi-foot')!.textContent).toBe('막힌 테이블 1개는 빼고 1개를 추가합니다');
    expect($('#xi-state')!.textContent).toBe('제외 1 — 빼고 추가');
    await waitFor(() => expect(document.activeElement?.id).toBe('xi-skipbad'));
  });

  it('[BH-import-excel-093] 되살리기 라디오 — 기본 되살리기, ‘새로 추가’ 고르면 choices.revive · DROP/CREATE 주의', async () => {
    const rv = { entityId: 'e9', source: 'deleted' as const, ver: null };
    const { imp } = setup('tmod', { prep: (f) => (f.plan = planOf({ tables: [ptable({ phys: 'OLD_M', action: 'revive', revive: rv, reviveChoice: 'revive' })], summary: { revived: 1 } })) });
    await toPreview();
    const box = $('#xi-rev')!;
    expect(box.textContent).toContain('지운 테이블은 원래 엔터티로 되살립니다');
    const [rev, nw] = [...box.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(rev!.checked).toBe(true);
    imp.plan = planOf({ tables: [ptable({ phys: 'OLD_M', action: 'add', revive: rv, reviveChoice: 'new' })] });
    fireEvent.click(nw!);
    await waitFor(() => expect(sentOp(imp, 'choices')[0]!.body).toMatchObject({ choices: { revive: { OLD_M: 'new' } } }));
    await waitFor(() => expect($('#xi-rev')!.textContent).toContain('운영 DB에는 DROP/CREATE로 나갈 수 있습니다'));
  });

  it('[BH-import-excel-050][BH-import-excel-056] 다른 영역 참조 — [고르기]는 관계 탭 초점, 체크 = choices.asReference · 관계 탭에 머문다', async () => {
    const rel = { child: 'EMP_M', columns: [{ col: 'EMP_M_ID', parentCol: 'CODE_ID' }], parentAreaId: 'e_hr', parentEntityId: 'x', parentKind: 'other' as const, parentPhys: 'CODE_M', status: 'new' as const, take: false };
    const { imp } = setup('tmod', { prep: (f) => (f.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [rel] })) });
    await toPreview();
    fireEvent.click(await findEl('#xi-go-rel'));
    await waitFor(() => expect(document.activeElement?.id).toBe('xt-rel'));
    expect(rows('#xi-rel')[0]![0]).toContain('인사관리 ›');
    imp.plan = planOf({ tables: [ptable({ phys: 'EMP_M' })], relations: [{ ...rel, take: true }], summary: { relations: 1 } });
    fireEvent.click(screen.getByRole('checkbox', { name: /참조로 가져오기/ }));
    await waitFor(() => expect(sentOp(imp, 'choices')[0]!.body).toMatchObject({ choices: { asReference: ['CODE_M'] } }));
    await waitFor(() => expect($('#xp-rel')!.hidden).toBe(false));
    await waitFor(() => expect($<HTMLInputElement>('[data-take]')!.checked).toBe(true));
  });

  it('[BH-import-excel-084][BH-import-excel-085][BH-import-excel-094][BH-import-excel-057] 기존 영역 — 이미 있음 띠 · 건너뜀 배지 · 파일과 다른 점 · [다시 검사] · 추가 계획 탭', async () => {
    const plan = planOf({
      target: 'existing_area',
      areaId: 'e_hr',
      tables: [ptable({ phys: 'EMP_M', action: 'skip', fileDiff: { areaId: 'e_hr', entityId: 'e1', items: ['논리명: 사원 → 직원'] }, matches: [{ areaId: 'e_hr', entityId: 'e1', samePhys: true, source: 'working', ver: 1 }] }), ptable({ phys: 'NEW_M' })],
      summary: { skipped: 1, ok: 1 },
    });
    const { imp } = setup('tbiz', { prep: (f) => (f.plan = plan) });
    await pick(xlsx());
    await waitFor(() => expect($<HTMLInputElement>('#xi-dst-cur')!.checked).toBe(true));
    next();
    await findEl('#xi-sum .k');
    expect(imp.uploads[0]!.fields).toEqual({ target: 'existing_area', areaId: 'e_hr' });
    expect($('#xi-exist')!.textContent).toContain('이미 있는 테이블 1개는 건너뜁니다');
    expect($('#xi-state')!.textContent).toBe('건너뜀 1 — 이미 있음');
    expect(tabs()).toEqual(['문제 0', '테이블 2', '관계 0', '추가 계획']);
    fireEvent.click($('#xt-tbl')!);
    expect(rows('#xi-tbl')[0]![5]).toContain('건너뜀 — 이미 있음');
    fireEvent.click(screen.getByRole('button', { name: '파일과 다른 점 1' }));
    expect(screen.getByText('논리명: 사원 → 직원')).toBeTruthy();
    fireEvent.click($('#xt-plan')!);
    expect($('#xi-plan')!.textContent).toContain('추가 계획 — 인사관리 v1');
    expect($('#xi-plan')!.textContent).toContain('추가할 테이블 1 (NEW_M)');
    expect($('#xi-plan')!.textContent).toContain('이미 있음 — 건너뜀 1 (EMP_M · 파일과 다른 점 1)');
    fireEvent.click($('#xi-recheck')!);
    expect(await screen.findByText(T.recheckToast)).toBeTruthy();
    expect(sentOp(imp, 'choices')).toHaveLength(1);
    expect($('#xp-plan')!.hidden).toBe(false);
    expect($('#xi-foot')!.textContent).toBe('이미 있는 테이블 1개는 건너뛰고 1개를 추가합니다');
  });

  it('[BH-import-excel-066] [다른 파일 올리기] = 묶음 버리기(If-Match) → ① · 올리기 영역 초점', async () => {
    const { imp } = setup();
    await toPreview();
    fireEvent.click(screen.getByRole('button', { name: '다른 파일 올리기' }));
    await waitFor(() => expect(stepNow()).toContain('파일'));
    expect(sentOp(imp, 'discard')[0]).toMatchObject({ id: 'imp-1', ifMatch: '2' });
    await waitFor(() => expect(document.activeElement?.id).toBe('xi-drop'));
  });
});

describe('수정 1 — 늦은 응답 · 낡은 미리보기 · 버리기 실패(TP2303-01 ~ 03)', () => {
  it('[TP2303-01][BH-import-excel-011] 업로드 응답 전에 ①로 돌아가 다른 파일을 고르면 늦게 온 앞 업로드는 버리고 화면을 덮지 않는다 · 읽는 중 대상 입력 잠금', async () => {
    let release!: () => void;
    const { imp } = setup('tmod', { prep: (f) => ((f.uploadGate = new Promise<void>((r) => (release = r))), (f.nextIds = ['imp-old', 'imp-new'])) });
    await pick(xlsx('앞.xlsx'));
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    next();
    await waitFor(() => expect(imp.uploads).toHaveLength(1));
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('파일'));
    await pick(xlsx('뒤.xlsx'));
    await waitFor(() => expect($('#xi-file-nm2')!.textContent).toBe('— 뒤.xlsx'));
    imp.uploadGate = null;
    release();
    await waitFor(() => expect(sentOp(imp, 'discard').map((x) => x.id)).toEqual(['imp-old']));
    expect(stepNow()).toContain('가져올 위치');
    expect(sentOp(imp, 'get').filter((x) => x.id === 'imp-old')).toHaveLength(0);
    imp.readsLeft = 1;
    next();
    await waitFor(() => expect($('#xi-foot')!.textContent).toContain('‘뒤.xlsx’ 읽는 중…'));
    expect($<HTMLInputElement>('#xi-new')!.disabled).toBe(true);
    expect($<HTMLInputElement>('#xi-dst-cur')!.disabled).toBe(true);
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'), { timeout: 3000 });
    expect($('#xi-dst-line')!.textContent).toContain('뒤.xlsx');
  });

  it('[TP2303-02] 선택 저장 뒤 계획 조회가 실패하면 낡은 미리보기로 [가져오기] 못 함 + 안내 · [다시 시도]로 최신을 받으면 가능', async () => {
    const rv = { entityId: 'e9', source: 'deleted' as const, ver: null };
    const { imp } = setup('tmod', { prep: (f) => (f.plan = planOf({ tables: [ptable({ phys: 'OLD_M', action: 'revive', revive: rv, reviveChoice: 'revive' })], summary: { revived: 1 } })) });
    await toPreview();
    expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false);
    imp.plan = planOf({ tables: [ptable({ phys: 'OLD_M', action: 'add', revive: rv, reviveChoice: 'new' })] });
    imp.queue.plan = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 오류입니다. 잠시 뒤 다시 하세요' } }];
    fireEvent.click([...$('#xi-rev')!.querySelectorAll<HTMLInputElement>('input[type="radio"]')][1]!);
    expect((await findEl('#xi-stale')).textContent).toContain(T.staleText);
    expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(true);
    next();
    expect(sentOp(imp, 'commit')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect($('#xi-stale')).toBeNull());
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    expect($('#xi-rev')!.textContent).toContain('운영 DB에는 DROP/CREATE로 나갈 수 있습니다(데이터 이관');
  });

  it('[TP2303-02] ② 대상 바꾸기 저장 뒤 계획 조회가 실패하면 ③로 가지 않고, 다시 [다음]은 같은 대상이라도 최신 계획을 받는다', async () => {
    const { imp } = setup();
    await toPreview();
    fireEvent.click($('#xi-back')!);
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    fireEvent.click($('#xi-dst-cur')!);
    imp.plan = planOf({ target: 'existing_area', areaId: 'e_hr' });
    imp.queue.plan = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 오류입니다. 잠시 뒤 다시 하세요' } }];
    next();
    await waitFor(() => expect(sentOp(imp, 'choices')).toHaveLength(1));
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    expect(stepNow()).toContain('가져올 위치');
    next();
    await waitFor(() => expect(stepNow()).toContain('검사 · 미리보기'));
    expect(sentOp(imp, 'choices')).toHaveLength(1);
    await waitFor(() => expect(tabs()).toContain('추가 계획'));
    expect($('#xi-stale')).toBeNull();
  });

  it('[TP2303-03][BH-import-excel-066] 버리기 409(rev 바뀜) → 최신 묶음을 읽어 다시 버림 · 그래도 실패면 묶음을 그대로 두고 안내', async () => {
    const { imp } = setup();
    await toPreview();
    imp.queue.discard = [{ status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 바꿨습니다. 새로고침한 뒤 다시 하세요' } }];
    imp.batch!.rev += 1;
    fireEvent.click(screen.getByRole('button', { name: '다른 파일 올리기' }));
    await waitFor(() => expect(stepNow()).toContain('파일'));
    expect(sentOp(imp, 'discard').map((x) => x.ifMatch)).toEqual(['2', '3']);
    expect(imp.batch!.status).toBe('discarded');
  });

  it('[TP2303-03] 버리기가 끝내 실패(500)하면 파일을 바꾸지 않고 앞 묶음을 그대로 둔다 + 안내', async () => {
    const { imp } = setup();
    await toPreview();
    imp.queue.discard = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '하지 않았습니다. 일시적인 오류입니다. 잠시 뒤 다시 하세요' } }];
    fireEvent.click(screen.getByRole('button', { name: '다른 파일 올리기' }));
    expect(await screen.findByText(T.discardFail)).toBeTruthy();
    expect(stepNow()).toContain('검사 · 미리보기');
    expect(imp.batch!.status).toBe('ready');
    expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false);
  });
});

describe('반영', () => {
  it('[RV-R02][BH-import-excel-073][BH-import-excel-074][BH-import-excel-096][UIR-05] [가져오기] = commit(If-Match · planSeq · Idempotency-Key) → 완료 문구 · [표준 맞추기] 주소에 imp= · [모델 열기]', async () => {
    const { imp } = setup();
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    const c = sentOp(imp, 'commit')[0]!;
    expect(c).toMatchObject({ ifMatch: '2', body: { planSeq: 3 } });
    expect(c.key).toBeTruthy();
    expect($('#xi-done-t')!.textContent).toBe('가져왔습니다 — 인사 v1 작업 중');
    expect($('#xi-done')!.textContent).toContain('새 업무 영역 · 테이블 2개 추가 · 만든 관계 1');
    expect($('#xi-done')!.textContent).toContain('다음 순서: 모델 등록 ✓ → 표준 입히기 → 남은 용어(용어 자동분석) → 검증 · 신청');
    const std = screen.getByRole('link', { name: '표준 맞추기' });
    expect(std.getAttribute('href')).toBe('/standardize?area=a-new&from=import&imp=imp-1');
    expect(std.className).toContain('primary');
    expect(screen.getByRole('link', { name: '모델 열기' }).getAttribute('href')).toBe('/model?area=a-new');
    expect($('#xi-back')!.hidden && $('#xi-next')!.hidden && $('#xi-cancel')!.hidden).toBe(true);
    await waitFor(() => expect(document.activeElement?.id).toBe('xi-done-t'));
  });

  it('[BH-import-excel-073] 관계 없는 FK 후보가 있으면 완료 상자에 ‘관계 없는 FK 후보 컬럼 N개 — …’(경고 줄 앞) · 없으면 그 줄 없음', async () => {
    const plan = planOf({ summary: { warns: 1 } });
    plan.draft.tables[0]!.columns[1]!.fkCand = { table: 'CUST_M', column: null };
    const { imp } = setup('tmod', { prep: (f) => (f.plan = plan) });
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    expect(imp.batch).toBeTruthy();
    const lis = [...document.querySelectorAll('#xi-done .xi-ul li')].map((li) => li.textContent);
    expect(lis.slice(1)).toEqual(['관계 없는 FK 후보 컬럼 1개 — 모델 검증에서 다시 보고 ERD에서 관계를 맺으세요', '경고 1건 — 가져온 뒤 모델 검증에서 다시 봅니다', '관계명은 비어 있습니다 — ERD 관계 패널에서 명사로 입력하세요(소속 · 담당)']);
    expect(document.querySelector('#xi-done .xi-ul li.u-warning')!.textContent).toContain('관계 없는 FK 후보 컬럼 1개');
  });

  it('[BH-import-excel-073] FK 후보가 없으면 FK 후보 줄이 없다', async () => {
    setup();
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    expect($('#xi-done')!.textContent).not.toContain('FK 후보');
  });

  it('[BH-import-excel-070][TP2303-06] 409 IMPORT_PLAN_CHANGED(기존 영역) → 서버가 저장한 새 계획 · rev를 다시 받아 추가 계획 탭 + 토스트 · 다시 누르면 새 rev · 새 planSeq로 반영', async () => {
    const plan = planOf({ target: 'existing_area', areaId: 'e_hr', tables: [ptable({ phys: 'EMP_M' }), ptable({ phys: 'DEPT_M' })] });
    const changed = planOf({ target: 'existing_area', areaId: 'e_hr', tables: [ptable({ phys: 'EMP_M', action: 'skip', matches: [{ areaId: 'e_hr', entityId: 'e1', samePhys: true, source: 'working', ver: 1 }] }), ptable({ phys: 'DEPT_M' })], summary: { skipped: 1, ok: 1 } });
    const { imp } = setup('tbiz', { prep: (f) => ((f.plan = plan), (f.planChangeOnCommit = changed)) });
    await toPreview();
    next();
    expect(await screen.findByText(T.planChangedToast)).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.id).toBe('xt-plan'));
    await waitFor(() => expect($('#xi-plan')!.textContent).toContain('이미 있음 — 건너뜀 1 (EMP_M)'));
    expect(stepNow()).toContain('검사 · 미리보기');
    expect($('#xi-foot')!.textContent).toBe('이미 있는 테이블 1개는 건너뛰고 1개를 추가합니다');
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    const cs = sentOp(imp, 'commit');
    expect(cs.map((x) => [x.ifMatch, (x.body as { planSeq: number }).planSeq])).toEqual([
      ['2', 3],
      ['3', 4],
    ]);
  });

  it('[TP2303-06][SC-36a] 409 CONFLICT_STALE_REVISION(다른 탭이 묶음을 바꿈) → 최신 묶음 · 계획을 다시 받아 토스트, 다시 누르면 새 rev로 반영', async () => {
    const { imp } = setup();
    await toPreview();
    imp.batch!.rev += 1;
    imp.plan = { ...imp.plan, planSeq: imp.plan.planSeq + 1 };
    next();
    expect(await screen.findByText(formatMessage('error.conflict.staleRevision'))).toBeTruthy();
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    expect(sentOp(imp, 'commit').map((x) => [x.ifMatch, (x.body as { planSeq: number }).planSeq])).toEqual([
      ['2', 3],
      ['3', 4],
    ]);
  });

  it('[TP2303-04] 쓰기 403 FORBIDDEN_SCOPE(범위 밖) → 공통 403 화면(/error?code=403&need=…&what=…)', async () => {
    setup('tmod', { prep: (f) => (f.queue.commit = [{ status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '하지 않았습니다. 범위 밖입니다. 담당 시스템을 확인하세요' } }]) });
    await toPreview();
    next();
    await waitFor(() => expect(location()).toBe(forbiddenPath(IMPORT_NEED, IMPORT_WHAT)));
  });

  it('[BH-import-excel-068] 409 IMPORT_BLOCKED → 다시 받아 문제 탭 + 토스트(목업 630줄)', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.queue.commit = [{ status: 409, body: { code: 'IMPORT_BLOCKED', message: '가져오지 않았습니다. 막는 오류가 있습니다. 문제를 확인하세요' } }]) });
    await toPreview();
    fireEvent.click($('#xt-tbl')!);
    imp.plan = planOf({ gate: 'blocked', summary: { blocking: 1 } });
    next();
    expect(await screen.findByText(T.blockedToast)).toBeTruthy();
    await waitFor(() => expect($('#xp-iss')!.hidden).toBe(false));
    expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(true);
  });

  it('[BH-import-excel-069] 403 · 이름 겹침(실행 순간) → ②로 + ‘이름이 겹치거나 만들 권한이 없습니다’', async () => {
    setup('tmod', { prep: (f) => (f.queue.commit = [{ status: 403, body: { code: 'FORBIDDEN', message: '하지 않았습니다. 권한이 없습니다. 관리자에게 문의하세요' } }]) });
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('가져올 위치'));
    expect($('#xi-new-e')!.textContent).toBe(T.nameOrPerm);
  });

  it('[BH-import-excel-071] 다른 탭에서 사용자가 바뀌었으면 토스트 · 가져오지 않음', async () => {
    const { imp, cat } = setup();
    await toPreview();
    cat.me = meOf('tmodin');
    next();
    expect(await screen.findByText('다른 탭에서 사용자가 바뀌었습니다(지금 시험 모델러(내부)) — 새로고침한 뒤 다시 처리하세요')).toBeTruthy();
    expect(sentOp(imp, 'commit')).toHaveLength(0);
  });

  it('[SC-36a] 네트워크 실패 → 실패 토스트, 다시 누르면 같은 Idempotency-Key로 재시도 · 제출 중에는 [가져오기] 비활성', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.queue.commit = ['network']) });
    await toPreview();
    next();
    expect(await screen.findByText(/가져오지 않았습니다/)).toBeTruthy();
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    const keys = sentOp(imp, 'commit').map((s) => s.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('[SC-36a] 권한 회수(403 FORBIDDEN_STALE_PERMISSION) → domain 문구 토스트 · 세션 끝(401) → 로그인으로(공통 처리)', async () => {
    setup('tmod', {
      prep: (f) =>
        (f.queue.commit = [
          { status: 403, body: { code: 'FORBIDDEN_STALE_PERMISSION', message: '하지 않았습니다. 권한이 바뀌었습니다. 새로고침하세요' } },
          { status: 401, body: { code: 'SESSION_EXPIRED', message: '로그인하지 않았습니다. 세션이 끝났습니다. 다시 로그인하세요' } },
        ]),
    });
    await toPreview();
    next();
    expect(await screen.findByText(formatMessage('error.permission.changed'))).toBeTruthy();
    await waitFor(() => expect($<HTMLButtonElement>('#xi-next')!.disabled).toBe(false));
    next();
    await waitFor(() => expect(location()).toMatch(/^\/login\?/));
    await waitFor(() => expect(location()).toContain('expired=1'));
  });
});

describe('④ 완료 · 이력 · 가져오기 취소', () => {
  it('[BH-import-excel-075][BH-import-excel-076][BH-import-excel-097][BH-import-excel-098] [가져오기 취소] 두 번 — 첫 번 = dryRun 요약 + 확인 문구, 두 번째 = 실행(seq) → 영역째 삭제됨(30일 보관)', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.history = [histEntry()]) });
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    expect($('#xi-undo-t')!.textContent).toContain('[가져오기 취소]는 이 버전을 확정 신청하기 전이면 언제든 됩니다');
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-undo')!.textContent).toBe('취소 확인'));
    expect(sentOp(imp, 'undo')[0]!.body).toEqual({ dryRun: true });
    expect($('#xi-undo-t')!.textContent).toContain('한 번 더 누르면 업무 영역 ‘인사’을(를) 지웁니다');
    expect($('#xi-undo-t')!.textContent).toContain('지울 것 2 · 가져온 뒤 고친 항목 0(기본 남김) · 함께 지워지는 관계 1');
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-done-t')!.textContent).toBe('가져오기를 취소했습니다 — 업무 영역 ‘인사’은(는) 삭제됨(30일 보관)'));
    expect(sentOp(imp, 'undo')[1]!.body).toEqual({ dryRun: false, seq: 7 });
    expect(sentOp(imp, 'undo')[1]!.key).toBeTruthy();
    expect($('#xi-undo-t')!.textContent).toContain('업무 영역 ‘인사’을(를) 삭제됨(30일 보관)으로 옮겼습니다. Admin이 시스템 화면 보관함에서 되살릴 수 있고, 그 뒤 자동으로 영구 삭제됩니다.');
    expect(screen.queryByRole('link', { name: '표준 맞추기' })).toBeNull();
  });

  it('[BH-import-excel-076] 영역은 남는 취소(항목만) → 토스트 · ①로', async () => {
    setup('tmod', { prep: (f) => (f.undoPlan = { ...f.undoPlan, areaDeleted: false }) });
    await toPreview();
    next();
    await waitFor(() => expect(stepNow()).toContain('완료'));
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-undo')!.textContent).toBe('취소 확인'));
    fireEvent.click($('#xi-undo')!);
    expect(await screen.findByText(T.undoDone)).toBeTruthy();
    await waitFor(() => expect(stepNow()).toContain('파일'));
  });

  it('[BH-import-excel-077][BH-import-excel-078] 이력 — 취소 못 함(다른 편집) 흐리게 + 이유 · 취소 시점 결재 중(LOCK_HELD) → 흐리게 + 이유', async () => {
    const { imp } = setup('tmod', {
      path: '/import-excel?system=ERP&area=e_hr',
      prep: (f) => {
        f.history = [histEntry({ id: 'imp-a', undoable: false }), histEntry({ id: 'imp-b', fileName: '회계.xlsx', status: 'applied' }), histEntry({ id: 'imp-c', status: 'undone' })];
        f.queue.undo = [{ status: 409, body: { code: 'LOCK_HELD', message: '취소하지 않았습니다. 결재 중입니다. 결재가 끝난 뒤 하세요' } }];
      },
    });
    const hist = await findEl('#xi-hist table');
    await waitFor(() => expect(hist.querySelectorAll('tbody tr')).toHaveLength(3));
    const r = rows('#xi-hist tbody');
    expect(r[0]!.slice(1, 6)).toEqual(['모델 엑셀', '인사.xlsx', '시험 모델러(외주)', '2', '적용']);
    expect(r[2]![5]).toBe('취소됨');
    const btns = [...document.querySelectorAll<HTMLButtonElement>('#xi-hist button')];
    expect(btns).toHaveLength(2);
    expect(btns[0]!.getAttribute('aria-disabled')).toBe('true');
    expect($('#xi-hist')!.textContent).toContain(T.undoEdited);
    fireEvent.click(btns[1]!);
    await waitFor(() => expect($('#xi-hist')!.textContent).toContain(T.undoLocked));
    expect(sentOp(imp, 'undo')[0]!.id).toBe('imp-b');
    await waitFor(() => expect(document.querySelectorAll('#xi-hist button[aria-disabled="true"]')).toHaveLength(2));
  });
});

describe('권한 — 숨김 · 흐리게 + 이유 · 보임(canUser)', () => {
  it('[BH-import-excel-060][F-014][SC-36a] 역할 없음(tda · town · taud · tview · tadm) = 올리기 영역 · [다음] · 이력 취소 숨김 + 안내 한 줄', async () => {
    for (const id of ['tda', 'town', 'taud', 'tview', 'tadm']) {
      setup(id, { path: '/import-excel?system=ERP&area=e_hr', prep: (f) => (f.history = [histEntry()]) });
      expect((await findEl('#xi-norole')).textContent, id).toBe(T.noRole);
      expect($('#xi-drop'), id).toBeNull();
      expect($('#xi-next')!.hidden, id).toBe(true);
      await findEl('#xi-hist table');
      expect(document.querySelectorAll('#xi-hist button'), id).toHaveLength(0);
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it('[BH-import-excel-100][R-17] model.edit 역할이 아예 없는 계정 — 끌어 놓기 자리에 ‘2. 파일 올리기’ 조회 전용 안내, [양식 내려받기]는 그대로', async () => {
    for (const id of ['tda', 'tview']) {
      setup(id, { path: '/import-excel?system=ERP&area=e_hr' });
      const ro = await findEl('#xi-ro');
      expect(ro.querySelector('.card-t')!.textContent, id).toBe('2. 파일 올리기');
      expect(ro.querySelector('.banner')!.textContent, id).toBe('조회 전용 — ERD 엑셀 가져오기는 담당 시스템의 모델러 · 업무 담당자만 할 수 있습니다. 양식은 내려받을 수 있습니다.');
      expect($('#xi-drop'), id).toBeNull();
      expect(screen.getByRole('button', { name: /양식 내려받기/ }), id).toBeTruthy();
      cleanup();
      vi.unstubAllGlobals();
    }
    // 역할은 있으나 담당 밖 시스템이면 안내 대신 흐린 올리기 영역(BH-import-excel-060)
    setup('tmod', { path: '/import-excel?system=RQMS', areas: [] });
    await findEl('#xi-drop');
    expect($('#xi-ro')).toBeNull();
  });

  it('[BH-import-excel-060][F-014] 담당 밖 시스템(tmod → RQMS) = 올리기 영역 흐리게 + 이유 · 고르기 안 열림', async () => {
    setup('tmod', { path: '/import-excel?system=RQMS', areas: [] });
    const drop = await findEl('#xi-drop');
    expect(drop.getAttribute('aria-disabled')).toBe('true');
    expect(drop.textContent).toContain(T.noRole);
    const click = vi.spyOn($<HTMLInputElement>('#xi-file')!, 'click').mockImplementation(() => {});
    fireEvent.click(drop);
    expect(click).not.toHaveBeenCalled();
  });

  it('[BH-import-excel-062][BH-import-excel-020][F-014] tbiz(area.create 없음) = ‘새 업무 영역’ 흐리게 + ‘업무 영역을 만들 권한이 없습니다’, 기존 영역이 기본', async () => {
    setup('tbiz');
    await pick(xlsx());
    const nw = await findEl<HTMLInputElement>('#xi-dst-new');
    expect(nw.disabled).toBe(true);
    expect($('#xi-new-why')!.textContent).toBe(T.noCreate);
    expect($<HTMLInputElement>('#xi-dst-cur')!.checked).toBe(true);
  });

  it('[SC-36a] tmod · tmodin · tmulti = 올리기 영역 보임 · 새 업무 영역 고를 수 있음', async () => {
    for (const id of ['tmod', 'tmodin', 'tmulti']) {
      setup(id);
      expect((await findEl('#xi-drop')).getAttribute('aria-disabled'), id).toBeNull();
      expect($('#xi-norole'), id).toBeNull();
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

describe('조회 범위 밖 주소(app.js 990 공통 판정 — T-P2-407f)', () => {
  const NEED = '이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만';
  const scope403 = { status: 403, body: { code: 'FORBIDDEN_SCOPE', message: '열지 않았습니다. 조회 범위 밖입니다. 담당자에게 요청하세요' } } as const;
  const go = (path: string, k: 'system' | 'getArea') => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    cat.queue[k] = [scope403];
    renderApp(path, cat.responder);
  };
  const query = () => new URLSearchParams(location()!.split('?')[1] ?? '');
  it('[T-P2-407f D1][R-11] ?system=<범위 밖> → 403 화면 · need ‘이 시스템 조회 범위 — 외주 · 감리는 담당 시스템만’ · what ‘이 시스템’(존재 숨김)', async () => {
    go('/import-excel?system=SCM', 'system');
    await waitFor(() => expect(location()).toMatch(/^\/error\?code=403/));
    expect(query().get('need')).toBe(NEED);
    expect(query().get('what')).toBe('이 시스템');
  });
  it('[T-P2-407f D3][R-11] ?area=<범위 밖 영역> → 403 화면(같은 need · what)', async () => {
    go('/import-excel?area=scm_buy', 'getArea');
    await waitFor(() => expect(location()).toMatch(/^\/error\?code=403/));
    expect(query().get('need')).toBe(NEED);
    expect(query().get('what')).toBe('이 시스템');
  });
  it('[T-P2-407f D3] ?area=<범위 안 영역>(시스템 없이) → 그 영역의 시스템으로 열고 영역을 고른 채', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'RQMS', name: '요구사항관리' }), sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    renderApp('/import-excel?area=e_hr', cat.responder);
    const crumb = await findEl<HTMLAnchorElement>('#xi-crumb');
    await waitFor(() => expect(crumb.textContent).toBe('통합ERP'));
  });
  it('[TP2407f-01][T-P2-407f D3] ?system=RQMS&area=<ERP 영역> — 두 값 모두 조회 가능하면 영역의 시스템(통합ERP)으로 열고 그 영역을 고른 채(app.js 984)', async () => {
    const two = [...AREAS, area({ id: 'e_pay', name: '급여' })];
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'RQMS', name: '요구사항관리' }), sys({ code: 'ERP', name: '통합ERP' })], two);
    renderApp('/import-excel?system=RQMS&area=e_pay', cat.responder);
    const crumb = await findEl<HTMLAnchorElement>('#xi-crumb');
    await waitFor(() => expect(crumb.textContent).toBe('통합ERP'));
    expect($<HTMLInputElement>('#xi-dst-cur')!.checked).toBe(true);
    expect($<HTMLSelectElement>('#xi-area')!.value).toBe('e_pay');
    // BH-import-excel-099(목업 139 ~ 146 REQ_SYS): 주소가 요청한 시스템(RQMS)과 다르게 열렸으면 이 주소로는 쓰지 않는다 — 안내 + 올리기 영역 흐리게, 파일을 골라도 ①에 머문다
    expect($('#sys-req')!.textContent).toContain('요청한 시스템(요구사항관리)은 지금 열 수 없음(담당 · 조회 범위 밖) — 가져올 수 없습니다. 지금 시스템은 통합ERP입니다');
    expect($('#xi-drop')!.getAttribute('aria-disabled')).toBe('true');
    await pick(xlsx());
    await waitFor(() => expect($('#toasts')!.textContent).toContain('요청한 시스템(요구사항관리)은'));
    expect(stepNow()).toContain('파일');
    // [지금 시스템(통합ERP)으로 가져오기] → 주소의 시스템을 지금 시스템으로
    fireEvent.click(screen.getByRole('button', { name: '지금 시스템(통합ERP)으로 가져오기' }));
    await waitFor(() => expect(location()).toBe('/import-excel?system=ERP&area=e_pay'));
    await waitFor(() => expect($('#sys-req')).toBeNull());
  });
  it('[TP2407f-01][R-11] ?system=<범위 밖>&area=<범위 안 영역> → 시스템 범위 검사도 따로 — 403 화면', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    cat.queue.system = [scope403, scope403];
    renderApp('/import-excel?system=SCM&area=e_hr', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^\/error\?code=403/));
    expect(query().get('need')).toBe(NEED);
  });
  it('[TP2407f-01][R-11] ?system=<범위 밖>&area=<영역 500> — 영역 일반 오류가 시스템 범위 밖 403을 가리지 않음(403 먼저)', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    cat.queue.system = [scope403, scope403];
    cat.queue.getArea = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '불러오지 못했습니다. 잠시 뒤 다시 시도하세요. 계속되면 관리자에게 문의하세요' } }];
    renderApp('/import-excel?system=SCM&area=e_hr', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    expect(query().get('need')).toBe(NEED);
  });
  it('[F-1448][TP4203-R02][D-123 ⑤] ?system=<범위 밖>&area=<범위 밖> — 둘 다 403이면 서버가 준 시스템 코드(scope)를 쓰는 쪽 — 영역 403(코드 없음)이 가리지 않음', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    // 업무 영역 거부는 서버가 시스템 코드를 싣지 않는다(존재 숨김) · 시스템 거부는 detail.systemCode = 주소의 시스템
    cat.queue.getArea = [scope403, scope403];
    cat.queue.system = [
      { status: 403, body: { ...scope403.body, detail: { systemCode: 'SCM' } } },
      { status: 403, body: { ...scope403.body, detail: { systemCode: 'SCM' } } },
    ];
    renderApp('/import-excel?system=SCM&area=scm_buy', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    expect(query().get('need')).toBe(NEED);
    expect(query().get('scope')).toBe('SCM');
  });
  it('[F-1448][TP4FEG6-02][D-123 ⑤] ?area=<범위 밖>만 403 — 주소에 시스템이 없으니 scope 없음(존재 숨김) · 역할 문구 + [역할 변경 요청]', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    // 업무 영역 거부는 사용자가 넣은 시스템 코드가 없어 서버가 코드를 싣지 않는다(D-123 ⑤)
    cat.queue.getArea = [scope403, scope403];
    renderApp('/import-excel?area=scm_buy', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    expect(query().get('need')).toBe(NEED);
    expect(query().has('scope')).toBe(false);
    expect(await screen.findByRole('link', { name: '역할 변경 요청' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '담당 시스템 추가 요청' })).toBeNull();
  });
  it('[TP4FEG6-02][D-123 ⑤] ?area=<범위 밖>만 403 — 영역 응답에 코드가 실려 와도 주소의 시스템이 아니므로 scope로 쓰지 않음', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    cat.queue.getArea = [
      { status: 403, body: { ...scope403.body, detail: { systemCode: 'SCM' } } },
      { status: 403, body: { ...scope403.body, detail: { systemCode: 'SCM' } } },
    ];
    renderApp('/import-excel?area=scm_buy', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    expect(query().get('need')).toBe(NEED);
    expect(query().has('scope')).toBe(false);
    expect(await screen.findByRole('link', { name: '역할 변경 요청' })).toBeTruthy();
  });
  it('[TP4FEG6-02][D-123 ⑤] ?system=<범위 밖>만 403 — scope=<시스템 코드> · [담당 시스템 추가 요청]', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    cat.queue.system = [
      { status: 403, body: { ...scope403.body, detail: { systemCode: 'SCM' } } },
      { status: 403, body: { ...scope403.body, detail: { systemCode: 'SCM' } } },
    ];
    renderApp('/import-excel?system=SCM', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    expect(query().get('scope')).toBe('SCM');
    expect(await screen.findByRole('link', { name: '담당 시스템 추가 요청' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: '역할 변경 요청' })).toBeNull();
  });
  it('[TP2407f-01] ?system=&area= — ?system= 조회가 끝나기 전에는 가져오기 화면을 열지 않음', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'RQMS', name: '요구사항관리' }), sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    renderApp('/import-excel?system=RQMS&area=e_hr', (url, init) => (new URL(url, 'http://x').pathname === '/api/v1/systems/RQMS' ? gate.then(() => cat.responder(url, init)) : cat.responder(url, init)));
    await waitFor(() => expect(cat.sent.some((s) => s.url.includes('/api/v1/areas/e_hr'))).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect($('#xi-crumb')).toBeNull();
    release();
    const crumb = await findEl<HTMLAnchorElement>('#xi-crumb');
    await waitFor(() => expect(crumb.textContent).toBe('통합ERP'));
  });
  it('[TP2407f-01][R-11] 캐시된 ?system=을 다시 묻는 중(isFetching) — 영역이 먼저 와도 가져오기 화면을 열지 않고, 뒤늦은 시스템 403이면 공통 403(화면은 한 번도 열리지 않음)', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'RQMS', name: '요구사항관리' }), sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    let held: { p: Promise<void>; release: () => void } | null = null;
    const view = renderApp('/import-excel?system=RQMS', (url, init) => {
      if (held && new URL(url, 'http://x').pathname === '/api/v1/systems/RQMS') {
        const h = held;
        return h.p.then(() => scope403); // 다시 묻는 RQMS는 범위 밖(조회 범위가 바뀜)
      }
      return cat.responder(url, init);
    });
    const crumb = await findEl<HTMLAnchorElement>('#xi-crumb'); // RQMS를 한 번 열어 캐시에 남김
    await waitFor(() => expect(crumb.textContent).toBe('요구사항관리'));
    view.go('/');
    await waitFor(() => expect(location()).toBe('/'));
    await waitFor(() => expect($('#xi-crumb')).toBeNull());
    let release = () => {};
    const p = new Promise<void>((r) => (release = r));
    held = { p, release };
    let opened = false;
    const mo = new MutationObserver(() => {
      if (document.querySelector('#xi-crumb')) opened = true;
    });
    mo.observe(document.body, { subtree: true, childList: true });
    view.go('/import-excel?system=RQMS&area=e_hr');
    await waitFor(() => expect(cat.sent.some((s) => s.url.includes('/api/v1/areas/e_hr'))).toBe(true));
    await new Promise((r) => setTimeout(r, 80)); // 영역 · 영역의 시스템(ERP)은 이미 왔다
    expect($('#xi-crumb')).toBeNull();
    release();
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    mo.disconnect();
    expect(opened).toBe(false);
    expect(query().get('need')).toBe(NEED);
  });
  it('[TP2407f-01] 판정을 마친 A → 조회 중인 B → A로 돌아옴 — A를 다시 묻는 동안 가져오기 화면을 열지 않음(주소가 바뀌면 판정 완료를 처음부터)', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'RQMS', name: '요구사항관리' }), sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    const gates = new Map<string, Promise<void>>();
    const releases = new Map<string, () => void>();
    const arm = (path: string) => gates.set(path, new Promise<void>((r) => releases.set(path, r)));
    const view = renderApp('/import-excel?system=RQMS', (url, init) => {
      const g = gates.get(new URL(url, 'http://x').pathname);
      return g ? g.then(() => cat.responder(url, init)) : cat.responder(url, init);
    });
    const crumb = await findEl<HTMLAnchorElement>('#xi-crumb'); // A 판정 · 열림
    await waitFor(() => expect(crumb.textContent).toBe('요구사항관리'));
    arm('/api/v1/systems/ERP');
    view.go('/import-excel?system=ERP'); // B — 조회 중
    await waitFor(() => expect(cat.sent.length).toBeGreaterThan(0));
    await waitFor(() => expect($('#xi-crumb')).toBeNull());
    arm('/api/v1/systems/RQMS');
    let opened = false;
    const mo = new MutationObserver(() => {
      if (document.querySelector('#xi-crumb')) opened = true;
    });
    mo.observe(document.body, { subtree: true, childList: true });
    view.go('/import-excel?system=RQMS'); // A로 돌아옴 — 캐시된 A를 다시 묻는 중
    await new Promise((r) => setTimeout(r, 80));
    mo.disconnect();
    expect(opened).toBe(false);
    expect($('#xi-crumb')).toBeNull();
    releases.get('/api/v1/systems/RQMS')!();
    releases.get('/api/v1/systems/ERP')!();
    const back = await findEl<HTMLAnchorElement>('#xi-crumb');
    await waitFor(() => expect(back.textContent).toBe('요구사항관리'));
  });
  it('[TP2407f-R4-02][D-056][R-11] 같은 주소에서 계정 정체가 바뀜 — 새 계정의 ?area 조회가 끝날 때까지 열지 않음(시스템 목록이 먼저 와도), 영역이 범위 밖이면 403 먼저', async () => {
    const cat = fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    let held: Promise<void> | null = null;
    let release = () => {};
    const view = renderApp('/import-excel?area=e_hr', (url, init) => {
      if (held && new URL(url, 'http://x').pathname === '/api/v1/areas/e_hr') return held.then(() => scope403);
      return cat.responder(url, init);
    });
    await findEl<HTMLAnchorElement>('#xi-crumb'); // 앞 계정으로 판정 · 열림
    held = new Promise<void>((r) => (release = r));
    cat.me = { ...meOf('tmod'), id: 'other-mod' }; // 다른 탭에서 다른 계정으로 로그인 — 이 영역은 범위 밖
    void view.queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    await waitFor(() => expect($('#xi-crumb')).toBeNull());
    let opened = false;
    const mo = new MutationObserver(() => {
      if (document.querySelector('#xi-crumb')) opened = true;
    });
    mo.observe(document.body, { subtree: true, childList: true });
    await new Promise((r) => setTimeout(r, 80)); // 시스템 목록 · 시스템은 이미 왔다 — 영역(403)은 아직
    expect($('#xi-crumb')).toBeNull();
    release();
    await waitFor(() => expect(location()).toMatch(/^.error.code=403/));
    mo.disconnect();
    expect(opened).toBe(false);
    expect(query().get('need')).toBe(NEED);
  });
  it('[TP2407f-02] ?area= 조회의 다른 오류 — 500은 실패 문구 + [다시 시도](가져오기 화면을 열지 않음) · 401은 로그인으로 · 404는 무시', async () => {
    const mk = () => fakeCatalog(meOf('tmod'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS);
    let cat = mk();
    cat.queue.getArea = [{ status: 500, body: { code: 'SERVER_INTERNAL', message: '불러오지 못했습니다. 잠시 뒤 다시 시도하세요. 계속되면 관리자에게 문의하세요' } }];
    renderApp('/import-excel?area=e_hr', cat.responder);
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeTruthy();
    expect($('#xi-crumb')).toBeNull();
    cleanup();
    cat = mk();
    cat.queue.getArea = [{ status: 401, body: { code: 'AUTH_REQUIRED', message: 'x' } }];
    renderApp('/import-excel?area=e_hr', cat.responder);
    await waitFor(() => expect(location()).toMatch(/^\/login/));
    cleanup();
    renderApp('/import-excel?area=nope', mk().responder); await waitFor(() => expect(location()).toMatch(/^\/error\?code=403/)); cleanup(); // F-469: 범위 제한 계정(tmod)의 모르는 영역 = 403(실제 areaGate)
    renderApp('/import-excel?area=nope', fakeCatalog(meOf('tmodin'), [sys({ code: 'ERP', name: '통합ERP' })], AREAS).responder); // 기관 전체 조회 계정(tmodin) = 404 → 무시
    await waitFor(() => expect($('#xi-crumb')?.textContent).toBe('통합ERP'));
  });
});
