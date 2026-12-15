// @vitest-environment jsdom
// DDL 가져오기 화면(SC-36, /import — T-P5-104) — 읽기 미리보기 · 파일 · 가져올 위치 · 올리기 → 계획 → 반영 · 완료 · 가져오기 취소 · 권한 · 대상 시스템.
// 가짜 서버(catalogServer + modelImportServer, DDL 올리기만 여기서)로 응답만 정한다. 기준: docs/ux/mockups/import.html · behaviors/import.json.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Area, ModelImport } from '@neodb/api-client';
import { renderApp, type Responder } from './render';
import { meOf } from './fixtures';
import { area, fakeCatalog, sys } from './catalogServer';
import { batchOf, fakeImports, histEntry, planOf, ptable, sentOp, type FakeImports } from './modelImportServer';
import { SAMPLE, T, sysOffText } from '../src/pages/import/importDdl';

const AREAS: Area[] = [
  area({ id: 'e_hr', name: '인사관리' }),
  area({ id: 'e_fin', name: '재무회계', version: { ver: 2, state: 'review', baseVer: 1, rev: 1, work: null } }),
];
const P3 = (o: Parameters<typeof ptable>[0][] = [{ phys: 'RQRM_D' }, { phys: 'PRJ_M' }, { phys: 'TMP_LOG' }]) => planOf({ tables: o.map((t) => ptable(t)) });

type DdlAnswer = { status: number; body?: unknown };
type Reverse = { counts: Record<'no_pk' | 'no_type' | 'std_unmapped' | 'type_unmapped', number>; items: unknown[]; stdAlign: { columns: number; tables: string[] } };
function setup(meId = 'tmod', o: { path?: string; areas?: Area[]; prep?: (f: FakeImports) => void; ddl?: DdlAnswer[]; status?: ModelImport['status']; reverse?: Reverse; off?: 'ERP' } = {}) {
  const cat = fakeCatalog(meOf(meId), [sys({ code: 'ERP', name: '통합ERP' }), sys({ code: 'RQMS', name: '요구사항관리' })], o.areas ?? AREAS);
  if (o.off) cat.life[o.off] = { state: 'off', deletedAt: null, deletedByName: null, purgeAt: null };
  const imp = fakeImports(cat.responder);
  imp.plan = P3();
  o.prep?.(imp);
  const ddlSent: Array<{ body: Record<string, unknown>; key: string | null }> = [];
  const queue = [...(o.ddl ?? [])];
  /** ctl.meFail = 사용자 다시 확인(auth/me) 실패, ctl.planGate = 계획 응답을 이 약속이 풀릴 때까지 붙잡는다 */
  const ctl: { meFail: boolean; planGate: Promise<void> | null; planWaits: number } = { meFail: false, planGate: null, planWaits: 0 };
  const responder: Responder = async (url, init) => {
    const path = new URL(url, 'http://x').pathname;
    if (ctl.meFail && path === '/api/v1/auth/me') return { status: 503, body: { code: 'INTERNAL', message: '처리하지 못했습니다. 서버 오류입니다. 잠시 뒤 다시 하세요' } };
    if (ctl.planGate && /\/model-imports\/[^/]+\/plan$/.test(path)) {
      ctl.planWaits += 1;
      await ctl.planGate;
    }
    if ((init.method ?? 'GET') === 'POST' && /^\/api\/v1\/systems\/[^/]+\/model-imports\/ddl$/.test(path)) {
      const body = JSON.parse(init.body as string) as Record<string, unknown>;
      ddlSent.push({ body, key: new Headers(init.headers).get('idempotency-key') });
      const q = queue.shift();
      if (q) return q;
      const id = `ddl-${ddlSent.length}`;
      imp.batch = batchOf({ id, kind: 'ddl', status: o.status ?? 'ready', errorCode: o.status === 'failed' ? 'DDL_NO_TABLE' : null, fileName: String(body.fileName ?? 'DDL 붙여넣기.sql'), target: body.target as ModelImport['target'], areaName: (body.areaName as string) ?? null, areaId: (body.areaId as string) ?? null });
      imp.plan = { ...imp.plan, batchId: id };
      const notes = o.status === 'failed' ? [{ line: 1, code: 'DDL_NO_TABLE', lv: 'err', head: 'SELECT', params: {}, msg: 'CREATE TABLE 문을 찾지 못했습니다' }] : [];
      const reverse = o.reverse ?? { counts: { no_pk: 1, no_type: 0, std_unmapped: 0, type_unmapped: 0 }, items: [], stdAlign: { columns: 0, tables: [] } };
      return { status: 201, body: { batch: imp.batch, ddl: { dialect: 'Oracle', notes, reverse, stats: { statements: 4, tables: 3, columns: 9, indexes: 0, warnings: 0, errors: 0 } } } };
    }
    return imp.responder(url, init);
  };
  const r = renderApp(o.path ?? '/import?system=ERP', responder);
  return { cat, imp, r, ddlSent, ctl };
}

const $ = <E extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const findEl = <E extends HTMLElement = HTMLElement>(sel: string) =>
  waitFor(() => {
    const el = document.querySelector<E>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  });
