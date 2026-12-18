#!/usr/bin/env node
// 복구 리허설(T-P1-15b · T-P6-703 — 인프라 03 §7 ‘복구 리허설’ 7단계 · §17.1 · §14 I-06 인수 기준)을 이 PC에서 흉내 낸다.
//   node scripts/restore-rehearsal.mjs [--bundle dist/release/neodb-<판>.tar] [--record <기록 .md>] [--keep]   (npm run rehearsal:restore)
// 방법: Docker 안의 Docker(docker:29-dind — 안쪽 이미지 캐시가 비어 있음)를 띄우고 그 안에서 neodb.sh로
//   A(원래 서버): 묶음 설치 → 첫 전체 백업 → 시험 계정 시드 · 로그인(세션) · 표시 데이터 · 파일 → 차등 백업 + 파일 스냅샷 → 시점 T 기록 → T 뒤 값 · 파일 → WAL 보관 → 멈춤
//   B(새 서버): 묶음 설치(빈 볼륨) → 백업 저장소 연결(A 저장소 복사 = 기관 저장소를 새 서버에 붙임) · 기관 보관 키 반입 → restore 거부 확인(--force 없음) →
//   neodb.sh restore --time T --force → 확인 7단계 → 역할별 점검(Playwright — 호스트에서 B의 HTTPS 입구로).
// dind는 bridge 망(B · A의 HTTPS · 시드용 DB 중계 포트만 127.0.0.1에 게시) — 설치는 묶음 이미지로만(--pull never). 망 분리 설치 자체는 T-P1-15a 확인(release-install-check)이 본다.
// 끝나면 dind 컨테이너와 그 볼륨(안쪽 이미지 · 컨테이너 · 볼륨 전부)을 지운다. 바깥 Docker의 이미지 · 다른 compose 프로젝트 · 개발 DB(neodb-dev-postgres)는 건드리지 않는다.
// 비밀 값(DB 비밀번호 · 저장소 키 · 시험 비밀번호)은 출력 · 기록하지 않는다.
import { createHash } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { parseArgs } from './prod-lib.mjs';
import { realExec, realSleep } from './prod-run-lib.mjs';
import { PROPOSED, dbRefCheck, formatRecord, parseSteps, parseSummary, stamp } from './restore-rehearsal-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const DIND_IMAGE = 'docker:29-dind';
const args = parseArgs(process.argv.slice(2), { bundle: { type: 'string', default: null }, record: { type: 'string', default: null }, keep: { type: 'boolean', default: false } });
const started = new Date();
const name = `neodb-t703-rehearsal-${started.toISOString().replace(/\D/g, '').slice(0, 14)}`;
/** 비어 있는 포트 — 바깥 Docker가 게시한 포트 · 이 PC에서 듣고 있는 포트를 피한다(안 · 밖 같은 번호를 쓴다 — 설정의 공개 주소 · Origin과 맞춘다) */
async function freePort(from, taken) {
  for (let p = from; p < from + 200; p++) {
    if (taken.has(p)) continue;
    const ok = await new Promise((res) => { const s = createServer(); s.once('error', () => res(false)); s.listen(p, '127.0.0.1', () => s.close(() => res(true))); });
    if (ok) { taken.add(p); return p; }
  }
  throw new Error(`${from}부터 빈 포트를 찾지 못했습니다`);
}
const published = new Set([...String(realExec('docker', ['ps', '--format', '{{.Ports}}']).stdout ?? '').matchAll(/:(\d+)->/g)].map((m) => Number(m[1])));
const PORTS = { a: await freePort(18443, published), b: await freePort(19443, published), db: await freePort(15432, published) };
const PROJ = { a: 'rha', b: 'rhb' };
const rows = [];
const notes = [];
const todo = [];
const cleanup = [];
const secretsSeen = [];
/** 비밀 값을 가린다 */
const mask = (s) => secretsSeen.reduce((t, v) => (v ? t.split(v).join('***') : t), String(s ?? ''));
const row = (step, nm, status, detail = '', sec) => {
  rows.push({ step, name: nm, status, detail: mask(detail).trim().slice(0, 400), sec });
  console.log(`${status === 'pass' ? '통과' : status === 'fail' ? '실패' : '아직 없음'} — [${step}] ${nm}${detail ? ` · ${mask(detail).trim().split('\n')[0].slice(0, 200)}` : ''}${sec === undefined ? '' : ` (${sec}초)`}`);
};
const host = (a, o = {}) => realExec('docker', a, { cwd: root, ...o });
const inside = (script, timeout = 300_000) => host(['exec', name, 'sh', '-c', script], { timeout });
const first = (s) => String(s ?? '').trim().split(/\r?\n/)[0] ?? '';
const now = () => Math.round(Date.now() / 1000);
const tail = (s, n = 12) => String(s ?? '').trim().split(/\r?\n/).slice(-n).join('\n');

