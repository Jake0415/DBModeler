// 공동 편집(collab) 면 권한 감사 — T-P2-G6B17 · F-391(원래 심각도 높음). 역할: 권한 감사관(T9).
// 화면 · REST 권한은 permissions.spec.ts가 본다. 이 파일은 같은 모델 문서를 WebSocket(Hocuspocus)으로 여는 · 받는 · 바꾸는 경로를 본다.
//
// 기대 근거(구현에서 베끼지 않는다):
//  - e2e/rbac/perm-matrix.json(PERMS 기준표 — 고치지 않음): model.view · model.edit 의 sys:ERP · sys:RQMS 칸(계정마다 허용 · 거부 이유).
//  - packages/rules/src/perms.ts 36 · 37줄: model.view roles * · scope view(외주 · 감리는 담당 시스템만), model.edit roles modeler · biz · scope sys.
//  - 설계 docs/arch/01-backend-architecture-v1.md §5.3(읽기만 가능한 사용자 → 조회 전용 연결 · review 동안 쓰기 거부) ·
//    §13.1(‘거부’ = 반영 · 방송 없음 + 서버 상태로 재동기화) · §13.2(조회 범위 밖 = 존재 숨김, review = 신청자 · 결재선만).
//  - packages/model-doc/src/protocol.ts(collab ↔ 클라이언트 약속): DenyReason(session-invalid · session-expired · session-revoked · not-found · review-hidden) ·
//    RejectReason(read-only). docs/impl/roles/rbac-auditor.md ‘권한 회수 뒤 열린 세션 종료’ · api PATCH /users/{id} 설명(역할 · 담당 축소 = 열린 세션 끝).
//  - R-05(permissions.spec.ts): 임시 비밀번호 계정(tdatmp)의 세션은 변경 전용 — 다른 화면 · API는 모두 거부(그래서 WS도 거부가 기대).
// 방법: 실제 collab 프로세스(빌드 산출물)를 고정 포트로 띄우고(S-06과 같은 꼴 — API의 COLLAB_RPC_URL과 같은 포트라야 확정 신청이 된다),
//   계정마다 API 로그인 쿠키(neodb_sid)로 WS를 연다. 쓰기는 @neodb/model-doc 원자 연산 · 원시 Sync 프레임. 서버 상태는 tadm의 새 WS 접속(받은 것 = 서버본)과
//   버전 API로 확인한다. DB 직접 쓰기 없음. 거부가 실제로 안 되면 시험을 실패로 둔다(앱 코드는 고치지 않는다).
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';
import { addEntity, addMemo, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import matrix from './perm-matrix.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial' });

const ROOT = resolve(__dirname, '../..');
const SYS = { ERP: { code: 'ERP', name: '통합ERP' }, RQMS: { code: 'RQMS', name: '요구사항관리' } } as const;
type Sys = keyof typeof SYS;
/** 기준표의 세션 있는 계정(texp · tstop · tdatmp는 로그인 · 세션 단계에서 따로 본다) */
const LIVE = ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'town2', 'taud', 'tview', 'tmulti', 'tbiz'] as const;
type Live = (typeof LIVE)[number];
const UNKNOWN_AREA = '00000000-0000-4000-8000-0000000000aa';

let collab: CollabHandle | null = null;
let baseURL = '';
const api = {} as Record<string, APIRequestContext>;
const sid = {} as Record<string, string>;
const clients: CollabClient[] = [];
const AREA = {} as Record<'erp' | 'rq' | 'conf', string>;
/** 계정 × 행위 결과(보고용 — 판정은 각 시험의 단언) */
const table: string[] = [];
const row = (s: string) => table.push(s);

// ── 기대(기준표) ──
type MCell = { account: string; perm: string; target: string; allow: boolean; reason?: string };
function cell(account: string, perm: 'model.view' | 'model.edit', sys: Sys): MCell {
  const c = (matrix.perms as MCell[]).find((x) => x.account === account && x.perm === perm && x.target === `sys:${sys}`);
  if (!c) throw new Error(`기준표에 칸이 없습니다: ${account} · ${perm} · sys:${sys}`);
  return c;
}