const toasts = () => $('#toasts')?.textContent ?? '';
const location = () => screen.getByTestId('location').textContent;
const goBtn = () => $<HTMLButtonElement>('#go')!;
async function read(text = SAMPLE) {
  const box = await findEl<HTMLTextAreaElement>('#ddl');
  fireEvent.change(box, { target: { value: text } });
  fireEvent.click($('#parse')!);
  await waitFor(() => expect($('#pstate')!.textContent).not.toBe(''));
}
async function pick(f: File) {
  const input = await findEl<HTMLInputElement>('#sql-file');
  Object.defineProperty(input, 'files', { value: [f], configurable: true });
  fireEvent.change(input);
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('DDL 가져오기 화면 — 읽기 · 미리보기', () => {
  it('[BH-import-001][BH-import-012][BH-import-013] 경로 첫 칸 = 시스템, 빈 상태, 읽기 → 표 · 배지 · 요약 · ‘3개 테이블 가져오기’', async () => {
    setup();
    const crumb = await findEl<HTMLAnchorElement>('nav.crumbs a');
    await waitFor(() => expect(crumb.textContent).toBe('통합ERP'));
    expect(crumb.getAttribute('href')).toBe('/system?system=ERP');
    expect(document.title).toBe('DDL 가져오기 · NeoDB');
    expect($('#prev')!.textContent).toBe(T.empty);
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
    await read();
    expect($('#pstate')!.textContent).toBe('읽음');
    expect($('#psum')!.textContent).toBe('테이블 3 · 컬럼 9 · PK 2 · FK 1');
    expect(document.querySelectorAll('#prev tr')).toHaveLength(3);
    expect(document.querySelector('#prev tr.row-warning')!.textContent).toContain('TMP_LOG');
    await waitFor(() => expect(goBtn().textContent).toBe('3개 테이블 가져오기'));
    expect(goBtn().className).toContain('primary');
    expect($('#foot-note')!.textContent).toContain('PK 없는 테이블 1개는 경고와 함께 가져옵니다');
  });

  it('[BH-import-010] 잘못된 예시 — 읽기 실패 · 결과 행은 오류만 · [가져오기] 흐리게', async () => {
    setup();
    fireEvent.click(await findEl('#ex-bad'));
    await waitFor(() => expect($('#pstate')!.textContent).toBe('읽기 실패'));
    expect($<HTMLTextAreaElement>('#ddl')!.value).toBe(T.bad);
    expect($('#prev tr.row-danger')!.textContent).toMatch(/^1줄: .*CREATE TABLE 문을 찾지 못했습니다/);
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
  });

  it('[BH-import-012] 빈 DDL을 읽으면 ‘결과 없음’이 아니라 읽기 실패 행 — 공백만이면 표는 오류 줄', async () => {
    setup();
    await read('   ');
    expect($('#pstate')!.textContent).toBe('읽기 실패');
  });

  it('[BH-import-006] 파일 — .sql 읽음 · 토스트, 2MB 넘음 · 텍스트 아님 → 파일 읽기 실패 + 오류 행 + 토스트(칸 그대로)', async () => {
    setup();
    await pick(new File([SAMPLE], 'rq.sql', { type: 'text/plain' }));
    await waitFor(() => expect($<HTMLTextAreaElement>('#ddl')!.value).toBe(SAMPLE));
    await waitFor(() => expect($('#pstate')!.textContent).toBe('읽음'));
    expect(toasts()).toContain('‘rq.sql’을(를) 읽었습니다 — 미리보기를 확인하세요');
    const big = new File(['x'], 'big.sql');
    Object.defineProperty(big, 'size', { value: 2 * 1024 * 1024 + 1 });
    await pick(big);
    await waitFor(() => expect($('#pstate')!.textContent).toBe('파일 읽기 실패'));
    expect($('#prev')!.textContent).toBe('big.sql — 2MB를 넘는 파일은 읽지 않습니다');
    expect(toasts()).toContain('‘big.sql’을(를) 읽지 못했습니다 — 2MB를 넘는 파일은 읽지 않습니다');
    expect($<HTMLTextAreaElement>('#ddl')!.value).toBe(SAMPLE);
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
    await pick(new File(['C\u0000R'], 'bin.sql'));
    await waitFor(() => expect($('#prev')!.textContent).toBe('bin.sql — 텍스트(.sql) 파일이 아닙니다'));
    // 예시 불러오기 — 읽던 결과를 버리고 예시로
    fireEvent.click($('#ex-file')!);
    await waitFor(() => expect($('#pstate')!.textContent).toBe('읽음'));
  });
});

describe('DDL 가져오기 화면 — 가져올 위치 · 권한 · 대상 시스템', () => {
  it('[BH-import-014][BH-import-015] 기본 새 영역 · 이름 기본값, 기존 영역으로 바꾸면 이름 칸 숨김 · 이력 · 영역 고르기(흐린 영역 이유)', async () => {
    const { imp } = setup();
    await findEl('#dd-body');
    expect($<HTMLInputElement>('#newname')!.value).toBe('현행 요구사항 DB');
    const sel = $<HTMLSelectElement>('#dst-area')!;
    await waitFor(() => expect(sel.options).toHaveLength(2));
    expect(sel.disabled).toBe(true);
    expect([...sel.options].map((x) => [x.textContent, x.disabled])).toEqual([
      ['인사관리 · v1', false],
      ['재무회계 · v2 (결재 중)', true],
    ]);
    fireEvent.click(screen.getByRole('radio', { name: '기존 업무 영역에 추가' }));
    expect($('#newname')).toBeNull();
    expect(sel.disabled).toBe(false);
    expect($('#dd-mode-t')!.textContent).toContain('추가만');
    await waitFor(() => expect(sentOp(imp, 'history').length).toBeGreaterThan(0));
    fireEvent.change(sel, { target: { value: 'e_hr' } });
    expect(sel.value).toBe('e_hr');
  });

  it('[BH-import-015][BH-import-022] ?area= 작업 중 영역 → 기존 영역에 추가 미리 고름 · [취소] = model?area=', async () => {
    setup('tmod', { path: '/import?area=e_hr' });
    await findEl('#dd-body');
    await waitFor(() => expect(screen.getByRole<HTMLInputElement>('radio', { name: '기존 업무 영역에 추가' }).checked).toBe(true));
    expect($<HTMLSelectElement>('#dst-area')!.value).toBe('e_hr');
    expect($('#cancel')!.getAttribute('href')).toBe('/model?area=e_hr');
    fireEvent.click($('#src-xls')!);
    await waitFor(() => expect(location()).toBe('/import-excel?area=e_hr'));
  });

  it('[BH-import-003] DA — 조회 전용 띠 · [가져오기] 흐리게(읽기는 됨)', async () => {
    setup('tda');
    expect((await findEl('#dd-ro')).textContent).toBe(`조회 전용 — ${T.noRole}`);
    await read();
    expect($('#pstate')!.textContent).toBe('읽음');
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
    expect(goBtn().textContent).toBe('가져오기');
  });

  it('[BH-import-004] 모델러 · 담당 밖 시스템 — 담당 시스템 추가 요청 링크', async () => {
    setup('tmod', { path: '/import?system=RQMS' });
    const ro = await findEl('#dd-ro');
    await waitFor(() => expect(ro.textContent).toContain('내 담당 시스템에 요구사항관리가 없어 가져오기를 할 수 없습니다.'));
    expect(ro.querySelector('a')!.getAttribute('href')).toBe(`/mypage?req=sys&sys=${encodeURIComponent('요구사항관리')}`);
  });

  it('[BH-import-028] 요청한 시스템 ≠ 영역의 시스템 — 막는 띠 · [가져오기]는 토스트만(올리지 않음)', async () => {
    const { ddlSent } = setup('tmod', { path: '/import?system=RQMS&area=e_hr' });
    const b = await findEl('#sys-req');
    expect(b.textContent).toContain('요청한 시스템(요구사항관리)은');
    expect(b.textContent).toContain('지금 시스템은 통합ERP입니다');
    await read();
    expect($('#foot-note')!.textContent).toContain('요청한 시스템(요구사항관리)은');
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('요청한 시스템(요구사항관리)은'));
    expect(ddlSent).toHaveLength(0);
  });
});

