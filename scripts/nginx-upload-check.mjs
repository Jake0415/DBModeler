#!/usr/bin/env node
// [F-1580] 실제 nginx로 큰 파일 올리기 확인 — 명시 실행 전용(기본 시험 묶음 밖): node scripts/nginx-upload-check.mjs [--keep]
//
// 저장소의 infra/nginx/nginx.conf · infra/nginx/neodb/*.conf를 그대로 붙인 nginx(neodb/web의 기반 이미지 — web.Dockerfile의 nginx:1.30-alpine@sha256,
// 비루트 101 · 읽기 전용 루트 · /tmp tmpfs)와 받은 바이트 수만 답하는 작은 받는 서버(api · erd-collab 이름으로 같은 망에)를
// 이 확인 전용 compose 프로젝트(neodb-f1580-check)로 띄우고, 호스트에서 HTTPS로 멀티파트 본문을 보낸 뒤 내린다(컨테이너 · 망 · 임시 폴더 모두 지운다).
//   ① dbcat 미리보기 올리기(POST /api/v1/dbcat/sources/<id>/previews) 100 MiB → 받는 서버에 닿고(200) 받은 바이트 = 보낸 Content-Length
//   ② 같은 경로 102 MiB(위치 상한 101m 초과) → nginx 413(받는 서버에 닿지 않음)
//   ③ 일반 API 1 MiB → 닿음(200) · ④ 일반 API 3 MiB → nginx 413(server 기본 2m 그대로)
// 시험 인증서는 임시 폴더에 openssl로 만든다(scripts/prod-edge-lib.mjs makeTestCert — 커밋하지 않음). 기존 컨테이너(개발 DB 등)는 건드리지 않는다.
// 종료 코드: 0 = 모두 기대대로, 1 = 기대와 다름, 2 = 실행 오류(docker · 기동 실패).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTestCert } from './prod-edge-lib.mjs';
import { TLS_SECRETS } from './prod-lib.mjs';

export const PROJECT = 'neodb-f1580-check';
export const MIB = 1024 * 1024;
/** 받는 서버 이미지 — 로컬에 있는 node 알파인(다이제스트 고정). 받는 일만 하므로 제품 이미지와 같을 필요는 없다 */
export const RECEIVER_IMAGE = 'node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e';

/** web.Dockerfile 실행 단계의 기반 이미지(nginx:…@sha256) — 운영 web 이미지와 같은 nginx */
export function nginxImage(dockerfile) {
  const m = /^FROM (nginx:[^\s@]+@sha256:[0-9a-f]{64}) AS runtime$/m.exec(dockerfile);
  if (!m) throw new Error('web.Dockerfile에서 nginx 기반 이미지(FROM nginx:…@sha256:… AS runtime)를 찾지 못했습니다');
  return m[1];
}

/** 받는 서버 — 4310(api) · 4320(erd-collab) 모두 본문을 끝까지 읽고 {path, bytes, contentLength}만 답한다(본문은 버린다) */
export const RECEIVER_JS = `const http = require('node:http');
const h = (req, res) => { let n = 0; req.on('data', (c) => { n += c.length; }); req.on('end', () => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ path: req.url, method: req.method, bytes: n, contentLength: Number(req.headers['content-length'] ?? -1) })); }); };
for (const p of [4310, 4320]) http.createServer(h).listen(p, '0.0.0.0');
`;