// ── 묶음 · 시험 비밀번호 ──────────────────────────────────────────────────────
let bundle = args.bundle ? resolve(args.bundle) : null;
if (!bundle) {
  const dir = join(root, 'dist', 'release');
  const tars = existsSync(dir) ? readdirSync(dir).filter((f) => /^neodb-.*\.tar$/.test(f)).map((f) => join(dir, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs) : [];
  bundle = tars[0] ?? null;
}
if (!bundle || !existsSync(bundle)) { console.error('restore-rehearsal: 묶음이 없습니다 — npm run release:bundle 먼저'); process.exit(1); }
const tarName = basename(bundle);
const top = tarName.replace(/\.tar$/, '');
const envFile = join(root, '.env');
const TEST_PASSWORD = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')).TEST_PASSWORD : undefined;
if (!TEST_PASSWORD || TEST_PASSWORD.length < 12) { console.error('restore-rehearsal: .env에 TEST_PASSWORD(12자 이상)가 필요합니다(시험 계정 시드 · 로그인)'); process.exit(1); }
secretsSeen.push(TEST_PASSWORD);
const devBefore = first(host(['inspect', '-f', '{{.State.Status}} {{.Id}}', 'neodb-dev-postgres']).stdout) || '없음';

/** HTTPS 요청(시험 자체 서명 인증서 — 이 요청에서만 검사 끔). 돌려주는 값: { status, cookies, body } */
function https(method, url, { body = null, cookie = '' } = {}) {
  return new Promise((res) => {
    const u = new URL(url);
    const req = httpsRequest({ method, hostname: u.hostname, port: u.port, path: u.pathname, rejectUnauthorized: false, timeout: 15_000,
      headers: { 'content-type': 'application/json', origin: u.origin, ...(cookie ? { cookie } : {}) } }, (r) => {
      let data = '';
      r.on('data', (c) => { data += c; });
      r.on('end', () => res({ status: r.statusCode, cookies: (r.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; '), body: data }));
    });
    req.on('error', (e) => res({ status: 0, cookies: '', body: e.message }));
    req.on('timeout', () => req.destroy(new Error('시간 초과')));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

/** neodb.sh 실행(dind 안 — root · busybox sh) */
const neodb = (p, cmd, timeout = 1_200_000) => inside(`NEODB_HOME=/opt/${p} NEODB_PROJECT=${PROJ[p]} NEODB_READY_TIMEOUT=900 sh /root/w/${top}/install/neodb.sh ${cmd} 2>&1`, timeout);
/** 프로젝트 postgres의 psql(소켓 peer) */
const psql = (p, sql) => inside(`docker exec -i ${PROJ[p]}-postgres psql -X -q -A -t -v ON_ERROR_STOP=1 -U postgres -d neodb -c "${sql.replace(/"/g, '\\"')}"`, 120_000);
/** 파일 볼륨에 쓰기(앱 UID 1000) */
const putFile = (p, key, text) => inside(`docker run --rm --pull never --network none --user 1000:1000 --entrypoint sh -v ${PROJ[p]}-files:/data/files neodb/backup:$(cat /root/tag) -c 'mkdir -p "$(dirname /data/files/${key})" && printf %s "${text}" > /data/files/${key}'`, 120_000);

let rtoFrom = null;
let rtoTo = null;
let wal = null;
let timings = [];
try {
  // ── 준비: dind ────────────────────────────────────────────────────────────
  const t0 = now();
  const run = host(['run', '-d', '--privileged', '--name', name, '-e', 'DOCKER_TLS_CERTDIR=', '-v', `${dirname(bundle)}:/in:ro`,
    '-p', `127.0.0.1:${PORTS.a}:${PORTS.a}`, '-p', `127.0.0.1:${PORTS.b}:${PORTS.b}`, '-p', `127.0.0.1:${PORTS.db}:${PORTS.db}`, DIND_IMAGE]);
  if (run.code !== 0) throw new Error(`dind를 띄우지 못했습니다: ${first(run.stderr)}`);
  cleanup.push(`컨테이너 ${name}(${DIND_IMAGE} — 안쪽 이미지 · 컨테이너 · 볼륨 · 네트워크는 이 컨테이너의 익명 볼륨과 함께 지움)`);
  let up = false;
  for (let i = 0; i < 90 && !up; i++) { up = inside('docker info >/dev/null 2>&1').code === 0; if (!up) realSleep(1000); }
  if (!up) throw new Error('안쪽 Docker 엔진이 뜨지 않았습니다');
  const ver = inside("docker version --format '{{.Server.Version}}'; docker compose version --short");
  notes.push(`안쪽 Docker ${ver.stdout.trim().split('\n').join(' · Compose ')} · 안쪽 이미지 캐시 처음 ${inside('docker images -q | wc -l').stdout.trim()}개`);
  // 묶음은 root 소유 위치로 복사(신뢰 경계) · neodb.sh 꺼내기 · TLS 원본(기관 보관 위치 흉내 /etc/pki/neodb) · 설정(neodb.env — 포트 · 서브넷을 A · B가 겹치지 않게)
  const envFor = (port, net) => `sed -e 's/^NEODB_HTTPS_PORT=.*/NEODB_HTTPS_PORT=${port}/' -e 's/^NEODB_HTTP_PORT=.*/NEODB_HTTP_PORT=${port - 363}/' ` +
    `-e 's#^NEODB_NET_APP_SUBNET=.*#NEODB_NET_APP_SUBNET=10.231.${net}.0/24#' -e 's/^NEODB_WEB_APP_IP=.*/NEODB_WEB_APP_IP=10.231.${net}.10/'`;
  const prep = inside(`set -e; mkdir -p /root/w /root/in /etc/pki/neodb /opt/a /opt/b; cp /in/${tarName} /root/in/${tarName}; chmod 0644 /root/in/${tarName}; ` +
    `tar -xf /root/in/${tarName} -C /root/w ${top}/install/neodb.sh ${top}/install/.env.example ${top}/release-manifest.json; ` +
    `sed -n 's/^  "imageTag": "\\([^"]*\\)".*/\\1/p' /root/w/${top}/release-manifest.json | head -n 1 > /root/tag; test -s /root/tag; ` +
    'openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 2 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1 ' +
    '-keyout /etc/pki/neodb/key.pem -out /etc/pki/neodb/cert.pem 2>/dev/null; chmod 0644 /etc/pki/neodb/cert.pem; chmod 0600 /etc/pki/neodb/key.pem; ' +
    `${envFor(PORTS.a, 21)} /root/w/${top}/install/.env.example > /opt/a/neodb.env; ${envFor(PORTS.b, 22)} /root/w/${top}/install/.env.example > /opt/b/neodb.env; ` +
    'chmod 0644 /opt/a/neodb.env /opt/b/neodb.env; cat /root/tag', 600_000);
  if (prep.code !== 0) throw new Error(`준비 실패: ${tail(prep.stderr || prep.stdout, 4)}`);
  const tag = prep.stdout.trim().split('\n').at(-1);
  row('준비', `dind(${DIND_IMAGE}) · 묶음 ${tarName}(이미지 ${tag}) · TLS 원본 · A/B 설정(HTTPS ${PORTS.a} · ${PORTS.b})`, 'pass', '', now() - t0);
  const tls = '--tls-cert /etc/pki/neodb/cert.pem --tls-key /etc/pki/neodb/key.pem';

  // ── A: 원래 서버 ─────────────────────────────────────────────────────────
  let t = now();
  const instA = neodb('a', `install ${tls} /root/in/${tarName}`);
  row('A', '원래 서버 묶음 설치(neodb.sh install — 모든 서비스 준비 · backup 일시 서비스 상태 확인 성공 종료)', instA.code === 0 ? 'pass' : 'fail', instA.code === 0 ? first(instA.stdout.split('설치 완료')[1] ?? '') : tail(instA.stdout), now() - t);
  if (instA.code !== 0) throw new Error('A 설치 실패');
  t = now();
  const full = neodb('a', 'backup --type full');
  const fullSteps = parseSteps(full.stdout).steps;
  row('A', '첫 전체 백업(neodb.sh backup --type full — 저장소 만들기 · WAL 보관 확인(check) · 전체 · 파일 스냅샷)', full.code === 0 ? 'pass' : 'fail',
    full.code === 0 ? fullSteps.map((s) => `${s.name} ${s.sec}초`).join(' · ') : tail(full.stdout), now() - t);
  if (full.code !== 0) throw new Error('A 전체 백업 실패');
  // 시험 계정 시드 — A의 DB에 이 실행 동안만 중계(neodb/api 이미지의 node · net-data + bridge, 127.0.0.1:15432 → dind → 중계 → neodb-postgres:5432)
  t = now();
  const fwdJs = "const n=require('net');n.createServer(c=>{const s=n.connect(5432,'neodb-postgres');c.pipe(s);s.pipe(c);c.on('error',()=>s.destroy());s.on('error',()=>c.destroy())}).listen(15432)";
  const fwd = inside(`docker run -d --name ${PROJ.a}-fwd --pull never -p 0.0.0.0:${PORTS.db}:15432 --entrypoint node neodb/api:${tag} -e "${fwdJs}" && docker network connect ${PROJ.a}-net-data ${PROJ.a}-fwd`);
  const ownerPw = inside(`cat /opt/a/secrets/neodb-secret-db-owner`).stdout.replace(/\n$/, '');
  secretsSeen.push(ownerPw, encodeURIComponent(ownerPw));
  let seedOk = false;
  let seedDetail = '';
  if (fwd.code === 0 && ownerPw) {
    realSleep(2000);
    const { seedTestAccounts } = await import(pathToFileURL(join(root, 'packages/db/dist/test-accounts.js')).href);
    const url = `postgres://neodb_owner:${encodeURIComponent(ownerPw)}@127.0.0.1:${PORTS.db}/neodb`;
    // 대상 판정: 이 리허설의 중계 주소만(개발 DB 판정 대신 — 운영 묶음으로 설치한 리허설 DB)
    const assertTarget = (u) => { const x = new URL(u); if (x.hostname !== '127.0.0.1' || x.port !== String(PORTS.db) || x.pathname !== '/neodb') throw new Error('리허설 중계 주소가 아닙니다'); };
    try {
      const ids = await seedTestAccounts({ url, password: TEST_PASSWORD, assertTarget });
      seedOk = ids.length > 0;
      seedDetail = `시험 계정 ${ids.length}개(${ids.join(' · ')})`;
    } catch (e) { seedDetail = `시드 실패: ${mask(e.message)}`; }
  } else seedDetail = `중계 실패: ${tail(fwd.stderr || fwd.stdout, 3)}`;
  inside(`docker rm -f ${PROJ.a}-fwd >/dev/null 2>&1`);
  row('2', `A 시드 — 시험 계정(seedTestAccounts · TEST_PASSWORD) — 중계 컨테이너 ${PROJ.a}-fwd는 바로 지움`, seedOk ? 'pass' : 'fail', seedDetail, now() - t);
  // 복원 전 로그인(세션) — 복원 뒤 이 쿠키가 401이어야 한다(5단계)
  const loginA = await https('POST', `https://127.0.0.1:${PORTS.a}/api/v1/auth/login`, { body: { id: 'tadm', password: TEST_PASSWORD } });
  const meA = await https('GET', `https://127.0.0.1:${PORTS.a}/api/v1/auth/me`, { cookie: loginA.cookies });
  row('2', 'A에서 tadm 로그인(복원 전 세션) → /api/v1/auth/me 200', loginA.status === 200 && meA.status === 200 && loginA.cookies ? 'pass' : 'fail', `로그인 ${loginA.status} · me ${meA.status} · 쿠키 ${loginA.cookies ? '있음' : '없음'}`);
  // 표시 파일(T 전) → 차등 백업 + 파일 스냅샷 → 표시 데이터(T 전) → 시점 T → 표시 데이터 · 파일(T 뒤)
  const nonce = Math.random().toString(36).slice(2, 10);
  const fBefore = putFile('a', `exports/rehearsal/before-${nonce}.txt`, `before-${nonce}`);
  // DB가 가리키는 파일(TP6703-05) — refOk: 스냅샷 전에 쓴 파일(복구 뒤 체크섬 일치해야 함) · refGone: 스냅샷 뒤에 쓴 파일(복원본에 없음 → 누락 보고해야 함).
  //   두 파일을 가리키는 행은 T 전에 넣는다(file_key · file_sha256 열 — neodb.sh ⑧이 이 열이 있는 모든 표를 대조)
  const refOk = { key: `exports/rehearsal/ref-ok-${nonce}.txt`, body: `ref-ok-${nonce}` };
  const refGone = { key: `exports/rehearsal/ref-gone-${nonce}.txt`, body: `ref-gone-${nonce}` };
  const fRefOk = putFile('a', refOk.key, refOk.body);
  t = now();
  const diff = neodb('a', 'backup --type diff');
  row('2', '표시 파일 · DB 참조 파일(refOk)(T 전) → 차등 백업 + 파일 스냅샷(neodb.sh backup --type diff)', fBefore.code === 0 && fRefOk.code === 0 && diff.code === 0 ? 'pass' : 'fail',
    diff.code === 0 ? parseSteps(diff.stdout).steps.map((s) => `${s.name} ${s.sec}초`).join(' · ') : tail(diff.stdout), now() - t);
  const fRefGone = putFile('a', refGone.key, refGone.body);
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  const mkRef = psql('a', 'CREATE TABLE IF NOT EXISTS public.neodb_rehearsal_files(id text PRIMARY KEY, file_key text NOT NULL, file_sha256 text NOT NULL); ' +
    `INSERT INTO public.neodb_rehearsal_files VALUES ('ok', '${refOk.key}', '${sha(refOk.body)}'), ('gone', '${refGone.key}', '${sha(refGone.body)}')`);
  row('2', 'DB가 가리키는 파일 2개 — refOk(스냅샷에 있음) · refGone(스냅샷 뒤에 씀 — 복원본에 없음) 행(file_key · file_sha256)을 T 전에 넣음',
    fRefGone.code === 0 && mkRef.code === 0 ? 'pass' : 'fail', tail(mkRef.stderr || fRefGone.stderr, 2));
  const mk = psql('a', `CREATE TABLE IF NOT EXISTS public.neodb_rehearsal(k text PRIMARY KEY, v text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp()); INSERT INTO public.neodb_rehearsal(k, v) VALUES ('before-T', '${nonce}')`);
  realSleep(1500);
  const tq = psql('a', `SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`);
  const T = tq.stdout.trim();
  realSleep(1500);
  const after = psql('a', `INSERT INTO public.neodb_rehearsal(k, v) VALUES ('after-T', '${nonce}'); UPDATE iam.users SET name = name || ' (T 뒤 수정)' WHERE id = 'tda'`);
  const fAfter = putFile('a', `exports/rehearsal/after-${nonce}.txt`, `after-${nonce}`);
  // WAL 보관 지연 실측 — 지금 WAL을 넘기고(archive_timeout이 하는 일) 저장소에 들어올 때까지
  const sw = psql('a', 'SELECT pg_walfile_name(pg_switch_wal())');
  const seg = sw.stdout.trim();
  const ws = Date.now();
  let archived = false;
  while (Date.now() - ws < 180_000) {
    const r = psql('a', 'SELECT coalesce(last_archived_wal, \'\') FROM pg_stat_archiver');
    if (r.stdout.trim() >= seg && seg) { archived = true; break; }
    realSleep(500);
  }
  const switchSec = Math.round((Date.now() - ws) / 100) / 10;
  const tmo = psql('a', 'SHOW archive_timeout').stdout.trim();
  wal = { switchSec, timeoutSec: /^\d+min$/.test(tmo) ? Number(tmo.replace('min', '')) * 60 : /^\d+s$/.test(tmo) ? Number(tmo.replace('s', '')) : null };
  row('2', `시점 T = ${T || '?'}(DB 시각) — T 전 값 'before-T' · T 뒤 값 'after-T' · T 뒤 파일 · WAL 전환 ${seg} 보관`, mk.code === 0 && /^\d{4}-/.test(T) && after.code === 0 && fAfter.code === 0 && archived ? 'pass' : 'fail',
    `보관 ${archived ? `${switchSec}초` : '안 됨'} · archive_timeout ${tmo} · ${tail(mk.stderr + after.stderr, 2)}`);
  if (!/^\d{4}-/.test(T)) throw new Error('시점 T를 읽지 못했습니다');
  // A 멈춤(볼륨은 그대로 — 백업 저장소 볼륨을 B에 붙이려고 복사)
  inside(`docker ps -q --filter label=com.docker.compose.project=${PROJ.a} | xargs -r docker stop -t 60 >/dev/null`, 300_000);

  // ── 1) B: 새 서버에 묶음 설치(빈 볼륨) — RTO 시작 ──────────────────────────────
  rtoFrom = now();
  t = now();
  const instB = neodb('b', `install ${tls} /root/in/${tarName}`);
  row('1', '새 서버(B — 빈 볼륨)에 묶음 설치', instB.code === 0 ? 'pass' : 'fail', instB.code === 0 ? '' : tail(instB.stdout), now() - t);
  if (instB.code !== 0) throw new Error('B 설치 실패');
  // 백업 저장소 연결(기관 저장소를 새 서버에 붙인 것과 같게 A 저장소 내용을 B 저장소 볼륨으로) · 기관 보관 키 반입(A의 키 → B 비밀 폴더, 999 · 0400)
  t = now();
  const attach = inside(`set -e; docker run --rm --pull never --network none --user 0:0 --entrypoint sh -v ${PROJ.a}-backup-repo:/from:ro -v ${PROJ.b}-backup-repo:/to neodb/backup:${tag} -c 'cp -a /from/. /to/'; ` +
    'cp /opt/a/secrets/neodb-secret-backup-cipher /opt/b/secrets/neodb-secret-backup-cipher.new; chown 999:999 /opt/b/secrets/neodb-secret-backup-cipher.new; chmod 0400 /opt/b/secrets/neodb-secret-backup-cipher.new; ' +
    'mv -f /opt/b/secrets/neodb-secret-backup-cipher.new /opt/b/secrets/neodb-secret-backup-cipher', 600_000);
  row('1', '백업 저장소 연결(A 저장소 → B 저장소 볼륨) · 기관 보관 저장소 키를 B 비밀 폴더에(999 · 0400)', attach.code === 0 ? 'pass' : 'fail', tail(attach.stderr, 3), now() - t);
  // restore 거부 조건 — 시점 꼴(종료 64) · 대상이 비어 있지 않음 + --force 없음(종료 1, 아무것도 바꾸지 않음)
  const beforeIds = inside(`docker ps -q --filter label=com.docker.compose.project=${PROJ.b} | sort | tr '\\n' ' '`).stdout.trim();
  const bad = neodb('b', "restore --time '2026-12-17 03:15:00'");
  const refuse = neodb('b', `restore --time '${T}'`);
  const afterIds = inside(`docker ps -q --filter label=com.docker.compose.project=${PROJ.b} | sort | tr '\\n' ' '`).stdout.trim();
  row('3', 'restore 거부 — 시간대 없는 시점은 종료 64 · 비어 있지 않은 대상에 --force 없이 종료 1(컨테이너 그대로)',
    bad.code === 64 && refuse.code === 1 && /--force/.test(refuse.stdout) && beforeIds === afterIds && beforeIds !== '' ? 'pass' : 'fail',
    `시간대 없음 → ${bad.code} · --force 없음 → ${refuse.code} · 실행 중 컨테이너 ${beforeIds === afterIds ? '그대로' : '바뀜'} · ${first(refuse.stdout.split('\n').find((l) => /--force/.test(l)) ?? '')}`);
  // 복원
  t = now();
  const rs = neodb('b', `restore --time '${T}' --force`, 2_400_000);
  timings = parseSteps(rs.stdout).steps;
  const restoreOut = rs.stdout;
  mkdirSync(join(root, 'test-results'), { recursive: true });
  writeFileSync(join(root, 'test-results', `${name}-restore.log`), mask(restoreOut), { flag: 'w' });
  row('3', `neodb.sh restore --time ${T} --force(확인 · 멈춤 · DB 복원 · 파일 복원 · 재생 · 세션 무효화 · 파일 대조 · 기동 · 준비)`, rs.code === 0 ? 'pass' : 'fail',
    rs.code === 0 ? `총 ${parseSteps(restoreOut).total}초` : tail(restoreOut), now() - t);
  if (rs.code !== 0) throw new Error('복원 실패');
  // 3) T 값 있음 · T 뒤 값 없음
  const vals = psql('b', 'SELECT string_agg(k, \',\' ORDER BY k) FROM public.neodb_rehearsal').stdout.trim();
  const nm = psql('b', "SELECT name FROM iam.users WHERE id = 'tda'").stdout.trim();
  row('3', "시점 T로 DB 복구 — T 전 값('before-T') 있음 · T 뒤 값('after-T') · T 뒤 수정(tda 이름) 없음", vals === 'before-T' && !/T 뒤 수정/.test(nm) ? 'pass' : 'fail', `표시 행 [${vals}] · tda 이름 ${/T 뒤 수정/.test(nm) ? 'T 뒤 값' : 'T 전 값'}`);
  // 4) 파일 manifest 대조 — T 전 파일은 복원(스냅샷 대조 통과), T 뒤 파일은 없음 = ‘복구 확인 필요’(파일 RPO = 하루 — 일일 스냅샷)
  const files = inside(`docker run --rm --pull never --network none --user 1000:1000 --entrypoint sh -v ${PROJ.b}-files:/data/files:ro neodb/backup:${tag} -c 'ls /data/files/exports/rehearsal 2>/dev/null | tr "\\n" " "'`).stdout.trim();
  const snapSum = parseSummary((restoreOut.split('⑤')[1] ?? '').split('⑥')[0]);
  const dbSum = parseSummary((restoreOut.split('⑧')[1] ?? '').split('⑨')[0]);
  row('4', '파일 복원 · manifest 대조 — 스냅샷 대조 어긋남 0 · T 전 파일 있음 · T 뒤 파일 없음(복구 확인 필요 — 파일 RPO 하루)',
    snapSum && snapSum.missing + snapSum.changed + snapSum.bad === 0 && files.includes(`before-${nonce}.txt`) && !files.includes(`after-${nonce}.txt`) ? 'pass' : 'fail',
    `스냅샷 대조 ${snapSum ? `ok ${snapSum.ok} · 없음 ${snapSum.missing} · 다름 ${snapSum.changed} · 꼴 ${snapSum.bad}` : '없음'} · 복원된 표시 파일 [${files}]`);
  // DB 참조 대조 — 참조 0개면 ‘확인 안 됨’(아직 없음 — 통과로 세지 않음), 요약이 없으면 실패(TP6703-05)
  // 키별 판정(TP6703-RR1-04) — neodb.sh ⑧이 남긴 키별 결과 전체(OK · MISSING · CHANGED · SUMMARY)로 refOk · refGone을 각각 확인한다
  const dbRef = dbRefCheck(inside('cat /opt/b/restore-dbref.out 2>/dev/null').stdout, { okKeys: [refOk.key], missingKey: refGone.key });
  row('4', `DB가 가리키는 파일 대조 ① 정상 복구 — refOk 체크섬 일치(file_key · file_sha256 열의 모든 표)`, dbRef.match, `${dbRef.detail}${dbSum ? '' : ' · 요약 없음'}`);
  row('4', `DB가 가리키는 파일 대조 ② 누락 보고 — 복원본에 없는 refGone을 MISSING(복구 확인 필요)으로 보고`, dbRef.missing, `${dbRef.detail} · MISSING ${refGone.key} ${dbRef.missing === 'pass' ? '보고됨' : '보고 안 됨'}`);
  // 5) 세션 무효화 — 복원 전(A) 쿠키로 B에 401
  const sess = /세션 무효화: 사용자 (\d+)명 sess_rev \+1 · 세션 행 (\d+)개 삭제/.exec(restoreOut);
  const meB = await https('GET', `https://127.0.0.1:${PORTS.b}/api/v1/auth/me`, { cookie: loginA.cookies });
  row('5', '모든 세션 무효화 — 복원 전 로그인 쿠키로 /api/v1/auth/me 401 · 세션 행 삭제 1개 이상(sess_rev 일괄 +1)', meB.status === 401 && sess && Number(sess[2]) >= 1 ? 'pass' : 'fail',
    `me ${meB.status} · ${sess ? `사용자 ${sess[1]}명 · 세션 행 ${sess[2]}개` : '무효화 줄 없음'}`);
  // 6) 큐 재개 · 중복 억제 — worker(pg-boss) 있음: 복원 뒤 job-worker는 멈춘 채(메일 · 외부 전송 끔) → resume-jobs로 재개
  const q0 = psql('b', "SELECT coalesce(string_agg(state || ' ' || n, ', '), '없음') FROM (SELECT state, count(*) n FROM pgboss.job GROUP BY state ORDER BY state) s").stdout.trim();
  const jwStopped = inside(`docker ps -q --filter name=^${PROJ.b}-job-worker$ | wc -l`).stdout.trim() === '0';
  t = now();
  const resume = neodb('b', 'resume-jobs', 900_000);
  realSleep(5000);
  const q1 = psql('b', "SELECT coalesce(string_agg(state || ' ' || n, ', '), '없음') FROM (SELECT state, count(*) n FROM pgboss.job GROUP BY state ORDER BY state) s").stdout.trim();
  row('6', '큐 재개 — 복원 직후 job-worker 멈춤(메일 · 외부 전송 끔) → neodb.sh resume-jobs → job-worker healthy', jwStopped && resume.code === 0 ? 'pass' : 'fail',
    `복원 직후 job-worker ${jwStopped ? '멈춤' : '떠 있음'} · 재개 ${resume.code === 0 ? '성공' : tail(resume.stdout, 2)} · pgboss.job 상태 전 [${q0}] → 뒤 [${q1}]`, now() - t);
  const uq = psql('b', "SELECT count(*) FROM pg_indexes WHERE schemaname = 'pgboss' AND tablename LIKE 'job%' AND indexdef ILIKE '%singleton%'").stdout.trim();
  row('6', '중복 억제 — 복구점 이후 이미 처리한 작업 · 보낸 메일과의 대조 자동 확인', 'todo', `pg-boss 단일 키(singleton) 색인 ${uq}개는 복원됨 — 복구점 이후 처리분 대조(03 §17.1)는 운영자 수동 · 자동 확인 없음`);
  todo.push('6단계 중복 억제 — 복구점 이후 처리한 작업 · 보낸 메일 대조의 자동 확인(지금은 restore가 job-worker를 멈춘 채 두고 운영자가 대조한 뒤 resume-jobs)');
  todo.push('파일 쓰는 즉시 복제(file.replicate — worker outbox 작업): 구현에 없음 → 파일 RPO = 하루(일일 스냅샷), 03 §17.1의 파일 RPO 15분은 아직 못 지킴');
  todo.push('판정 투영 재구축(03 §7 리허설 6) — 재구축 명령 없음(복원된 DB의 투영 표를 그대로 씀)');
  todo.push('복구점 ID 발행(03 §17.1 ‘DB 시점 T + 그때까지 복제된 파일 목록’) — 일일 스냅샷 이름(시각)과 pgBackRest 백업 라벨로 대신함');
  // 7) 역할별 점검 — 호스트 Playwright로 B의 HTTPS 입구
  t = now();
  const pw = realExec(process.execPath, [join(root, 'node_modules/@playwright/test/cli.js'), 'test', '-c', 'scripts/rehearsal/playwright.rehearsal.config.ts'],
    { cwd: root, timeout: 900_000, env: { ...process.env, REHEARSAL_BASE_URL: `https://127.0.0.1:${PORTS.b}` } });
  const pwOut = `${pw.stdout}\n${pw.stderr}`;
  const passed = Number(/(\d+) passed/.exec(pwOut)?.[1] ?? 0);
  const failed = Number(/(\d+) failed/.exec(pwOut)?.[1] ?? 0);
  const skipped = Number(/(\d+) skipped/.exec(pwOut)?.[1] ?? 0);
  row('7', '역할별 점검(Playwright — 역할마다 로그인 · 첫 화면 · 세션 재사용, 사용 중지 거부) — 복원 서버 HTTPS 입구', pw.code === 0 && failed === 0 && passed >= 9 ? 'pass' : 'fail',
    `통과 ${passed} · 실패 ${failed} · 건너뜀 ${skipped}${pw.code === 0 ? '' : ` · ${tail(pwOut, 6)}`}`, now() - t);
  rtoTo = now();
  // ── --latest 복구 경로(TP6703-05) — 원래 서버 A를 저장소의 마지막 WAL까지(시점 지정 없이) 복원. B는 멈춰 자원을 비운다 ──
  inside(`docker ps -q --filter label=com.docker.compose.project=${PROJ.b} | xargs -r docker stop -t 60 >/dev/null`, 300_000);
  t = now();
  const rl = neodb('a', 'restore --latest --force', 2_400_000);
  writeFileSync(join(root, 'test-results', `${name}-restore-latest.log`), mask(rl.stdout), { flag: 'w' });
  const valsL = psql('a', 'SELECT string_agg(k, \',\' ORDER BY k) FROM public.neodb_rehearsal').stdout.trim();
  const nmL = psql('a', "SELECT name FROM iam.users WHERE id = 'tda'").stdout.trim();
  const dbRefL = dbRefCheck(inside('cat /opt/a/restore-dbref.out 2>/dev/null').stdout, { okKeys: [refOk.key], missingKey: refGone.key });
  row('latest', `neodb.sh restore --latest --force(원래 서버 A — 마지막 보관 WAL까지) → T 뒤 값('after-T') · T 뒤 수정까지 있음 · DB 참조 대조 실행`,
    rl.code === 0 && valsL === 'after-T,before-T' && /T 뒤 수정/.test(nmL) && dbRefL.match === 'pass' && dbRefL.missing === 'pass' ? 'pass' : 'fail',
    rl.code === 0 ? `총 ${parseSteps(rl.stdout).total}초 · 표시 행 [${valsL}] · tda 이름 ${/T 뒤 수정/.test(nmL) ? '수정됨(T 뒤)' : '수정 없음'} · ${dbRefL.detail}` : tail(rl.stdout), now() - t);
} catch (e) {
  row('중단', e.message, 'fail');
} finally {
  const devAfter = first(host(['inspect', '-f', '{{.State.Status}} {{.Id}}', 'neodb-dev-postgres']).stdout) || '없음';
  notes.push(`개발 DB 컨테이너(neodb-dev-postgres) 전후 같음: ${devBefore === devAfter ? '예' : `아니오(${devBefore} → ${devAfter})`}`);
  if (!args.keep) {
    const rm = host(['rm', '-f', '-v', name], { timeout: 300_000 });
    if (rm.code !== 0) cleanup.push(`지우기 실패: ${first(rm.stderr)} — docker rm -f -v ${name}`);
    const left = host(['ps', '-a', '-q', '--filter', `name=${name}`]).stdout.trim();
    cleanup.push(`남은 리허설 컨테이너: ${left ? left : '없음'}`);
  } else cleanup.push(`--keep: ${name}를 남김(직접 docker rm -f -v ${name})`);
}

const rev = realExec('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).stdout.trim();
const dockerVer = first(host(['version', '--format', '{{.Server.Version}}']).stdout);
notes.push(`RTO 구간: B 설치 시작 → 역할별 점검 끝(새 장비 복구 — 장비 준비 · 반입 · 사람 판단 시간은 빠짐). 리허설 시작 → 끝 ${Math.round((Date.now() - started.getTime()) / 1000)}초`);
notes.push('D-1(RPO · RTO)은 사람 결정 전 — 판정은 설계 제안값(RPO DB 15분 · RTO 4시간) 기준. 기관 백업 저장소 · 삭제 제한 사본 · 키 보관은 G7 사람 확인(F-259)');
const md = formatRecord({ when: started, revision: rev, bundle: tarName, docker: `Docker ${dockerVer}`, rows, timings,
  rto: rtoFrom && rtoTo ? { sec: rtoTo - rtoFrom, from: 'B 묶음 설치 시작', to: '역할별 점검 끝' } : null, wal, todo, notes, cleanup });
const out = args.record ? resolve(args.record) : join(root, 'docs', 'impl', 'test-runs', `${stamp(started)}_T-P1-15b_rehearsal.md`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, mask(md));
const failedRows = rows.filter((r) => r.status === 'fail').length;
console.log(`\n기록: ${out}\n판정: ${failedRows ? '실패' : '통과'} — 제안값 기준 RTO ${PROPOSED.rtoSec / 3600}시간`);
process.exit(failedRows ? 1 : 0);
