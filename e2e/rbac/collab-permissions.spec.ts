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
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';
import { addEntity, addMemo, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import matrix from './perm-matrix.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
// serial 모드를 쓰지 않는다(수정 1 TPG6B17-05) — 한 행이 실패해도 나머지 행을 판정한다. 공통 준비(표지 내용 포함)는 beforeAll,
// 실패 뒤 새 작업자가 뜨면 beforeAll(초기화 · 준비)이 다시 돈다. 계정을 바꾸는 권한 회수 시험은 파일 맨 끝.
const SEED = { ERP: 'RBAC_SEED_ERP', RQMS: 'RBAC_SEED_RQMS' } as const;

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
/** 로그인 — 200이면 요청 컨텍스트 · 세션 쿠키를 둔다(200인데 쿠키가 없으면 던짐). 반환 = 상태 · 오류 code(거부일 때) */
async function login(id: string): Promise<{ status: number; code: string | null }> {
  if (api[id]) await api[id].dispose().catch(() => undefined);
  delete api[id];
  delete sid[id];
  const ctx = await request.newContext({ baseURL });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: process.env.TEST_PASSWORD ?? '' } });
  if (r.status() === 200) {
    api[id] = ctx;
    const c = (await ctx.storageState()).cookies.find((x) => x.name === 'neodb_sid');
    if (!c) throw new Error(`${id} 로그인 200인데 neodb_sid 쿠키가 없습니다`);
    sid[id] = c.value;
    return { status: 200, code: null };
  }
  const code = ((await r.json().catch(() => ({}))) as { code?: string }).code ?? null;
  await ctx.dispose();
  return { status: r.status(), code };
}
async function mustLogin(id: string): Promise<void> {
  const r = await login(id);
  expect(r, `${id} 로그인`).toEqual({ status: 200, code: null });
}
const patchUser = async (id: string, data: Record<string, unknown>) => {
  const r = await api.tadm.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data });
  expect(r.status(), `${id} 사용자 수정 — ${await r.text()}`).toBe(200);
};
/** 확정본 · 제출 사본(API GET …/snapshot) — 서버 상태를 WS 밖에서 본다(edit 버전은 이 API가 404라 WS 서버본으로) */
async function snapshotApi(ctx: APIRequestContext, area: string, ver: number) {
  const r = await ctx.get(`/api/v1/areas/${area}/versions/${ver}/snapshot`);
  expect(r.status(), `스냅샷 API — ${await r.text()}`).toBe(200);
  const b = ((await r.json()) as { body: { entities?: { name: string }[]; memos?: { text: string }[] } }).body;
  return { entities: (b.entities ?? []).map((e) => e.name).sort(), memos: (b.memos ?? []).map((m) => m.text).sort() };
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
  // 반영 순번 알림(protocol.ts seq — 첫 동기화 응답 직후)이 와야 받은 문서가 서버 저장본을 다 담는다. 안 오면 시험 실패(수정 1 TPG6B17-03)
  await waitUntil(() => r.client.of('seq').length > 0, 10_000, `서버본 반영 순번(${reader})`);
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
  await mustLogin('tadm');
  for (const s of Object.values(SYS)) {
    const r = await api.tadm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
    expect(r.status(), `시스템 ${s.code} — ${await r.text()}`).toBe(201);
  }
  for (const [k, sys, name] of [['erp', 'ERP', 'RBAC 협업 ERP'], ['rq', 'RQMS', 'RBAC 협업 RQMS'], ['conf', 'ERP', 'RBAC 협업 결재']] as const) {
    const r = await api.tadm.post(`/api/v1/systems/${sys}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
    expect(r.status(), `영역 ${name} — ${await r.text()}`).toBe(201);
    AREA[k] = ((await r.json()) as { id: string }).id;
  }
  // 표지 내용(수정 1 TPG6B17-03) — 받기 = 이 내용을 받았는가로 판정한다. 허용 계정의 WS 쓰기(ACK)로만 넣는다(DB 직접 쓰기 없음).
  //  ERP: tmod(model.edit sys:ERP 허용). RQMS: 기준표에 RQMS 편집 계정이 없어 tadm이 tmodin 담당에 RQMS를 잠시 더해 쓰고 되돌린다(사용자 수정 API).
  await mustLogin('tmod');
  const seedWrite = async (id: string, area: string, name: string) => {
    const r = await open(id, docOf(area));
    expect(r.denied, `${id} 표지 쓰기 접속`).toBeNull();
    expect(await writeOutcome(r.client, name), `${id} 표지 ${name}`).toBe('ack');
    r.client.destroy();
  };
  await seedWrite('tmod', AREA.erp, SEED.ERP);
  await patchUser('tmodin', { systems: ['ERP', 'RQMS'] });
  await mustLogin('tmodin');
  await seedWrite('tmodin', AREA.rq, SEED.RQMS);
  await patchUser('tmodin', { systems: ['ERP'] }); // 시드와 같은 담당으로 되돌림(담당 축소라 열린 세션은 끝난다 — 아래에서 다시 로그인)
  expect((await serverItems(AREA.erp)).entities, 'ERP 서버본 표지').toContain(SEED.ERP);
  expect((await serverItems(AREA.rq)).entities, 'RQMS 서버본 표지').toContain(SEED.RQMS);
  for (const id of LIVE) if (id !== 'tadm') await mustLogin(id);
});

test('[RBAC-collab][model.view][F-391] 접속 — 쿠키 없음 · 모르는 세션 · 로그아웃한 세션 = 거부', async () => {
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
});

// 중지 · 기한 지남 — 기준표 model.view 거부(stopped · expired). 로그인 응답은 그 이유의 코드(permissions.spec reasonCode ·
// packages/domain errors.ts 29 · 30줄: 401 AUTH_ACCOUNT_STOPPED · AUTH_ACCOUNT_EXPIRED)여야 하고 세션 쿠키가 없다(수정 1 TPG6B17-01 — 아무 비-200 허용 금지).
const STATE_LOGIN = { stopped: 'AUTH_ACCOUNT_STOPPED', expired: 'AUTH_ACCOUNT_EXPIRED' } as const;
for (const id of ['tstop', 'texp'] as const) {
  test(`[RBAC-collab][model.view][F-391] ${id} — 로그인 401 ${id === 'tstop' ? STATE_LOGIN.stopped : STATE_LOGIN.expired} · 세션 없음 → WS 쿠키 없음 = session-invalid`, async () => {
    const c = cell(id, 'model.view', 'ERP');
    expect(c.allow, `${id} 기준표`).toBe(false);
    const want = STATE_LOGIN[c.reason as keyof typeof STATE_LOGIN];
    expect(want, `${id} 기준표 이유(${c.reason})`).toBeTruthy();
    const r = await login(id);
    expect(r, `${id} 로그인 거부 코드`).toEqual({ status: 401, code: want });
    expect(sid[id], `${id} 세션 쿠키 없음`).toBeUndefined();
    expect((await open(null, docOf(AREA.erp))).denied, '세션 없이 접속').toBe('session-invalid');
    row(`${id} | 로그인 · 접속 | 기대 401 ${want}(${c.reason}) · 세션 없음 · 실제 ${r.status} ${r.code} | 일치`);
  });
}

test('[RBAC-collab][model.view][F-391] tdatmp — 로그인 200 · 쿠키 발급(변경 전용 세션, R-05) → WS session-invalid', async () => {
  // BH-login-028: 임시 비밀번호 로그인은 성공하고 변경 단계로 들어간다 → 로그인 · 쿠키는 필수 단언
  await mustLogin('tdatmp');
  expect(sid.tdatmp, 'tdatmp 세션 쿠키').toBeTruthy();
  const r = await open('tdatmp', docOf(AREA.erp));
  expect(r.denied, 'tdatmp 변경 전용 세션').toBe('session-invalid');
  row('tdatmp | 로그인 200 · 쿠키 · 접속 | 기대 session-invalid(변경 전용) · 실제 session-invalid | 일치');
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
      // 읽기 동기화 — 미리 넣은 표지 내용을 받는다(빈 문서끼리 같아서 통과하지 않게 — TPG6B17-03)
      expect(before.entities, `${sys} 서버본 표지`).toContain(SEED[sys]);
      const got = liveItems(r.client.doc).entities.map((x) => x.name).sort();
      expect(got, `${id} ${sys} 받은 문서에 표지 ${SEED[sys]}`).toContain(SEED[sys]);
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
  // 판정(수정 1 TPG6B17-04 — 고정 대기 없음):
  //  ① 서버 응답: 프레임마다 새 조회 전용 연결에서 원시 프레임을 보낸 뒤, 같은 연결로 SyncStep1(장벽)을 보낸다. 한 연결의 메시지는 차례로 처리되므로
  //     서버의 SyncStep2 응답이 오면 원시 프레임도 처리가 끝난 것이다. 원시 프레임 몫 = 그때까지 온 reject(read-only) 한 건 또는 없음(무응답 버림).
  //     ack · 다른 사유 · 연결 끊김은 실패.
  //  ② 방송 없음: 편집 가능한 별도 관찰 연결(tmod)의 문서에 RAW_ 엔터티가 한 번도 나타나지 않는다(갱신마다 기록).
  //  ③ 반영 없음: 끝에 서버본(새 접속, 반영 순번까지)에 RAW_ 없음 · 처음과 같음.
  const before = await serverItems(AREA.erp);
  const obs = await open('tmod', docOf(AREA.erp));
  expect(obs.denied, '관찰 연결(tmod)').toBeNull();
  const seen = new Set<string>();
  const record = () => { for (const e of liveItems(obs.client.doc).entities) if (e.name.startsWith('RAW_')) seen.add(e.name); };
  obs.client.doc.on('update', record);
  const name = docOf(AREA.erp);
  const frames: [string, number, number][] = [['Sync·Update', 0, 2], ['Sync·Step2', 0, 1], ['SyncReply·Step2', 4, 1], ['SyncReply·Update', 4, 2]];
  for (const id of ['tview', 'taud'] as const) {
    expect(cell(id, 'model.edit', 'ERP').allow).toBe(false);
    for (const [label, type, sub] of frames) {
      const r = await open(id, name);
      expect(r.denied, `${id} 접속`).toBeNull();
      expect(r.client.readOnly, `${id} 조회 전용`).toBe(true);
      const ws = r.client.socket.webSocket;
      expect(ws, '열린 WS').toBeTruthy();
      // 클라이언트 문서와 별개인 Y.Doc에서 갱신을 만든다(로컬 문서에는 넣지 않음 — 서버가 받았는지만 본다)
      const raw = `RAW_${id}_${type}_${sub}`.toUpperCase();
      const forged = new Y.Doc();
      forged.clientID = Math.floor(Math.random() * 2 ** 30) + 1;
      Y.applyUpdate(forged, Y.encodeStateAsUpdate(r.client.doc));
      transactAtomic(forged, (w) => addEntity(w, { name: raw, phys: raw }));
      const upd = Y.encodeStateAsUpdate(forged, Y.encodeStateVector(r.client.doc));
      const enc = encoding.createEncoder();
      encoding.writeVarString(enc, name);
      encoding.writeVarUint(enc, type);
      encoding.writeVarUint(enc, sub);
      encoding.writeVarUint8Array(enc, upd);
      // 장벽: 같은 연결로 SyncStep1(읽기 — 조회 전용도 받는다)을 보내고 서버의 SyncStep2 응답을 기다린다. 응답이 오면 앞의 원시 프레임도 처리가 끝났다.
      let step2 = 0;
      const onMsg = (ev: MessageEvent) => {
        const d = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : ev.data instanceof Uint8Array ? ev.data : null;
        if (!d) return;
        try {
          const dec = decoding.createDecoder(d);
          if (decoding.readVarString(dec) !== name) return;
          if (decoding.readVarUint(dec) === 0 && decoding.readVarUint(dec) === 1) step2++;
        } catch { /* 다른 메시지 */ }
      };
      ws!.addEventListener('message', onMsg as unknown as EventListener);
      const s1 = encoding.createEncoder();
      encoding.writeVarString(s1, name);
      encoding.writeVarUint(s1, 0);
      encoding.writeVarUint(s1, 0);
      encoding.writeVarUint8Array(s1, Y.encodeStateVector(r.client.doc));
      const r0 = r.client.of('reject').length, a0 = r.client.acked;
      ws!.send(encoding.toUint8Array(enc));
      ws!.send(encoding.toUint8Array(s1));
      await waitUntil(() => step2 > 0, 10_000, `${id} ${label} 장벽(SyncStep2 응답)`);
      ws!.removeEventListener('message', onMsg as unknown as EventListener);
      const rejects = r.client.of('reject').slice(r0).map((x) => x.reason);
      const rawReply = rejects.length ? `reject:${rejects.join(',')}` : 'none(버림)';
      expect(r.client.acked, `${id} ${label} ACK 없음`).toBe(a0);
      expect(rejects.length, `${id} ${label} 원시 프레임 몫 응답 수(0 = 무응답 버림 · 1 = 거부)`).toBeLessThanOrEqual(1);
      for (const x of rejects) expect(x, `${id} ${label} 거부 사유`).toBe('read-only');
      expect(r.client.closeReasons.filter((x) => x), `${id} ${label} 연결 유지`).toEqual([]);
      r.client.destroy();
      row(`${id} | 원시 ${label} 프레임 | 기대 반영 · 방송 없음(거부 또는 버림) · 실제 서버 응답 ${rawReply} | 일치`);
    }
  }
  // 관찰 연결이 그동안 문서 갱신을 받을 수 있었는지 대조 — tmod 자신의 쓰기는 들어온다(관찰 연결이 살아 있음)
  expect(await writeOutcome(obs.client, 'OBSERVER_ALIVE'), '관찰 연결 살아 있음').toBe('ack');
  record();
  expect([...seen], '관찰 연결에 방송된 RAW_ 엔터티').toEqual([]);
  const after = await serverItems(AREA.erp);
  expect(after.entities.filter((n) => n.startsWith('RAW_')), '원시 프레임으로 들어간 엔터티').toEqual([]);
  expect(after.entities).toEqual([...before.entities, 'OBSERVER_ALIVE'].sort());
  obs.client.destroy();
  row('tview · taud | 원시 Sync/SyncReply 프레임 4종 × 2 | 기대 관찰 연결 방송 없음 · 서버본 그대로 · 실제 같음 | 일치');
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
  expect(before.memos, 'review 서버본(WS)에 준비 메모').toContain('RBAC 결재 메모');
  const subBefore = await snapshotApi(api.tda, AREA.conf, v.ver);
  expect(subBefore.memos, '제출 사본(API)에 준비 메모').toContain('RBAC 결재 메모');
  expect(await writeOutcome(m.client, 'REVIEW_WRITE'), 'review 중 신청자 쓰기').toBe('reject:read-only');
  expect(await serverItems(AREA.conf, 1, 'tda'), 'review 쓰기 뒤 서버본').toEqual(before);
  expect(await snapshotApi(api.tda, AREA.conf, v.ver), 'review 쓰기 뒤 제출 사본(API)').toEqual(subBefore);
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
  expect(conf.memos, '확정본 서버본(WS)에 준비 메모').toContain('RBAC 결재 메모');
  const confApi = await snapshotApi(api.tmod, AREA.conf, v.ver);
  expect(confApi.memos, '확정본(API)에 준비 메모').toContain('RBAC 결재 메모');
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
  expect(await snapshotApi(api.tmod, AREA.conf, v.ver), '확정본(API) 그대로').toEqual(confApi);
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
  const oldSid = { tmod: sid.tmod, tmodin: sid.tmodin, tbiz: sid.tbiz, tmulti: sid.tmulti };
  // ① tmod(외주) 담당 ERP → RQMS: ERP 조회 범위 밖 + 편집 범위 밖
  await patchUser('tmod', { systems: ['RQMS'] });
  // ② tmodin(내부) 담당 ERP → RQMS: 조회(내부 = 기관 전체)는 남고 ERP의 model.edit(scope sys)만 빠짐(PERMS 36 · 37줄).
  //    역할 빼기는 쓰지 않았다 — 역할은 하나 이상 필수(VALIDATION_REQUIRED_SELECT), da 등 높은 역할은 기관 담당자 확인(needs_owner_confirm)이 필요하다
  await patchUser('tmodin', { systems: ['RQMS'] });
  // ③ tbiz 사용 중지
  const st = await api.tadm.post('/api/v1/users/tbiz/stop', { headers: { 'idempotency-key': randomUUID() }, data: { why: 'RBAC-collab 회수 시험' } });
  expect(st.status(), `tbiz 중지 — ${await st.text()}`).toBe(200);
  // ④ tmulti 로그아웃(자기 세션)
  expect((await api.tmulti.post('/api/v1/auth/logout')).status()).toBeLessThan(300);

  // 유형마다 기대(수정 1 TPG6B17-02 — 임의 사유 허용 금지):
  //  - 담당 축소(①②): api PATCH /users/{id} 설명 ‘담당 시스템을 줄이면 그 사람의 열린 세션이 끝난다’ → 열린 WS = session-revoked로 끊김
  //  - 사용 중지(③): 15-rbac 계정 상태 · S-13 ‘사용 중지 = 열린 세션 종료’ → session-revoked로 끊김
  //  - 로그아웃(④): BH-error-018 ‘로그아웃 = 세션 종료 · 공동 편집 접속자에서 빠짐’ → session-revoked로 끊김
  //  끊긴 뒤 같은 연결로 보낸 쓰기는 서버에 닿지 않는다(서버본 그대로로 확인).
  const expected = { tmod: 'session-revoked', tmodin: 'session-revoked', tbiz: 'session-revoked', tmulti: 'session-revoked' } as const;
  for (const id of ['tmod', 'tmodin', 'tbiz', 'tmulti'] as const) {
    const c = conn[id];
    await waitUntil(() => c.closeReasons.some((x) => x !== ''), 15_000, `${id} 열린 연결 끊김`);
    expect(c.closeReasons.find((x) => x !== ''), `${id} 끊김 사유`).toBe(expected[id]);
    writeEntity(c, `REVOKED_${id}`.toUpperCase()); // 끊긴 연결에서 쓰기 시도(다시 붙어도 인증에서 막혀야 한다)
    row(`${id} | 회수 뒤 열린 연결 | 기대 끊김 ${expected[id]} · 실제 ${c.closeReasons.find((x) => x !== '')} | 일치`);
  }
  // 옛 쿠키로 다시 붙기 — 회수 · 로그아웃은 세션 행을 지운다(api session.service announce · logout) → session-expired(protocol.ts ‘세션 행 없음’)
  for (const id of ['tmod', 'tmodin', 'tbiz', 'tmulti'] as const) {
    expect((await open(null, name, oldSid[id])).denied, `${id} 옛 쿠키 재접속`).toBe('session-expired');
    row(`${id} | 옛 쿠키 재접속 | 기대 session-expired · 일치`);
  }
  // 새로 로그인해 다시 붙기 — 바뀐 권한으로 새 판정
  await mustLogin('tmod');
  expect((await open('tmod', name)).denied, 'tmod(외주 · 담당 RQMS) ERP 새 접속').toBe('not-found');
  row('tmod | 담당 축소 뒤 새 로그인 · ERP 접속 | 기대 not-found(scope) · 일치');
  await mustLogin('tmodin');
  const ti = await open('tmodin', name);
  expect(ti.denied, 'tmodin(내부) ERP 새 접속 — 조회는 남음').toBeNull();
  expect(ti.client.readOnly, 'tmodin ERP 조회 전용').toBe(true);
  expect(await writeOutcome(ti.client, 'REVOKED_TMODIN_NEW'), 'tmodin ERP 쓰기').toBe('reject:read-only');
  ti.client.destroy();
  row('tmodin | 담당 축소 뒤 새 로그인 · ERP 접속 · 쓰기 | 기대 조회 전용 · reject read-only · 일치');
  expect(await login('tbiz'), 'tbiz 중지 뒤 로그인').toEqual({ status: 401, code: STATE_LOGIN.stopped });
  row(`tbiz | 중지 뒤 로그인 | 기대 401 ${STATE_LOGIN.stopped} · 일치`);
  const after = await serverItems(AREA.erp);
  expect(after.entities.filter((n) => n.startsWith('REVOKED_')), '회수 뒤 쓰기가 서버본에 없음').toEqual([]);
  expect(after.entities).toEqual(before.entities);
});