/** 확인 전용 compose(문자열 YAML) — 경로는 슬래시로(Docker Desktop · 리눅스 모두) */
export function composeYaml({ root, dir, port, nginx, receiver = RECEIVER_IMAGE }) {
  const s = (p) => resolve(p).replace(/\\/g, '/');
  return [
    `name: ${PROJECT}`,
    'services:',
    '  receiver:',
    `    image: ${receiver}`,
    '    command: ["node", "/w/receiver.js"]',
    '    read_only: true',
    '    volumes:',
    `      - ${s(join(dir, 'receiver.js'))}:/w/receiver.js:ro`,
    '    networks:',
    '      check:',
    '        aliases: [api, erd-collab]',
    '    healthcheck:',
    `      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:4310/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]`,
    '      interval: 1s',
    '      retries: 30',
    '  web:',
    `    image: ${nginx}`,
    '    user: "101:101"',
    '    read_only: true',
    '    entrypoint: ["nginx"]',
    '    command: ["-g", "daemon off;"]',
    '    tmpfs:',
    '      - /tmp:size=64m,mode=1777',
    '    volumes:',
    `      - ${s(join(root, 'infra/nginx/nginx.conf'))}:/etc/nginx/nginx.conf:ro`,
    `      - ${s(join(root, 'infra/nginx/neodb'))}:/etc/nginx/neodb:ro`,
    `      - ${s(join(dir, TLS_SECRETS.cert))}:/run/secrets/${TLS_SECRETS.cert}:ro`,
    `      - ${s(join(dir, TLS_SECRETS.key))}:/run/secrets/${TLS_SECRETS.key}:ro`,
    '    ports:',
    `      - "127.0.0.1:${port}:8443"`,
    '    networks: [check]',
    '    depends_on:',
    '      receiver:',
    '        condition: service_healthy',
    'networks:',
    '  check: {}',
    '',
  ].join('\n');
}

/** 확인 항목 — want 200이면 받는 서버의 bytes가 보낸 Content-Length와 같아야 한다 */
export const CASES = [
  { id: 'dbcat-100', name: 'dbcat 미리보기 올리기 100 MiB', path: '/api/v1/dbcat/sources/f1580-src/previews', fileBytes: 100 * MIB, want: 200 },
  { id: 'dbcat-102', name: 'dbcat 미리보기 올리기 102 MiB(위치 상한 101m 초과)', path: '/api/v1/dbcat/sources/f1580-src/previews', fileBytes: 102 * MIB, want: 413 },
  { id: 'api-1', name: '일반 API 1 MiB', path: '/api/v1/f1580/echo', fileBytes: 1 * MIB, want: 200 },
  { id: 'api-3', name: '일반 API 3 MiB(server 기본 2m 초과)', path: '/api/v1/f1580/echo', fileBytes: 3 * MIB, want: 413 },
];

/** 멀티파트 머리 · 꼬리(파일 하나 — 본문은 0 바이트로 채운다) */
export function multipart(fileBytes, boundary = 'neodbF1580Boundary') {
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="big.sql"\r\nContent-Type: application/octet-stream\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { head, tail, length: head.length + fileBytes + tail.length, contentType: `multipart/form-data; boundary=${boundary}` };
}

/** 한 항목 판정 — res = { status, body(JSON이면 객체) , sent } 또는 { error } */
export function judge(c, res) {
  if (res.error) return { ok: false, line: `${c.name}: 요청 오류 — ${res.error}` };
  // 받는 서버의 답 꼴(bytes 숫자)일 때만 ‘닿음’ — nginx 413도 /api/ 오류 JSON을 낸다
  const got = res.body && typeof res.body === 'object' && typeof res.body.bytes === 'number' ? res.body : null;
  if (res.status !== c.want) return { ok: false, line: `${c.name}: HTTP ${res.status}(기대 ${c.want})${got ? ` · 받는 서버 ${got.bytes}바이트` : ''}` };
  if (c.want === 200) {
    const ok = Boolean(got) && got.bytes === res.sent && got.contentLength === res.sent && got.path === c.path;
    return { ok, line: `${c.name}: HTTP 200 · 보냄 ${res.sent}바이트 · 받는 서버 ${got ? `${got.bytes}바이트(Content-Length ${got.contentLength})` : '응답 없음'}${ok ? '' : ' — 다름'}` };
  }
  // 413은 nginx가 낸다 — 받는 서버의 JSON이 오면 안 된다
  return { ok: !got, line: `${c.name}: HTTP ${res.status} · 보냄 ${res.sent}바이트(Content-Length) · 받는 서버 ${got ? `${got.bytes}바이트 — 닿으면 안 됨` : '닿지 않음'}` };
}