describe('DDL 가져오기 화면 — 가져오기 · 완료 · 취소', () => {
  it('[BH-import-019][BH-import-026][BH-import-027] 새 영역 — 올리기(sql · 방언 · 대상 · 이름 · 멱등 키) → 계획 → 반영 → 완료 화면 · 표준 맞추기 · 새 영역 가져오기 취소', async () => {
    const { imp, ddlSent } = setup();
    await read();
    fireEvent.change($('#newname')!, { target: { value: '요구 DB' } });
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#xi-done-t')?.textContent).toBe('가져왔습니다 — 요구 DB v1 작업 중'));
    // 붙여넣기(칸에 직접 입력)면 파일 이름은 보내지 않는다(서버 기본값 ‘DDL 붙여넣기.sql’)
    expect(ddlSent[0]!.body).toEqual({ sql: SAMPLE, dialect: 'Oracle', target: 'new_area', areaName: '요구 DB' });
    expect(ddlSent[0]!.key).toBeTruthy();
    expect(sentOp(imp, 'commit')[0]!.body).toEqual({ planSeq: 3 });
    expect(screen.getByRole('link', { name: '표준 맞추기' }).getAttribute('href')).toBe('/standardize?area=a-new&from=import&imp=ddl-1');
    expect($('#dd-again')).not.toBeNull();
    // 027: 새 영역 취소 — 영역째 삭제됨(30일 보관)
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-undo')!.textContent).toBe('취소 확인'));
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-done-t')!.textContent).toBe('가져오기를 취소했습니다 — 업무 영역 ‘요구 DB’은(는) 삭제됨(30일 보관)'));
  });

  it('[BH-import-020][BH-import-024][BH-import-025] 기존 영역 — 건너뜀 · 되살림 계획이면 멈추고 띠 · 되살림 고르기(choices) · 다시 눌러 반영 · 취소 뒤 입력 화면', async () => {
    const { imp, ddlSent } = setup('tmod', {
      path: '/import?area=e_hr',
      prep: (f) => {
        f.plan = P3([{ phys: 'RQRM_D', action: 'skip', fileDiff: { areaId: 'e_hr', entityId: 'e1', items: ['컬럼 수'] } }, { phys: 'PRJ_M', action: 'revive', revive: { entityId: 'e2', source: 'deleted', ver: null }, reviveChoice: 'revive' }, { phys: 'TMP_LOG' }]);
        f.commitResult = { areaId: 'e_hr', changeBatchId: 'cb', created: { area: false, columns: 5, relations: 1, revived: 1, tables: 2 }, ver: 1 };
        f.undoPlan = { areaDeleted: false, changeBatchId: null, dryRun: true, edited: [], relations: 1, remove: 2, seq: 7 };
      },
    });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-exist')?.textContent).toContain('이미 있는 테이블 1개는 건너뜁니다'));
    expect($('#dd-exist')!.textContent).toContain('그중 1개는 DDL과 다른 점이 있습니다');
    expect(ddlSent[0]!.body).toMatchObject({ target: 'existing_area', areaId: 'e_hr' });
    expect(toasts()).toContain(T.recheck);
    expect(sentOp(imp, 'commit')).toHaveLength(0);
    const rowTxt = (phys: string) => document.querySelector(`#prev tr[data-phys="${phys}"]`)!.textContent;
    expect(rowTxt('RQRM_D')).toContain('건너뜀 — 이미 있음');
    expect(rowTxt('RQRM_D')).toContain('파일과 다른 점 1');
    expect(rowTxt('PRJ_M')).toContain('되살림 — 지운 테이블');
    expect($('#foot-note')!.textContent).toContain('이미 있는 테이블 1개는 건너뛰고 2개를 추가합니다(그중 지운 테이블 1개는 원래 엔터티로 되살림)');
    expect(goBtn().textContent).toBe('2개 테이블 가져오기');
    // 024: 새로 추가 고르기 → choices(revive) · 다시 계획
    imp.plan = P3([{ phys: 'RQRM_D', action: 'skip' }, { phys: 'PRJ_M', action: 'add', revive: { entityId: 'e2', source: 'deleted', ver: null }, reviveChoice: 'new' }, { phys: 'TMP_LOG' }]);
    fireEvent.click(screen.getByRole('radio', { name: '새로 추가(새 id)' }));
    await waitFor(() => expect(sentOp(imp, 'choices')).toHaveLength(1));
    expect((sentOp(imp, 'choices')[0]!.body as { choices: { revive: Record<string, string> } }).choices.revive).toEqual({ PRJ_M: 'new' });
    await waitFor(() => expect(rowTxt('PRJ_M')).toContain('새로 추가 — DROP/CREATE 주의'));
    expect($('#dd-rev')!.textContent).toContain('주의 — 운영 DB에는 DROP/CREATE로 나갈 수 있습니다');
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#xi-done-t')?.textContent).toBe('가져왔습니다 — 인사관리 v1 작업 중'));
    expect(ddlSent).toHaveLength(1);
    // 기존 영역 취소 → 안내 토스트 · 입력 화면(칸 그대로)
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#xi-undo')!.textContent).toBe('취소 확인'));
    fireEvent.click($('#xi-undo')!);
    await waitFor(() => expect($('#dd-body')).not.toBeNull());
    expect(toasts()).toContain('가져오기를 취소했습니다');
    expect($<HTMLTextAreaElement>('#ddl')!.value).toBe(SAMPLE);
  });

  it('계획을 받은 뒤 DDL을 고치면 그 묶음은 버린다(discard) — 다시 누르면 새로 올린다', async () => {
    const { imp, ddlSent } = setup('tmod', { prep: (f) => (f.plan = P3([{ phys: 'RQRM_D', action: 'skip' }, { phys: 'PRJ_M' }, { phys: 'TMP_LOG' }])) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-exist')).not.toBeNull());
    fireEvent.change($('#ddl')!, { target: { value: `${SAMPLE}\n` } });
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(1));
    expect($('#dd-exist')).toBeNull();
    fireEvent.click($('#parse')!);
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(goBtn());
    await waitFor(() => expect(ddlSent).toHaveLength(2));
  });

  it('[BH-import-016] 이름 비움 → 토스트 · 이름 칸 초점(올리지 않음)', async () => {
    const { ddlSent } = setup();
    await read();
    fireEvent.change($('#newname')!, { target: { value: '  ' } });
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(T.noName));
    expect(document.activeElement).toBe($('#newname'));
    expect(ddlSent).toHaveLength(0);
  });

  it('[BH-import-017] 실행 순간 영역이 결재 중 → 토스트 · 올리지 않음', async () => {
    const { cat, ddlSent } = setup('tmod', { path: '/import?area=e_hr' });
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    cat.areas[0]!.version = { ...cat.areas[0]!.version, state: 'review' };
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('그 업무 영역은 지금 편집할 수 없습니다(결재 중) — 가져오지 않았습니다'));
    expect(ddlSent).toHaveLength(0);
  });

  it('[BH-import-018] 다른 탭 사용자 바뀜 → 토스트 + [새로고침] · 올리지 않음', async () => {
    const { cat, ddlSent } = setup();
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    cat.me = meOf('tmodin');
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('다른 탭에서 사용자가 바뀌었습니다(지금 시험 모델러(내부)) — 새로고침한 뒤 다시 처리하세요'));
    expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
    expect(ddlSent).toHaveLength(0);
  });

  it('올리기 실패 — 같은 이름(409 CONFLICT_DUPLICATE)은 이름 칸 초점, 그 밖(409 CONFLICT_STATE · W-6)은 서버 문장 토스트, 읽기 실패 묶음은 오류 줄 토스트', async () => {
    const dup = { status: 409, body: { code: 'CONFLICT_DUPLICATE', message: '저장하지 않았습니다. 같은 이름이 있습니다. 다른 이름을 쓰세요' } };
    const off = { status: 409, body: { code: 'CONFLICT_STATE', message: '가져오지 않았습니다. 시스템이 사용 중지됐습니다. 관리자에게 문의하세요' } };
    setup('tmod', { ddl: [dup, off] });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('이 시스템에 같은 이름의 업무 영역이 있습니다 — 가져오지 않았습니다'));
    expect(document.activeElement).toBe($('#newname'));
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('가져오지 않았습니다. 시스템이 사용 중지됐습니다'));
    cleanup();
    setup('tmod', { status: 'failed' });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('CREATE TABLE 문을 찾지 못했습니다'));
  });

  it('반영 실패 — 계획 바뀜(409 IMPORT_PLAN_CHANGED)은 다시 계획 + 안내, 기존 영역 403은 편집 불가 토스트, 그 밖은 실패 토스트', async () => {
    const changed = { status: 409, body: { code: 'IMPORT_PLAN_CHANGED', message: '가져오지 않았습니다. 계획이 바뀌었습니다. 다시 확인하세요' } };
    const denied = { status: 403, body: { code: 'FORBIDDEN', message: '가져오지 않았습니다. 권한이 없습니다. 담당자에게 문의하세요' } };
    const { imp } = setup('tmod', { path: '/import?area=e_hr', prep: (f) => (f.queue.commit = [changed, denied]) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('그사이 모델이 바뀌어 추가 · 건너뜀 · 되살릴 대상이 달라졌습니다'));
    expect(sentOp(imp, 'plan').length).toBeGreaterThanOrEqual(2);
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('그 업무 영역은 지금 편집할 수 없습니다 — 가져오지 않았습니다'));
  });

  it('막는 오류 계획(blocked)이면 아래 줄에 이유 · [가져오기] 흐리게', async () => {
    setup('tmod', { prep: (f) => (f.plan = { ...planOf({ tables: [ptable({ phys: 'RQRM_D', action: 'exclude' })], gate: 'blocked', summary: { blocking: 1 } }) }) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#foot-note')!.textContent).toBe('막는 오류가 있어 가져올 수 없습니다 — 1건'));
    expect(document.querySelector('#prev tr[data-phys="RQRM_D"]')!.textContent).toContain('오류 — 등록 불가');
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
  });
});