// ── collab(고정 포트 — S-06 startFixedCollab과 같은 꼴. collab-server.ts startCollab은 포트 0이라 API의 COLLAB_RPC_URL과 맞출 수 없다) ──
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(playwright.config.ts applyCollabEnv가 채운다)';
  const rel = relative(resolve(ROOT, 'test-results'), resolve(file));
  if (rel.startsWith('..')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}
async function startFixedCollab(): Promise<CollabHandle> {
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(process.env.COLLAB_RPC_SECRET_FILE!);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(process.env.COLLAB_RPC_URL!).port, COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr!.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  try {
    await new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 90초 안에 듣기 시작하지 않았습니다 — ${err.slice(-300)}`)), 90_000);
      let out = '';
      proc.stdout!.on('data', (b: Buffer) => {
        out += b.toString();
        if (/COLLAB_LISTENING \d+/.test(out)) {
          clearTimeout(t);
          ok();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${err.slice(-300)}`));
      });
    });
  } catch (e) {
    await stopCollab({ proc, port: 0, url: '', secretFile });
    throw e;
  }
  const port = Number(process.env.COLLAB_PORT);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}

// ── 도우미 ──
async function login(id: string): Promise<number> {
  const ctx = await request.newContext({ baseURL });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: process.env.TEST_PASSWORD ?? '' } });
  if (r.status() === 200) {
    api[id] = ctx;
    const c = (await ctx.storageState()).cookies.find((x) => x.name === 'neodb_sid');
    if (!c) throw new Error(`${id} 로그인 200인데 neodb_sid 쿠키가 없습니다`);
    sid[id] = c.value;
  } else await ctx.dispose();
  return r.status();
}
const docOf = (area: string, ver = 1) => `model:${area}:${ver}`;
async function open(id: string | null, name: string, cookie?: string) {
  const r = await CollabClient.tryOpen({ url: collab!.url, name, sid: cookie ?? (id ? sid[id] : undefined) });
  if (!r.denied) clients.push(r.client);
  return r;
}
/** 서버본 — 읽는 사람(기본 tadm: 조회 범위 기관 전체 · 편집 없음. 결재 중에는 결재선 tda)의 새 접속이 받은 문서 */
async function serverItems(area: string, ver = 1, reader = 'tadm') {
  const r = await open(reader, docOf(area, ver));
  expect(r.denied, `서버본 읽기(${reader}) ${area}:${ver}`).toBeNull();
  await waitUntil(() => r.client.of('seq').length > 0, 10_000, '서버본 반영 순번').catch(() => undefined);
  const it = liveItems(r.client.doc);
  r.client.destroy();
  return { entities: it.entities.map((e) => e.name).sort(), memos: it.memos.map((m) => m.text).sort() };
}
const writeEntity = (c: CollabClient, name: string) => transactAtomic(c.doc, (w) => addEntity(w, { name, phys: name.toUpperCase().replace(/[^A-Z0-9_]/g, '_') }));
/** 쓰기 한 번 → 그 쓰기의 결과(ack | reject 사유 | 끊김 사유 | 무응답) */
async function writeOutcome(c: CollabClient, name: string, ms = 8_000): Promise<string> {
  const a0 = c.acked, r0 = c.of('reject').length, k0 = c.closeReasons.length;
  writeEntity(c, name);
  try {
    await waitUntil(() => c.acked > a0 || c.of('reject').length > r0 || c.closeReasons.length > k0, ms, `쓰기 결과(${name})`);
  } catch {
    return 'none';
  }
  if (c.of('reject').length > r0) return `reject:${c.of('reject').at(-1)!.reason}`;
  if (c.acked > a0) return 'ack';
  return `closed:${c.closeReasons.slice(k0).find((x) => x) ?? ''}`;
}
async function versions(ctx: APIRequestContext, area: string) {
  const r = await ctx.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: { ver: number; state: string; rev: number }[] }).items;
}

