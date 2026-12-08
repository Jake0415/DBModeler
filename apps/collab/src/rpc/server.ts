// collab 내부 RPC 서버(T-P2-403b — 602c가 freeze 경로를 더한다). 계약: @neodb/domain collab-rpc.ts(T-P2-602a).
//  · HTTP/1.1 POST · JSON. 주소 = COLLAB_RPC_HOST:COLLAB_RPC_PORT(인프라 03 — 4321, 컨테이너 네트워크만 · 바깥에 열지 않음).
//  · 인증: 요청마다 COLLAB_RPC_SECRET_HEADER의 값을 비밀 파일(COLLAB_RPC_SECRET_FILE — 줄마다 값 하나, 교체 중에는 두 줄)과 상수 시간 비교.
//    길이가 달라도 같은 시간이 걸리게 양쪽을 sha256으로 바꾼 뒤 timingSafeEqual, 모든 줄과 비교한다(첫 일치에서 멈추지 않음).
//    틀리면 401 · 본문 없음(이유를 알리지 않는다). 비밀 값은 로그에 남기지 않는다. 파일을 못 읽으면 모두 401(fail closed).
//  · 순서: POST 아님 405 → 비밀 401 → 경로 없음 404 → 종료 중 503 → 본문 상한 413 → JSON 아님 400 → 경로 처리.
//  · X-Request-Id를 받아 경로 처리에 넘긴다(로그 · 감사).
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { COLLAB_RPC_HTTP, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_HEADER } from '@neodb/domain';

export interface RpcReply { status: number; body?: unknown }
export interface RpcRoute {
  /** 경로가 맞으면 매개변수, 아니면 null */
  match(path: string): Record<string, unknown> | null;
  /** 본문 상한(바이트) */
  maxBytes: number;
  handle(req: { params: Record<string, unknown>; body: unknown; requestId: string | null }): Promise<RpcReply>;
}

export interface RpcServer {
  port: number;
  /** 새 요청 503(정상 종료) — 진행 중인 요청은 끝까지 */
  stopAccepting(): void;
  /** 처리기를 아직 시작하지 않은 요청(인증 · 본문 수신 단계)을 소켓을 닫아 취소하고, 이후로는 처리기를 시작하지 않는다 — 취소한 수(TP2403b-R2-01) */
  cancelPending(): number;
  /** 본문 수신 단계 요청을 취소하고, 진행 중인 처리기가 끝나기를 기다리고(ms까지) 닫는다 */
  close(ms: number): Promise<void>;
  /** 진행 중인 요청의 처리(경로 처리기 약속)가 모두 끝나기를 ms까지 기다린다 — 끝났으면 true(TP2403b-08) */
  drain(ms: number): Promise<boolean>;
  /** 진행 중인 처리기 수 — 경로 처리기를 시작한 요청만 센다(본문 수신 단계는 세지 않는다 · TP2403b-R2-01).
   *  응답 소켓이 아니라 처리기 완료로 센다(소켓이 먼저 닫혀도 묶음 처리가 끝날 때까지 남는다) */
  readonly inflight: number;
}

const digest = (s: string): Buffer => createHash('sha256').update(s, 'utf8').digest();

/** 비밀 파일의 값들(빈 줄 · 앞뒤 공백 제외). 못 읽으면 빈 목록 */
export function readSecrets(file: string): string[] {
  try {
    return readFileSync(file, 'utf8').split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 0);
  } catch {
    return [];
  }
}

/** 상수 시간 비교 — 받은 값이 비밀 목록의 어느 값과 같은가(목록이 비면 거짓) */
export function secretMatches(given: string | undefined, secrets: readonly string[]): boolean {
  const g = digest(given ?? '');
  let ok = false;
  for (const s of secrets) ok = timingSafeEqual(g, digest(s)) || ok; // 모든 줄을 본다
  return ok && given !== undefined && given.length > 0;
}

function send(res: ServerResponse, r: RpcReply): void {
  if (r.body === undefined) { res.writeHead(r.status, { 'Content-Length': '0' }); res.end(); return; }
  const text = JSON.stringify(r.body);
  res.writeHead(r.status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': String(Buffer.byteLength(text)) });
  res.end(text);
}

const ABORTED = Symbol('aborted');
/** 본문을 상한까지 읽는다 — 넘으면 null, 다 받기 전에 연결이 닫히면 ABORTED(종료 취소 · 상대가 끊음) */
function readBody(req: IncomingMessage, max: number): Promise<Buffer | null | typeof ABORTED> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? NaN);
    if (Number.isFinite(declared) && declared > max) { req.resume(); resolve(null); return; }
    const chunks: Buffer[] = [];
    let n = 0, over = false;
    req.on('data', (c: Buffer) => { if (over) return; n += c.length; if (n > max) { over = true; chunks.length = 0; return; } chunks.push(c); });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks)));
    req.on('error', (e) => (req.complete ? reject(e) : resolve(ABORTED)));
    req.on('close', () => { if (!req.complete) resolve(ABORTED); });
  });
}

