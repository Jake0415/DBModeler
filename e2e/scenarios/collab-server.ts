// collab 서버 띄우기 · 끄기 + Node 쪽 WS 시험 클라이언트(T-P2-407 — 이 파일의 주인. T-P2-707이 가져다 쓰고 고치지 않는다).
// Playwright webServer에는 collab이 없다(playwright.config.ts는 고치지 않음) — import-worker.ts와 같은 꼴로 시험 파일이 띄운다.
// - 빌드 산출물 apps/collab/dist/main.js를 --env-file-if-exists=.env로 띄우고 표준 출력 ‘COLLAB_LISTENING <port>’(apps/collab/src/main.ts 10줄)를 기다린다.
//   산출물이 없으면 tsc -b apps/collab(의존 패키지 포함 증분 빌드).
// - WS · 내부 RPC 포트는 0(아무 빈 포트 — 이 worktree 전용) · 127.0.0.1. RPC 비밀은 test-results/ 아래 임시 파일(값을 출력 · 보고에 남기지 않음, 끌 때 지움).
//   API는 COLLAB_RPC_URL이 없으면 collab RPC를 쓰지 않는다(model-imports.module.ts 12줄) — 이 도우미는 API 설정을 건드리지 않는다.
// - 순서: resetScenarioBeforeAll()(DB DROP/CREATE) 뒤에 띄우고 afterAll에서 끈다(collab이 DB 연결을 쥐고 있으면 다음 파일 초기화가 막힌다).
// - 클라이언트: @hocuspocus/provider + Node 내장 WebSocket(쿠키 neodb_sid 머리). 문서 쓰기는 @neodb/model-doc 원자 연산(transactAtomic)으로만 —
//   서버의 쓰기 검증을 거치는 실제 경로(DB 직접 쓰기 아님). 알림(ServerNotice) · 닫기 사유 · 인증 거부(DenyReason)를 모은다.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { parseNotice, type ServerNotice } from '../../packages/model-doc/src/protocol';

const ROOT = resolve(__dirname, '../..');

export interface CollabHandle { proc: ChildProcess; port: number; url: string; secretFile: string }

/**
 * collab을 띄우고 듣기 시작할 때까지 기다린다.
 * onSpawn(선택 — TP4108-R03): 자식 프로세스를 띄운 **즉시** 핸들(port 0 · url '')을 넘긴다. 준비 실패 · 그 뒤 종료 확인 실패로 이 함수가 던져도
 * 호출부가 그 프로세스를 알고 DB 복원 전에 끝났는지 확인할 수 있게. 넘기지 않으면 예전과 같다.
 */
export async function startCollab(timeoutMs = 90_000, onSpawn?: (h: CollabHandle) => void): Promise<CollabHandle> {
  const win = process.platform === 'win32';
  if (!existsSync(resolve(ROOT, 'apps/collab/dist/main.js'))) execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const dir = resolve(ROOT, 'test-results');
  mkdirSync(dir, { recursive: true });
  const secretFile = resolve(dir, `collab-rpc-secret-${process.pid}-${Date.now()}.txt`);
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_PORT: '0', COLLAB_RPC_PORT: '0', COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  onSpawn?.({ proc, port: 0, url: '', secretFile });
  let errTail = '';
  let port: number;
  try {
    port = await new Promise<number>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 ${timeoutMs / 1000}초 안에 듣기 시작하지 않았습니다 — ${errTail.slice(-300)}`)), timeoutMs);
      let out = '';
      proc.stdout!.on('data', (b: Buffer) => {
        out += b.toString();
        const m = /COLLAB_LISTENING (\d+)/.exec(out);
        if (m) {
          clearTimeout(t);
          ok(Number(m[1]));
        }
      });
      proc.stderr!.on('data', (b: Buffer) => (errTail = (errTail + b.toString()).slice(-2000)));
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${errTail.slice(-300)}`));
      });
    });
  } catch (e) {
    // 시작 실패(시간 초과 · 조기 종료) — 핸들이 호출부로 가지 않으므로 여기서 자식 프로세스 · 임시 비밀 파일을 정리하고 던진다(TP2407-01)
    await stopCollab({ proc, port: 0, url: '', secretFile });
    throw e;
  }
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}

/**
 * collab을 끄고 프로세스가 끝날 때까지 기다린다 — Windows는 프로세스 트리째(taskkill /T /F). 비밀 파일도 지운다.
 * 시나리오 파일은 이 함수를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 돌게 등록한다(afterAll은 등록 순서대로 돈다) — TP2407-01
 */
