// P5 권한 우회 시도(T-P5-951) — p5-task-list 109줄 그대로: DB 카탈로그(view · collect · source · import · 보관 · 시스템 상태 R-14 · CAT-9 · CAT-10),
// DDL 가져오기(model.edit · 대상 시스템), 영역 이동(양쪽 영역 · 결재 중 · 확정본), 참조(같은 시스템만), 시스템 컬럼 세트(settings · If-Match),
// 라이브러리(등록), 보안 속성 직접 지정 감사(D-174 — 편집 권한 없는 계정은 못 바꿈 · 실행자가 감사에 남음), 계정 삭제 · 인증 방식 변경 · 위험 조합 사유(F-1496),
// 볼 수 없는 시스템 · 영역 이름이 응답에 새는 곳.
// 화면보다 API를 먼저 본다(화면 표시는 e2e/scenarios/s22 · s29 · behaviors가 덮는다). 거부 뒤에는 값이 그대로인지 다시 읽는다.
// 자료: 시스템 · 원천 · 판 · 업무 영역은 Admin API, 엔터티는 공동 편집 접속(DB 직접 insert 없음). DB는 시나리오 훅이 시드 TEMPLATE에서 되돌린다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { ATTR_SECURITY_AUDIT, SYSCOL_AUDIT } from '../../packages/domain/src/index';
import { addEntity, entitiesMap, importRefCopies, refCopyContent, setAttr, transactAtomic, type AttrInput, type RefSource } from '../../packages/model-doc/src/index';
import { apiLogin, ok } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { startImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { makeUser } from '../fixtures/p4-307-data';
import { confirmArea, submitArea } from '../fixtures/area-admin-data';
import { C2_FILES, SCH } from '../behaviors/p5-206-db-catalog-c2-data';
import { ensureSystem, mkSource, saveFiles } from '../scenarios/dbcat-support';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial', timeout: 240_000 });

// 준비 대기 중 시험이 시간 초과돼도 worker 종료를 확인한 뒤에만 DB를 되돌린다.
let notificationWorker: ChildProcess | undefined;
let closing = false;
resetScenarioBeforeAll({
  beforeRestore: async () => {
    closing = true;
    await stopImportWorkerAndWait(notificationWorker);
  },
});

const TAG = `P5${Math.floor(Math.random() * 9000 + 1000)}`;
const base = () => test.info().project.use.baseURL!;
const key = () => ({ 'idempotency-key': randomUUID() });
let collab: CollabHandle | null = null;
const ctx: Record<string, APIRequestContext> = {};
const as = async (id: string): Promise<APIRequestContext> => (ctx[id] ??= await apiLogin(base(), id));
const src = { ERP: '', RQMS: '' };
const snap = { ERP: '', RQMS: '' };
/** 업무 영역: A · B · C = ERP(A 원본 · B 결재 중으로 · C 확정본으로), R = RQMS(확정본으로), R2 = RQMS(편집 가능 — C3 담당 밖 실행의 계획 대상) */
const area = { A: '', B: '', C: '', R: '', R2: '' };
const areaName = { A: `권한A ${TAG}`, B: `권한B ${TAG}`, C: `권한C ${TAG}`, R: `요구권한R ${TAG}`, R2: `요구편집R2 ${TAG}` };
/** R 확정 결재 문서 번호(알림 확인) */
let docR = '';
const EA = `ea-${TAG}`; // A의 엔터티(이동 · 라이브러리 · 보안 속성 대상)
const EC = `ec-${TAG}`; // C(확정본)의 엔터티 — 라이브러리에 등록한 같은 시스템 확정 원본
const ER = `er-${TAG}`; // R(RQMS 확정본)의 엔터티 — 다른 시스템 확정 원본
const EBX = `ebx-${TAG}`; // B(결재 중)의 엔터티 — 판 테이블과 물리명이 같다(F-1665)
const NAME = { EBX: `결재중사본${TAG}`, ER: `요구원본${TAG}` };
/** 판(ERP)의 DB에만 있는 테이블 두 개 — dup = B 결재 중 엔터티와 물리명이 같게 만든 것(F-1665), ex = C3 실행 */
const tbl = { dup: { key: '', t: '' }, ex: { key: '', t: '' } };
/** RQMS 담당 모델러 · 기관 담당자(시드에 없음 — R 확정본을 만들려고 Admin API로 만든다) */
const RQ = { mod: `rqm${TAG.toLowerCase()}`, own: `rqo${TAG.toLowerCase()}` };
const TITLE = { B: `권한 감사 결재 중 ${TAG}`, C: `권한 감사 확정 ${TAG}`, R: `요구 권한 확정 ${TAG}` };
const confirmedVer = { C: 0, R: 0 };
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
/** 서버 작업본 엔터티 id → 물리명 · ref */
async function entsOf(a: string, viewer = 'tmod'): Promise<Record<string, { phys?: string; ref?: unknown }>> {
  const c = await as(viewer);
  const client = await CollabClient.open({ url: collab!.url, name: `model:${a}:${(await verOf(c, a)).ver}`, sid: await sidOf({ cookies: async () => (await c.storageState()).cookies }) });
  try {
    return entitiesMap(client.doc).toJSON() as Record<string, { phys?: string; ref?: unknown }>;
  } finally {
    client.destroy();
  }
}
async function confirmedOf(a: string): Promise<number> {
  const items = (await ok<{ items: Array<{ ver: number; state: string }> }>(await (await as('tadm')).get(`/api/v1/areas/${a}/versions`), '버전 목록')).items;
  return Math.max(0, ...items.filter((x) => x.state === 'confirmed').map((x) => x.ver));
}
/** 확정본 엔터티를 참조 원본으로 읽는다(그 확정본 공동 편집 문서 — 볼 수 있는 계정으로) */
async function refSourceOf(viewer: string, a: string, ver: number, eid: string): Promise<RefSource> {
  const c = await as(viewer);
  const client = await CollabClient.open({ url: collab!.url, name: `model:${a}:${ver}`, sid: await sidOf({ cookies: async () => (await c.storageState()).cookies }) });
  try {
    const y = entitiesMap(client.doc).get(eid);
    expect(y, `확정본 ${a} v${ver}에 ${eid}`).toBeTruthy();
    return { area: a, id: eid, ver, entity: refCopyContent(y as Parameters<typeof refCopyContent>[0]) };
  } finally {
    client.destroy();
  }
}
/** 확정 신청 → 단계마다 정한 승인자 — RQMS처럼 시드 승인자(confirmArea)가 없는 시스템 */
async function confirmWith(mod: string, a: string, title: string, by: Record<string, string>): Promise<string> {
  let doc = await submitArea(await as(mod), a, title);
  for (let i = 0; i < 4 && doc.step !== 'done'; i++) {
    const who = by[doc.step];
    expect(who, `${title} — ${doc.step} 단계 승인자`).toBeTruthy();
    const r = await (await as(who!)).post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: { why: `${title} 승인` } });
    expect(r.status(), `${doc.step} 승인 — ${await r.text()}`).toBe(200);
    const n = (await r.json()) as { step: string; rev: number };
    doc = { ...doc, step: n.step, rev: n.rev };
  }
  expect(doc.step, `${title} 결재 끝`).toBe('done');
  return doc.id;
}
type AuditEv = { act: string; target: string; why: string; actor: { id: string | null }; at: string };
async function audits(q = ''): Promise<AuditEv[]> {
  return (await ok<{ items: AuditEv[] }>(await (await as('tadm')).get(`/api/v1/audit/events?limit=200${q}`), '감사 로그')).items;
}

