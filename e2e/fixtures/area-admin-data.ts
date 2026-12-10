// 시스템 홈 업무 영역 정리 시험(e2e/behaviors/system-p3cov*.spec.ts — T-P3-030) 자료 준비 — 실제 API만(D-043 · DB 직접 insert 금지).
// collab 시작은 e2e/behaviors/system-g6b12.spec.ts 37 ~ 75줄과 같은 방식(그 파일은 고치지 않음 — 웹 · API가 받은 고정 포트 · 비밀 파일로 띄운다).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { apiAs } from './dict-changes-data';
import { XLSX_MIME, defXlsx, type DefRow } from './model-def-data';

const ROOT = resolve(__dirname, '../..');

export interface SysDef { code: string; name: string; dbms: string; ver: string; schema: string }

/** API · 웹이 시작 때 받은 고정 포트 · 비밀 파일로 collab을 띄운다(확정 신청이 작업본을 고정할 때 필요) */
export async function startFixedCollab(): Promise<CollabHandle> {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) throw new Error('환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE');
  if (!isAbsolute(file) || relative(resolve(ROOT, 'test-results'), resolve(file)).startsWith('..')) throw new Error('환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래 절대 경로여야 합니다');
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(file);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc: ChildProcess = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(url).port, COLLAB_RPC_SECRET_FILE: secretFile },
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
  const port = Number(ws);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}

export async function mkSystem(api: APIRequestContext, s: SysDef): Promise<void> {
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: s.code, name: s.name, dbms: s.dbms, dbmsVersion: s.ver, schema: s.schema } });
  expect(r.status(), `시스템 ${s.code} 만들기 — ${await r.text()}`).toBe(201);
}

export async function mkArea(api: APIRequestContext, code: string, data: { name: string; description?: string; owner?: string | null }): Promise<string> {
  const r = await api.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data });
  expect(r.status(), `영역 ${data.name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}

export interface AreaRow { id: string; name: string; off: boolean; systemCode: string; version: { ver: number; state: string } }
export async function areasOf(api: APIRequestContext, code: string): Promise<AreaRow[]> {
  const r = await api.get(`/api/v1/systems/${code}/areas`);
  expect(r.status(), `영역 목록 ${code}`).toBe(200);
  return ((await r.json()) as { items: AreaRow[] }).items;
}

/** 엑셀 정의서를 새 영역으로 가져온다(읽기 worker는 부른 쪽이 띄운다) — 엔터티 · 컬럼 타입이 있는 ‘작업 중’ 영역 */
export async function importArea(mod: APIRequestContext, system: string, name: string, rows: DefRow[]): Promise<string> {
  const up = await mod.post(`/api/v1/systems/${system}/model-imports`, {
    headers: { 'idempotency-key': randomUUID() },
    multipart: { target: 'new_area', areaName: name, file: { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
  });
  expect(up.status(), `가져오기 올리기 — ${await up.text()}`).toBe(202);
  const imp = ((await up.json()) as { id: string }).id;
  let b = { status: '', rev: 0 };
  await expect.poll(async () => {
    b = ((await (await mod.get(`/api/v1/model-imports/${imp}`)).json()) as { batch: typeof b }).batch;
    return b.status;
  }, { timeout: 60_000, message: '가져오기 읽기' }).toBe('ready');
  const plan = (await (await mod.get(`/api/v1/model-imports/${imp}/plan`)).json()) as { planSeq: number };
  const done = await mod.post(`/api/v1/model-imports/${imp}/commit`, { headers: { 'idempotency-key': randomUUID(), 'if-match': String(b.rev) }, data: { planSeq: plan.planSeq } });
  expect(done.status(), `가져오기 반영 — ${await done.text()}`).toBe(200);
  return ((await done.json()) as { areaId: string }).areaId;
}

export interface DocRef { id: string; step: string; rev: number }
/** 작업 버전을 확정 신청(서버가 collab으로 작업본을 고정) — 결재 문서가 생겨 ‘검토 중’ */
export async function submitArea(mod: APIRequestContext, area: string, title: string): Promise<DocRef> {
  const post = async (seq: number) => {
    const v = ((await (await mod.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items.find((x) => x.state === 'edit')!;
    return mod.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title, why: title } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const e = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (e.code === 'CONFLICT_STALE_REVISION' && typeof e.detail?.frozenSeq === 'number') r = await post(e.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 ${title} — ${await r.text()}`).toBe(201);
  const docId = ((await r.json()) as { docId: string }).docId;
  const d = (await (await mod.get(`/api/v1/approvals/${docId}`)).json()) as { step: string; rev: number };
  return { id: docId, step: d.step, rev: d.rev };
}

const APPROVER: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };
/** 확정 신청 → 단계별 승인 끝까지 — 확정본 · 결재 이력이 있는 영역 */
export async function confirmArea(baseURL: string, mod: APIRequestContext, area: string, title: string): Promise<void> {
  let doc = await submitArea(mod, area, title);
  for (let i = 0; i < 4 && doc.step !== 'done'; i++) {
    const who = await apiAs(baseURL, APPROVER[doc.step]);
    const r = await who.post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: { why: `${title} 준비 승인` } });
    expect(r.status(), `${doc.step} 승인 — ${await r.text()}`).toBe(200);
    const n = (await r.json()) as { step: string; rev: number };
    doc = { id: doc.id, step: n.step, rev: n.rev };
    await who.dispose();
  }
  expect(doc.step, `${title} 결재 끝`).toBe('done');
}