export async function stopCollab(h: CollabHandle | null | undefined, waitMs = 15_000): Promise<void> {
  if (!h) return;
  try {
    if (h.proc.pid && h.proc.exitCode === null && h.proc.signalCode === null) {
      const exited = new Promise<void>((ok) => {
        const t = setTimeout(ok, waitMs);
        h.proc.once('exit', () => {
          clearTimeout(t);
          ok();
        });
      });
      try {
        if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(h.proc.pid), '/T', '/F'], { stdio: 'ignore' });
        else h.proc.kill('SIGTERM');
      } catch {
        // 이미 끝남
      }
      await exited;
      if (h.proc.exitCode === null && h.proc.signalCode === null) throw new Error(`collab(pid ${h.proc.pid})이 ${waitMs / 1000}초 안에 끝나지 않았습니다`);
    }
  } finally {
    rmSync(h.secretFile, { force: true });
  }
}

export async function waitUntil(pred: () => boolean, ms = 15_000, what = '조건'): Promise<void> {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) throw new Error(`${what}을(를) ${ms}ms 안에 만족하지 못했습니다`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** 로그인 상태(브라우저 컨텍스트 쿠키)의 세션 값 */
export async function sidOf(ctx: { cookies(): Promise<Array<{ name: string; value: string }>> }): Promise<string> {
  const c = (await ctx.cookies()).find((x) => x.name === 'neodb_sid');
  if (!c) throw new Error('neodb_sid 쿠키가 없습니다(로그인 먼저)');
  return c.value;
}

export interface CollabClientOptions { url: string; name: string; sid?: string }

/** Node 쪽 WS 시험 클라이언트 — 접속 · 첫 동기화 · 알림 수집 */
export class CollabClient {
  readonly doc = new Y.Doc();
  readonly provider: HocuspocusProvider;
  readonly socket: HocuspocusProviderWebsocket;
  readonly notices: ServerNotice[] = [];
  readonly closeReasons: string[] = [];
  authFailure: string | null = null;
  synced = false;

  private constructor(o: CollabClientOptions) {
    const headers: Record<string, string> = {};
    if (o.sid) headers.cookie = `neodb_sid=${o.sid}`;
    // Node 내장 WebSocket(undici)은 두 번째 인자로 { protocols, headers }를 받는다
    const WS = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, { protocols, headers } as unknown as string[]);
      }
    };
    this.socket = new HocuspocusProviderWebsocket({ url: o.url, WebSocketPolyfill: WS, delay: 100, minDelay: 100, maxDelay: 500, jitter: false });
    this.provider = new HocuspocusProvider({
      websocketProvider: this.socket,
      name: o.name,
      document: this.doc,
      token: 'cookie', // 인증은 쿠키 — 토큰 값은 쓰지 않는다
      onSynced: () => {
        this.synced = true;
      },
      onAuthenticationFailed: ({ reason }) => {
        this.authFailure = reason;
      },
      onStateless: ({ payload }) => {
        const n = parseNotice(payload);
        if (n) this.notices.push(n);
      },
      onClose: ({ event }) => {
        this.closeReasons.push(event?.reason ?? '');
        this.synced = false;
      },
    });
    this.provider.attach();
  }

  /** 접속 + 첫 동기화 + state 알림. 거부되면 denied = 사유(DenyReason) */
  static async tryOpen(o: CollabClientOptions, ms = 20_000): Promise<{ client: CollabClient; denied: string | null }> {
    const c = new CollabClient(o);
    await waitUntil(() => (c.synced && c.of('state').length > 0) || c.authFailure !== null || c.closeReasons.some((r) => r !== ''), ms, `collab 접속(${o.name})`);
    const denied = c.synced ? null : (c.authFailure ?? c.closeReasons.find((r) => r !== '') ?? null);
    if (denied) c.destroy();
    return { client: c, denied };
  }

  static async open(o: CollabClientOptions): Promise<CollabClient> {
    const { client, denied } = await CollabClient.tryOpen(o);
    if (denied) throw new Error(`collab 접속 거부: ${denied}`);
    return client;
  }

  of<T extends ServerNotice['t']>(t: T): Extract<ServerNotice, { t: T }>[] {
    return this.notices.filter((n) => n.t === t) as Extract<ServerNotice, { t: T }>[];
  }

  /** 받은 저장 ACK의 n 합 */
  get acked(): number {
    return this.of('ack').reduce((s, a) => s + a.n, 0);
  }
  get readOnly(): boolean | null {
    return this.of('state').at(-1)?.readOnly ?? null;
  }

  destroy(): void {
    this.provider.destroy();
    this.socket.destroy();
  }
}