export async function startRpc(o: { host: string; port: number; secretFile: string; routes: readonly RpcRoute[]; log?: (m: string) => void }): Promise<RpcServer> {
  const log = o.log ?? ((m: string) => console.info(m));
  let accepting = true;
  let inflight = 0;
  // 처리기를 아직 시작하지 않은 요청(인증 · 본문 수신 단계) — 종료 때 소켓을 닫아 취소한다(TP2403b-R2-01)
  const pending = new Set<IncomingMessage>();
  let cancelled = false;
  const idle: (() => void)[] = [];
  const finished = (): void => { inflight--; if (inflight === 0) for (const f of idle.splice(0)) f(); };
  const drain = async (ms: number): Promise<boolean> => {
    if (inflight === 0) return true;
    let timer: NodeJS.Timeout | undefined;
    let waiter: (() => void) | undefined;
    try {
      return await new Promise<boolean>((r) => { waiter = () => r(true); idle.push(waiter); timer = setTimeout(() => r(false), Math.max(0, ms)); });
    } finally {
      clearTimeout(timer);
      const i = waiter ? idle.indexOf(waiter) : -1;
      if (i >= 0) idle.splice(i, 1);
    }
  };
  let warnedNoSecret = false;
  const server: Server = createServer((req, res) => {
    pending.add(req); // 취소 뒤에 온 요청은 accepting = false라 본문을 읽기 전에 503으로 끝난다
    let started = false;
    void (async () => {
      try {
        if (req.method !== 'POST') { req.resume(); send(res, { status: COLLAB_RPC_HTTP.methodNotAllowed }); return; }
        const secrets = readSecrets(o.secretFile); // 요청마다 다시 읽는다(교체 — infra 360줄)
        if (secrets.length === 0 && !warnedNoSecret) { warnedNoSecret = true; log(`[collab] 내부 RPC 비밀 파일을 읽을 수 없습니다(${o.secretFile}) — 모든 요청을 401로 거부합니다`); }
        const given = req.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()];
        if (!secretMatches(Array.isArray(given) ? given[0] : given, secrets)) { req.resume(); send(res, { status: COLLAB_RPC_HTTP.unauthorized }); return; }
        const path = (req.url ?? '').split('?')[0]!;
        let route: RpcRoute | undefined;
        let params: Record<string, unknown> | null = null;
        for (const r of o.routes) { params = r.match(path); if (params) { route = r; break; } }
        if (!route || !params) { req.resume(); send(res, { status: COLLAB_RPC_HTTP.notFound, body: { code: 'not_found' } }); return; }
        if (!accepting) { req.resume(); send(res, { status: COLLAB_RPC_HTTP.unavailable, body: { code: 'unavailable', message: 'collab 종료 중' } }); return; }
        const raw = await readBody(req, route.maxBytes);
        if (raw === ABORTED) return; // 본문을 다 받기 전에 닫혔다(종료 취소 · 상대가 끊음) — 처리기를 시작하지 않는다
        if (raw === null) { send(res, { status: COLLAB_RPC_HTTP.payloadTooLarge, body: { code: 'too_large' } }); return; }
        let body: unknown;
        try { body = JSON.parse(raw.toString('utf8')); } catch { send(res, { status: COLLAB_RPC_HTTP.badRequest, body: { code: 'bad_request', message: 'JSON이 아닙니다' } }); return; }
        const rid = req.headers[COLLAB_RPC_REQUEST_ID_HEADER.toLowerCase()];
        // 종료 취소 확인과 처리기 수로 옮기기는 같은 동기 구간 — 그 사이에 cancelPending이 끼지 않는다
        if (cancelled) { req.socket.destroy(); return; }
        pending.delete(req);
        started = true;
        inflight++;
        send(res, await route.handle({ params, body, requestId: typeof rid === 'string' ? rid.slice(0, 200) : null }));
      } catch (e) {
        log(`[collab] 내부 RPC 처리 실패 — ${(e as Error).message}`);
        if (!res.headersSent) send(res, { status: COLLAB_RPC_HTTP.internal, body: { code: 'unavailable', message: '내부 오류' } });
      } finally {
        pending.delete(req);
        if (started) finished(); // 처리기(묶음 커밋 · 되돌림 · 메모리 반영)가 끝난 뒤에만 — 소켓이 닫혀도 여기까지는 남는다
      }
    })();
  });
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(o.port, o.host, () => { server.off('error', reject); resolve(); }); });
  const port = (server.address() as AddressInfo).port;
  function cancelPending(): number {
    accepting = false;
    cancelled = true;
    const n = pending.size;
    for (const r of pending) r.socket.destroy(); // 처리기 시작 전 — 적용된 것이 없어 api 쪽 결과 불명 복구로 안전하다
    pending.clear();
    return n;
  }
  return {
    port,
    get inflight() { return inflight; },
    stopAccepting() { accepting = false; },
    cancelPending,
    drain,
    async close(ms) {
      accepting = false;
      cancelPending();
      await drain(ms);
      await new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections?.(); });
    },
  };
}
