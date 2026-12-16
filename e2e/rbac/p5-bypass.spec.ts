// P5 권한 우회 시도(T-P5-951) — p5-task-list 109줄 그대로: DB 카탈로그(view · collect · source · import · 보관 · 시스템 상태 R-14 · CAT-9 · CAT-10),
// DDL 가져오기(model.edit · 대상 시스템), 영역 이동(양쪽 영역 · 결재 중 · 확정본), 참조(같은 시스템만), 시스템 컬럼 세트(settings · If-Match),
// 라이브러리(등록), 보안 속성 직접 지정 감사(D-174 — 편집 권한 없는 계정은 못 바꿈 · 실행자가 감사에 남음), 계정 삭제 · 인증 방식 변경 · 위험 조합 사유(F-1496),
// 볼 수 없는 시스템 · 영역 이름이 응답에 새는 곳.
// 화면보다 API를 먼저 본다(화면 표시는 e2e/scenarios/s22 · s29 · behaviors가 덮는다). 거부 뒤에는 값이 그대로인지 다시 읽는다.
// 자료: 시스템 · 원천 · 판 · 업무 영역은 Admin API, 엔터티는 공동 편집 접속(DB 직접 insert 없음). DB는 시나리오 훅이 시드 TEMPLATE에서 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { ATTR_SECURITY_AUDIT, SYSCOL_AUDIT } from '../../packages/domain/src/index';
import { addEntity, entitiesMap, setAttr, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiLogin, ok } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { makeUser } from '../fixtures/p4-307-data';
import { confirmArea, submitArea } from '../fixtures/area-admin-data';
import { C2_FILES, SCH } from '../behaviors/p5-206-db-catalog-c2-data';
import { ensureSystem, mkSource, saveFiles } from '../scenarios/dbcat-support';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial', timeout: 240_000 });
resetScenarioBeforeAll();

const TAG = `P5${Math.floor(Math.random() * 9000 + 1000)}`;
const base = () => test.info().project.use.baseURL!;
const key = () => ({ 'idempotency-key': randomUUID() });
let collab: CollabHandle | null = null;
const ctx: Record<string, APIRequestContext> = {};
const as = async (id: string): Promise<APIRequestContext> => (ctx[id] ??= await apiLogin(base(), id));
const src = { ERP: '', RQMS: '' };
const snap = { ERP: '', RQMS: '' };
/** 업무 영역: A · B · C = ERP(A 원본 · B 결재 중으로 · C 확정본으로), R = RQMS */
const area = { A: '', B: '', C: '', R: '' };
const areaName = { A: `권한A ${TAG}`, B: `권한B ${TAG}`, C: `권한C ${TAG}`, R: `요구권한R ${TAG}` };
const EA = `ea-${TAG}`; // A의 엔터티(이동 · 라이브러리 · 보안 속성 대상)
const X = { s: 'ex' as const, exReason: '권한 감사 — 표준 예외' };
const attr = (id: string, name: string, phys: string, pk = false): AttrInput => ({ id: `${id}-${TAG}`, name, phys, type: 'V', len: 20, scale: null, pk, nn: pk, dom: null, desc: `${name}을(를) 나타내는 값입니다`, ...X });
const filesFor = (schema: string) => C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, `${schema},`) }));
const csvForm = (schema: string) => {
  const fd = new FormData();
  for (const f of filesFor(schema)) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/csv' }), f.name);
  return fd;
};

type Err = { status: number; code: string; reason?: string; field?: string; text: string };
async function err(r: APIResponse): Promise<Err> {
  const text = await r.text();
  let j: { code?: string; field?: string; detail?: { reason?: string } } = {};
  try {
    j = JSON.parse(text) as typeof j;
  } catch {
    /* 파일 · 빈 본문 */
  }
  return { status: r.status(), code: j.code ?? '', reason: j.detail?.reason, field: j.field, text: text.slice(0, 300) };
}
const pick = (e: Err) => ({ status: e.status, code: e.code });
/** 보고용 기록(시험 결과 주석 + 출력) — 판정은 따로 단언한다 */
function note(a: { type: string; description: string }): void {
  test.info().annotations.push(a);
  console.log(`[기록] ${a.type}: ${a.description}`);
}
async function verOf(c: APIRequestContext, a: string): Promise<{ ver: number; rev: number; state: string }> {
  const items = (await ok<{ items: Array<{ ver: number; state: string; rev: number }> }>(await c.get(`/api/v1/areas/${a}/versions`), '버전 목록')).items;
  return items.find((x) => x.state === 'edit') ?? items.reduce((p, n) => (n.ver > p.ver ? n : p));
}
async function sysRev(code: string): Promise<string> {
  return String((await ok<{ rev: number }>(await (await as('tadm')).get(`/api/v1/systems/${code}`), `시스템 ${code}`)).rev);
}
/** 공동 편집 접속 — 쓰기 함수를 돌리고 저장 ACK · 거부를 기다린다. 반환 = 받은 거부 알림 수 · readOnly */
async function collabEdit(id: string, a: string, fn: (d: import('yjs').Doc) => void, wantAck = true): Promise<{ rejects: number; acked: number; readOnly: boolean | null; denied: string | null }> {
  const c = await as(id);
  const { client, denied } = await CollabClient.tryOpen({ url: collab!.url, name: `model:${a}:${(await verOf(await as('tadm'), a)).ver}`, sid: await sidOf({ cookies: async () => (await c.storageState()).cookies }) });
  if (denied) return { rejects: 0, acked: 0, readOnly: null, denied };
  try {
    const before = client.acked;
    fn(client.doc);
    if (wantAck) await waitUntil(() => client.acked > before || client.of('reject').length > 0, 20_000, '작업본 저장 ACK');
    else await new Promise((r) => setTimeout(r, 3000));
    return { rejects: client.of('reject').length, acked: client.acked - before, readOnly: client.readOnly, denied: null };
  } finally {
    client.destroy();
  }
}
/** 서버 작업본의 엔터티 하나(공동 편집으로 새로 읽음) */
async function entityOf(a: string, eid: string): Promise<Record<string, unknown> | undefined> {
  const c = await as('tmod');
  const client = await CollabClient.open({ url: collab!.url, name: `model:${a}:${(await verOf(c, a)).ver}`, sid: await sidOf({ cookies: async () => (await c.storageState()).cookies }) });
  try {
    return entitiesMap(client.doc).toJSON()[eid] as Record<string, unknown> | undefined;
  } finally {
    client.destroy();
  }
}
/** 속성의 보안 값(sec) — attrs가 배열이든 id 키 맵이든 */
async function secOf(a: string, eid: string, attrId: string): Promise<unknown> {
  const e = (await entityOf(a, eid)) as { attrs?: unknown } | undefined;
  expect(e, '엔터티').toBeTruthy();
  const list: Array<Record<string, unknown>> = Array.isArray(e!.attrs) ? (e!.attrs as Array<Record<string, unknown>>) : Object.entries((e!.attrs ?? {}) as Record<string, Record<string, unknown>>).map(([k, v]) => ({ id: k, ...v }));
  const at = list.find((x) => x.id === attrId);
  expect(at, `속성 ${attrId} — ${JSON.stringify(e!.attrs).slice(0, 200)}`).toBeTruthy();
  return at!.sec ?? null;
}
type AuditEv = { act: string; target: string; why: string; actor: { id: string | null }; at: string };
async function audits(q = ''): Promise<AuditEv[]> {
  return (await ok<{ items: AuditEv[] }>(await (await as('tadm')).get(`/api/v1/audit/events?limit=200${q}`), '감사 로그')).items;
}