describe('DDL 가져오기 화면 — 리뷰 1 수정(TP5104-01 ~ 08)', () => {
  const STALE = { status: 409, body: { code: 'CONFLICT_STALE_REVISION', message: '저장하지 않았습니다. 그사이 다른 사람이 바꿨습니다. 새로고침한 뒤 다시 하세요' } };
  const FAIL500 = { status: 500, body: { code: 'INTERNAL', message: '처리하지 못했습니다. 서버 오류입니다. 잠시 뒤 다시 하세요' } };

  it('[TP5104-01] 읽은 뒤 DDL을 고치면 미리보기가 낡음 — [가져오기] 흐리게 + 다시 [읽기] 안내, 누르면 올리지 않음', async () => {
    const { ddlSent } = setup();
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    fireEvent.change($('#ddl')!, { target: { value: `${SAMPLE}\n-- 고침` } });
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBe('true'));
    expect($('#foot-note')!.textContent).toBe(T.stale);
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(T.stale));
    expect(ddlSent).toHaveLength(0);
    fireEvent.click($('#parse')!);
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
  });

  it('[TP5104-01] 계획 응답을 기다리는 동안 입력이 바뀌면 그 응답은 버리고 자동 반영하지 않는다(묶음 버림)', async () => {
    const { imp, ctl } = setup();
    let open!: () => void;
    ctl.planGate = new Promise<void>((r) => (open = r));
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(ctl.planWaits).toBe(1));
    fireEvent.change($('#newname')!, { target: { value: '다른 이름' } });
    open();
    await waitFor(() => expect(toasts()).toContain(T.moved));
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(1));
    expect(sentOp(imp, 'commit')).toHaveLength(0);
    expect($('#xi-done-t')).toBeNull();
  });

  it('[TP5104-02] 올린 뒤 계획 받기가 실패하면 묶음을 들고 있다가 같은 입력이면 계획부터 다시(새 묶음 없음)', async () => {
    const { imp, ddlSent } = setup('tmod', { prep: (f) => (f.queue.plan = [FAIL500]) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('검사 결과를 받지 못했습니다'));
    expect(ddlSent).toHaveLength(1);
    await waitFor(() => expect(goBtn().getAttribute('aria-busy')).toBeNull());
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#xi-done-t')?.textContent).toBe('가져왔습니다 — 현행 요구사항 DB v1 작업 중'));
    expect(ddlSent).toHaveLength(1);
    expect(sentOp(imp, 'plan')).toHaveLength(2);
    expect(sentOp(imp, 'commit')).toHaveLength(1);
  });

  it('[TP5104-02] 버리기는 서버 응답까지 — 낡은 rev(409)면 최신 rev로 다시, 실패하면 안내 + [다시 시도]', async () => {
    const { imp } = setup('tmod', { prep: (f) => (f.plan = P3([{ phys: 'RQRM_D', action: 'skip' }, { phys: 'PRJ_M' }, { phys: 'TMP_LOG' }])) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-exist')).not.toBeNull());
    // 그사이 묶음 rev가 올라갔다(다른 탭) — 첫 버리기는 낡은 rev → 묶음을 다시 읽어 최신 rev로
    imp.batch!.rev += 1;
    fireEvent.change($('#ddl')!, { target: { value: `${SAMPLE}\n` } });
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(2));
    const d = sentOp(imp, 'discard');
    expect(d[1]!.ifMatch).toBe(String(imp.batch!.rev - 1));
    await waitFor(() => expect(imp.batch!.status).toBe('discarded'));
    // 버리기 실패 — 안내 + [다시 시도]
    cleanup();
    const s2 = setup('tmod', { prep: (f) => (f.plan = P3([{ phys: 'RQRM_D', action: 'skip' }, { phys: 'PRJ_M' }, { phys: 'TMP_LOG' }])) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-exist')).not.toBeNull());
    s2.imp.queue.discard = [FAIL500];
    fireEvent.change($('#ddl')!, { target: { value: `${SAMPLE}\n` } });
    await waitFor(() => expect(toasts()).toContain(T.discardFail));
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(s2.imp.batch!.status).toBe('discarded'));
    expect(STALE.status).toBe(409);
  });

  it('[TP5104-03] 새 영역 계획이 needChoice — 뺄 테이블 목록 · 안내, [가져오기] = 선택 저장(skipBlocked) → 새 계획으로 반영', async () => {
    const tables = () => [ptable({ phys: 'RQRM_D' }), ptable({ phys: 'PRJ_M' }), ptable({ phys: 'TMP_LOG', action: 'exclude' })];
    const { imp } = setup('tmod', { prep: (f) => (f.plan = planOf({ tables: tables(), gate: 'needChoice', summary: { blocking: 1 } })) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-skip')?.textContent).toContain('TMP_LOG'));
    expect(sentOp(imp, 'commit')).toHaveLength(0);
    expect($('#foot-note')!.textContent).toContain('오류 테이블 1개는 빼고 2개를 추가합니다');
    expect(goBtn().textContent).toBe('2개 테이블 가져오기');
    // 선택 저장 뒤 서버 계획 = ok
    imp.plan = planOf({ tables: tables(), gate: 'ok', summary: { blocking: 1 } });
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#xi-done-t')).not.toBeNull());
    const ch = sentOp(imp, 'choices');
    expect(ch).toHaveLength(1);
    expect((ch[0]!.body as { choices: { skipBlocked: boolean } }).choices.skipBlocked).toBe(true);
    expect(sentOp(imp, 'commit')).toHaveLength(1);
    expect(sentOp(imp, 'commit')[0]!.body).toEqual({ planSeq: 4 });
  });

  it('[TP5104-04] 사용자 다시 확인(auth/me)이 실패하면 쓰지 않고 안내', async () => {
    const { ddlSent, ctl } = setup();
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    ctl.meFail = true;
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(T.meFail));
    expect(ddlSent).toHaveLength(0);
  });

  it('[TP5104-05] 미리보기 때 본 작업 버전 · 수정 번호가 쓰기 전에 바뀌면 다시 확인(올리지 · 반영하지 않음)', async () => {
    const { cat, imp, ddlSent } = setup('tmod', { path: '/import?area=e_hr', prep: (f) => (f.plan = P3([{ phys: 'RQRM_D', action: 'skip' }, { phys: 'PRJ_M' }, { phys: 'TMP_LOG' }])) });
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    // 화면은 v1을 보였는데 그사이 v1 확정 → v2 작업 중
    cat.areas[0] = { ...cat.areas[0]!, version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } };
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(T.pinMoved));
    expect(ddlSent).toHaveLength(0);
    await waitFor(() => expect(($<HTMLSelectElement>('#dst-area')!.selectedOptions[0]!.textContent ?? '')).toContain('v2'));
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-exist')).not.toBeNull());
    expect(ddlSent).toHaveLength(1);
    // 계획을 본 뒤 저장본(rev)이 바뀜 → 반영하지 않고 그 묶음은 버린다
    cat.areas[0] = { ...cat.areas[0]!, version: { ver: 2, state: 'edit', baseVer: 1, rev: 2, work: null } };
    fireEvent.click(goBtn());
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(1));
    expect(sentOp(imp, 'commit')).toHaveLength(0);
  });

  it('[TP5104-06][BH-import-028] 사용 중지된 시스템 — 막는 띠 · [가져오기] 토스트만(올리지 않음) · 이력의 [가져오기 취소] 흐리게', async () => {
    const { ddlSent } = setup('tmod', { path: '/import?area=e_hr', off: 'ERP', prep: (f) => (f.history = [histEntry({ id: 'h1', kind: 'ddl', fileName: 'a.sql' })]) });
    const banner = await findEl('#sys-off');
    expect(banner.textContent).toContain(sysOffText('통합ERP', 'off'));
    await read();
    expect($('#foot-note')!.textContent).toBe(sysOffText('통합ERP', 'off'));
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(sysOffText('통합ERP', 'off')));
    expect(ddlSent).toHaveLength(0);
    // 가져오기 취소(이력)도 막음 + 이유
    const undo = await waitFor(() => screen.getByRole('button', { name: '가져오기 취소' }));
    expect(undo.getAttribute('aria-disabled')).toBe('true');
    expect($('#ih-why-h1')!.textContent).toContain(sysOffText('통합ERP', 'off'));
  });

  it('[TP5104-06][BH-import-028] 서버가 시스템 사용 중지 · 삭제(409 CONFLICT_STATE system_*)로 거절하면 그때부터 막는 띠', async () => {
    const off = { status: 409, body: { code: 'CONFLICT_STATE', message: '가져오지 않았습니다. 시스템이 삭제됐습니다. 관리자에게 문의하세요', detail: { reason: 'system_deleted' } } };
    const { ddlSent } = setup('tmod', { ddl: [off] });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#sys-off')?.textContent).toContain(sysOffText('통합ERP', 'deleted')));
    expect(goBtn().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(goBtn());
    await waitFor(() => expect(ddlSent).toHaveLength(1));
  });

  it('[TP5104-07][BH-import-025] [파일과 다른 점 N]을 누르면 서버 fileDiff 내용이 펼쳐진다', async () => {
    setup('tmod', { path: '/import?area=e_hr', prep: (f) => (f.plan = P3([{ phys: 'RQRM_D', action: 'skip', fileDiff: { areaId: 'e_hr', entityId: 'e1', items: ['컬럼 수 — 모델 4 · 파일 5', 'REQ_CUST_NM 타입'] } }, { phys: 'PRJ_M', action: 'skip' }, { phys: 'TMP_LOG' }])) });
    await read();
    fireEvent.click(goBtn());
    const btn = await waitFor(() => screen.getByRole('button', { name: '파일과 다른 점 2' }));
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    const list = $(`#${btn.getAttribute('aria-controls')!}`)!;
    expect(list.hidden).toBe(true);
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(list.hidden).toBe(false);
    expect(list.textContent).toContain('컬럼 수 — 모델 4 · 파일 5');
    expect(list.textContent).toContain('REQ_CUST_NM 타입');
    expect(document.querySelector('#prev tr[data-phys="PRJ_M"]')!.textContent).toContain('파일과 같음');
  });

  it('[TP5104-08][RV-R03] 서버 리버스 점검(PK 없음 · 타입 없음 · 미매핑)을 완료 화면에 보이고 [표준 맞추기]로 잇는다', async () => {
    const reverse: Reverse = {
      counts: { no_pk: 1, no_type: 1, type_unmapped: 1, std_unmapped: 2 },
      items: [
        { kind: 'no_pk', table: 'TMP_LOG', column: null, logical: '임시로그', type: null, std: null, line: 13 },
        { kind: 'no_type', table: 'PRJ_M', column: 'PRJ_NM', logical: '프로젝트명', type: null, std: null, line: 9 },
        { kind: 'type_unmapped', table: 'TMP_LOG', column: 'LOG_TEXT', logical: '로그내용', type: 'CLOB', std: null, line: 14 },
        { kind: 'std_unmapped', table: 'RQRM_D', column: 'RQRM_NM', logical: '요구사항명', type: 'VARCHAR2(100)', std: 'comb', line: 3 },
        { kind: 'std_unmapped', table: 'RQRM_D', column: 'REQ_CUST_NM', logical: '요청고객명', type: 'VARCHAR2(100)', std: 'unreg', line: 4 },
      ],
      stdAlign: { columns: 2, tables: ['RQRM_D'] },
    };
    setup('tmod', { reverse });
    await read();
    fireEvent.click(goBtn());
    const card = await findEl('#dd-rcheck');
    expect(card.textContent).toContain('PK 없음 1 · 타입 없음 1 · 타입 매핑 없음 1 · 표준용어 미매핑 2');
    expect(card.textContent).toContain('TMP_LOG — PK 없음');
    expect(card.textContent).toContain('PRJ_M.PRJ_NM — 타입 없음');
    expect(card.textContent).toContain('TMP_LOG.LOG_TEXT — 타입 매핑 없음(CLOB)');
    expect(card.textContent).toContain('RQRM_D.RQRM_NM — 표준용어 미매핑(조합 가능)');
    expect(card.textContent).toContain('RQRM_D.REQ_CUST_NM — 표준용어 미매핑(미등록)');
    expect(card.textContent).toContain('[표준 맞추기]에서 확인한 뒤에만 바뀝니다 — 표준 맞추기 대상 컬럼 2개(테이블 1개)');
    expect(screen.getByRole('link', { name: '표준 맞추기' }).getAttribute('href')).toBe('/standardize?area=a-new&from=import&imp=ddl-1');
  });
});