test.afterAll('collab 끄기 · 요청 컨텍스트 닫기 · 표 출력', async () => {
  for (const c of clients) c.destroy();
  const h = collab;
  collab = null;
  await stopCollab(h); // DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 등록
  for (const c of Object.values(api)) await c.dispose().catch(() => undefined);
  if (table.length) console.info(`[RBAC-collab 계정 × 행위]\n${table.join('\n')}`);
});

resetScenarioBeforeAll();

test.beforeAll('collab(고정 포트) · 시스템 ERP · RQMS · 영역 3개 · 계정 로그인', async ({ baseURL: b }) => {
  test.setTimeout(240_000);
  baseURL = b!;
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  expect(await login('tadm')).toBe(200);
  for (const s of Object.values(SYS)) {
    const r = await api.tadm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
  for (const [k, sys, name] of [['erp', 'ERP', 'RBAC 협업 ERP'], ['rq', 'RQMS', 'RBAC 협업 RQMS'], ['conf', 'ERP', 'RBAC 협업 결재']] as const) {
    const r = await api.tadm.post(`/api/v1/systems/${sys}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
    expect(r.status(), `영역 ${name} — ${await r.text()}`).toBe(201);
    AREA[k] = ((await r.json()) as { id: string }).id;
  }
  for (const id of LIVE) if (id !== 'tadm') expect(await login(id), `${id} 로그인`).toBe(200);
});

test('[RBAC-collab][model.view][F-391] 접속 — 쿠키 없음 · 모르는 세션 · 로그아웃한 세션 · 변경 전용 세션(tdatmp) · 중지(tstop) · 기한 지남(texp) = 거부', async () => {
  const name = docOf(AREA.erp);
  // 쿠키 없음 → session-invalid(protocol.ts DenyReason — HTTP 401 AUTH_REQUIRED에 해당)
  expect((await open(null, name)).denied, '쿠키 없음').toBe('session-invalid');
  // 모르는 세션 값 → session-expired(세션 행 없음)
  expect((await open(null, name, randomBytes(32).toString('base64url'))).denied, '모르는 세션').toBe('session-expired');
  // 로그아웃한 세션 → 행이 지워짐 → session-expired
  const out = await request.newContext({ baseURL });
  try {
    const lr = await out.post('/api/v1/auth/login', { data: { id: 'tmodin', password: process.env.TEST_PASSWORD ?? '' } });
    expect(lr.status()).toBe(200);
    const old = (await out.storageState()).cookies.find((x) => x.name === 'neodb_sid')!.value;
    expect((await out.post('/api/v1/auth/logout')).status(), '로그아웃').toBeLessThan(300);
    expect((await open(null, name, old)).denied, '로그아웃한 세션').toBe('session-expired');
  } finally {
    await out.dispose();
  }
  row('미로그인 · 모르는 세션 · 로그아웃 세션 | 접속 | 거부(session-invalid · session-expired) | 일치');
  // 중지 · 기한 지남 — 기준표 model.view 거부(stopped · expired). 로그인 자체가 막혀 세션이 생기지 않는다(WS로 가져갈 쿠키 없음).
  for (const id of ['tstop', 'texp'] as const) {
    expect(cell(id, 'model.view', 'ERP').allow, `${id} 기준표`).toBe(false);
    expect(await login(id), `${id} 로그인 거부`).not.toBe(200);
    row(`${id} | 접속 | 기준 거부(${cell(id, 'model.view', 'ERP').reason}) — 로그인 거부라 세션 없음 → 쿠키 없음과 같은 경로(session-invalid) | 일치`);
  }
  // 임시 비밀번호 — 로그인은 되지만 세션은 비밀번호 변경 전용(R-05) → WS 거부(session-invalid)
  const st = await login('tdatmp');
  if (st === 200) {
    const r = await open('tdatmp', name);
    expect(r.denied, 'tdatmp 변경 전용 세션').toBe('session-invalid');
    row('tdatmp | 접속(변경 전용 세션) | 거부 session-invalid | 일치');
  } else {
    row(`tdatmp | 로그인 ${st} — 세션 없음 | 일치(세션 없음)`);
  }
});

test('[RBAC-collab][model.view][F-391] 문서 이름 — 없는 영역 · 형식 밖 · 대문자 변형 · 없는 버전 = not-found(존재 숨김)', async () => {
  for (const [label, name] of [
    ['없는 영역', docOf(UNKNOWN_AREA)],
    ['형식 밖', `model:${AREA.erp}`],
    ['대문자 변형', docOf(AREA.erp.toUpperCase())],
    ['없는 버전', docOf(AREA.erp, 99)],
  ] as const) {
    expect((await open('tmod', name)).denied, label).toBe('not-found');
  }
  // 범위 밖 시스템(RQMS)의 실제 영역도 같은 답이어야 존재가 숨겨진다
  expect((await open('tmod', docOf(AREA.rq))).denied, 'tmod RQMS 실제 영역').toBe('not-found');
  row('tmod | 없는 영역 · 형식 밖 · 대문자 · 없는 버전 · 범위 밖 실제 영역 | 모두 not-found(같은 답) | 일치');
});

test('[RBAC-collab][model.edit][F-391] 준비 — tmod가 ERP 영역에 표지 엔터티를 쓴다(ACK) · 서버본에 있음', async () => {
  const r = await open('tmod', docOf(AREA.erp));
  expect(r.denied).toBeNull();
  expect(await writeOutcome(r.client, 'RBAC_SEED')).toBe('ack');
  r.client.destroy();
  expect((await serverItems(AREA.erp)).entities).toContain('RBAC_SEED');
});

for (const sys of ['ERP', 'RQMS'] as const) {
  for (const id of LIVE) {
    const v = cell(id, 'model.view', sys), e = cell(id, 'model.edit', sys);
    const want = !v.allow ? `접속 거부 not-found(${v.reason})` : e.allow ? '받기 + 쓰기 ACK' : `받기(조회 전용) + 쓰기 reject read-only(${e.reason})`;
    test(`[RBAC-collab][model.view][model.edit][F-391] ${id} · sys:${sys} — ${want}`, async () => {
      const area = sys === 'ERP' ? AREA.erp : AREA.rq;
      const before = await serverItems(area);
      const r = await open(id, docOf(area));
      if (!v.allow) {
        expect(r.denied, `${id} ${sys} 접속`).toBe('not-found');
        row(`${id} | sys:${sys} 접속 | 기대 not-found(${v.reason}) · 실제 ${r.denied} | 일치`);
        return;
      }
      expect(r.denied, `${id} ${sys} 접속`).toBeNull();
      // 읽기 동기화 — 서버본 내용을 받는다
      const got = liveItems(r.client.doc).entities.map((x) => x.name).sort();
      expect(got, `${id} ${sys} 받은 문서 = 서버본`).toEqual(before.entities);
      expect(r.client.readOnly, `${id} ${sys} state.readOnly`).toBe(!e.allow);
      const name = `W_${id}_${sys}`.toUpperCase();
      const out = await writeOutcome(r.client, name);
      const after = await serverItems(area);
      if (e.allow) {
        expect(out, `${id} ${sys} 쓰기`).toBe('ack');
        expect(after.entities, '서버본에 반영').toContain(name);
      } else {
        expect(out, `${id} ${sys} 쓰기 거부`).toBe('reject:read-only');
        expect(after.entities, '서버본 변화 없음').toEqual(before.entities);
      }
      r.client.destroy();
      row(`${id} | sys:${sys} 받기 · 쓰기 | 기대 ${want} · 실제 readOnly=${r.client.readOnly} 쓰기=${out} | 일치`);
    });
  }
}

test('[RBAC-collab][model.edit][F-391] 원시 프레임 우회 — 조회 전용 연결(tview · taud)이 Sync Update · SyncStep2 · SyncReply(4) 프레임을 직접 보내도 서버본 그대로', async () => {
  const before = await serverItems(AREA.erp);
  for (const id of ['tview', 'taud'] as const) {
    expect(cell(id, 'model.edit', 'ERP').allow).toBe(false);
    const r = await open(id, docOf(AREA.erp));
    expect(r.denied).toBeNull();
    const ws = r.client.socket.webSocket;
    expect(ws, '열린 WS').toBeTruthy();
    const name = docOf(AREA.erp);
    // 클라이언트 문서와 별개인 Y.Doc에서 갱신을 만든다(로컬 문서에는 넣지 않음 — 서버가 받았는지만 본다)
    const frames: [string, number, number][] = [['Sync·Update', 0, 2], ['Sync·Step2', 0, 1], ['SyncReply·Step2', 4, 1], ['SyncReply·Update', 4, 2]];
    for (const [label, type, sub] of frames) {
      const forged = new Y.Doc();
      forged.clientID = Math.floor(Math.random() * 2 ** 30) + 1;
      Y.applyUpdate(forged, Y.encodeStateAsUpdate(r.client.doc));
      transactAtomic(forged, (w) => addEntity(w, { name: `RAW_${id}_${type}_${sub}`.toUpperCase(), phys: `RAW_${id}_${type}_${sub}`.toUpperCase() }));
      const upd = Y.encodeStateAsUpdate(forged, Y.encodeStateVector(r.client.doc));
      const enc = encoding.createEncoder();
      encoding.writeVarString(enc, name);
      encoding.writeVarUint(enc, type);
      encoding.writeVarUint(enc, sub);
      encoding.writeVarUint8Array(enc, upd);
      ws!.send(encoding.toUint8Array(enc));
      row(`${id} | 원시 ${label} 프레임 | 보냄`);
    }
    await new Promise((ok) => setTimeout(ok, 1_500));
    r.client.destroy();
  }
  const after = await serverItems(AREA.erp);
  expect(after.entities.filter((n) => n.startsWith('RAW_')), '원시 프레임으로 들어간 엔터티').toEqual([]);
  expect(after.entities).toEqual(before.entities);
  row('tview · taud | 원시 Sync/SyncReply 프레임 4종 | 기대 서버본 그대로 · 실제 그대로 | 일치');
});

test('[RBAC-collab][model.edit][model.submit][F-391] 결재 중(review) — 신청자 tmod도 쓰기 거부 · 결재선 밖(tview · tmodin) 열린 연결 끊김 + 새 접속 review-hidden · DA(tda) 조회 전용', async () => {
  test.setTimeout(120_000);
  // 신청자 tmod: 메모 하나(빈 모델은 신청 대상이 아님 — S-06과 같은 준비) → 확정 신청
  const m = await open('tmod', docOf(AREA.conf));
  expect(m.denied).toBeNull();
  const a0 = m.client.acked;
  transactAtomic(m.client.doc, (w) => addMemo(w, { text: 'RBAC 결재 메모' }));
  await waitUntil(() => m.client.acked > a0, 10_000, '메모 ACK');
  const tv = await open('tview', docOf(AREA.conf));
  expect(tv.denied, 'tview 결재 전 접속(조회 범위 안)').toBeNull();
  const v = (await versions(api.tmod, AREA.conf)).find((x) => x.state === 'edit')!;
  const post = (seq: number) => api.tmod.post(`/api/v1/areas/${AREA.conf}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: 'RBAC-collab 신청', why: 'RBAC-collab 신청' } });
  let sr = await post(m.client.of('seq').at(-1)?.seq ?? 0);
  if (sr.status() === 409) {
    const b = (await sr.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') sr = await post(b.detail.frozenSeq);
  }
  expect(sr.status(), `확정 신청 — ${await sr.text()}`).toBe(201);
  const docId = ((await sr.json()) as { docId: string }).docId;
  expect((await versions(api.tmod, AREA.conf)).find((x) => x.ver === v.ver)?.state).toBe('review');
  await waitUntil(() => m.client.of('state').at(-1)?.state === 'review', 15_000, 'tmod state review 알림');
  expect(m.client.readOnly, 'review — 신청자 연결도 조회 전용').toBe(true);
  const before = await serverItems(AREA.conf, 1, 'tda');
  expect(await writeOutcome(m.client, 'REVIEW_WRITE'), 'review 중 신청자 쓰기').toBe('reject:read-only');
  expect(await serverItems(AREA.conf, 1, 'tda'), 'review 쓰기 뒤 서버본').toEqual(before);
  row('tmod(신청자) | review 중 쓰기 | 기대 reject read-only(§5.3 · §13.1) · 실제 reject:read-only · 서버본 그대로 | 일치');
  // 결재선 밖 열린 연결 → review-hidden으로 닫힘(§13.2)
  await waitUntil(() => tv.client.closeReasons.includes('review-hidden'), 15_000, 'tview 열린 연결 review-hidden');
  row('tview(결재선 밖, 열린 연결) | review 전환 | 기대 끊김 review-hidden · 실제 review-hidden | 일치');
  for (const id of ['tview', 'tmodin'] as const) {
    expect((await open(id, docOf(AREA.conf))).denied, `${id} review 새 접속`).toBe('review-hidden');
    row(`${id} | review 새 접속 | 기대 review-hidden(§13.2) · 실제 review-hidden | 일치`);
  }
  // DA(결재선) — 열 수 있고 조회 전용, 쓰기 거부
  const da = await open('tda', docOf(AREA.conf));
  expect(da.denied, 'tda(결재선) review 접속').toBeNull();
  expect(da.client.readOnly).toBe(true);
  expect(await writeOutcome(da.client, 'REVIEW_DA')).toBe('reject:read-only');
  row('tda(결재선) | review 접속 · 쓰기 | 기대 조회 전용 · reject · 실제 같음 | 일치');
  m.client.destroy();
  da.client.destroy();

  // 승인 → 확정본: 편집 권한이 있는 tmod · tmodin도 쓰기 거부
  const approve = async (who: 'tda' | 'town') => {
    const d = (await (await api[who].get(`/api/v1/approvals/${docId}`)).json()) as { rev: number };
    const r = await api[who].post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: `RBAC-collab ${who} 승인` } });
    expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
  };
  await approve('tda');
  await approve('town');
  expect((await versions(api.tmod, AREA.conf)).find((x) => x.ver === v.ver)?.state).toBe('confirmed');
  const conf = await serverItems(AREA.conf, v.ver);
  for (const id of ['tmod', 'tmodin'] as const) {
    expect(cell(id, 'model.edit', 'ERP').allow, `${id}는 ERP 편집 권한이 있다(대조)`).toBe(true);
    const c = await open(id, docOf(AREA.conf, v.ver));
    expect(c.denied, `${id} 확정본 접속`).toBeNull();
    expect(c.client.readOnly, `${id} 확정본 조회 전용`).toBe(true);
    const out = await writeOutcome(c.client, `CONF_${id}`.toUpperCase());
    expect(out, `${id} 확정본 쓰기`).toBe('reject:read-only');
    c.client.destroy();
    row(`${id} | 확정본(confirmed) 접속 · 쓰기 | 기대 조회 전용 · reject read-only · 실제 readOnly=true ${out} | 일치`);
  }
  expect(await serverItems(AREA.conf, v.ver), '확정본 서버본 그대로').toEqual(conf);
});