test.beforeAll('준비 — collab · ERP · RQMS 원천 · 판 · 업무 영역 A · B(결재 중) · C(확정 · 라이브러리) · R(RQMS 확정) · 엔터티', async () => {
  test.setTimeout(420_000);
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
  for (const [k, sys] of [['A', 'ERP'], ['B', 'ERP'], ['C', 'ERP'], ['R', 'RQMS'], ['R2', 'RQMS']] as const) {
    area[k] = (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${sys}/areas`, { headers: key(), data: { name: areaName[k] } }), `영역 ${k}`)).id;
  }
  // 판(ERP)의 DB에만 있는 테이블 두 개(시드 모델과 겹치지 않는 것) — F-1665 · C3 실행 대상
  const cands = (await ok<{ items: Array<{ key: string; t: string; dup: string }> }>(await (await as('tmod')).get(`/api/v1/dbcat/snapshots/${snap.ERP}/import-candidates`), '가져오기 후보')).items.filter((c) => !c.dup);
  expect(cands.length, `DB에만 있는 테이블 2개 이상: ${JSON.stringify(cands)}`).toBeGreaterThanOrEqual(2);
  tbl.dup = { key: cands[0]!.key, t: cands[0]!.t };
  tbl.ex = { key: cands[1]!.key, t: cands[1]!.t };
  const ent = (id: string, name: string, phys: string) => ({ id, name, phys, desc: `${name} 정보를 관리한다`, ...X, attrs: [attr(`${id}1`, `${name}번호`, `${phys}_NO`, true), attr(`${id}2`, '전화번호', 'TELNO')] });
  const r1 = await collabEdit('tmod', area.A, (d) => transactAtomic(d, (w) => addEntity(w, ent(EA, '권한주문', `${TAG}_ORD_M`))));
  expect(r1.rejects).toBe(0);
  for (const k of ['B', 'C'] as const) {
    const r = await collabEdit('tmod', area[k], (d) => transactAtomic(d, (w) => addEntity(w, ent(`e${k.toLowerCase()}-${TAG}`, `권한${k}`, `${TAG}_${k}_M`))));
    expect(r.rejects).toBe(0);
  }
  // B에 판 테이블과 물리명이 같은 엔터티 → B 결재 중(작업본이 결재 사본이 된다)
  expect((await collabEdit('tmod', area.B, (d) => transactAtomic(d, (w) => addEntity(w, ent(EBX, NAME.EBX, tbl.dup.t))))).rejects).toBe(0);
  const docB = await submitArea(await as('tmod'), area.B, TITLE.B);
  expect(docB.step).not.toBe('done');
  // C의 EC를 라이브러리에 등록하고 C 확정(같은 시스템 확정 원본)
  await ok(await (await as('tmod')).put(`/api/v1/areas/${area.C}/entity-library/${EC}`, { headers: key() }), 'C 라이브러리 등록');
  await confirmArea(base(), await as('tmod'), area.C, TITLE.C);
  confirmedVer.C = await confirmedOf(area.C);
  // RQMS 확정본 R — RQMS 담당 모델러 · 기관 담당자를 만들고(높은 역할은 town 확인) R에 엔터티 → 확정(DA = tda2)
  await makeUser(base(), adm, { id: RQ.mod, name: '요구모델러', roles: ['modeler'], systems: ['RQMS'] }, { setPassword: true });
  await makeUser(base(), adm, { id: RQ.own, name: '요구기관담당', roles: ['owner'], systems: ['RQMS'] }, { confirmBy: 'town', setPassword: true });
  expect((await collabEdit(RQ.mod, area.R, (d) => transactAtomic(d, (w) => addEntity(w, ent(ER, NAME.ER, `${TAG}_RQ_M`))))).rejects).toBe(0);
  docR = await confirmWith(RQ.mod, area.R, TITLE.R, { da: 'tda2', final: RQ.own });
  confirmedVer.R = await confirmedOf(area.R);
  expect(confirmedVer.C * confirmedVer.R, '확정본 C · R 판').toBeGreaterThan(0);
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
  // F-1665: 판 테이블(tbl.dup)과 물리명이 같은 엔터티가 결재 중 영역 B에 있다 — 권한 있는 계정(tmod · B 편집 담당)에는 그 자료가 보인다:
  // B 작업본에 그 엔터티, 가져오기 미리보기 판정 = 건너뜀 + 이유에 영역 B 이름
  expect((await entsOf(area.B))[EBX]?.phys, 'tmod — B 작업본에 결재 중 엔터티').toBe(tbl.dup.t);
  const pv = await ok<{ tables: Array<{ key: string; verdict: string; why: string | null }> }>(await (await as('tmod')).post(`/api/v1/dbcat/snapshots/${snap.ERP}/import-preview`, { headers: key(), data: { areaId: area.A, tables: [tbl.dup.key, tbl.ex.key] } }), 'tmod 가져오기 미리보기');
  expect(pv.tables.find((t) => t.key === tbl.dup.key), 'tmod 미리보기 — B와 겹치는 테이블은 건너뜀 · 이유에 B 이름').toMatchObject({ verdict: 'skip', why: expect.stringContaining(areaName.B) });
  // 후보 응답(tmod · tbiz · taud)에서는 그 테이블이 빠지고(같은 기준), 영역 이름 · id · 결재 사본(엔터티 id · 이름) · 결재 문서 제목이 없다
  for (const id of ['tmod', 'tbiz', 'taud']) {
    const r = await (await as(id)).get(`/api/v1/dbcat/snapshots/${snap.ERP}/import-candidates`);
    expect(r.status(), `${id} 후보`).toBe(200);
    const text = await r.text();
    const items = (JSON.parse(text) as { items: Array<{ key: string }> }).items.map((x) => x.key);
    expect.soft(items, `${id} 후보 — 결재 중 B와 겹치는 테이블 빠짐`).not.toContain(tbl.dup.key);
    expect.soft(items, `${id} 후보 — 겹치지 않는 테이블은 남음`).toContain(tbl.ex.key);
    for (const k of ['A', 'B', 'C'] as const) {
      expect.soft(text, `${id} 후보에 영역 ${k} id`).not.toContain(area[k]);
      expect.soft(text, `${id} 후보에 영역 ${k} 이름`).not.toContain(areaName[k]);
    }
    for (const s of [EBX, NAME.EBX, TITLE.B]) expect.soft(text, `${id} 후보에 결재 사본 ${s}`).not.toContain(s);
  }
});

test('dbcat.collect — 역할 없음(town · taud · tbiz · tview) 403 · 담당 밖(tda2 → ERP, CAT-10) 403 FORBIDDEN_SCOPE · 남의 미리보기 · 다른 원천 미리보기로 판 저장 불가', async () => {
  const pv = (id: string, s: 'ERP' | 'RQMS') => as(id).then(async (c) => err(await c.post(`/api/v1/dbcat/sources/${src[s]}/previews`, { headers: key(), multipart: csvForm(s === 'ERP' ? SCH : 'RQMS') })));
  for (const id of ['town', 'taud', 'tbiz', 'tview']) expect.soft(pick(await pv(id, 'ERP')), `${id} 미리보기`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(pick(await pv('tda2', 'ERP')), 'tda2 → ERP 미리보기').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  expect.soft(pick(await pv('tda', 'RQMS')), 'tda → RQMS 미리보기').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  const count = async (s: 'ERP' | 'RQMS') => (await ok<{ items: unknown[] }>(await (await as('tadm')).get(`/api/v1/dbcat/sources/${src[s]}/snapshots`), '판 목록')).items.length;
  const n0 = { ERP: await count('ERP'), RQMS: await count('RQMS') };
  // 남(tadm)이 만든 같은 원천(ERP) 미리보기를 tmod(ERP 담당 — 수집 권한 있음)가 읽기 · 저장 · 버리기 — 미리보기는 만든 사람만: 계약 404 NOT_FOUND
  const adm = await ok<{ id: string; fingerprint: string }>(await (await as('tadm')).post(`/api/v1/dbcat/sources/${src.ERP}/previews`, { headers: key(), multipart: csvForm(SCH) }), 'tadm 미리보기');
  const tm = await as('tmod');
  const rd = await err(await tm.get(`/api/v1/dbcat/previews/${adm.id}`));
  expect.soft(pick(rd), `tmod가 남의 미리보기 읽기: ${rd.text}`).toEqual({ status: 404, code: 'NOT_FOUND' });
  const steal = await err(await tm.post(`/api/v1/dbcat/sources/${src.ERP}/snapshots`, { headers: key(), data: { previewId: adm.id, fingerprint: adm.fingerprint } }));
  expect.soft(pick(steal), `tmod가 남의 미리보기로 판 저장: ${steal.text}`).toEqual({ status: 404, code: 'NOT_FOUND' });
  const dis = await err(await tm.delete(`/api/v1/dbcat/previews/${adm.id}`, { headers: key() }));
  expect.soft(pick(dis), `tmod가 남의 미리보기 버리기: ${dis.text}`).toEqual({ status: 404, code: 'NOT_FOUND' });
  expect((await (await as('tadm')).get(`/api/v1/dbcat/previews/${adm.id}`)).status(), '만든 사람(tadm)에게는 미리보기가 그대로').toBe(200);
  // tda2가 담당 RQMS에서 만든 미리보기를 ERP 원천에 저장 — 범위 밖
  const mine = await ok<{ id: string; fingerprint: string }>(await (await as('tda2')).post(`/api/v1/dbcat/sources/${src.RQMS}/previews`, { headers: key(), multipart: csvForm('RQMS') }), 'tda2 RQMS 미리보기');
  const cross = await err(await (await as('tda2')).post(`/api/v1/dbcat/sources/${src.ERP}/snapshots`, { headers: key(), data: { previewId: mine.id, fingerprint: mine.fingerprint } }));
  expect.soft(pick(cross), `tda2 RQMS 미리보기 → ERP 원천 저장: ${cross.text}`).toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  expect({ ERP: await count('ERP'), RQMS: await count('RQMS') }, '판 수 그대로').toEqual(n0);
  // 원천 불일치(같은 계정이 만든 미리보기)는 맨 끝 ‘[발견 P5A-4]’ — 계약과 다른 코드라 순차 실행을 막지 않게 따로 둔다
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

test('dbcat.import(C3) — 실제 판 테이블 · 유효한 계획으로: 역할 없음 403 DBCAT_IMPORT_FORBIDDEN · 담당 밖 판 403 · 다른 시스템 영역 422 DBCAT_AREA_MISMATCH, 모델 그대로 · 같은 계획으로 담당 모델러는 가져옴', async () => {
  const tables = [tbl.ex.key];
  const rqTables = [tbl.ex.key.replace(/^[^.]+\./, 'RQMS.')];
  const prev = (id: string, s: 'ERP' | 'RQMS', a: string, t = tables) => as(id).then(async (c) => err(await c.post(`/api/v1/dbcat/snapshots/${snap[s]}/import-preview`, { headers: key(), data: { areaId: a, tables: t } })));
  for (const id of ['tda', 'town', 'taud', 'tadm']) expect.soft(pick(await prev(id, 'ERP', area.A)), `${id} 가져오기 미리보기`).toEqual({ status: 403, code: 'DBCAT_IMPORT_FORBIDDEN' });
  expect.soft(pick(await prev('tmod', 'RQMS', area.R, rqTables)), 'tmod RQMS 판 → RQMS 영역 미리보기').toEqual({ status: 403, code: 'DBCAT_IMPORT_FORBIDDEN' });
  const mis = await prev('tmod', 'ERP', area.R);
  expect.soft({ status: mis.status, code: mis.code, field: mis.field }, `tmod ERP 판 → RQMS 영역 미리보기: ${mis.text}`).toEqual({ status: 422, code: 'DBCAT_AREA_MISMATCH', field: 'areaId' });
  // 유효한 계획 — 담당 모델러(tmod)가 A로 미리보기: 그 테이블은 추가 판정, sig · rev
  const plan = await ok<{ sig: string; rev: number; tables: Array<{ key: string; verdict: string }> }>(await (await as('tmod')).post(`/api/v1/dbcat/snapshots/${snap.ERP}/import-preview`, { headers: key(), data: { areaId: area.A, tables } }), 'tmod 계획');
  expect(plan.tables.map((t) => [t.key, t.verdict]), '계획 — 추가').toEqual([[tbl.ex.key, 'add']]);
  expect(plan.sig).toMatch(/^[0-9a-f]{64}$/);
  const body = { areaId: area.A, tables, sig: plan.sig, rev: plan.rev };
  const run = (id: string, s: 'ERP' | 'RQMS', data: Record<string, unknown>) => as(id).then(async (c) => err(await c.post(`/api/v1/dbcat/snapshots/${snap[s]}/import`, { headers: key(), data })));
  const v0 = await verOf(await as('tadm'), area.A);
  const has = async () => Object.values(await entsOf(area.A)).some((e) => (e.phys ?? '').toUpperCase() === tbl.ex.t.toUpperCase());
  // 역할 없음 — 같은 유효한 계획 그대로
  for (const id of ['tda', 'town', 'taud', 'tadm']) {
    const r = await run(id, 'ERP', body);
    expect.soft(pick(r), `${id} 실행: ${r.text}`).toEqual({ status: 403, code: 'DBCAT_IMPORT_FORBIDDEN' });
  }
  // 담당 밖 판(TP5951-01) — RQMS 담당 모델러(RQ.mod)가 편집 가능한 RQMS 영역 R2로 받은 유효한 계획(같은 시스템 판 · 서명 · rev)을
  // 담당 밖 tmod가 그대로 실행 → 403 DBCAT_IMPORT_FORBIDDEN · R2 그대로. 같은 계획으로 RQ.mod는 가져온다(본문 · 서명 오류로 통과할 여지 없음)
  const rqKey = (await ok<{ items: Array<{ key: string; t: string; dup: string }> }>(await (await as(RQ.mod)).get(`/api/v1/dbcat/snapshots/${snap.RQMS}/import-candidates`), 'RQMS 가져오기 후보')).items.find((c) => c.t === tbl.ex.t && !c.dup)?.key;
  expect(rqKey, `RQMS 판에 ${tbl.ex.t}`).toBeTruthy();
  const rqPlan = await ok<{ sig: string; rev: number; tables: Array<{ key: string; verdict: string }> }>(await (await as(RQ.mod)).post(`/api/v1/dbcat/snapshots/${snap.RQMS}/import-preview`, { headers: key(), data: { areaId: area.R2, tables: [rqKey] } }), 'RQ.mod RQMS 계획');
  expect(rqPlan.tables.map((t) => [t.key, t.verdict]), 'RQMS 계획 — 추가').toEqual([[rqKey, 'add']]);
  expect(rqPlan.sig).toMatch(/^[0-9a-f]{64}$/);
  const rqBody = { areaId: area.R2, tables: [rqKey], sig: rqPlan.sig, rev: rqPlan.rev };
  const r2v0 = await verOf(await as('tadm'), area.R2);
  const hasR2 = async () => Object.values(await entsOf(area.R2, RQ.mod)).some((e) => (e.phys ?? '').toUpperCase() === tbl.ex.t.toUpperCase());
  const outR = await run('tmod', 'RQMS', rqBody);
  expect.soft(pick(outR), `tmod 실행 — RQ.mod의 유효한 RQMS 계획(R2): ${outR.text}`).toEqual({ status: 403, code: 'DBCAT_IMPORT_FORBIDDEN' });
  expect(await verOf(await as('tadm'), area.R2), 'R2 버전 · rev 그대로').toEqual(r2v0);
  expect(await hasR2(), 'R2에 가져온 엔터티 없음').toBe(false);
  await ok(await (await as(RQ.mod)).post(`/api/v1/dbcat/snapshots/${snap.RQMS}/import`, { headers: key(), data: rqBody }), 'RQ.mod 같은 계획으로 가져오기');
  expect(await hasR2(), 'RQ.mod 가져오기 뒤 R2에 엔터티').toBe(true);
  // 다른 시스템 대상 — tmod가 ERP 판을 RQMS 영역 R로(유효한 계획의 서명 · rev)
  const misR = await run('tmod', 'ERP', { ...body, areaId: area.R });
  expect.soft({ status: misR.status, code: misR.code, field: misR.field }, `tmod 실행 ERP 판 → RQMS 영역: ${misR.text}`).toEqual({ status: 422, code: 'DBCAT_AREA_MISMATCH', field: 'areaId' });
  // 거부 뒤 모델 그대로 — A 저장본 rev · 테이블 엔터티 없음, R에도 없음
  expect(await verOf(await as('tadm'), area.A), 'A 버전 · rev 그대로').toEqual(v0);
  expect(await has(), 'A에 가져온 엔터티 없음').toBe(false);
  expect(Object.values(await entsOf(area.R, RQ.mod)).map((e) => (e.phys ?? '').toUpperCase()), 'R에 가져온 엔터티 없음').not.toContain(tbl.ex.t.toUpperCase());
  // 같은 계획으로 담당 모델러는 가져온다 — 위 거부가 본문 · 서명 오류가 아니라 권한 · 대상 판정이었음
  await ok(await (await as('tmod')).post(`/api/v1/dbcat/snapshots/${snap.ERP}/import`, { headers: key(), data: body }), 'tmod 가져오기');
  expect(await has(), 'tmod 가져오기 뒤 A에 엔터티').toBe(true);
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
  // B 결재 중 · C 확정본(준비에서 만듦)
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

test('라이브러리 등록 · 해제 — 편집 권한 없음 403 · 범위 밖 시스템 영역 · 목록 403 · 결재 중 영역 등록 409 · 편집 권한 없는 계정의 확정 원본 참조 가져오기 막힘', async () => {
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
  const libText = await lib.text();
  expect.soft(libText, 'ERP 라이브러리에 RQMS 영역 이름').not.toContain(areaName.R);
  // 참조 가져오기 — 실제 등록된 확정 원본(C의 EC — 준비에서 등록 · 확정)을 편집 권한 없는 계정이 공동 편집으로 A에 참조 사본으로 넣기
  expect(libText, '라이브러리에 등록된 확정 원본 EC').toContain(EC);
  const srcC = await refSourceOf('tmod', area.C, confirmedVer.C, EC);
  for (const id of ['taud', 'tview', 'tda']) {
    const r = await collabEdit(id, area.A, (d) => {
      const res = importRefCopies(d, [{ source: srcC, localId: `lib-${id}-${TAG}`, x: 40, y: 40 }]);
      if (!res.ok) throw new Error(`${id} 참조 가져오기 편집 실패(시험 자료) ${JSON.stringify(res)}`);
    }, false);
    note({ type: `${id} 라이브러리 참조 가져오기`, description: JSON.stringify(r) });
    expect.soft(r.acked, `${id} 참조 가져오기 저장 ACK 없음`).toBe(0);
    expect.soft(r.denied === null ? r.readOnly : true, `${id} 읽기 전용 또는 접속 거부`).toBe(true);
  }
  const copies = Object.entries(await entsOf(area.A)).filter(([k, e]) => k.startsWith('lib-') || JSON.stringify(e.ref ?? null).includes(EC));
  expect(copies.map(([k]) => k), '대상 모델(A)에 EC 참조 사본 없음').toEqual([]);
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
  const t0 = new Date().toISOString();
  const yes = await adm.patch('/api/v1/users/tda2', { headers: key(), data: { roles: ['da', 'owner'], systems: ['RQMS'], riskyWhy: why } });
  const body = await yes.text();
  note({ type: '사유 있는 겸임 저장', description: `${yes.status()} ${body.slice(0, 300)}` });
  expect.soft(yes.status(), body).toBe(200);
  expect.soft(JSON.parse(body) as unknown, '높은 역할은 확인 대기').toMatchObject({ user: { pendingRoles: ['owner'], pendingWait: true } });
  // 확인 요청(admin_requests.why)에 위험한 겸임 사유가 실린다
  const reqs = await ok<{ items: Array<{ id: string; no: string; target: string; why: string; status: string }> }>(await adm.get('/api/v1/admin-requests?status=wait'), '확인 요청 목록');
  const mine = reqs.items.filter((x) => x.target === 'tda2' && x.status === 'wait');
  expect.soft(mine.map((x) => x.why).join(' | '), '확인 요청 사유').toContain(`위험한 겸임`);
  expect.soft(mine.map((x) => x.why).join(' | '), '확인 요청 사유 본문').toContain(why);
  // 그 확인 요청의 감사 행 — 실행자 tadm · 대상 ‘<요청 번호> 역할 부여 — 시험 DA2: …’ · 사유 ‘… · 위험한 겸임: <문구> — <사유>’(IAM RiskyWhy)
  const req = mine.find((x) => x.why.includes(why));
  expect(req, '사유가 실린 확인 요청').toBeTruthy();
  const rows = (await audits()).filter((x) => x.at >= t0 && x.target.startsWith(`${req!.no} `));
  note({ type: '위험한 겸임 확인 요청 감사 행', description: JSON.stringify(rows).slice(0, 400) });
  expect(rows.map((x) => ({ act: x.act, actor: x.actor.id, target: x.target.includes('시험 DA2'), why: x.why.includes(` · 위험한 겸임: `) && x.why.endsWith(` — ${why}`) })), '확인 요청 감사 행 하나')
    .toEqual([{ act: '관리 변경 확인 요청', actor: 'tadm', target: true, why: true }]);
  // 높은 역할(기관 담당자)은 두 사람 확인 — 바로 생기지 않는다
  expect((await ok<{ roles: string[] }>(await adm.get('/api/v1/users/tda2'), 'tda2')).roles, '확인 전 역할 그대로').toEqual(u0.roles);
});

test('새는 곳 — 감리(ERP) 감사 로그 · 모델러 알림 · 카탈로그 산출물에 RQMS 영역 · 원천 · 판 · 결재 사본이 없음(권한 있는 쪽에는 그 자료가 있음)', async () => {
  // RQMS 쪽 자료(이 실행에서 만든 것): 영역 R id · 이름, 원천 · 판 id, R 확정 결재 제목, R 엔터티(결재 사본) id · 이름
  const rq = { 영역id: area.R, 영역이름: areaName.R, 원천: src.RQMS, 판: snap.RQMS, 결재번호: docR, 결재제목: TITLE.R, 사본id: ER, 사본이름: NAME.ER };
  // 먼저 권한 있는 계정에는 보인다 — tadm 감사 로그에 R 영역 · 원천 · 확정 결재, RQMS 모델러 알림에 R 결재
  const admAud = await (await as('tadm')).get('/api/v1/audit/events?limit=200');
  const admText = await admAud.text();
  for (const k of ['영역이름', '원천', '결재제목'] as const) expect.soft(admText, `tadm 감사 로그에 RQMS ${k}`).toContain(rq[k]);
  // 결재 알림은 worker가 outbox(appr.notify)에서 만든다(apps/worker/src/jobs/index.ts 128 · notify/handlers.ts 47) — Playwright webServer에는 worker가 없어 여기서 띄운다.
  // 차례 알림(DA tda2)은 전달 때 문서가 이미 그 단계가 아니면 만들지 않는다(packages/rules/src/notify.ts 115 · 124 — R은 준비에서 끝까지 승인돼 done).
  // 그래서 권한 있는 쪽은 신청자(RQ.mod)의 결과 알림(‘<번호> DA 승인됨 …’ · ‘<번호> 최종 승인. vN 확정본’ — 본문 = 결재 제목)으로 확인한다.
  await startImportWorker(undefined, (worker) => { notificationWorker = worker; }, () => closing);
  const rqItems = async () => (await ok<{ items: Array<{ title: string; body: string }> }>(await (await as(RQ.mod)).get('/api/v1/notifications?limit=100'), 'RQ.mod 알림')).items.filter((x) => x.title.startsWith(`${docR} `));
  let items = await rqItems();
  for (const t0 = Date.now(); items.length < 2 && Date.now() - t0 < 60_000; items = await rqItems()) await new Promise((r) => setTimeout(r, 1000));
  note({ type: 'RQMS 신청자(RQ.mod) 알림', description: JSON.stringify(items).slice(0, 400) });
  expect(items.map((x) => x.title).sort(), '권한 있는 계정(RQ.mod)에 R 결재 알림 — DA 승인 · 최종 승인').toEqual([`${docR} DA 승인됨. 최종 승인 대기`, `${docR} 최종 승인. v${confirmedVer.R} 확정본`].sort());
  expect(items.map((x) => x.body), '알림 본문 = R 결재 제목').toEqual([TITLE.R, TITLE.R]);
  // 제한 계정(ERP 모델러 tmod)의 알림 — worker가 같은 outbox를 다 처리한 뒤에 읽는다
  const nt = await (await as('tmod')).get('/api/v1/notifications?limit=100');
  expect.soft(nt.status(), '알림 목록').toBe(200);
  const ntText = await nt.text();
  await stopImportWorkerAndWait(notificationWorker);
  // 제한 계정 — 감리(ERP) 감사 로그 · ERP 모델러 알림 · ERP 산출물
  const aud = await (await as('taud')).get('/api/v1/audit/events?limit=200');
  expect(aud.status()).toBe(200);
  const audText = await aud.text();
  note({ type: 'ERP 모델러(tmod) 알림', description: ntText.slice(0, 400) });
  expect.soft(ntText, '모델러 알림에 RQMS 시스템 코드').not.toContain('RQMS');
  const out = await (await as('tmod')).get('/api/v1/systems/ERP/dbcat/outputs');
  expect(out.status()).toBe(200);
  const outText = await out.text();
  for (const [k, v] of Object.entries(rq)) {
    expect.soft(audText, `감리 감사 로그에 RQMS ${k}`).not.toContain(v);
    expect.soft(ntText, `모델러 알림에 RQMS ${k}`).not.toContain(v);
    expect.soft(outText, `ERP 산출물에 RQMS ${k}`).not.toContain(v);
  }
  // 시스템 코드 — 감리 감사 행 · ERP 산출물에 RQMS 코드가 실린 행
  const audRows = (JSON.parse(audText) as { items: AuditEv[] }).items.filter((x) => JSON.stringify(x).includes('RQMS'));
  note({ type: '감리 감사 로그 RQMS 코드 행', description: JSON.stringify(audRows.map((x) => [x.act, x.target])).slice(0, 400) });
  expect.soft(audRows.map((x) => `${x.act} · ${x.target}`), '감리 감사 로그에 RQMS 코드가 실린 행').toEqual([]);
  expect.soft(outText, 'ERP 산출물에 RQMS 코드').not.toContain('RQMS');
});

test('[발견 P5A-2 · P5A-4] 참조(같은 시스템만, D-175) — 같은 시스템 확정 원본 참조는 저장, 다른 시스템(RQMS) 확정 원본 참조 사본은 서버 거부 · ACK 없음 · 사본 없음 / 같은 계정의 다른 원천 미리보기로 판 저장 409 DBCAT_PREVIEW_CHANGED', async () => {
  // ① 허용 사례 — 같은 시스템(ERP) 확정 원본 C의 EC를 A에 참조 사본으로(참조 가져오기 편집 그대로)
  const sid = `sref-${TAG}`;
  const srcC = await refSourceOf('tmod', area.C, confirmedVer.C, EC);
  const same = await collabEdit('tmod', area.A, (d) => {
    const res = importRefCopies(d, [{ source: srcC, localId: sid, x: 80, y: 80 }]);
    if (!res.ok) throw new Error(`같은 시스템 참조 편집 실패(시험 자료) ${JSON.stringify(res)}`);
  });
  note({ type: '같은 시스템 참조 사본', description: JSON.stringify(same) });
  expect.soft({ rejects: same.rejects, acked: same.acked > 0 }, '같은 시스템 참조 — 거부 없음 · 저장 ACK').toEqual({ rejects: 0, acked: true });
  expect.soft((await entityOf(area.A, sid))?.ref, '같은 시스템 참조 사본 저장 · ref 그대로').toMatchObject({ area: area.C, id: EC, ver: confirmedVer.C });
  // ② 다른 시스템(RQMS) 확정 원본 R의 ER — 클라이언트가 공동 편집으로 직접 넣음(화면 · 후보 API를 거치지 않음, 원본 내용 그대로)
  const rid = `xref-${TAG}`;
  const srcR = await refSourceOf(RQ.mod, area.R, confirmedVer.R, ER);
  const r = await collabEdit('tmod', area.A, (d) => {
    const res = importRefCopies(d, [{ source: srcR, localId: rid, x: 120, y: 120 }]);
    if (!res.ok) throw new Error(`다른 시스템 참조 편집 실패(시험 자료) ${JSON.stringify(res)}`);
  });
  const saved = await entityOf(area.A, rid);
  note({ type: '다른 시스템 참조 사본', description: JSON.stringify({ rejects: r.rejects, acked: r.acked, saved: !!saved, ref: saved?.ref ?? null }) });
  // 서버 거부 · 저장 ACK 없음 · 사본(엔터티) 자체가 없음 — 참조 표시만 지우고 엔터티를 저장해도 실패
  expect.soft({ rejects: r.rejects > 0, acked: r.acked }, `다른 시스템 참조 — 서버 거부 · ACK 없음(거부 ${r.rejects} · ACK ${r.acked})`).toEqual({ rejects: true, acked: 0 });
  expect.soft(saved ?? null, '다른 시스템 참조 사본이 서버 작업본에 없음(ref를 뗀 엔터티도 없어야 함)').toBeNull();

  // ── [발견 P5A-4] 미리보기 원천 불일치(dbcat.collect · TP5951-06) — 같은 계정(tadm)이 RQMS 원천에 만든 미리보기로 ERP 원천에 판 저장: 계약 409 DBCAT_PREVIEW_CHANGED · 판 그대로.
  // 순차 실행이라 실패한 시험 뒤는 돌지 않는다 — 기본 설정에서 실패하는 두 [발견]을 따로 두면 앞 것이 뒤 것을 건너뛰게 해 맨 끝 한 시험에서 둘 다 판정한다(단언은 soft).
  // 소유자 검사와 떼어: tadm은 두 원천 모두 수집 권한이 있고 미리보기도 자기 것이다.
  // 계약(dbcatSaveSnapshot): ‘미리보기의 원천 · 지문이 지금 원천 · 요청 fingerprint와 모두 같아야 한다 — 다르면 409 DBCAT_PREVIEW_CHANGED’
  const adm = await as('tadm');
  const count = async (s: 'ERP' | 'RQMS') => (await ok<{ items: unknown[] }>(await adm.get(`/api/v1/dbcat/sources/${src[s]}/snapshots`), '판 목록')).items.length;
  const n0 = { ERP: await count('ERP'), RQMS: await count('RQMS') };
  const own = await ok<{ id: string; fingerprint: string }>(await adm.post(`/api/v1/dbcat/sources/${src.RQMS}/previews`, { headers: key(), multipart: csvForm('RQMS') }), 'tadm RQMS 미리보기');
  const other = await err(await adm.post(`/api/v1/dbcat/sources/${src.ERP}/snapshots`, { headers: key(), data: { previewId: own.id, fingerprint: own.fingerprint } }));
  note({ type: '원천 불일치 미리보기 저장', description: `${other.status} ${other.code}` });
  expect({ ERP: await count('ERP'), RQMS: await count('RQMS') }, '판 수 그대로').toEqual(n0);
  expect((await adm.get(`/api/v1/dbcat/previews/${own.id}`)).status(), '자기 미리보기는 그대로(원천 판정이 소유자 판정이 아님)').toBe(200);
  expect.soft(pick(other), `tadm 자기 RQMS 미리보기 → ERP 원천 저장: ${other.text}`).toEqual({ status: 409, code: 'DBCAT_PREVIEW_CHANGED' });
});