describe('DDL 가져오기 화면 — 재리뷰 1 수정(TP5104-01 · 02 · 03 · 05)', () => {
  const FAIL500 = { status: 500, body: { code: 'INTERNAL', message: '처리하지 못했습니다. 서버 오류입니다. 잠시 뒤 다시 하세요' } };

  it('[TP5104-01] 계획 응답을 기다리는 동안 새 파일을 고르면 고르는 즉시 무효 — 읽기가 실패해도 이전 DDL은 반영하지 않는다', async () => {
    const { imp, ctl } = setup();
    let open!: () => void;
    ctl.planGate = new Promise<void>((r) => (open = r));
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(ctl.planWaits).toBe(1));
    const big = new File(['x'], 'big.sql');
    Object.defineProperty(big, 'size', { value: 2 * 1024 * 1024 + 1 });
    await pick(big);
    await waitFor(() => expect($('#pstate')!.textContent).toBe('파일 읽기 실패'));
    open();
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(1));
    await waitFor(() => expect(goBtn().getAttribute('aria-busy')).toBeNull());
    expect(sentOp(imp, 'commit')).toHaveLength(0);
    expect($('#xi-done-t')).toBeNull();
  });

  it('[TP5104-01] 계획 응답을 기다리는 동안 새 파일을 고르고 아직 읽는 중이어도 이전 DDL은 반영하지 않는다', async () => {
    const { imp, ctl } = setup();
    let open!: () => void;
    ctl.planGate = new Promise<void>((r) => (open = r));
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(ctl.planWaits).toBe(1));
    await pick(new File([`${SAMPLE}\n-- 새 파일`], 'next.sql', { type: 'text/plain' }));
    open();
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(1));
    await waitFor(() => expect($<HTMLTextAreaElement>('#ddl')!.value).toContain('-- 새 파일'));
    await waitFor(() => expect(goBtn().getAttribute('aria-busy')).toBeNull());
    expect(sentOp(imp, 'commit')).toHaveLength(0);
    expect($('#xi-done-t')).toBeNull();
  });

  it('[TP5104-02] 서버가 읽지 못한 묶음(failed)도 응답 직후 들고 있다가 입력이 바뀌면 버린다', async () => {
    const { imp, ddlSent } = setup('tmod', { status: 'failed' });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('가져오지 않았습니다 — 1줄: CREATE TABLE 문을 찾지 못했습니다'));
    expect(ddlSent).toHaveLength(1);
    await waitFor(() => expect(goBtn().getAttribute('aria-busy')).toBeNull());
    fireEvent.change($('#ddl')!, { target: { value: `${SAMPLE}\n-- 고침` } });
    await waitFor(() => expect(sentOp(imp, 'discard')).toHaveLength(1));
    expect(sentOp(imp, 'discard')[0]!.id).toBe('ddl-1');
    await waitFor(() => expect(imp.batch!.status).toBe('discarded'));
  });

  it('[TP5104-03] 빼고 가져오기 선택을 저장한 뒤 계획 받기가 실패하면 다시 누를 때 계획부터(낡은 rev로 선택을 다시 저장하지 않음)', async () => {
    const tables = () => [ptable({ phys: 'RQRM_D' }), ptable({ phys: 'PRJ_M' }), ptable({ phys: 'TMP_LOG', action: 'exclude' })];
    const { imp } = setup('tmod', { prep: (f) => (f.plan = planOf({ tables: tables(), gate: 'needChoice', summary: { blocking: 1 } })) });
    await read();
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-skip')?.textContent).toContain('TMP_LOG'));
    imp.plan = planOf({ tables: tables(), gate: 'ok', summary: { blocking: 1 } });
    imp.queue.plan = [FAIL500];
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain('검사 결과를 받지 못했습니다'));
    expect(sentOp(imp, 'choices')).toHaveLength(1);
    await waitFor(() => expect(goBtn().getAttribute('aria-busy')).toBeNull());
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#xi-done-t')).not.toBeNull());
    expect(sentOp(imp, 'choices')).toHaveLength(1);
    expect(toasts()).not.toContain('그사이 다른 사람이 바꿨습니다');
    expect(sentOp(imp, 'commit')).toHaveLength(1);
    // 반영은 선택 저장이 올린 새 rev로
    expect(sentOp(imp, 'commit')[0]!.ifMatch).toBe(String(Number(sentOp(imp, 'choices')[0]!.ifMatch) + 1));
  });

  it('[TP5104-06][BH-import-028] 화면을 연 뒤 시스템이 사용 중지되면 [가져오기]는 쓰기 직전 다시 확인해 올리지 않고 막는 띠 · 이력 [가져오기 취소]도 흐리게', async () => {
    const { cat, imp, ddlSent } = setup('tmod', { path: '/import?area=e_hr', prep: (f) => (f.history = [histEntry({ id: 'h-1', status: 'applied' })]) });
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    expect($('#sys-off')).toBeNull();
    cat.life.ERP = { state: 'off', deletedAt: null, deletedByName: null, purgeAt: null };
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(sysOffText('통합ERP', 'off')));
    expect(ddlSent).toHaveLength(0);
    await findEl('#sys-off');
    expect(sentOp(imp, 'undo')).toHaveLength(0);
  });

  it('[TP5104-05] 작업 버전 · 수정 번호는 미리보기를 만들 때 고정 — 그 뒤 화면 목록이 새 버전으로 바뀌었어도 쓰기 직전 다시 확인', async () => {
    const { cat, r, ddlSent } = setup('tmod', { path: '/import?area=e_hr', prep: (f) => (f.plan = P3([{ phys: 'RQRM_D', action: 'skip' }, { phys: 'PRJ_M' }, { phys: 'TMP_LOG' }])) });
    await read();
    await waitFor(() => expect(goBtn().getAttribute('aria-disabled')).toBeNull());
    // 미리보기는 v1로 만들었다 — 그 뒤 v1 확정 → v2 작업 중, 화면 목록도 이미 v2를 받았다(첫 클릭 전에)
    cat.areas[0] = { ...cat.areas[0]!, version: { ver: 2, state: 'edit', baseVer: 1, rev: 1, work: null } };
    await r.queryClient.refetchQueries();
    await waitFor(() => expect(($<HTMLSelectElement>('#dst-area')!.selectedOptions[0]!.textContent ?? '')).toContain('v2'));
    fireEvent.click(goBtn());
    await waitFor(() => expect(toasts()).toContain(T.pinMoved));
    expect(ddlSent).toHaveLength(0);
    // 다시 확인한 뒤(새로 고정) 누르면 올린다
    await waitFor(() => expect(goBtn().getAttribute('aria-busy')).toBeNull());
    fireEvent.click(goBtn());
    await waitFor(() => expect($('#dd-exist')).not.toBeNull());
    expect(ddlSent).toHaveLength(1);
  });
});
