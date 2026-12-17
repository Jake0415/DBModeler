// T-P5-407 W2 서버 보강 — 서버 몫 E2E(API 응답 · 공동 편집 접속으로 단언. 화면 연결은 T-P5-408).
//   F-1688 보안 속성 직접 지정 · 도메인으로 되돌림 감사(BH-model-557 · 558) — 공동 편집 저장과 같은 트랜잭션, 감사 목록 ‘모델’ 종류.
//   F-1690 시스템 컬럼 빼기 [되돌리기] API systemLifeRestoreColumn(BH-settings-161) — 원래 자리 · 원래 값(옛 기본 줄 termId null).
//   F-1689 공통 엔터티 라이브러리(BH-model-550 · D-173) — 별도 공통 묶음 원천 없음, ‘공통’ 업무 영역의 등록 · 확정 행.
//   F-1685 dict-links entityTerms[].active(서버 계약 — BH-model-537 화면 추적은 model-g6b07-b) — 사용 중 true · 사용 중지 false(준수율 판정과 같은 rules entityTermActive).
// 자료는 모두 API · 공동 편집 접속으로 만든다(DB 직접 넣기 없음). DB는 시나리오 훅이 시드 TEMPLATE에서 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { ATTR_SECURITY_AUDIT, SYSCOL_AUDIT } from '../../packages/domain/src/index';
import { addEntity, addView, setAttr, setEntityStd, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { confirmArea } from '../fixtures/area-admin-data';
import { reflectPhysFor } from '../fixtures/phys-basis';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', actionTimeout: 10_000 });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const TAG = `S7${Math.floor(Math.random() * 9000 + 1000)}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: Page | null = null;

test.afterAll('collab 끄기 · 컨텍스트 닫기(DB는 시나리오 훅이 되돌린다)', async () => {
  try {
    await mod?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/* ---------------- 도우미 ---------------- */
const key = () => ({ 'idempotency-key': randomUUID() });
async function ok<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string, want: number[] = [200]): Promise<T> {
  expect(want, `${what} — ${r.status()} ${await r.text()}`).toContain(r.status());
  return (await r.json()) as T;
}
async function verOf(req: APIRequestContext, area: string): Promise<number> {
  const items = (await ok<{ items: Array<{ ver: number; state: string }> }>(await req.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
  return (items.find((x) => x.state === 'edit') ?? items.reduce((a, b) => (b.ver > a.ver ? b : a))).ver;
}
/** 편집자(tmod) 공동 편집 접속으로 갱신 하나 — 저장 ACK까지 */
async function edit(area: string, fn: (d: import('yjs').Doc) => void): Promise<void> {
  const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await verOf(mod!.request, area)}`, sid: await sidOf(mod!.context()) });
  try {
    const before = c.acked;
    fn(c.doc);
    await waitUntil(() => c.acked > before || c.of('reject').length > 0, 20_000, '작업본 저장 ACK');
    expect(c.of('reject'), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    c.destroy();
  }
}
async function mkArea(name: string): Promise<string> {
  return (await ok<{ id: string }>(await adm!.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name } }), `영역 ${name}`, [201])).id;
}
type AuditSec = { kind: string | null; enc: string | null; basis: string | null; why: string };
type AuditItem = { act: string; target: string; why: string; actor: { id: string | null }; kind: string | null; category: string; result: string; sec: { before: AuditSec | null; after: AuditSec | null } | null };
async function audits(q = ''): Promise<AuditItem[]> {
  return (await ok<{ items: AuditItem[] }>(await adm!.get(`/api/v1/audit/events?limit=100${q}`), '감사 로그')).items;
}
/** 사전 결재선 끝까지 승인(DA → 업무 → 최종 — 단계마다 그 역할 시험 계정) */
async function approveAll(docId: string): Promise<void> {
  const who: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };
  const ctx: Record<string, APIRequestContext> = {};
  try {
    for (let i = 0; i < 5; i++) {
      const any = ctx.tda ?? (ctx.tda = await apiAs(BASE, 'tda'));
      const d = await ok<{ step: string; rev: number }>(await any.get(`/api/v1/approvals/${docId}`), `문서 ${docId}`);
      if (d.step === 'done') return;
      const id = who[d.step];
      expect(id, `${docId} 모르는 단계 ${d.step}`).toBeTruthy();
      const a = ctx[id!] ?? (ctx[id!] = await apiAs(BASE, id!));
      await ok(await a.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: '407 준비 승인' } }), `${docId} ${d.step} 승인`);
    }
    throw new Error(`${docId} 결재가 끝나지 않음`);
  } finally {
    for (const c of Object.values(ctx)) await c.dispose();
  }
}
type Found = { id: string; kind: string; name: string; abbr: string; ver: number; status: string };
async function findItem(kind: string, name: string): Promise<Found | undefined> {
  const r = await ok<{ items: Found[] }>(await mod!.request.get(`/api/v1/dictionary/search?kind=${kind}&q=${encodeURIComponent(name)}&limit=20`), `사전 검색 ${name}`);
  return r.items.find((x) => x.name === name);
}
/** 사전 신청 하나 → 승인 끝까지. 엔터티 용어 접미 약어 규칙은 서버 검사 문구로 한 번 고쳐 보낸다(준비 데이터) */
async function dictDone(title: string, item: Record<string, unknown>): Promise<void> {
  const send = (it: Record<string, unknown>) => mod!.request.post('/api/v1/approvals', { headers: key(), data: { type: 'dict', basket: `P407-${randomUUID()}`, title, why: '407 시험 준비', items: [{ key: randomUUID(), ...it }] } });
  let r = await send(item);
  if (r.status() === 400) {
    const m = /단어 약어 조합 ([A-Z0-9_]+)여야 함/.exec(await r.text());
    if (m) r = await send({ ...item, abbr: m[1] });
  }
  await approveAll((await ok<{ id: string }>(r, title, [201])).id);
}
async function entityTerm(parts: string[]): Promise<Found> {
  const abbrs: string[] = [];
  for (const w of parts) {
    const f = await findItem('word', w);
    expect(f?.status, `준비: 단어 ‘${w}’가 사전(시드)에 사용 중이어야 함`).toBe('active');
    abbrs.push(f!.abbr);
  }
  const name = parts.join('');
  await dictDone(`엔터티 용어 ${name}`, { kind: 'entity-term', op: 'add', name, abbr: abbrs.join('_'), parts, after: { description: `${name} 407 시험용 엔터티 용어` } });
  const t = await findItem('entity-term', name);
  expect(t?.status, `엔터티 용어 ${name} 사용 중`).toBe('active');
  return t!;
}

test.beforeAll('준비 — collab · 시스템 ERP · 편집자 접속', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    await ok(await adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } }), '시스템 ERP', [201]);
  }
  mod = await openAs(browser, BASE, 'tmod');
});

/* ================= F-1688 보안 속성 직접 지정 감사 ================= */
test('[LG-R10][BH-model-557][BH-model-558] 공동 편집으로 보안 칸 직접 지정 · 값 바꿈 · 도메인으로 되돌림 — 서버가 갱신마다 감사(대상 · 사유 · 행위자 · 모델 종류), 다른 칸 갱신은 감사 없음', async () => {
  const areaName = `보안 ${TAG}`;
  const area = await mkArea(areaName);
  const at = (id: string, name: string, phys: string): AttrInput => ({ id: `${id}-${TAG}`, name, phys, type: 'V', len: 20, scale: null, pk: false, nn: false, dom: null, desc: `${name} 값` });
  const eid = `ord-${TAG}`;
  await edit(area, (d) => transactAtomic(d, (w) => addEntity(w, { id: eid, name: '주문', phys: `${TAG}_ORD_M`, desc: '주문 정보', attrs: [{ ...at('o1', '주문번호', 'ORD_NO'), pk: true, nn: true }, at('o2', '전화번호', 'TELNO')] })));
  const target = `${areaName} › 주문 › 전화번호(TELNO)`;
  const mine = async () => (await audits()).filter((x) => x.target === target);

  await edit(area, (d) => setAttr(d, eid, `o2-${TAG}`, { desc: '연락 전화번호' }));
  expect(await mine(), '보안 칸이 아닌 갱신은 감사 없음').toEqual([]);

  const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' };
  await edit(area, (d) => setAttr(d, eid, `o2-${TAG}`, { sec: SEC }));
  await edit(area, (d) => setAttr(d, eid, `o2-${TAG}`, { sec: { ...SEC, enc: 'two', why: '조회 화면에 복호화가 필요함' } }));
  await edit(area, (d) => setAttr(d, eid, `o2-${TAG}`, { sec: null }));
  const rows = (await mine()).reverse(); // 목록은 최근 것 먼저
  expect(rows.map((x) => [x.act, x.why, x.actor.id, x.kind, x.category, x.result])).toEqual([
    [ATTR_SECURITY_AUDIT.set, SEC.why, 'tmod', 'model', 'work', 'ok'],
    [ATTR_SECURITY_AUDIT.set, '조회 화면에 복호화가 필요함', 'tmod', 'model', 'work', 'ok'],
    [ATTR_SECURITY_AUDIT.reset, '', 'tmod', 'model', 'work', 'ok'],
  ]);
  // 수정 1 TP5407-03 — 감사 조회 응답에 이전 → 새 보안 값(개인정보 구분 · 암호화 · 법정 근거 · 사유)
  const NEXT = { ...SEC, enc: 'two', why: '조회 화면에 복호화가 필요함' };
  expect(rows.map((x) => x.sec)).toEqual([
    { before: null, after: SEC },
    { before: SEC, after: NEXT },
    { before: NEXT, after: null },
  ]);
  // 감사 화면 ‘모델’ 종류 칩 질의에도 든다
  expect((await audits('&kind=model')).filter((x) => x.target === target)).toHaveLength(3);
});

/* ================= F-1690 시스템 컬럼 빼기 되돌리기 ================= */
type Cols = { rev: number; cols: Array<{ termId: string | null; term: string; name: string; type: string; req: boolean }> };
test('[PH-R05][BH-settings-161] 빼기 → [되돌리기](복원 API) — 원래 자리 · 원래 값(옛 기본 줄 termId null) · ETag · 감사 ‘빼기 되돌림’, 같은 요청 재시도는 지금 값', async () => {
  const s0 = await ok<Cols>(await adm!.get('/api/v1/system-columns'), '시스템 컬럼');
  expect(s0.cols.length, '시드 세트').toBeGreaterThanOrEqual(2);
  const idx = Math.max(1, s0.cols.findIndex((c, i) => i > 0 && c.termId === null));
  const row = s0.cols[idx]!;
  const del = await adm!.delete(`/api/v1/system-columns/cols/${row.name}`, { headers: { 'If-Match': String(s0.rev) } });
  const s1 = await ok<Cols>(del, '빼기');
  expect(s1.cols.map((c) => c.name)).not.toContain(row.name);

  const res = await adm!.post(`/api/v1/system-columns/cols/${row.name.toLowerCase()}/restore`, { headers: { 'If-Match': String(s1.rev) } });
  const s2 = await ok<Cols>(res, '되돌리기');
  expect(s2.cols).toEqual(s0.cols);
  expect(res.headers().etag).toBe(String(s2.rev));
  const again = await ok<Cols>(await adm!.post(`/api/v1/system-columns/cols/${row.name}/restore`, { headers: { 'If-Match': String(s1.rev) } }), '되돌리기 재시도');
  expect(again.rev).toBe(s2.rev);
  const a = (await audits()).filter((x) => x.act === SYSCOL_AUDIT.restore);
  expect(a).toHaveLength(1);
  expect(a[0]!.why).toBe(`${row.term}(${row.name} ${row.type}${row.req ? ' NOT NULL' : ''}) 빼기 되돌림 — ${idx + 1}번째 자리 · 모든 시스템의 물리 보기에 바로, DDL은 다음 만들기부터`);
  // settings 없는 편집자는 403
  const denied = await mod!.request.post(`/api/v1/system-columns/cols/${row.name}/restore`, { headers: { 'If-Match': String(s2.rev) } });
  expect(denied.status()).toBe(403);
});

/* ================= F-1689 공통 엔터티 라이브러리(D-173 — 별도 원천 없음) ================= */
test('[RP-R03][BH-model-550] ‘공통’ 업무 영역에서 부서기본 · 공통코드기본을 등록 · 확정하면 라이브러리에 두 행(확정본 판 · 등록) — 서버는 _common 행을 싣지 않는다', async () => {
  test.setTimeout(240_000);
  const name = `공통 ${TAG}`;
  const area = await mkArea(name);
  const X = { s: 'ex' as const, exReason: '407 시험 — 표준 예외' };
  const at = (id: string, n: string, phys: string, pk = false): AttrInput => ({ id: `${id}-${TAG}`, name: n, phys, type: 'V', len: 10, scale: null, pk, nn: pk, dom: null, desc: `${n}을(를) 나타내는 값입니다`, ...X });
  const DEPT = { id: `dept-${TAG}`, name: '부서기본', phys: `${TAG}_DEPT_M`, desc: '부서 정보를 관리한다', ...X, attrs: [at('d1', '부서코드', 'DEPT_CD', true), at('d2', '부서명', 'DEPT_NM')] };
  const CODE = { id: `code-${TAG}`, name: '공통코드기본', phys: `${TAG}_CMMN_CD_M`, desc: '공통코드 정보를 관리한다', ...X, attrs: [at('c1', '코드그룹ID', 'CD_GROUP_ID', true), at('c2', '코드값', 'CD_VAL')] };
  await edit(area, (d) => transactAtomic(d, (w) => {
    for (const e of [DEPT, CODE]) addEntity(w, e);
    addView(w, { id: 'all', name: '전체', pos: [{ entity: DEPT.id, x: 160, y: 200 }, { entity: CODE.id, x: 620, y: 200 }] });
  }));
  for (const e of [DEPT, CODE]) await ok(await mod!.request.put(`/api/v1/areas/${area}/entity-library/${e.id}`, { headers: key() }), `라이브러리 등록 ${e.name}`);
  await reflectPhysFor(mod!.request, area, await verOf(mod!.request, area));
  await confirmArea(BASE, mod!.request, area, `407 공통 영역 확정 ${TAG}`);
  const lib = await ok<{ items: Array<{ areaId: string; areaName: string; entityId: string; name: string; base: number; reg: boolean; common?: true }> }>(await mod!.request.get('/api/v1/systems/ERP/entity-library'), '라이브러리');
  const mine = lib.items.filter((x) => x.areaId === area).map((x) => ({ name: x.name, areaName: x.areaName, reg: x.reg, common: x.common, ok: x.base >= 1 })).sort((a, b) => a.name.localeCompare(b.name));
  expect(mine).toEqual([
    { name: '공통코드기본', areaName: name, reg: true, common: undefined, ok: true },
    { name: '부서기본', areaName: name, reg: true, common: undefined, ok: true },
  ]);
  expect(lib.items.some((x) => x.areaId === '_common'), '서버는 공통 묶음(_common) 행을 싣지 않는다').toBe(false);
});

/* ================= F-1685 dict-links entityTerms[].active ================= */
// F-1696: 이 시험은 작업본 entityTerms active(서버 계약)만 본다 — BH-model-537 추적 행(확정본 · 제출 사본 ‘당시 표준 · 지금 삭제됨’)은
// model-g6b07-b.spec.ts [BH-model-536][BH-model-537]가 화면으로 확인한다. 그래서 이 시험의 태그는 F-1685만.
test('[F-1685] dict-links entityTerms — 연결한 엔터티 용어마다 active(사용 중 true · 사용 중지 false), 사용 중지도 목록에 남는다', async () => {
  test.setTimeout(240_000);
  const live = await entityTerm(['직원', '기본']);
  const stop = await entityTerm(['고객', '기본']);
  await dictDone(`엔터티 용어 ${stop.name} 사용 중지`, { kind: 'entity-term', op: 'retire', name: stop.name, abbr: stop.abbr, itemId: stop.id, itemVer: stop.ver });
  expect((await findItem('entity-term', stop.name))?.status, '사용 중지됨').toBe('retired');

  const area = await mkArea(`연결 ${TAG}`);
  await edit(area, (d) => transactAtomic(d, (w) => {
    addEntity(w, { id: `e1-${TAG}`, name: live.name, phys: live.abbr, desc: '직원 정보', attrs: [] });
    addEntity(w, { id: `e2-${TAG}`, name: stop.name, phys: stop.abbr, desc: '고객 정보', attrs: [] });
    setEntityStd(w, `e1-${TAG}`, { term: live.id });
    setEntityStd(w, `e2-${TAG}`, { term: stop.id });
  }));
  const ver = await verOf(mod!.request, area);
  const body = await ok<{ entityTerms: Array<{ id: string; phys: string; active: boolean }> }>(await mod!.request.get(`/api/v1/areas/${area}/versions/${ver}/dict-links`), 'dict-links');
  expect(body.entityTerms).toEqual(expect.arrayContaining([{ id: live.id, phys: live.abbr, active: true }, { id: stop.id, phys: stop.abbr, active: false }]));
  expect(body.entityTerms).toHaveLength(2);
});