test.beforeAll('준비 — collab · ERP · RQMS 원천 · 판 · 업무 영역 A · B · C · R · A에 엔터티', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await as('tadm');
  await ensureSystem(adm, 'ERP', '통합ERP', SCH);
  await ensureSystem(adm, 'RQMS', '요구사항관리', 'RQMS');
  src.ERP = await mkSource(adm, 'ERP', [SCH]);
  snap.ERP = await saveFiles(adm, src.ERP, C2_FILES());
  src.RQMS = await mkSource(adm, 'RQMS', ['RQMS']);
  snap.RQMS = await saveFiles(adm, src.RQMS, filesFor('RQMS'));
  for (const [k, sys] of [['A', 'ERP'], ['B', 'ERP'], ['C', 'ERP'], ['R', 'RQMS']] as const) {
    area[k] = (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${sys}/areas`, { headers: key(), data: { name: areaName[k] } }), `영역 ${k}`)).id;
  }
  const ent = (id: string, name: string, phys: string) => ({ id, name, phys, desc: `${name} 정보를 관리한다`, ...X, attrs: [attr(`${id}1`, `${name}번호`, `${phys}_NO`, true), attr(`${id}2`, '전화번호', 'TELNO')] });
  const r1 = await collabEdit('tmod', area.A, (d) => transactAtomic(d, (w) => addEntity(w, ent(EA, '권한주문', `${TAG}_ORD_M`))));
  expect(r1.rejects).toBe(0);
  for (const k of ['B', 'C'] as const) {
    const r = await collabEdit('tmod', area[k], (d) => transactAtomic(d, (w) => addEntity(w, ent(`e${k.toLowerCase()}-${TAG}`, `권한${k}`, `${TAG}_${k}_M`))));
    expect(r.rejects).toBe(0);
  }
});
test.afterAll(async () => {
  for (const c of Object.values(ctx)) await c.dispose();
  const h = collab;
  collab = null;
  await stopCollab(h);
});

test('dbcat.view — 역할 없음(tview) 403 · 범위 밖 시스템(tmod · taud → RQMS) 403 FORBIDDEN_SCOPE, 가져오기 후보에 업무 영역 이름 · id 없음(F-1665)', async () => {
  const reads = (s: 'ERP' | 'RQMS') => [
    `/api/v1/systems/${s}/dbcat/summary`,
    `/api/v1/systems/${s}/dbcat/sources`,
    `/api/v1/systems/${s}/dbcat/outputs`,
    `/api/v1/dbcat/sources/${src[s]}/snapshots`,
    `/api/v1/dbcat/snapshots/${snap[s]}/tables`,
    `/api/v1/dbcat/snapshots/${snap[s]}/import-candidates`,
    `/api/v1/dbcat/snapshots/${snap[s]}/conform`,
    `/api/v1/areas/${area[s === 'ERP' ? 'A' : 'R']}/dbcat/summary`,
  ];
  for (const p of reads('ERP')) expect.soft(pick(await err(await (await as('tview')).get(p))), `tview ${p}`).toEqual({ status: 403, code: 'FORBIDDEN' });
  for (const id of ['tmod', 'taud']) {
    for (const p of reads('RQMS')) expect.soft(pick(await err(await (await as(id)).get(p))), `${id} ${p}`).toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  }
  // F-1665: 후보 응답에 같은 시스템의 업무 영역 이름 · id가 없다(열람 범위 밖 영역 이름 숨김) — 영역 A · B · C의 엔터티 이름과 상관없이 응답 문자열 전체에서
  for (const id of ['tmod', 'tbiz', 'taud']) {
    const r = await (await as(id)).get(`/api/v1/dbcat/snapshots/${snap.ERP}/import-candidates`);
    expect(r.status(), `${id} 후보`).toBe(200);
    const text = await r.text();
    for (const k of ['A', 'B', 'C'] as const) {
      expect.soft(text, `${id} 후보에 영역 ${k} id`).not.toContain(area[k]);
      expect.soft(text, `${id} 후보에 영역 ${k} 이름`).not.toContain(areaName[k]);
    }
  }
});

test('dbcat.collect — 역할 없음(town · taud · tbiz · tview) 403 · 담당 밖(tda2 → ERP, CAT-10) 403 FORBIDDEN_SCOPE · 남의 미리보기 · 다른 원천 미리보기로 판 저장 불가', async () => {
  const pv = (id: string, s: 'ERP' | 'RQMS') => as(id).then(async (c) => err(await c.post(`/api/v1/dbcat/sources/${src[s]}/previews`, { headers: key(), multipart: csvForm(s === 'ERP' ? SCH : 'RQMS') })));
  for (const id of ['town', 'taud', 'tbiz', 'tview']) expect.soft(pick(await pv(id, 'ERP')), `${id} 미리보기`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(pick(await pv('tda2', 'ERP')), 'tda2 → ERP 미리보기').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  expect.soft(pick(await pv('tda', 'RQMS')), 'tda → RQMS 미리보기').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  const count = async (s: 'ERP' | 'RQMS') => (await ok<{ items: unknown[] }>(await (await as('tadm')).get(`/api/v1/dbcat/sources/${src[s]}/snapshots`), '판 목록')).items.length;
  const n0 = { ERP: await count('ERP'), RQMS: await count('RQMS') };
  // 남(tadm)이 만든 미리보기를 tmod가 읽기 · 저장 — 미리보기는 만든 사람만
  const adm = await ok<{ id: string; fingerprint: string }>(await (await as('tadm')).post(`/api/v1/dbcat/sources/${src.ERP}/previews`, { headers: key(), multipart: csvForm(SCH) }), 'tadm 미리보기');
  const tm = await as('tmod');
  expect.soft((await err(await tm.get(`/api/v1/dbcat/previews/${adm.id}`))).status, 'tmod가 남의 미리보기 읽기').toBeGreaterThanOrEqual(403);
  const steal = await err(await tm.post(`/api/v1/dbcat/sources/${src.ERP}/snapshots`, { headers: key(), data: { previewId: adm.id, fingerprint: adm.fingerprint } }));
  expect.soft(steal.status, `tmod가 남의 미리보기로 판 저장: ${steal.text}`).toBeGreaterThanOrEqual(400);
  expect.soft((await err(await tm.delete(`/api/v1/dbcat/previews/${adm.id}`, { headers: key() }))).status, 'tmod가 남의 미리보기 버리기').toBeGreaterThanOrEqual(403);
  // tda2가 담당 RQMS에서 만든 미리보기를 ERP 원천에 저장 — 범위 밖
  const mine = await ok<{ id: string; fingerprint: string }>(await (await as('tda2')).post(`/api/v1/dbcat/sources/${src.RQMS}/previews`, { headers: key(), multipart: csvForm('RQMS') }), 'tda2 RQMS 미리보기');
  const cross = await err(await (await as('tda2')).post(`/api/v1/dbcat/sources/${src.ERP}/snapshots`, { headers: key(), data: { previewId: mine.id, fingerprint: mine.fingerprint } }));
  expect.soft(pick(cross), `tda2 RQMS 미리보기 → ERP 원천 저장: ${cross.text}`).toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  // tmod(ERP 담당)가 RQMS 미리보기 id로 ERP 원천에 저장 — 다른 원천 미리보기
  const other = await err(await tm.post(`/api/v1/dbcat/sources/${src.ERP}/snapshots`, { headers: key(), data: { previewId: mine.id, fingerprint: mine.fingerprint } }));
  expect.soft(other.status, `tmod가 다른 원천 · 남의 미리보기로 저장: ${other.text}`).toBeGreaterThanOrEqual(400);
  expect({ ERP: await count('ERP'), RQMS: await count('RQMS') }, '판 수 그대로').toEqual(n0);
});

test('dbcat.source — Admin 아닌 계정 원천 만들기 · 바꾸기 · 제외 규칙 · 수집 중지 · 다시 사용 403 · 수집 중지 원천은 담당 모델러도 미리보기 409', async () => {
  const s0 = JSON.stringify((await ok<{ items: unknown[] }>(await (await as('tadm')).get('/api/v1/systems/ERP/dbcat/sources'), '원천')).items);
  for (const id of ['tda', 'tmod', 'tmulti', 'town', 'taud']) {
    const c = await as(id);
    const calls: Array<[string, Promise<APIResponse>]> = [
      ['만들기', c.post('/api/v1/systems/ERP/dbcat/sources', { headers: key(), data: { env: '개발', schemas: [SCH] } })],
      ['바꾸기', c.patch(`/api/v1/dbcat/sources/${src.ERP}`, { headers: { ...key(), 'If-Match': '1' }, data: { schemas: [SCH, 'X'] } })],
      ['제외 규칙', c.put(`/api/v1/dbcat/sources/${src.ERP}/exclusions`, { headers: { ...key(), 'If-Match': '1' }, data: { rules: [] } })],
      ['수집 중지', c.post(`/api/v1/dbcat/sources/${src.ERP}/stop`, { headers: { ...key(), 'If-Match': '1' }, data: {} })],
      ['다시 사용', c.post(`/api/v1/dbcat/sources/${src.ERP}/resume`, { headers: { ...key(), 'If-Match': '1' }, data: {} })],
    ];
    for (const [what, p] of calls) expect.soft(pick(await err(await p)), `${id} 원천 ${what}`).toEqual({ status: 403, code: 'FORBIDDEN' });
  }
  expect(JSON.stringify((await ok<{ items: unknown[] }>(await (await as('tadm')).get('/api/v1/systems/ERP/dbcat/sources'), '원천')).items), '원천 그대로').toBe(s0);
  // Admin이 수집 중지 → 담당 모델러(tmod) 미리보기 409 DBCAT_WRITE_LOCKED → 다시 사용
  const adm = await as('tadm');
  const rev = async () => String((await ok<{ items: Array<{ id: string; rev: number }> }>(await adm.get('/api/v1/systems/ERP/dbcat/sources'), '원천')).items.find((i) => i.id === src.ERP)!.rev);
  await ok(await adm.post(`/api/v1/dbcat/sources/${src.ERP}/stop`, { headers: { ...key(), 'If-Match': await rev() }, data: { why: '권한 감사' } }), '수집 중지');
  try {
    expect.soft(pick(await err(await (await as('tmod')).post(`/api/v1/dbcat/sources/${src.ERP}/previews`, { headers: key(), multipart: csvForm(SCH) }))), '중지 원천 미리보기').toEqual({ status: 409, code: 'DBCAT_WRITE_LOCKED' });
  } finally {
    await ok(await adm.post(`/api/v1/dbcat/sources/${src.ERP}/resume`, { headers: { ...key(), 'If-Match': await rev() }, data: {} }), '다시 사용');
  }
});

test('시스템 상태(R-14) 쓰기 막음 — 사용 중지 시스템: Admin 미리보기 · 원천 만들기 409, 보관(영구 삭제) 원천이 남은 코드는 예약 해제 409(CAT-9) · 보관 카탈로그는 Admin · 감리만', async () => {
  const adm = await as('tadm');
  // 업무 영역이 있는 시스템은 사용 중지할 수 없어(areas_live) 원천만 둔 시스템을 따로 만든다 — 모든 시스템 수집 권한이 있는 Admin도 막히는지
  const OFF = `OFF${TAG.slice(2)}`;
  await ensureSystem(adm, OFF, `중지${TAG}`, OFF);
  const oSrc = await mkSource(adm, OFF, [OFF]);
  await ok(await adm.post(`/api/v1/systems/${OFF}/stop`, { headers: { ...key(), 'If-Match': await sysRev(OFF) }, data: {} }), '사용 중지');
  expect.soft(pick(await err(await adm.post(`/api/v1/dbcat/sources/${oSrc}/previews`, { headers: key(), multipart: csvForm(OFF) }))), '중지 시스템 미리보기').toEqual({ status: 409, code: 'DBCAT_WRITE_LOCKED' });
  expect.soft(pick(await err(await adm.post(`/api/v1/systems/${OFF}/dbcat/sources`, { headers: key(), data: { env: '개발', schemas: [OFF] } }))), '중지 시스템 원천 만들기').toEqual({ status: 409, code: 'DBCAT_WRITE_LOCKED' });
  expect.soft(pick(await err(await (await as('tmod')).post(`/api/v1/dbcat/sources/${oSrc}/previews`, { headers: key(), multipart: csvForm(OFF) }))), '담당 밖 모델러 — 중지 시스템 미리보기').toMatchObject({ status: 403 });
  // CAT-9: 원천 · 판을 둔 채 영구 삭제한 시스템 코드
  const PUR = `PUR${TAG.slice(2)}`;
  await ensureSystem(adm, PUR, `보관${TAG}`, PUR);
  const pSrc = await mkSource(adm, PUR, [PUR]);
  await saveFiles(adm, pSrc, filesFor(PUR));
  const del = await ok<{ system: { rev: number } }>(await adm.post(`/api/v1/systems/${PUR}/delete`, { headers: { ...key(), 'If-Match': await sysRev(PUR) } }), '삭제');
  expect((await adm.post(`/api/v1/systems/${PUR}/purge`, { headers: { ...key(), 'If-Match': String(del.system.rev) }, data: { confirm: true } })).ok(), '영구 삭제').toBe(true);
  expect.soft(pick(await err(await adm.delete(`/api/v1/system-codes/reserved/${PUR}`, { headers: key() }))), 'CAT-9 예약 해제').toMatchObject({ status: 409 });
  // 보관 카탈로그 — Admin · 감리만(D-160: 범위 없이 기관 단위). 그 밖 403 DBCAT_ARCHIVE_FORBIDDEN, 판 · 테이블 직접 주소도
  const list = await ok<{ items: Array<{ id: string; system: string }> }>(await adm.get('/api/v1/dbcat/archive/sources'), '보관 원천');
  expect(list.items.map((x) => x.id)).toContain(pSrc);
  const snaps = await ok<{ items: Array<{ id: string }> }>(await adm.get(`/api/v1/dbcat/archive/sources/${pSrc}/snapshots`), '보관 판');
  const aSnap = snaps.items[0]!.id;
  expect((await (await as('taud')).get(`/api/v1/dbcat/archive/sources/${pSrc}/snapshots`)).status(), 'taud 보관 판').toBe(200);
  for (const id of ['tmod', 'tda', 'town', 'tview']) {
    const c = await as(id);
    for (const p of [`/api/v1/dbcat/archive/sources/${pSrc}/snapshots`, `/api/v1/dbcat/archive/snapshots/${aSnap}/tables`]) expect.soft(pick(await err(await c.get(p))), `${id} ${p}`).toEqual({ status: 403, code: 'DBCAT_ARCHIVE_FORBIDDEN' });
    // 보관 판은 일반 판 주소로도 열리지 않는다(삭제된 시스템)
    expect.soft((await c.get(`/api/v1/dbcat/snapshots/${aSnap}/tables`)).status(), `${id} 일반 주소로 보관 판`).toBeGreaterThanOrEqual(403);
  }
});

test('dbcat.import(C3) — 역할 없음 · 담당 밖 판 · 다른 시스템 영역 · 결재 중 영역으로 가져오기 막힘', async () => {
  const tables = ['TB_ORDER'];
  const prev = (id: string, s: 'ERP' | 'RQMS', a: string) => as(id).then(async (c) => err(await c.post(`/api/v1/dbcat/snapshots/${snap[s]}/import-preview`, { headers: key(), data: { areaId: a, tables } })));
  for (const id of ['tda', 'town', 'taud', 'tadm']) expect.soft(pick(await prev(id, 'ERP', area.A)), `${id} 가져오기`).toEqual({ status: 403, code: 'DBCAT_IMPORT_FORBIDDEN' });
  expect.soft(pick(await prev('tmod', 'RQMS', area.R)), 'tmod RQMS 판 → RQMS 영역').toEqual({ status: 403, code: 'DBCAT_IMPORT_FORBIDDEN' });
  const mis = await prev('tmod', 'ERP', area.R);
  expect.soft({ code: mis.code, field: mis.field, err: mis.status >= 400 && mis.status < 500 }, `tmod ERP 판 → RQMS 영역: ${mis.status} ${mis.text}`).toEqual({ code: 'DBCAT_AREA_MISMATCH', field: 'areaId', err: true });
  const execR = await err(await (await as('tmod')).post(`/api/v1/dbcat/snapshots/${snap.ERP}/import`, { headers: key(), data: { areaId: area.R, tables, sig: 'x', rev: 1 } }));
  expect.soft(execR.status, `tmod 실행 ERP 판 → RQMS 영역: ${execR.text}`).toBeGreaterThanOrEqual(400);
});

test('DDL 가져오기(model.edit · 대상 시스템) — 편집 권한 없음 403 · 범위 밖 시스템 403 FORBIDDEN_SCOPE · 다른 시스템 영역 지정 막힘', async () => {
  const sql = `CREATE TABLE ${TAG}_DDL_T (ID NUMBER(10) PRIMARY KEY, NM VARCHAR2(50));`;
  const up = (id: string, sys: string, extra: Record<string, unknown> = {}) => as(id).then(async (c) => err(await c.post(`/api/v1/systems/${sys}/model-imports/ddl`, { headers: key(), data: { sql, fileName: 'rbac.sql', target: 'existing_area', areaId: area.A, ...extra } })));
  for (const id of ['tda', 'town', 'taud', 'tview', 'tadm']) expect.soft(pick(await up(id, 'ERP')), `${id} DDL`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(pick(await up('tmod', 'RQMS', { areaId: area.R })), 'tmod → RQMS').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  const cross = await up('tmod', 'ERP', { areaId: area.R });
  expect.soft(cross.status === 403 || cross.status === 400 || cross.status === 404, `tmod ERP 경로로 RQMS 영역: ${cross.text}`).toBe(true);
  const crossNew = await up('tmodin', 'RQMS', { target: 'new_area', areaName: `새영역${TAG}`, areaId: undefined });
  expect.soft(pick(crossNew), 'tmodin → RQMS 새 영역').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
});

test('영역 이동 — 편집 권한 없음 403 · 다른 시스템 영역 대상 없음 · 막힘, 결재 중 409 LOCK_HELD · 확정본 409 CONFLICT_STATE · 엔터티는 원본에 그대로', async () => {
  const plan = (id: string, to?: string) => as(id).then((c) => c.get(`/api/v1/areas/${area.A}/entities/${EA}/move-plan${to ? `?to=${to}` : ''}`));
  for (const id of ['tview', 'taud', 'tda', 'town']) expect.soft((await err(await plan(id))).status, `${id} 이동 계획`).toBe(403);
  const p = await ok<{ baseSeq: number; targets: Array<{ areaId: string; name: string; ok: boolean; reason: string | null }> }>(await plan('tmod'), 'tmod 이동 계획');
  expect.soft(p.targets.map((t) => t.areaId), '대상에 다른 시스템(RQMS) 영역 없음').not.toContain(area.R);
  expect.soft(JSON.stringify(p), '대상 응답에 RQMS 영역 이름 없음').not.toContain(areaName.R);
  const mv = (id: string, to: string, baseSeq = p.baseSeq) => as(id).then(async (c) => err(await c.post(`/api/v1/areas/${area.A}/entities/${EA}/move`, { headers: key(), data: { to, baseSeq } })));
  expect.soft((await mv('taud', area.B)).status, 'taud 이동').toBe(403);
  expect.soft((await mv('tda', area.B)).status, 'tda 이동').toBe(403);
  const other = await mv('tmod', area.R);
  expect.soft(other.status === 400 || other.status === 403, `tmod → RQMS 영역: ${other.text}`).toBe(true);
  // B 결재 중 · C 확정본
  const doc = await submitArea(await as('tmod'), area.B, `권한 감사 결재 중 ${TAG}`);
  expect(doc.step).not.toBe('done');
  const plan2 = await ok<{ baseSeq: number; targets: Array<{ areaId: string; ok: boolean; reason: string | null }> }>(await plan('tmod'), '이동 계획 2');
  expect.soft(plan2.targets.find((t) => t.areaId === area.B), '계획 — B 결재 중 불가').toMatchObject({ ok: false, reason: 'review' });
  const rv = await mv('tmod', area.B, plan2.baseSeq);
  expect.soft({ status: rv.status, code: rv.code }, `결재 중 대상: ${rv.text}`).toEqual({ status: 409, code: 'LOCK_HELD' });
  // 결재 중 영역 B로는 DDL · DB 카탈로그 가져오기도 막힘(LOCK_HELD)
  const ddlB = await err(await (await as('tmod')).post('/api/v1/systems/ERP/model-imports/ddl', { headers: key(), data: { sql: `CREATE TABLE ${TAG}_B_T (ID NUMBER(10) PRIMARY KEY);`, fileName: 'rbac.sql', target: 'existing_area', areaId: area.B } }));
  expect.soft(pick(ddlB), `결재 중 B로 DDL: ${ddlB.text}`).toEqual({ status: 409, code: 'LOCK_HELD' });
  const catB = await err(await (await as('tmod')).post(`/api/v1/dbcat/snapshots/${snap.ERP}/import-preview`, { headers: key(), data: { areaId: area.B, tables: ['TB_ORDER'] } }));
  expect.soft(pick(catB), `결재 중 B로 카탈로그 가져오기: ${catB.text}`).toEqual({ status: 409, code: 'LOCK_HELD' });
  // C 확정본(결재 끝) — 이동 대상 불가 · 409 CONFLICT_STATE confirmed, DDL도 409 CONFLICT_STATE
  await confirmArea(base(), await as('tmod'), area.C, `권한 감사 확정 ${TAG}`);
  const plan3 = await ok<{ baseSeq: number; targets: Array<{ areaId: string; ok: boolean; reason: string | null }> }>(await plan('tmod'), '이동 계획 3');
  expect.soft(plan3.targets.find((t) => t.areaId === area.C), '계획 — C 확정본 불가').toMatchObject({ ok: false, reason: 'confirmed' });
  const cf = await mv('tmod', area.C, plan3.baseSeq);
  expect.soft({ status: cf.status, code: cf.code, reason: cf.reason }, `확정본 대상: ${cf.text}`).toEqual({ status: 409, code: 'CONFLICT_STATE', reason: 'confirmed' });
  const ddlC = await err(await (await as('tmod')).post('/api/v1/systems/ERP/model-imports/ddl', { headers: key(), data: { sql: `CREATE TABLE ${TAG}_C_T (ID NUMBER(10) PRIMARY KEY);`, fileName: 'rbac.sql', target: 'existing_area', areaId: area.C } }));
  expect.soft(pick(ddlC), `확정본 C로 DDL: ${ddlC.text}`).toEqual({ status: 409, code: 'CONFLICT_STATE' });
  expect(await entityOf(area.A, EA), '엔터티는 A에 그대로').toBeTruthy();
});

test('참조(같은 시스템만) — 후보에 다른 시스템 영역 없음 · 범위 밖 영역 후보 403', async () => {
  const cands = await (await as('tmod')).get(`/api/v1/areas/${area.A}/ref-candidates`);
  expect(cands.status()).toBe(200);
  const t = await cands.text();
  expect.soft(t, '후보에 RQMS 영역 id').not.toContain(area.R);
  expect.soft(t, '후보에 RQMS 영역 이름').not.toContain(areaName.R);
  // 범위 밖 영역의 후보 · RQMS 영역에서 후보 보기
  expect.soft((await (await as('tmod')).get(`/api/v1/areas/${area.R}/ref-candidates`)).status(), 'tmod RQMS 영역 후보').toBe(403);
});

test('시스템 컬럼 세트(settings) — 추가 · 빼기 · 복원: settings 없는 계정 403 · If-Match 없음 400 · 낡은 rev 409 · 실행자 감사', async () => {
  type Cols = { rev: number; cols: Array<{ termId: string | null; name: string }> };
  const adm = await as('tadm');
  const get = async () => ok<Cols>(await adm.get('/api/v1/system-columns'), '시스템 컬럼');
  const s0 = await get();
  const cand = await ok<{ items: Array<{ termId?: string; id?: string; name?: string; phys?: string }> }>(await adm.get('/api/v1/system-columns/candidates'), '후보');
  const term = cand.items.find((c) => !s0.cols.some((x) => x.name === (c.phys ?? c.name)));
  expect(term, '더할 수 있는 후보').toBeTruthy();
  const termId = term!.termId ?? term!.id!;
  const t0 = new Date().toISOString();
  // 추가
  for (const id of ['tda', 'tmod', 'taud', 'town', 'tview']) expect.soft(pick(await err(await (await as(id)).post('/api/v1/system-columns/cols', { headers: { 'If-Match': String(s0.rev) }, data: { termId, req: false } }))), `${id} 추가`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(pick(await err(await adm.post('/api/v1/system-columns/cols', { headers: { 'If-Match': String(s0.rev + 1000) }, data: { termId, req: false } }))), '낡은 rev 추가').toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION' });
  expect.soft((await err(await adm.post('/api/v1/system-columns/cols', { data: { termId, req: false } }))).status, 'If-Match 없이 추가').toBe(400);
  expect((await get()).rev, '거부 뒤 세트 그대로').toBe(s0.rev);
  const s1 = await ok<Cols>(await adm.post('/api/v1/system-columns/cols', { headers: { 'If-Match': String(s0.rev) }, data: { termId, req: false } }), '추가');
  const col = s1.cols.at(-1)!.name;
  // 빼기
  for (const id of ['tda', 'tmod', 'taud']) expect.soft(pick(await err(await (await as(id)).delete(`/api/v1/system-columns/cols/${col}`, { headers: { 'If-Match': String(s1.rev) } }))), `${id} 빼기`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(pick(await err(await adm.delete(`/api/v1/system-columns/cols/${col}`))), 'If-Match 없이 빼기').toEqual({ status: 400, code: 'VALIDATION_REQUIRED_INPUT' });
  expect.soft(pick(await err(await adm.delete(`/api/v1/system-columns/cols/${col}`, { headers: { 'If-Match': String(s0.rev) } }))), '낡은 rev 빼기').toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION' });
  expect((await get()).cols.map((c) => c.name), '거부 뒤 컬럼 그대로').toContain(col);
  const s2 = await ok<Cols>(await adm.delete(`/api/v1/system-columns/cols/${col}`, { headers: { 'If-Match': String(s1.rev) } }), '빼기');
  // 복원(systemLifeRestoreColumn — 407 새 API)
  for (const id of ['tda', 'tmod', 'taud', 'tview']) expect.soft(pick(await err(await (await as(id)).post(`/api/v1/system-columns/cols/${col}/restore`, { headers: { 'If-Match': String(s2.rev) } }))), `${id} 복원`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft((await err(await adm.post(`/api/v1/system-columns/cols/${col}/restore`))).status, 'If-Match 없이 복원').toBe(400);
  expect.soft(pick(await err(await adm.post(`/api/v1/system-columns/cols/${col}/restore`, { headers: { 'If-Match': String(s1.rev) } }))), '낡은 rev 복원').toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION' });
  expect((await get()).cols.map((c) => c.name), '거부 뒤 빠진 그대로').not.toContain(col);
  const s3 = await ok<Cols>(await adm.post(`/api/v1/system-columns/cols/${col}/restore`, { headers: { 'If-Match': String(s2.rev) } }), '복원');
  expect(s3.cols.map((c) => c.name)).toContain(col);
  // 감사 — 세 행 모두 실행자 tadm, 거부된 시도는 감사에 없음
  const rows = (await audits()).filter((x) => x.at >= t0 && Object.values(SYSCOL_AUDIT).includes(x.act as never));
  expect(rows.map((x) => [x.act, x.actor.id]).reverse()).toEqual([
    [SYSCOL_AUDIT.add, 'tadm'],
    [SYSCOL_AUDIT.remove, 'tadm'],
    [SYSCOL_AUDIT.restore, 'tadm'],
  ]);
});

test('라이브러리 등록 · 해제 — 편집 권한 없음 403 · 범위 밖 시스템 영역 · 목록 403 · 결재 중 영역 등록 409', async () => {
  for (const id of ['tview', 'taud', 'tda', 'town']) {
    const c = await as(id);
    expect.soft((await c.put(`/api/v1/areas/${area.A}/entity-library/${EA}`, { headers: key() })).status(), `${id} 등록`).toBe(403);
    expect.soft((await c.delete(`/api/v1/areas/${area.A}/entity-library/${EA}`, { headers: key() })).status(), `${id} 해제`).toBe(403);
  }
  const tm = await as('tmod');
  expect.soft(pick(await err(await tm.put(`/api/v1/areas/${area.R}/entity-library/${EA}`, { headers: key() }))), 'tmod RQMS 영역 등록').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  expect.soft(pick(await err(await tm.get('/api/v1/systems/RQMS/entity-library'))), 'tmod RQMS 라이브러리 목록').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  expect.soft(pick(await err(await tm.put(`/api/v1/areas/${area.B}/entity-library/eb-${TAG}`, { headers: key() }))), '결재 중 B 등록').toEqual({ status: 409, code: 'LOCK_HELD' });
  // 라이브러리 목록에 다른 시스템 영역 이름이 새지 않는다
  const lib = await tm.get('/api/v1/systems/ERP/entity-library');
  expect(lib.status()).toBe(200);
  expect.soft(await lib.text(), 'ERP 라이브러리에 RQMS 영역 이름').not.toContain(areaName.R);
});

test('보안 속성 직접 지정(D-174) — 편집 권한 없는 계정(taud · tview · tda)은 공동 편집으로 sec를 못 바꾸고 감사에 남지 않음, 편집자가 바꾸면 실행자가 감사에 남음', async () => {
  const aid = `${EA}2-${TAG}`;
  const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: `권한 감사 ${TAG}` };
  const t0 = new Date().toISOString();
  for (const id of ['taud', 'tview', 'tda']) {
    const r = await collabEdit(id, area.A, (d) => setAttr(d, EA, aid, { sec: { ...SEC, why: `${id} 우회 ${TAG}` } }), false);
    note({ type: `${id} 공동 편집`, description: JSON.stringify(r) });
    expect.soft(r.acked, `${id} 저장 ACK 없음`).toBe(0);
    expect.soft(r.denied === null ? r.readOnly : true, `${id} 읽기 전용 또는 접속 거부`).toBe(true);
  }
  expect(await secOf(area.A, EA, aid), '편집 권한 없는 계정의 sec가 저장되지 않음').toBeNull();
  const r = await collabEdit('tmod', area.A, (d) => setAttr(d, EA, aid, { sec: SEC }));
  expect(r.rejects).toBe(0);
  expect(await secOf(area.A, EA, aid), '편집자의 sec는 저장').toMatchObject({ kind: SEC.kind, enc: SEC.enc });
  const rows = (await audits()).filter((x) => x.at >= t0 && x.act === ATTR_SECURITY_AUDIT.set);
  expect(rows.map((x) => [x.actor.id, x.why]), '감사 — 실행자 tmod 한 행, 우회 시도 행 없음').toEqual([['tmod', SEC.why]]);
});

test('계정 삭제 · 인증 방식 변경 — users 없는 계정 403 · 자기 자신 403 · 이력 있는 계정 409 · 확인 ID 틀림 400 · 지운 뒤 감사 실행자 · ID 재사용 막힘', async () => {
  for (const id of ['tda', 'tmod', 'town', 'taud', 'tview']) {
    const c = await as(id);
    expect.soft(pick(await err(await c.post('/api/v1/users/tbiz/delete', { headers: key(), data: { confirmId: 'tbiz' } }))), `${id} 삭제`).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect.soft(pick(await err(await c.get('/api/v1/users/tbiz/delete-check'))), `${id} 삭제 확인`).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect.soft(pick(await err(await c.post('/api/v1/users/tbiz/auth', { headers: key(), data: { auth: 'sso', why: '권한 감사' } }))), `${id} 인증 방식`).toEqual({ status: 403, code: 'FORBIDDEN' });
  }
  const adm = await as('tadm');
  expect((await adm.get('/api/v1/users/tbiz')).status(), 'tbiz 그대로').toBe(200);
  expect.soft(pick(await err(await adm.post('/api/v1/users/tadm/delete', { headers: key(), data: { confirmId: 'tadm' } }))), '자기 삭제').toEqual({ status: 403, code: 'FORBIDDEN_SELF_ROLE_CHANGE' });
  expect.soft(pick(await err(await adm.post('/api/v1/users/tadm/auth', { headers: key(), data: { auth: 'sso', why: '권한 감사' } }))), '자기 인증 방식').toEqual({ status: 403, code: 'FORBIDDEN_SELF_ROLE_CHANGE' });
  const hist = await err(await adm.post('/api/v1/users/tmod/delete', { headers: key(), data: { confirmId: 'tmod' } }));
  expect.soft({ status: hist.status, code: hist.code, reason: hist.reason }, '이력 있는 계정 삭제').toEqual({ status: 409, code: 'CONFLICT_STATE', reason: 'has_history' });
  expect.soft((await err(await adm.post('/api/v1/users/tview/auth', { headers: key(), data: { auth: 'sso' } }))).status, '인증 방식 사유 없이').toBe(400);
  // 모델 편집(공동 편집 저장)만 한 계정의 삭제 판정 — 계약 UserHistory(docs · batches · audits · cands)에 모델 편집이 없다
  const ce = await collabEdit('tmodin', area.A, (d) => transactAtomic(d, (w) => addEntity(w, { id: `mi-${TAG}`, name: '내부편집', phys: `${TAG}_MI_M`, desc: '내부 모델러 편집', ...X, attrs: [attr('mi1', '내부번호', 'MI_NO', true)] })));
  expect(ce.rejects).toBe(0);
  const chk = await ok<{ deletable: boolean; reason: string | null; history: Record<string, number> }>(await adm.get('/api/v1/users/tmodin/delete-check'), 'tmodin 삭제 확인');
  note({ type: '모델 편집만 한 계정 삭제 확인', description: JSON.stringify(chk) });
  // 이력 없는 새 계정 — 확인 ID 틀림 400 → 지움 → 감사 실행자 tadm → 같은 ID로 다시 등록 막힘
  const nid = `rb${TAG.toLowerCase()}`;
  await makeUser(base(), adm, { id: nid, name: '권한감사삭제', roles: ['modeler'] });
  expect.soft((await err(await adm.post(`/api/v1/users/${nid}/delete`, { headers: key(), data: { confirmId: 'tview' } }))).status, '확인 ID 틀림').toBe(400);
  const t0 = new Date().toISOString();
  await ok(await adm.post(`/api/v1/users/${nid}/delete`, { headers: key(), data: { confirmId: nid } }), '삭제');
  const row = (await audits()).find((x) => x.at >= t0 && x.target.includes(nid));
  expect.soft(row?.actor.id, '삭제 감사 실행자').toBe('tadm');
  const again = await adm.post('/api/v1/users', { headers: key(), data: { id: nid, name: '재사용', company: '시험 기관', org: '정보화팀', phone: '02-555-0307', mail: `${nid}@example.com`, kind: 'in', roles: [], systems: ['ERP'] } });
  expect.soft(again.status(), `지운 ID 재사용: ${await again.text()}`).toBeGreaterThanOrEqual(400);
});

test('위험 조합 사유(F-1496) — 사유 없이 위험한 겸임 저장 400 riskyWhy · 사유를 주면 확인 요청 · 감사에 사유가 실림', async () => {
  const adm = await as('tadm');
  const u0 = await ok<{ roles: string[]; rev?: number }>(await adm.get('/api/v1/users/tda2'), 'tda2');
  const no = await err(await adm.patch('/api/v1/users/tda2', { headers: key(), data: { roles: ['da', 'owner'], systems: ['RQMS'] } }));
  expect.soft({ status: no.status, code: no.code, field: no.field }, `사유 없이: ${no.text}`).toEqual({ status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'riskyWhy' });
  expect((await ok<{ roles: string[] }>(await adm.get('/api/v1/users/tda2'), 'tda2')).roles, '역할 그대로').toEqual(u0.roles);
  const why = `권한 감사 겸임 사유 ${TAG}`;
  const yes = await adm.patch('/api/v1/users/tda2', { headers: key(), data: { roles: ['da', 'owner'], systems: ['RQMS'], riskyWhy: why } });
  const body = await yes.text();
  note({ type: '사유 있는 겸임 저장', description: `${yes.status()} ${body.slice(0, 300)}` });
  expect.soft(yes.status(), body).toBe(200);
  expect.soft(JSON.parse(body) as unknown, '높은 역할은 확인 대기').toMatchObject({ user: { pendingRoles: ['owner'], pendingWait: true } });
  // 확인 요청(admin_requests.why)에 위험한 겸임 사유가 실린다
  const reqs = await ok<{ items: Array<{ id: string; target: string; why: string; status: string }> }>(await adm.get('/api/v1/admin-requests?status=wait'), '확인 요청 목록');
  const mine = reqs.items.filter((x) => x.target === 'tda2' && x.status === 'wait');
  expect.soft(mine.map((x) => x.why).join(' | '), '확인 요청 사유').toContain(`위험한 겸임`);
  expect.soft(mine.map((x) => x.why).join(' | '), '확인 요청 사유 본문').toContain(why);
  // 높은 역할(기관 담당자)은 두 사람 확인 — 바로 생기지 않는다
  expect((await ok<{ roles: string[] }>(await adm.get('/api/v1/users/tda2'), 'tda2')).roles, '확인 전 역할 그대로').toEqual(u0.roles);
});

test('새는 곳 — 감리(ERP) 감사 로그 · 모델러 알림 · 카탈로그 산출물에 RQMS 영역 이름 없음', async () => {
  const aud = await (await as('taud')).get('/api/v1/audit/events?limit=200');
  expect(aud.status()).toBe(200);
  expect.soft(await aud.text(), '감리 감사 로그에 RQMS 영역 이름').not.toContain(areaName.R);
  const nt = await (await as('tmod')).get('/api/v1/notifications?limit=100');
  expect.soft(nt.status(), '알림 목록').toBe(200);
  expect.soft(await nt.text(), '모델러 알림에 RQMS 영역 이름').not.toContain(areaName.R);
  const out = await (await as('tmod')).get('/api/v1/systems/ERP/dbcat/outputs');
  expect(out.status()).toBe(200);
  expect.soft(await out.text(), 'ERP 산출물에 RQMS 이름').not.toContain(areaName.R);
});

test('[발견 P5A-2] 참조(같은 시스템만) — 공동 편집으로 다른 시스템(RQMS) 원본을 가리키는 참조 사본을 직접 넣으면 서버가 받지 않아야 한다', async () => {
  // 클라이언트가 다른 시스템(RQMS) 원본을 가리키는 참조 사본을 직접 넣음(화면 · 후보 API를 거치지 않음)
  const rid = `xref-${TAG}`;
  const r = await collabEdit('tmod', area.A, (d) => transactAtomic(d, (w) => addEntity(w, { id: rid, name: '타시스템참조', phys: `${TAG}_XREF`, desc: '다른 시스템 참조', ref: { area: area.R, id: 'nope', ver: 1 }, ...X, attrs: [attr('x1', '참조번호', 'XREF_NO', true)] })));
  const saved = await entityOf(area.A, rid);
  note({ type: '다른 시스템 참조 사본', description: JSON.stringify({ rejects: r.rejects, acked: r.acked, saved: !!saved, ref: saved?.ref ?? null }) });
  expect.soft(saved?.ref ?? null, `다른 시스템 참조 사본이 서버 작업본에 남음(거부 ${r.rejects} · ACK ${r.acked})`).toBeNull();
});