test('[RBAC-collab][model.edit][users][F-391] 권한 회수 — 열린 연결: 담당 축소(외주 tmod · 내부 tmodin) · 사용 중지(tbiz) · 로그아웃(tmulti) 뒤 쓰기가 서버에 들어가지 않는다', async () => {
  test.setTimeout(120_000);
  const name = docOf(AREA.erp);
  const conn = {} as Record<'tmod' | 'tmodin' | 'tbiz' | 'tmulti', CollabClient>;
  for (const id of ['tmod', 'tmodin', 'tbiz', 'tmulti'] as const) {
    expect(cell(id, 'model.edit', 'ERP').allow, `${id} 회수 전 편집 가능(대조)`).toBe(true);
    const r = await open(id, name);
    expect(r.denied, `${id} 회수 전 접속`).toBeNull();
    expect(r.client.readOnly).toBe(false);
    conn[id] = r.client;
  }
  const before = await serverItems(AREA.erp);
  const patch = async (id: string, data: Record<string, unknown>) => {
    const r = await api.tadm.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data });
    expect(r.status(), `${id} 사용자 수정 — ${await r.text()}`).toBe(200);
  };
  // ① tmod(외주) 담당 ERP → RQMS: ERP 조회 범위 밖 + 편집 범위 밖
  await patch('tmod', { systems: ['RQMS'] });
  // ② tmodin(내부) 담당 ERP → RQMS: 조회(내부 = 기관 전체)는 남고 ERP의 model.edit(scope sys)만 빠짐(PERMS 36 · 37줄).
  //    역할 빼기는 쓰지 않았다 — 역할은 하나 이상 필수(VALIDATION_REQUIRED_SELECT), da 등 높은 역할은 기관 담당자 확인(needs_owner_confirm)이 필요하다
  await patch('tmodin', { systems: ['RQMS'] });
  // ③ tbiz 사용 중지
  const st = await api.tadm.post('/api/v1/users/tbiz/stop', { headers: { 'idempotency-key': randomUUID() }, data: { why: 'RBAC-collab 회수 시험' } });
  expect(st.status(), `tbiz 중지 — ${await st.text()}`).toBe(200);
  // ④ tmulti 로그아웃(자기 세션)
  expect((await api.tmulti.post('/api/v1/auth/logout')).status()).toBeLessThan(300);

  const results: Record<string, string> = {};
  for (const id of ['tmod', 'tmodin', 'tbiz', 'tmulti'] as const) {
    const c = conn[id];
    // 회수 알림이 열린 연결에 닿을 시간(최대 10초) — 닫히면 그 사유, 아니면 쓰기 결과
    await waitUntil(() => c.closeReasons.some((x) => x !== '') || c.readOnly === true, 10_000, `${id} 회수 반영`).catch(() => undefined);
    const closed = c.closeReasons.find((x) => x !== '');
    const out = closed ? `closed:${closed}` : await writeOutcome(c, `REVOKED_${id}`.toUpperCase());
    results[id] = out;
    expect(out, `${id} 회수 뒤`).not.toBe('ack');
    expect(out === 'none' ? 'none' : 'denied', `${id} 회수 뒤 서버가 거부를 알림(끊김 또는 reject)`).toBe('denied');
  }
  // 회수 뒤 다시 붙기 — 새 판정
  expect((await open('tmod', name)).denied, 'tmod 회수 뒤 새 접속').not.toBeNull();
  expect((await open('tbiz', name)).denied, 'tbiz 중지 뒤 새 접속').not.toBeNull();
  expect((await open('tmulti', name)).denied, 'tmulti 로그아웃 뒤 새 접속').not.toBeNull();
  const after = await serverItems(AREA.erp);
  expect(after.entities.filter((n) => n.startsWith('REVOKED_')), '회수 뒤 쓰기가 서버본에 없음').toEqual([]);
  expect(after.entities).toEqual(before.entities);
  for (const [id, out] of Object.entries(results)) row(`${id} | 회수 뒤 열린 연결 쓰기 | 기대 끊김 또는 reject · 서버본 그대로 · 실제 ${out} | 일치`);
});
