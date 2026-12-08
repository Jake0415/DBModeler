// S-05 두 사람 동시 편집 → 저장 ACK · 충돌 없음 — T-P2-407, 역할 시나리오 QA.
// 지금은 프로토콜 단계 ⑨만 있다: 웹 모델 화면이 아직 collab에 붙지 않는다(apps/web/src/pages/model/collabPort.ts 279줄 current = offlinePort() —
// 실제 연결은 T-P2-406w, D-042). 화면 단계 ①~⑧(접속자 · 편집 중 태그 · 토스트 · 되돌리기 · 삭제 경고 · 조회 전용)은 406w 병합 뒤 T-P2-407b가 이 파일에 더한다.
// 기대 근거(구현에서 베끼지 않음):
// - packages/model-doc/src/protocol.ts 33 ~ 43줄 ServerNotice — 저장 ACK { t: 'ack', seq, n }(내구 저장 뒤) · 쓰기 거부 { t: 'reject', reason: 'read-only' }(반영 · 저장 · 방송 없음) ·
//   state { readOnly }. 설계 docs/arch/01-backend-architecture-v1.md §13.1(거부 1 — 받지 않은 쓰기는 서버 상태로 재동기화).
// - 권한표 packages/rules PERMS: model.edit(37줄, modeler · biz, 담당 시스템) · model.view(36줄, '*').
// - 계정 packages/domain test-accounts: tmod(modeler · 외주 · ERP) · tmodin(modeler · 내부 · ERP) · tview(역할 없음 · 내부) · tadm(준비).
// 준비: tadm이 API로 시스템 ERP · 영역 ‘인사관리’를 만든다(D-043 — DB 직접 삽입 없음). 쓰기는 @neodb/model-doc 원자 연산(transactAtomic)만 — 서버 쓰기 검증을 거친다.
// 알려진 열린 결함: F-457(버전 API 미구현 — GET /areas/{id}/versions/{ver}/snapshot 포함, T-P2-602) — 스냅숏 API 칸은 404면 관찰로만, 서버본은 새 연결로 다시 읽어 판정.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, test, type APIRequestContext, type APIResponse, type BrowserContext } from '@playwright/test';
import { addEntity, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, startCollab, stopCollab, waitUntil, type CollabHandle } from './collab-server';
import { testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const W = { origin: BASE };

type Id = 'tadm' | 'tmod' | 'tmodin' | 'tview';
const C = {} as Record<Id, BrowserContext>;
let collab: CollabHandle | null = null;
const clients: CollabClient[] = [];
let areaId = '';
let ver = 1;
let keyN = 0;
const idem = () => ({ ...W, 'idempotency-key': `s05-${Date.now()}-${keyN++}` });
const api = (id: Id): APIRequestContext => C[id].request;
const json = async <T>(r: APIResponse, status = 200): Promise<T> => {
  expect(r.status(), `${r.url()} — ${await r.text()}`).toBe(status);
  return (await r.json()) as T;
};
const notes: string[] = [];
const note = (s: string) => {
  notes.push(s);
  test.info().annotations.push({ type: '관찰', description: s });
};

async function ws(id: Id): Promise<CollabClient> {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${areaId}:${ver}`, sid: await sidOf(C[id]) });
  expect(r.denied, `${id} collab 연결`).toBeNull();
  clients.push(r.client);
  return r.client;
}
/** 새 연결로 다시 읽은 서버본의 살아 있는 엔터티 이름 */
async function serverNames(id: Id): Promise<string[]> {
  const c = await ws(id);
  const names = liveItems(c.doc).entities.map((e) => e.name).sort();
  c.destroy();
  return names;
}
const write = (c: CollabClient, name: string) => transactAtomic(c.doc, (work) => addEntity(work, { name, phys: name.toUpperCase() }));

test.beforeAll('시스템 ERP · 영역 인사관리(API) · 계정 컨텍스트 · collab', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const id of ['tadm', 'tmod', 'tmodin', 'tview'] as const) {
    C[id] = await browser.newContext({ baseURL: BASE });
    const r = await C[id].request.post('/api/v1/auth/login', { headers: W, data: { id, password: testPassword() } });
    expect(r.status(), `${id} 로그인`).toBe(200);
  }
  const s = await api('tadm').post('/api/v1/systems', { headers: idem(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
  expect(s.status(), `시스템 ERP — ${await s.text()}`).toBe(201);
  const a = await json<{ id: string; version?: { ver: number } }>(await api('tadm').post('/api/v1/systems/ERP/areas', { headers: idem(), data: { name: '인사관리', description: '', owner: null } }), 201);
  areaId = a.id;
  ver = a.version?.ver ?? 1;
  collab = await startCollab();
});

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  for (const c of clients) c.destroy();
  stopCollab(collab);
  collab = null;
  for (const c of Object.values(C)) await c.close().catch(() => undefined);
  if (notes.length) console.info(`[S-05 관찰]\n${notes.join('\n')}`);
});

test('[S-05][F-391] ⑨ 프로토콜 — tmod · tmodin 같은 문서에 서로 다른 엔터티 동시 쓰기 = 둘 다 ACK · 다시 읽으면 둘 다(유실 · 중복 0) · tview 쓰기 read-only 거부 · 서버본 그대로', async () => {
  test.setTimeout(120_000);
  const [a, b] = await Promise.all([ws('tmod'), ws('tmodin')]);
  expect.soft(a.readOnly, 'tmod state.readOnly').toBe(false);
  expect.soft(b.readOnly, 'tmodin state.readOnly').toBe(false);
  // 같은 순간에 서로 다른 엔터티
  await Promise.all([Promise.resolve().then(() => write(a, 'S05외주')), Promise.resolve().then(() => write(b, 'S05내부'))]);
  await waitUntil(() => (a.acked > 0 || a.of('reject').length > 0) && (b.acked > 0 || b.of('reject').length > 0), 20_000, '두 쓰기의 ACK');
  expect.soft(a.of('reject'), 'tmod 거부 없음').toEqual([]);
  expect.soft(b.of('reject'), 'tmodin 거부 없음').toEqual([]);
  expect.soft(a.acked, 'tmod ACK').toBeGreaterThan(0);
  expect.soft(b.acked, 'tmodin ACK').toBeGreaterThan(0);
  // 방송으로 서로의 편집이 들어온다(같은 문서로 수렴)
  await waitUntil(() => liveItems(a.doc).entities.length === 2 && liveItems(b.doc).entities.length === 2, 15_000, '두 클라이언트 수렴').catch(() => undefined);
  expect.soft(liveItems(a.doc).entities.map((e) => e.name).sort(), 'tmod 문서').toEqual(['S05내부', 'S05외주']);
  expect.soft(liveItems(b.doc).entities.map((e) => e.name).sort(), 'tmodin 문서').toEqual(['S05내부', 'S05외주']);
  a.destroy();
  b.destroy();
  // 다시 연결해 읽은 서버본 = 둘 다, 한 번씩
  expect.soft(await serverNames('tmodin'), '다시 읽기(서버본)').toEqual(['S05내부', 'S05외주']);
  const snap = await api('tmod').get(`/api/v1/areas/${areaId}/versions/${ver}/snapshot`);
  if (snap.status() === 404) note(`modelVersionsGetSnapshot 404 — F-457 열림(T-P2-602, 미구현) · 서버본은 새 연결로 다시 읽어 판정`);
  else {
    const body = await snap.text();
    expect.soft(snap.status(), `스냅숏 API — ${body.slice(0, 160)}`).toBe(200);
    for (const n of ['S05내부', 'S05외주']) expect.soft(body.split(n).length - 1, `스냅숏에 ${n} 한 번`).toBe(1);
  }
  // tview(역할 없음 · 내부): 연결은 되지만 조회 전용 — 쓰기 reject read-only, ACK 없음, 서버본 그대로
  const v = await ws('tview');
  expect.soft(v.readOnly, 'tview state.readOnly').toBe(true);
  write(v, 'S05조회만쓰기');
  await waitUntil(() => v.of('reject').length > 0 || v.acked > 0, 15_000, 'tview 쓰기 응답').catch(() => undefined);
  expect.soft(v.of('reject').map((r) => r.reason), 'tview 쓰기 거부 사유').toContain('read-only');
  expect.soft(v.acked, 'tview ACK 없음').toBe(0);
  v.destroy();
  expect.soft(await serverNames('tmod'), 'tview 거부 뒤 서버본 그대로').toEqual(['S05내부', 'S05외주']);
});