function post(port, ca, c) {
  return new Promise((done) => {
    const mp = multipart(c.fileBytes);
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; done({ ...v, sent: mp.length }); } };
    const req = request({ host: '127.0.0.1', port, servername: 'localhost', ca, method: 'POST', path: c.path, headers: { 'content-type': mp.contentType, 'content-length': mp.length } }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let body = null;
        try { body = JSON.parse(text); } catch { /* nginx 오류 화면 */ }
        finish({ status: res.statusCode, body });
      });
    });
    // nginx가 413을 내고 연결을 닫으면 남은 쓰기가 실패한다 — 응답을 받았으면 그 응답으로 판정한다
    req.on('error', (e) => setTimeout(() => finish({ error: e.message }), 200));
    req.setTimeout(300_000, () => req.destroy(new Error('5분 안에 끝나지 않음')));
    const chunk = Buffer.alloc(MIB);
    let left = c.fileBytes;
    // 머리 → 0 바이트 1 MiB 덩어리(받는 쪽이 느리면 drain까지 기다림) → 꼬리
    const more = () => {
      while (left > 0) {
        if (settled || req.destroyed) return;
        const n = Math.min(left, MIB);
        left -= n;
        if (!req.write(n === MIB ? chunk : chunk.subarray(0, n))) { req.once('drain', more); return; }
      }
      req.end(mp.tail);
    };
    req.write(mp.head);
    more();
  });
}

function freePort() {
  return new Promise((done, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
  });
}

const exec = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 16 * MIB, ...opts });
  return { code: r.error ? -1 : r.status, stdout: r.stdout ?? '', stderr: r.error ? r.error.message : r.stderr ?? '' };
};

async function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const keep = process.argv.includes('--keep');
  const nginx = nginxImage(readFileSync(join(root, 'infra/docker/web.Dockerfile'), 'utf8'));
  const dir = mkdtempSync(join(tmpdir(), 'neodb-f1580-'));
  const file = join(dir, 'compose.yml');
  const dc = (...a) => exec('docker', ['compose', '-p', PROJECT, '-f', file, ...a], { cwd: dir });
  let code = 2;
  try {
    makeTestCert({ exec, dir, cwd: dir });
    const ca = readFileSync(join(dir, TLS_SECRETS.cert));
    writeFileSync(join(dir, 'receiver.js'), RECEIVER_JS);
    const port = await freePort();
    writeFileSync(file, composeYaml({ root, dir, port, nginx }));
    console.log(`F-1580 실제 nginx 확인 — 프로젝트 ${PROJECT} · nginx ${nginx.split('@')[0]} · 받는 서버 ${RECEIVER_IMAGE.split('@')[0]} · https://127.0.0.1:${port}`);
    const up = dc('up', '-d', '--wait');
    if (up.code !== 0) { console.error(`기동 실패(${up.code}): ${up.stderr.trim().split('\n').slice(-5).join(' ⏎ ')}`); console.error(dc('logs', '--no-color', 'web').stdout.slice(-2000)); return; }
    const t = dc('exec', '-T', 'web', 'nginx', '-t');
    console.log(`nginx -t: ${t.code === 0 ? '통과' : `실패 — ${t.stderr.trim()}`}`);
    let ok = t.code === 0;
    for (const c of CASES) {
      const r = await post(port, ca, c);
      const v = judge(c, r);
      ok &&= v.ok;
      console.log(`${v.ok ? '통과' : '실패'} ${c.id} — ${v.line}`);
    }
    code = ok ? 0 : 1;
    console.log(ok ? '판정: 통과' : '판정: 실패');
  } finally {
    if (!keep) {
      const down = dc('down', '-v', '--remove-orphans', '--timeout', '5');
      console.log(`정리: compose down ${down.code === 0 ? '완료' : `실패(${down.code}) — docker compose -p ${PROJECT} down -v로 지우세요`}`);
      rmSync(dir, { recursive: true, force: true });
    } else console.log(`--keep: 프로젝트 ${PROJECT} · 폴더 ${dir}를 남김`);
    process.exitCode = code;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
