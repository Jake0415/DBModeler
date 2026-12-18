// 운영 compose · 이미지(T-P1-18 · T-P1-19)의 실행 쪽 — 비밀 파일 만들기 · 이미지 빌드 + 이미지 목록 JSON + SBOM · 기동 점검 ① ~ ⑩.
// docker · git은 주입받은 실행기(exec)로만 부른다 — CLI(scripts/prod-*.mjs)는 realExec을, 시험은 가짜 실행기를 넣는다.
// 판정 함수 · 정책 표는 scripts/prod-lib.mjs.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, chownSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { APP_SECRETS, BACKUP_SECRET, DB_SECRETS, OCI_LABELS, SCRAM_RE, TLS_SECRETS, TAG_RE, baseImages, checkComposePolicy, checkDockerfile, cleanSourceUrl, findSecretLeaks, imageTag, maskSecrets, randomPassword, scramKeys, scramVerifier, secretValue, toBytes } from './prod-lib.mjs';
import { APP_FETCH_JS, defaultBrowserProbe, defaultEdgeClient, defaultFreePorts, edgeEnv, makeTestCert, runEdgeChecks } from './prod-edge-lib.mjs';

export const IMAGES = [
  { name: 'neodb/api', dockerfile: 'infra/docker/api.Dockerfile', user: '1000:1000' },
  { name: 'neodb/postgres', dockerfile: 'infra/docker/postgres.Dockerfile', user: '999:999' },
  // T-P1-19 사용자 입구(nginx + 화면 빌드)
  { name: 'neodb/web', dockerfile: 'infra/docker/web.Dockerfile', user: '101:101' },
  // T-P6-701 공동 편집 · 뒤에서 도는 작업(공식 ERD 렌더러 Chromium · 한글 글꼴 포함)
  { name: 'neodb/erd-collab', dockerfile: 'infra/docker/erd-collab.Dockerfile', user: '1000:1000' },
  { name: 'neodb/job-worker', dockerfile: 'infra/docker/job-worker.Dockerfile', user: '1000:1000' },
  // T-P1-15b · T-P6-703 백업(pgBackRest · rsync — 예약 · 검증 · 복원. WAL 보관은 neodb/postgres 안)
  { name: 'neodb/backup', dockerfile: 'infra/docker/backup.Dockerfile', user: '999:999' },
];
export const PLATFORM = 'linux/amd64';
export const COMPOSE_FILE = 'infra/compose.prod.yml';
/** SBOM 도구 — syft를 다이제스트로 고정한 컨테이너로 돌린다(저장소에 바이너리를 두지 않는다, 오프라인 빌드 서버에는 이 이미지를 함께 반입) */
export const SYFT_IMAGE = 'anchore/syft@sha256:e97e20b6e6d1699c60296b66ab337941724f9bd06ac279d893eda89601fc4b2a';
/** 이미지 스캔 도구(--scan) — 취약점 DB를 원격에서 받아야 한다. 받지 못하면 ‘미실행’으로 적는다 */
export const GRYPE_IMAGE = 'anchore/grype@sha256:661583704a253c0448ed63998b5ea2cd9d5a76ee71eedc4aed439b8ce3e93a1c';

/** grype 취약점 DB 캐시 볼륨(기본). 작업 worktree 실행은 작업 이름 볼륨을 넘겨 쓰고 끝나면 지운다(scan-images --db-volume) */
export const GRYPE_DB_VOLUME = 'neodb-grype-db';

/** 실제 실행기 — 셸을 거치지 않는다. { code, stdout, stderr } */
export function realExec(cmd, args, { cwd, env, timeout } = {}) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout, windowsHide: true });
  return { code: r.error ? 127 : (r.status ?? 1), stdout: r.stdout ?? '', stderr: `${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`, signal: r.signal ?? undefined };
}

/** 중단 신호 → 종료 코드(128 + 신호 번호) */
export const SIGNAL_EXIT = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
/** 자식이 Ctrl+C로 끝난 종료 코드 — 130(SIGINT) · 143(SIGTERM) · 윈도우 STATUS_CONTROL_C_EXIT(0xC000013A) */
const INTERRUPTED_CODES = new Map([[130, 'SIGINT'], [143, 'SIGTERM'], [0xC000013A, 'SIGINT']]);

/**
 * 중단 신호(SIGINT · SIGTERM · SIGHUP)의 기본 종료를 막고 첫 신호를 interrupt.signal에 적는다(TP118-13).
 * 기본 종료는 finally를 건너뛰어 이 실행이 띄운 스택 · 임시 비밀 폴더를 남긴다 — 처리기가 있으면 프로세스가 살아 남아
 * 점검기가 다음 docker 호출 전에 표시를 보고(또는 Ctrl+C로 끝난 docker 자식을 보고) 정리 단계(⑨)로 간다.
 */
export function trapSignals({ proc = process, signals = Object.keys(SIGNAL_EXIT), interrupt = { signal: null } } = {}) {
  const handler = (sig) => { if (!interrupt.signal) interrupt.signal = sig; };
  for (const sig of signals) proc.on(sig, handler);
  return { interrupt, release: () => { for (const sig of signals) proc.off(sig, handler); } };
}
class Interrupted extends Error {}
export function realSleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const firstLine = (s) => String(s ?? '').trim().split(/\r?\n/)[0] ?? '';
const tail = (s, n = 6) => String(s ?? '').trim().split(/\r?\n/).slice(-n).join(' ⏎ ');
/** 경로의 실제 위치 — 이미 있는 가장 가까운 부모를 realpath로 풀고(폴더 링크 · 윈도우 접합 · 8.3 이름) 아직 없는 나머지를 붙인다 */
export function realLocation(p) {
  let cur = resolve(p);
  const rest = [];
  for (;;) {
    try { return join(realpathSync.native(cur), ...rest); } catch { /* 아직 없음 — 부모로 */ }
    const up = dirname(cur);
    if (up === cur) return resolve(p);
    rest.unshift(basename(cur));
    cur = up;
  }
}
/** dir이 root 안(같은 폴더 포함)인가 — 실제 경로끼리 비교하고, 상대 경로의 첫 구성요소가 정확히 '..'일 때만 밖이다(TP118-06: '..secrets'는 안) */
export function isInside(dir, root) {
  const rel = relative(realLocation(root), realLocation(dir));
  if (rel === '') return true;
  if (isAbsolute(rel)) return false;
  return rel.split(sep)[0] !== '..';
}

// ─────────────────────────────────────────── 비밀 파일 ───────────────────────────────────────────

/** 검증값이 그 비밀번호의 것인가(소금 · 반복 수는 검증값에서 읽는다) */
export function verifyScram(password, verifier) {
  const m = /^SCRAM-SHA-256\$(\d+):([A-Za-z0-9+/]+=*)\$([A-Za-z0-9+/]+=*):([A-Za-z0-9+/]+=*)$/.exec(String(verifier ?? '').trim());
  if (!m) return false;
  const k = scramKeys(password, Buffer.from(m[2], 'base64'), Number(m[1]));
  return k.storedKey.toString('base64') === m[3] && k.serverKey.toString('base64') === m[4];
}

/**
 * 운영 DB 비밀 파일을 만든다(인프라 03 §8 · F-147) — 평문 6개(super · owner · app · ro · backup · ops-worker)와 역할 5개의 SCRAM-SHA-256 검증값(ops-worker = F-1834).
 * 있는 평문 파일은 그대로 쓰고(기관이 정한 비밀번호를 넣을 수 있다), 없는 것만 무작위로 만든다. 값은 돌려주지도 출력하지도 않는다.
 * 저장소 안 폴더에는 쓰지 않는다. 돌려주는 값 = [{ file, action }].
 */
export function writeSecrets({ dir, root, owners = null, fsx = { chmodSync, chownSync, statSync }, platform = process.platform }) {
  if (!dir) throw new Error('--dir <비밀 파일 폴더>가 필요합니다(저장소 밖)');
  const abs = resolve(dir);
  if (root && isInside(abs, root)) throw new Error(`비밀 파일 폴더는 저장소 밖이어야 합니다(지금 ${abs})`);
  mkdirSync(abs, { recursive: true, mode: 0o700 });
  const out = [];
  /** 새 파일 · 있던 파일 모두 0400(+ --chown이면 읽는 컨테이너 UID:GID)을 적용하고 다시 읽어 확인한다(TP118-05 · 11). 윈도우는 모드 · 소유를 싣지 못해 확인하지 않는다 */
  const secure = (name, uid) => {
    const file = join(abs, name);
    fsx.chmodSync(file, 0o400);
    const own = Boolean(owners) && uid !== undefined;
    if (own) fsx.chownSync(file, uid, uid);
    if (platform === 'win32') return;
    const st = fsx.statSync(file);
    const mode = st.mode & 0o777;
    if (mode !== 0o400) throw new Error(`${name}: 모드가 0400이 아닙니다(지금 0${mode.toString(8).padStart(3, '0')}) — 권한을 싣지 못하는 파일 시스템인지 확인하세요`);
    if (own && (st.uid !== uid || st.gid !== uid)) throw new Error(`${name}: 소유가 ${uid}:${uid}가 아닙니다(지금 ${st.uid}:${st.gid}) — 루트로 --chown을 실행하세요`);
  };
  const put = (name, value, uid) => {
    writeFileSync(join(abs, name), value, { mode: 0o400, flag: 'wx' });
    secure(name, uid);
    out.push({ file: name, action: '새로 만듦' });
  };
  /** 비밀 파일 값 — 진입 스크립트와 같은 규칙(끝의 LF 하나만 · CR 거부 — TP118-08) */
  const valueOf = (name) => { try { return secretValue(readFileSync(join(abs, name))); } catch (e) { throw new Error(`${name}: ${e.message}`); } };
  for (const [role, names] of Object.entries(DB_SECRETS)) {
    const plainFile = join(abs, names.plain);
    // 평문을 읽는 컨테이너: super = postgres(999), owner · app = api 이미지(1000). ro · backup은 지금 읽는 컨테이너가 없다
    // F-1834 — 운영 쓰기 역할(opsWorker) 평문은 job-worker(api 이미지와 같은 UID 1000)가 읽는다
    const plainUid = role === 'super' ? owners?.postgres : (role === 'owner' || role === 'app' || role === 'opsWorker') ? owners?.api : undefined;
    let password;
    if (existsSync(plainFile)) {
      password = valueOf(names.plain);
      secure(names.plain, plainUid);
      out.push({ file: names.plain, action: '있음 — 그대로' });
    } else {
      password = randomPassword();
      put(names.plain, password, plainUid);
    }
    if (!names.scram) {
      if (!/^[\x21-\x7e]{8,}$/.test(password)) throw new Error(`${names.plain}: 비밀번호는 보이는 ASCII 글자 8자 이상이어야 합니다(값은 표시하지 않습니다)`);
      continue;
    }
    const scramFile = join(abs, names.scram);
    if (existsSync(scramFile)) {
      let v;
      try { v = valueOf(names.scram); } catch (e) { throw new Error(`${e.message} — SCRAM-SHA-256 검증값 꼴이 아닙니다(파일을 지우고 다시 실행하세요)`); }
      if (!SCRAM_RE.test(v)) throw new Error(`${names.scram}: SCRAM-SHA-256 검증값 꼴이 아닙니다 — 파일을 지우고 다시 실행하세요`);
      if (!verifyScram(password, v)) throw new Error(`${names.scram}: ${names.plain}의 비밀번호와 맞지 않습니다 — 검증값 파일을 지우고 다시 실행하세요`);
      secure(names.scram, owners?.postgres);
      out.push({ file: names.scram, action: '있음 — 비밀번호와 맞음' });
    } else {
      let verifier;
      try { verifier = scramVerifier(password); } catch (e) { throw new Error(`${names.plain}: ${e.message}`); }
      put(names.scram, verifier, owners?.postgres);
    }
  }
  // 앱 비밀 3개(T-P6-701 — collab RPC · 공식 ERD 렌더 서명 · 사전 행 서명). 모두 앱 컨테이너(UID 1000 — api · erd-collab · job-worker)가 읽는다.
  // 있으면 그대로(값을 바꾸면 발급된 렌더 토큰 · 내려받은 편집용 파일의 행 서명이 무효가 된다 — 교체는 운영자가 파일을 바꾸고 다시 시작), 없으면 만든다
  for (const name of Object.values(APP_SECRETS)) {
    if (existsSync(join(abs, name))) {
      // collab RPC는 줄마다 값 하나(교체 중 두 줄)라 한 줄 규칙을 적용하지 않는다 — 비어 있지만 않으면 된다
      if (name === APP_SECRETS.collabRpc) { if (!readFileSync(join(abs, name), 'utf8').trim()) throw new Error(`${name}: 비어 있습니다 — 파일을 지우고 다시 실행하세요`); }
      else {
        const v = valueOf(name);
        if (name === APP_SECRETS.erdRender && v.length < 32) throw new Error(`${name}: 32자 이상이어야 합니다(값은 표시하지 않습니다) — 파일을 지우고 다시 실행하세요`);
      }
      secure(name, owners?.api);
      out.push({ file: name, action: '있음 — 그대로' });
    } else put(name, randomPassword(), owners?.api);
  }
  // 백업 저장소 암호화 키(T-P1-15b · T-P6-703) — postgres(archive-push) · backup이 읽는다(UID 999). 있으면 그대로(바꾸면 이전 백업을 열 수 없다 —
  // 새 장비 복원은 기관이 보관한 키를 먼저 넣어 둔다). 값 규칙은 neodb-pgbackrest와 같다(한 줄 · 보이는 ASCII)
  if (existsSync(join(abs, BACKUP_SECRET))) {
    const v = valueOf(BACKUP_SECRET);
    if (!/^[\x21-\x7e]{20,}$/.test(v)) throw new Error(`${BACKUP_SECRET}: 보이는 ASCII 20자 이상이어야 합니다(값은 표시하지 않습니다)`);
    secure(BACKUP_SECRET, owners?.postgres);
    out.push({ file: BACKUP_SECRET, action: '있음 — 그대로' });
  } else put(BACKUP_SECRET, randomPassword(), owners?.postgres);
  return out;
}

// ─────────────────────────────────────────── 이미지 빌드 ───────────────────────────────────────────

/** 저장소 정보(커밋 · 수정 여부 · 원격 주소) — git이 없거나 실패하면 빈 값 */
export function gitInfo(exec, root) {
  const rev = exec('git', ['rev-parse', 'HEAD'], { cwd: root });
  const st = exec('git', ['status', '--porcelain'], { cwd: root });
  const remote = exec('git', ['remote', 'get-url', 'origin'], { cwd: root });
  return {
    revision: rev.code === 0 ? rev.stdout.trim() : 'unknown',
    dirty: st.code === 0 ? st.stdout.trim() !== '' : null,
    source: remote.code === 0 ? cleanSourceUrl(remote.stdout) : '',
  };
}

function inspectImage(exec, root, ref) {
  const r = exec('docker', ['image', 'inspect', ref], { cwd: root });
  if (r.code !== 0) return null;
  const j = JSON.parse(r.stdout)[0];
  return {
    id: j.Id, repoDigests: j.RepoDigests ?? [], platform: `${j.Os}/${j.Architecture}`, size: j.Size, created: j.Created,
    user: j.Config?.User ?? '', labels: j.Config?.Labels ?? {}, env: j.Config?.Env ?? [], descriptor: j.Descriptor ?? null,
  };
}

/** 이미지 라벨 검사 — OCI 라벨 7개가 있고(source는 원격이 없으면 빌 수 있다) version = 태그 */
export function checkImageLabels(labels, tag) {
  const out = [];
  for (const key of OCI_LABELS) {
    if (!(key in (labels ?? {}))) out.push(`라벨 ${key}가 없습니다`);
    else if (!labels[key] && !key.endsWith('.source')) out.push(`라벨 ${key}가 비어 있습니다`);
  }
  if (labels?.['org.opencontainers.image.version'] !== tag) out.push(`version 라벨이 태그(${tag})와 다릅니다`);
  if (labels?.['org.opencontainers.image.vendor'] !== 'NeoDB') out.push('vendor 라벨이 NeoDB가 아닙니다');
  return out;
}

/**
 * 이미지 두 개를 빌드하고 이미지 목록 JSON · CycloneDX SBOM을 만든다(I-04). T-P1-15 release-manifest의 입력.
 * 결과 폴더(outDir — 기본 dist/images, git 제외)에 images.json · sbom/<이름>_<태그>.cdx.json. 돌려주는 값 = { ok, manifest, problems }.
 */
export function buildImages({ exec, root, outDir = join(root, 'dist', 'images'), now = new Date(), sbom = true, scan = false, log = () => {} }) {
  const problems = [];
  const version = JSON.parse(readFileSync(join(root, 'apps/api/package.json'), 'utf8')).version;
  const tag = imageTag(version, now);
  const git = gitInfo(exec, root);
  const created = `${now.toISOString().slice(0, 19)}Z`;
  mkdirSync(outDir, { recursive: true });
  const ver = exec('docker', ['version', '--format', '{{.Server.Version}}'], { cwd: root });
  if (ver.code !== 0) throw new Error(`docker를 쓸 수 없습니다: ${firstLine(ver.stderr)}`);
  const manifest = {
    schema: 1, generatedAt: created, version, tag, revision: git.revision, dirty: git.dirty, source: git.source, platform: PLATFORM,
    builder: { docker: ver.stdout.trim() }, images: [], sbom: [], scan: { status: 'not-run', reason: '--scan을 주지 않음' },
  };

  for (const img of IMAGES) {
    const text = readFileSync(join(root, img.dockerfile), 'utf8');
    const lint = checkDockerfile(text, { user: img.user });
    if (lint.length) { problems.push(...lint.map((l) => `${img.dockerfile}: ${l}`)); continue; }
    const ref = `${img.name}:${tag}`;
    log(`빌드 ${ref} (${img.dockerfile}, ${PLATFORM})`);
    const b = exec('docker', ['build', '--platform', PLATFORM, '--provenance=false', '--sbom=false', '-f', img.dockerfile, '-t', ref,
      '--build-arg', `VERSION=${tag}`, '--build-arg', `REVISION=${git.revision}`, '--build-arg', `CREATED=${created}`, '--build-arg', `SOURCE=${git.source}`, '.'], { cwd: root });
    if (b.code !== 0) { problems.push(`${ref}: 빌드 실패(${b.code}) — ${tail(b.stderr)}`); continue; }
    const ctx = /transferring context: ([\d.]+\s*[kMG]?B)/g;
    let context = null;
    for (const m of b.stderr.matchAll(ctx)) context = m[1];
    const info = inspectImage(exec, root, ref);
    if (!info) { problems.push(`${ref}: 빌드 뒤 이미지를 찾지 못했습니다`); continue; }
    if (info.platform !== PLATFORM) problems.push(`${ref}: 플랫폼이 ${PLATFORM}이 아닙니다(${info.platform})`);
    if (info.user !== img.user) problems.push(`${ref}: 실행 사용자가 ${img.user}가 아닙니다(${info.user || '루트'})`);
    problems.push(...checkImageLabels(info.labels, tag).map((l) => `${ref}: ${l}`));
    manifest.images.push({
      name: img.name, tag, ref, id: info.id, descriptor: info.descriptor, platform: info.platform, size: info.size, created: info.created,
      user: info.user, dockerfile: img.dockerfile, dockerfileSha256: sha256(text.replace(/\r\n/g, '\n')), contextTransferred: context,
      base: baseImages(text).at(-1) ?? null, labels: info.labels,
    });
  }

  if (sbom && !problems.length) {
    const made = makeSboms({ exec, root, outDir, images: manifest.images, log });
    manifest.sbom = made.sbom;
    problems.push(...made.problems);
    if (scan && !made.problems.length) manifest.scan = scanSboms({ exec, root, outDir, sbom: made.sbom, log });
  } else if (!sbom) problems.push('SBOM을 만들지 않았습니다(--no-sbom) — I-04 인수 기준 미충족');

  const file = join(outDir, 'images.json');
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return { ok: problems.length === 0, manifest, problems, file };
}

/** 이미지마다 docker save → syft(네트워크 없는 컨테이너) → CycloneDX JSON. 저장한 tar는 지운다 */
export function makeSboms({ exec, root, outDir, images, log = () => {} }) {
  const problems = [];
  const sbom = [];
  const have = exec('docker', ['image', 'inspect', SYFT_IMAGE, '--format', '{{.Id}}'], { cwd: root });
  if (have.code !== 0) {
    log(`SBOM 도구 이미지를 받습니다: ${SYFT_IMAGE}`);
    const pull = exec('docker', ['pull', '--platform', PLATFORM, SYFT_IMAGE], { cwd: root });
    if (pull.code !== 0) return { sbom, problems: [`SBOM 도구(${SYFT_IMAGE})가 없고 받지 못했습니다 — 오프라인 빌드 서버에는 이 이미지를 함께 반입합니다: ${tail(pull.stderr, 2)}`] };
  }
  const tool = exec('docker', ['run', '--rm', '--network', 'none', SYFT_IMAGE, 'version', '-o', 'json'], { cwd: root });
  let syftVersion = 'unknown';
  try { syftVersion = JSON.parse(tool.stdout).version ?? 'unknown'; } catch { /* 판을 못 읽어도 계속 */ }
  mkdirSync(join(outDir, 'sbom'), { recursive: true });
  // 이 실행만의 임시 폴더(TP118-02) — 출력 폴더에 원래 있던 것(tmp 등)은 건드리지 않고, 끝나면 이 폴더만 지운다
  const work = mkdtempSync(join(outDir, '.sbom-work-'));
  try {
    for (const img of images) {
      const base = `${img.name.replace('/', '-')}_${img.tag}`;
      const tar = join(work, `${base}.tar`);
      const made = join(work, `${base}.cdx.json`);
      const out = join(outDir, 'sbom', `${base}.cdx.json`);
      log(`SBOM ${img.ref} → sbom/${base}.cdx.json`);
      try {
        const save = exec('docker', ['save', '-o', tar, img.ref], { cwd: root });
        if (save.code !== 0) { problems.push(`${img.ref}: docker save 실패 — ${tail(save.stderr, 2)}`); continue; }
        // 네트워크 없이(--network none) 돌린다 — 오프라인에서도 같은 결과, 이미지 내용이 밖으로 나가지 않는다
        const run = exec('docker', ['run', '--rm', '--network', 'none', '-e', 'SYFT_CHECK_FOR_APP_UPDATE=false', '-v', `${work}:/work`,
          SYFT_IMAGE, 'scan', `docker-archive:/work/${base}.tar`, '--source-name', img.name, '--source-version', img.tag,
          '-o', `cyclonedx-json=/work/${base}.cdx.json`, '-q'], { cwd: root });
        if (run.code !== 0 || !existsSync(made)) { problems.push(`${img.ref}: SBOM 생성 실패(${run.code}) — ${tail(run.stderr, 3)}`); continue; }
        copyFileSync(made, out);
        const raw = readFileSync(out);
        const doc = JSON.parse(raw.toString('utf8'));
        const comps = doc.components ?? [];
        if (doc.bomFormat !== 'CycloneDX') problems.push(`${img.ref}: SBOM 형식이 CycloneDX가 아닙니다(${doc.bomFormat})`);
        if (!comps.length) problems.push(`${img.ref}: SBOM 구성 요소가 0개입니다`);
        const byType = {};
        for (const c of comps) { const t = /^pkg:([a-z]+)\//.exec(c.purl ?? '')?.[1] ?? c.type ?? '기타'; byType[t] = (byType[t] ?? 0) + 1; }
        sbom.push({ image: img.ref, path: `sbom/${base}.cdx.json`, format: 'CycloneDX', specVersion: doc.specVersion, components: comps.length, byType,
          bytes: raw.length, sha256: sha256(raw), tool: { name: 'syft', version: syftVersion, image: SYFT_IMAGE } });
      } finally { rmSync(tar, { force: true }); }
    }
  } finally { rmSync(work, { recursive: true, force: true }); }
  return { sbom, problems };
}

/** SBOM을 grype로 스캔(취약점 DB를 원격에서 받는다). 받지 못하거나 실패하면 status 'not-run' — 통과로 세지 않는다 */
export function scanSboms({ exec, root, outDir, sbom, dbVolume = GRYPE_DB_VOLUME, log = () => {} }) {
  const have = exec('docker', ['image', 'inspect', GRYPE_IMAGE, '--format', '{{.Id}}'], { cwd: root });
  if (have.code !== 0) {
    const pull = exec('docker', ['pull', '--platform', PLATFORM, GRYPE_IMAGE], { cwd: root });
    if (pull.code !== 0) return { status: 'not-run', reason: `스캐너 이미지를 받지 못함: ${tail(pull.stderr, 1)}` };
  }
  mkdirSync(join(outDir, 'scan'), { recursive: true });
  const results = [];
  for (const s of sbom) {
    const name = s.path.replace(/^sbom\//, '').replace(/\.cdx\.json$/, '.grype.json');
    log(`스캔 ${s.image} (grype — 취약점 DB를 받습니다)`);
    const run = exec('docker', ['run', '--rm', '-e', 'GRYPE_CHECK_FOR_APP_UPDATE=false', '-v', `${outDir}:/work`, '-v', `${dbVolume}:/.cache/grype`,
      GRYPE_IMAGE, `sbom:/work/${s.path}`, '-o', 'json', '--file', `/work/scan/${name}`, '-q'], { cwd: root });
    const file = join(outDir, 'scan', name);
    if (run.code !== 0 || !existsSync(file)) return { status: 'not-run', reason: `스캔 실패(${run.code}) — 취약점 DB를 받지 못했을 수 있음: ${tail(run.stderr, 2)}` };
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    const counts = {};
    for (const m of doc.matches ?? []) { const sev = m.vulnerability?.severity ?? 'Unknown'; counts[sev] = (counts[sev] ?? 0) + 1; }
    const fixable = (doc.matches ?? []).filter((m) => ['High', 'Critical'].includes(m.vulnerability?.severity) && m.vulnerability?.fix?.state === 'fixed').length;
    results.push({ image: s.image, path: `scan/${name}`, counts, highOrCritical: (counts.High ?? 0) + (counts.Critical ?? 0), highOrCriticalFixable: fixable,
      db: doc.descriptor?.db?.status?.built ?? doc.descriptor?.db?.built ?? null, tool: { name: 'grype', version: doc.descriptor?.version ?? 'unknown', image: GRYPE_IMAGE } });
  }
  return { status: 'done', results, highOrCritical: results.reduce((a, r) => a + r.highOrCritical, 0) };
}

/** 이미 있는 이미지(참조 목록)를 빌드 없이 SBOM → grype 스캔(T-P1-18b — scan-images). 판정 입력 { status, reason?, scans: [{ image, doc }], sbom } */
export function scanImageRefs({ exec, root, outDir, refs, dbVolume = GRYPE_DB_VOLUME, log = () => {} }) {
  const images = [];
  for (const ref of refs) {
    const m = /^(.+):([^:/]+)$/.exec(ref);
    if (!m) return { status: 'not-run', reason: `이미지 참조에 태그가 없습니다: ${ref}`, scans: [], sbom: [] };
    const have = exec('docker', ['image', 'inspect', ref, '--format', '{{.Id}}'], { cwd: root });
    if (have.code !== 0) return { status: 'not-run', reason: `이미지가 없습니다: ${ref}`, scans: [], sbom: [] };
    images.push({ name: m[1], tag: m[2], ref });
  }
  mkdirSync(outDir, { recursive: true });
  const made = makeSboms({ exec, root, outDir, images, log });
  if (made.problems.length) return { status: 'not-run', reason: `SBOM을 만들지 못함: ${made.problems.join(' / ')}`, scans: [], sbom: made.sbom };
  const scan = scanSboms({ exec, root, outDir, sbom: made.sbom, dbVolume, log });
  if (scan.status !== 'done') return { status: 'not-run', reason: scan.reason, scans: [], sbom: made.sbom };
  return { status: 'done', scans: readScanResults(outDir, scan), sbom: made.sbom, results: scan.results };
}

/** images.json의 scan 칸(또는 scanSboms 결과) → 판정 입력 [{ image, doc }]. 결과 파일이 없으면 오류 */
export function readScanResults(outDir, scan) {
  return (scan?.results ?? []).map((r) => {
    const file = join(outDir, r.path);
    if (!existsSync(file)) throw new Error(`스캔 결과 파일이 없습니다: ${file}`);
    return { image: r.image, doc: JSON.parse(readFileSync(file, 'utf8')) };
  });
}

// ─────────────────────────────────────────── 기동 점검 ① ~ ⑨ ───────────────────────────────────────────

/** 컨테이너 안에서 도는 탐침(node -e) — 인자 하나(base64 JSON: { 이름: { host, port } | { http } | { dns } })를 받아 결과 JSON을 낸다 */
export const PROBE_JS = `
const net = require('node:net'); const dns = require('node:dns').promises;
const tcp = (host, port) => new Promise((res) => { const s = net.connect({ host, port }); const t = setTimeout(() => { s.destroy(); res('timeout'); }, 4000);
  s.once('connect', () => { clearTimeout(t); s.destroy(); res('open'); }); s.once('error', (e) => { clearTimeout(t); res(e.code || 'error'); }); });
(async () => { const targets = JSON.parse(Buffer.from(process.argv[1], 'base64').toString('utf8')); const out = {};
  for (const [k, t] of Object.entries(targets)) {
    if (t.dns) out[k] = await dns.lookup(t.dns).then(() => 'resolved', (e) => e.code || 'error');
    else if (t.http) out[k] = await fetch(t.http, { signal: AbortSignal.timeout(4000) }).then((r) => r.status, (e) => (e.cause && e.cause.code) || e.name);
    else out[k] = await tcp(t.host, t.port);
  }
  console.log(JSON.stringify(out)); })();
`;

/** api 컨테이너 안에서 앱 계정으로 붙어 권한을 본다(진입 스크립트가 넣은 DATABASE_URL 사용) — I-03 회귀 */
export const APP_ROLE_JS = `
const { createRequire } = require('node:module');
const { Client } = createRequire('/app/packages/db/package.json')('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect(); const out = { ownerUrl: 'DATABASE_OWNER_URL' in process.env };
  const u = (await c.query('select current_user u, (select rolsuper from pg_roles where rolname = current_user) s')).rows[0]; out.user = u.u; out.superuser = u.s;
  out.select = (await c.query('select count(*)::int n from audit.events')).rows[0].n;
  const col = (await c.query("select column_name from information_schema.columns where table_schema = 'audit' and table_name = 'events' order by ordinal_position limit 1")).rows[0].column_name;
  for (const [k, sql] of [['update', 'update audit.events set "' + col + '" = "' + col + '" where false'], ['delete', 'delete from audit.events where false'], ['ddl', 'create table public.t18_probe(x int)']]) {
    try { await c.query(sql); out[k] = 'allowed'; } catch (e) { out[k] = e.code || 'error'; }
  }
  await c.end(); console.log(JSON.stringify(out));
})().catch((e) => { console.error('probe-failed ' + (e.code || e.name)); process.exit(1); });
`;

const READYZ_JS = "fetch('http://127.0.0.1:4310/readyz',{signal:AbortSignal.timeout(4000)}).then(async r=>{console.log(JSON.stringify({status:r.status,body:await r.json()}))},e=>{console.log(JSON.stringify({status:0,error:e.name}))})";
/** 컨테이너 안 상태 확인 HTTP(T-P6-702 F-1765) — erd-collab /healthz(DB 응답 · LISTEN) · job-worker /readyz(DB 연결 + pg-boss)는 DB에 질의한다. 본문은 JSON이 아닐 수도 있어 글로 받는다 */
const healthJs = (port, path) => `fetch('http://127.0.0.1:${port}${path}',{signal:AbortSignal.timeout(4000)}).then(async r=>{console.log(JSON.stringify({status:r.status,body:(await r.text()).slice(0,200)}))},e=>{console.log(JSON.stringify({status:0,error:e.name}))})`;
const PROC_SH = 'echo uid=$(id -u); echo gid=$(id -g); echo pid1uid=$(stat -c %u /proc/1); echo rootfs=$(touch /t18probe 2>&1 | tr -d "\\n"); (touch /tmp/t18probe && rm /tmp/t18probe && echo tmp=ok) || echo tmp=fail; grep -E "^(CapEff|CapPrm|NoNewPrivs):" /proc/self/status | tr -d "\\t"';

const kv = (text) => Object.fromEntries(String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.search(/[=:]/); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));

/**
 * 운영 compose를 시험 전용 프로젝트 이름으로 실제로 띄워 ① ~ ⑨를 확인하고 내린다. 하나라도 실패면 ok = false.
 * 프로젝트 이름은 실행마다 새로 짓는다(<접두사>-<UTC 시각>-<난수 6자리> — TP118-01). 같은 이름의 컨테이너 · 볼륨 · 네트워크가 있거나
 * 준비 · config · 정책 검사가 실패하면 띄우지 않고, 띄우지 않았으면 내리지도(down -v) 않는다 — 다른 프로젝트의 볼륨을 지우지 않는다.
 * 비밀 파일은 저장소 밖 임시 폴더에 무작위 값으로 만들고 끝나면 지운다. 중간에 실패해도 정리(⑨)는 돈다.
 */
export function runComposeCheck({ exec, root, tag, projectPrefix = 'neodb-t18check', composeFiles = [COMPOSE_FILE], tmpRoot = tmpdir(), sleep = realSleep, hostProbe = defaultHostProbe,
  log = () => {}, upTimeoutSec = 300, devContainer = 'neodb-dev-postgres', now = new Date(), runSuffix = () => randomBytes(3).toString('hex'), interrupt = { signal: null },
  edgeClient = defaultEdgeClient, browserProbe = defaultBrowserProbe, freePorts = defaultFreePorts, certMaker = makeTestCert, clock = Date.now }) {
  if (!TAG_RE.test(String(tag))) throw new Error(`태그가 <주.부.수정>-b<빌드일> 꼴이 아닙니다: ${tag}`);
  if (!/^neodb-[a-z0-9]+$/.test(String(projectPrefix)) || projectPrefix === 'neodb-dev') throw new Error(`시험 프로젝트 이름(접두사)은 neodb-<영문 소문자 · 숫자> 꼴이어야 합니다(운영 이름 neodb와 달라야 함): ${projectPrefix}`);
  const suffix = String(runSuffix() ?? '');
  if (!/^[0-9a-f]{6}$/.test(suffix)) throw new Error('실행 구분값(난수)은 16진 소문자 6자리여야 합니다 — 고정 이름을 다시 쓰지 않습니다');
  const project = `${projectPrefix}-${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', 't')}-${suffix}`;
  const results = [];
  const info = { tag, project, composeFiles, permsCheck: null, notes: [] };
  // 만들기 전에 본다 — 저장소 안에는 잠깐이라도 비밀 폴더를 만들지 않는다
  if (isInside(resolve(tmpRoot), resolve(root))) throw new Error('임시 비밀 폴더가 저장소 안입니다 — tmpRoot를 저장소 밖으로');
  const secretsDir = mkdtempSync(join(tmpRoot, 'neodb-t18check-'));
  const secrets = {};
  const baseEnv = { ...process.env };
  for (const k of ['COMPOSE_PROJECT_NAME', 'COMPOSE_FILE', 'NEODB_VERSION', 'NEODB_SECRETS_DIR', 'NEODB_PERMS_CHECK',
    'NEODB_WEB_BIND', 'NEODB_HTTPS_PORT', 'NEODB_HTTP_PORT', 'NEODB_NET_APP_SUBNET', 'NEODB_WEB_APP_IP']) delete baseEnv[k];
  // T-P1-19 neodb-web: 호스트 게시는 127.0.0.1의 빈 포트, net-app 서브넷 · web 주소는 실행마다 무작위(운영 기본값 · 다른 실행과 겹치지 않게)
  const edge = edgeEnv({ freePorts });
  const env = { ...baseEnv, NEODB_VERSION: tag, NEODB_SECRETS_DIR: secretsDir, ...edge };
  let cert = null;
  // 중단(TP118-13): 신호 표시가 있으면 다음 docker 호출 대신 정리로 간다 · docker 자식이 Ctrl+C로 끝났으면 그것도 중단이다. 정리(⑨) 중에는 보지 않는다
  let cleaning = false;
  const stopIfInterrupted = () => { if (!cleaning && interrupt.signal) throw new Interrupted(`신호 ${interrupt.signal}로 중단 — 남은 단계를 건너뛰고 이 실행이 만든 것만 정리합니다`); };
  const d = (args, o = {}) => {
    stopIfInterrupted();
    const r = exec('docker', args, { cwd: root, env, ...o });
    if (!cleaning && !interrupt.signal && (r.signal || INTERRUPTED_CODES.has(r.code))) interrupt.signal = r.signal ?? INTERRUPTED_CODES.get(r.code);
    stopIfInterrupted();
    return r;
  };
  const composeArgs = ['compose', '-p', project, ...composeFiles.flatMap((f) => ['-f', f])];
  const dc = (args, o = {}) => d([...composeArgs, ...args], o);
  const apiRef = `neodb/api:${tag}`;
  const pgRef = `neodb/postgres:${tag}`;
  // T-P6-701 — 공동 편집 · 작업 이미지(같은 태그). 준비 · 누출 · 라벨 확인에 함께 넣는다
  const collabRef = `neodb/erd-collab:${tag}`;
  const workerRef = `neodb/job-worker:${tag}`;
  const webRef = `neodb/web:${tag}`;
  // T-P6-701 — 실행 서비스 6개(postgres · api 2 · erd-collab · job-worker · web) + 일회성 2개(db-migrate · worker-install — 성공 종료)
  const names = { pg: `${project}-postgres`, migrate: `${project}-db-migrate`, api: [`${project}-api-1`, `${project}-api-2`], web: `${project}-web`,
    collab: `${project}-erd-collab`, install: `${project}-worker-install`, worker: `${project}-job-worker` };
  /** 컨테이너 이름 → 서비스 이름 · 짧은 이름(프로젝트 접두사 뺌) */
  const svcOf = (n) => ({ [names.pg]: 'postgres', [names.migrate]: 'db-migrate', [names.web]: 'web', [names.collab]: 'erd-collab', [names.install]: 'worker-install', [names.worker]: 'job-worker' })[n] ?? 'api';
  const short = (n) => n.replace(`${project}-`, '');
  /** 실행 중이어야 하는 컨테이너(일회성 제외) */
  const runningNames = () => [names.pg, ...names.api, names.collab, names.worker, names.web];
  const waitTargets = [...names.api, names.web, names.collab, names.worker];
  /** 컨테이너가 running · healthy가 될 때까지(기동 대기와 같은 시간 제한) — collab 중단 경우 뒤 다시 띄울 때 */
  const waitHealthy = (n) => {
    const deadline = Date.now() + upTimeoutSec * 1000;
    let s = '';
    do {
      const r = d(['inspect', n, '--format', '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}']);
      s = r.code === 0 ? r.stdout.trim() : '없음';
      if (s === 'running healthy') break;
      sleep(2000);
    } while (Date.now() < deadline);
    return s;
  };
  const nets = { app: `${project}-net-app`, data: `${project}-net-data` };
  const edgeNet = `${project}-net-edge`;
  // 원문 · URL 인코딩 · 전체 %XX · Base64 · JSON 이스케이프 꼴을 모두 가린다 — 누출 검사(findSecretLeaks)와 같은 표현 목록(TP118-07)
  // ⑦에서 만드는 일회용 평문 · SCRAM 검증값 — 만들자마자 등록해 진단 · 콘솔 · 기록에서 같이 가린다(TP118-15)
  const oneShot = {};
  const oneShotSecret = (name, value) => { oneShot[name] = value; return value; };
  const scrub = (s) => {
    let t = maskSecrets(String(s ?? ''), { ...secrets, ...oneShot });
    for (const p of [secretsDir, secretsDir.replaceAll(String.fromCharCode(92), '/')]) t = t.split(p).join('<임시 비밀 폴더>');
    return t;
  };

  /** 단계 하나 — fn이 돌려준 확인 목록 [{ name, ok, detail }]을 모은다. 예외는 그 단계의 실패 */
  const step = (id, title, fn) => {
    const checks = [];
    const check = (name, ok, detail = '') => { checks.push({ name, ok: Boolean(ok), detail: scrub(detail) }); };
    try { fn(check); } catch (e) {
      if (e instanceof Interrupted) { results.push({ id, title, ok: false, checks: [...checks, { name: '단계 실행', ok: false, detail: scrub(e.message) }] }); throw e; }
      check('단계 실행', false, `예외: ${e.message}`);
    }
    if (!checks.length) check('확인 항목', false, '확인한 것이 없습니다');
    const ok = checks.every((c) => c.ok);
    results.push({ id, title, ok, checks });
    log(`${ok ? '통과' : '실패'} ${id} ${title}${ok ? '' : ` — ${checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`).join(' / ')}`}`);
    return ok;
  };
  const inspect = (name) => { const r = d(['inspect', name]); if (r.code !== 0) throw new Error(`docker inspect ${name} 실패: ${firstLine(r.stderr)}`); return JSON.parse(r.stdout)[0]; };
  const psql = (sql) => { const r = d(['exec', names.pg, 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'neodb', '-c', sql]); if (r.code !== 0) throw new Error(`psql 실패: ${tail(r.stderr, 2)}`); return r.stdout.trim(); };
  const probe = (label, network, targets) => {
    const r = d(['run', '--rm', '--name', `${project}-probe-${label}`, '--network', network, '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
      '--user', '1000:1000', '--pull', 'never', '--entrypoint', 'node', apiRef, '-e', PROBE_JS, Buffer.from(JSON.stringify(targets)).toString('base64')]);
    if (r.code !== 0) throw new Error(`탐침 ${label} 실행 실패: ${tail(r.stderr, 2)}`);
    return JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  };
  /** 진입 스크립트만 따로 — tmpfs /run/secrets에 파일을 써 넣고(모드 지정) 진입 스크립트로 명령을 돌린다 */
  const entry = (image, uid, entrypoint, { files, perms, envs = {}, cmd, network = 'none', extra = [], pre = '' }) => {
    const writes = Object.entries(files).map(([name, f]) => `printf '%s${f.end ?? ''}' "$${f.env}" > /run/secrets/${name}; chmod ${f.mode} /run/secrets/${name}`).join('; ');
    const unsets = Object.values(files).map((f) => f.env).join(' ');
    const e = [];
    for (const f of Object.values(files)) e.push('-e', `${f.env}=${f.value}`);
    for (const [k, v] of Object.entries({ NEODB_PERMS_CHECK: perms, ...envs })) e.push('-e', `${k}=${v}`);
    return d(['run', '--rm', '--network', network, '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--user', `${uid}:${uid}`, '--pull', 'never',
      '--tmpfs', `/run/secrets:uid=${uid},gid=${uid},mode=0700`, '--tmpfs', '/tmp', ...extra, ...e, '--entrypoint', 'sh', image,
      '-c', `umask 077; ${writes}${writes ? '; ' : ''}unset ${unsets || '_'}; ${pre}exec ${entrypoint} ${cmd}`]);
  };

  let before = null;
  let config = null;
  let started = false;
  try {
    // 준비: 이미지 · 남은 것 · 개발 DB 상태 · 비밀 파일
    step('⓪', '준비 — 이미지 있음 · 시험 프로젝트 잔여물 없음 · 임시 비밀 파일', (check) => {
      for (const ref of [apiRef, pgRef, webRef, collabRef, workerRef]) check(`이미지 ${ref}`, d(['image', 'inspect', ref, '--format', '{{.Id}}']).code === 0, '없으면 node scripts/prod-images.mjs 먼저');
      // 이름 충돌 — 있으면 남의 것이다. 띄우지도 내리지도 않는다(TP118-01)
      const clash = {
        컨테이너: d(['ps', '-a', '--filter', `name=^${project}-`, '--format', '{{.Names}}']),
        볼륨: d(['volume', 'ls', '--filter', `name=^${project}-`, '--format', '{{.Name}}']),
        네트워크: d(['network', 'ls', '--filter', `name=^${project}-`, '--format', '{{.Name}}']),
      };
      for (const [kind, r] of Object.entries(clash)) {
        const left = r.stdout.trim();
        check(`같은 이름의 ${kind} 없음`, r.code === 0 && left === '', r.code !== 0 ? `확인 실패: ${firstLine(r.stderr)}` : left ? `남아 있음: ${left.split(/\r?\n/).join(', ')} — 이 실행은 띄우지 않고 지우지도 않습니다` : '');
      }
      const dev = d(['inspect', devContainer, '--format', '{{.Id}} {{.State.Status}} {{.State.StartedAt}}']);
      before = { dev: dev.code === 0 ? dev.stdout.trim() : null,
        volumes: d(['volume', 'ls', '--format', '{{.Name}}']).stdout.trim().split(/\r?\n/).filter(Boolean),
        networks: d(['network', 'ls', '--format', '{{.Name}}']).stdout.trim().split(/\r?\n/).filter(Boolean) };
      check(`개발 DB(${devContainer}) 상태 기록`, true, before.dev ? `실행 중 여부: ${before.dev.split(' ')[1]}` : '이 PC에 없음(비교 생략)');
      // 앱 · 소유 계정 비밀번호에는 주소를 깨뜨리는 글자를 일부러 넣는다 — 진입 스크립트의 인코딩 확인
      const tricky = `@:/?#%&+=!~$'"${String.fromCharCode(92)}`;
      writeFileSync(join(secretsDir, DB_SECRETS.app.plain), `${randomPassword()}${tricky}`, { mode: 0o400 });
      writeFileSync(join(secretsDir, DB_SECRETS.owner.plain), `${tricky}${randomPassword()}\n`, { mode: 0o400 });
      const made = writeSecrets({ dir: secretsDir, root });
      for (const s of Object.values(DB_SECRETS)) for (const f of Object.values(s)) secrets[f] = secretValue(readFileSync(join(secretsDir, f)));
      // T-P6-701 앱 비밀 3개(collab RPC · 렌더 서명 · 행 서명)도 누출 검사 · 가림 대상(collab RPC는 줄마다 값 하나)
      for (const f of Object.values(APP_SECRETS)) readFileSync(join(secretsDir, f), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).forEach((v, i) => { secrets[i ? `${f}#${i}` : f] = v; });
      // T-P6-703 백업 저장소 키(UID 999)도 누출 검사 · 가림 대상
      secrets[BACKUP_SECRET] = secretValue(readFileSync(join(secretsDir, BACKUP_SECRET)));
      check('비밀 파일 15개(평문 6 · SCRAM 검증값 5 · 앱 비밀 3 · 백업 저장소 키 1 — F-1834 운영 쓰기 역할 포함) — 저장소 밖 임시 폴더', made.length === 15 && Object.keys(secrets).length === 15, `${made.length}개`);
      // T-P1-19 — neodb-web의 시험용 자체 서명 인증서 · 키(같은 임시 폴더 — 커밋하지 않고 끝나면 지운다). 키는 누출 검사 · 가림 대상에 넣는다
      cert = certMaker({ exec, dir: secretsDir, cwd: root });
      secrets[TLS_SECRETS.key] = cert.key;
      check('시험 TLS 인증서 · 키(자체 서명 P-256 · 2일, localhost · 127.0.0.1) — 같은 임시 폴더', /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(cert.fingerprint256), cert.fingerprint256);
      check(`neodb-web 게시 127.0.0.1:${edge.NEODB_HTTPS_PORT}(443 자리) · :${edge.NEODB_HTTP_PORT}(80 자리) · net-app ${edge.NEODB_NET_APP_SUBNET} · web ${edge.NEODB_WEB_APP_IP}`, true);
      // 이 호스트의 마운트가 권한 · 소유를 싣는가 — 못 실으면(Docker Desktop) enforce로는 기동할 수 없어 warn으로 돌리고 그렇게 적는다
      const st = d(['run', '--rm', '--network', 'none', '--pull', 'never', '-v', `${secretsDir}:/s:ro`, '--entrypoint', 'stat', apiRef, '-c', '%a %u', `/s/${DB_SECRETS.app.plain}`, `/s/${DB_SECRETS.super.plain}`]);
      const seen = st.stdout.trim().split(/\r?\n/).map((l) => l.trim());
      const carries = st.code === 0 && seen[0] === '400 1000' && seen[1] === '400 999';
      info.permsCheck = carries ? 'enforce' : 'warn';
      info.mountPerms = st.code === 0 ? seen.join(' · ') : `확인 실패: ${firstLine(st.stderr)}`;
      if (!carries) {
        // 리눅스에서 소유를 바꿀 수 없을 때 두 UID(1000 · 999)가 모두 읽게 — 임시 시험 파일에만
        for (const f of Object.keys(secrets)) { try { chmodSync(join(secretsDir, f), 0o444); } catch { /* 윈도우 */ } }
        info.notes.push(`이 호스트의 마운트는 비밀 파일을 '${info.mountPerms}'(모드 UID)로 보여 0400 · 소비 UID 소유를 실을 수 없다 — 기동은 NEODB_PERMS_CHECK=warn으로 돌렸다(운영 기본 enforce는 ⑦의 진입 스크립트 시험으로만 확인)`);
      }
      env.NEODB_PERMS_CHECK = info.permsCheck;
      check(`비밀 파일 권한 방식 정함: ${info.permsCheck}`, true, `마운트에서 본 모드 · UID = ${info.mountPerms}`);
    });
    if (!results.at(-1).ok) throw new Error('준비 실패 — 띄우지 않습니다');

    step('①', 'compose config — 필수 변수 · 정책', (check) => {
      // 모든 프로필을 켜고 편 구성 — 프로필 뒤에 숨긴 서비스 · 비밀 파일 실제 경로 · 볼륨 옵션까지 정책과 대조한다(TP118-04)
      const ok = dc(['--profile', '*', 'config', '--format', 'json']);
      check('config 통과(필수 변수 채움)', ok.code === 0, tail(ok.stderr, 2));
      if (ok.code !== 0) return;
      config = JSON.parse(ok.stdout);
      const viol = checkComposePolicy(config, undefined, { secretsDir });
      check('정책 표 위반 0', viol.length === 0, viol.join(' / '));
      for (const key of ['NEODB_VERSION', 'NEODB_SECRETS_DIR']) {
        const e2 = { ...env }; delete e2[key];
        const r = dc(['config', '--quiet'], { env: e2 });
        check(`${key} 없으면 실패`, r.code !== 0 && r.stderr.includes(key), `종료 코드 ${r.code}`);
      }
      const yaml = dc(['config']);
      const leaks = findSecretLeaks(yaml.stdout + ok.stdout, secrets);
      check('config 출력에 비밀값 없음', yaml.code === 0 && leaks.length === 0, leaks.join(', '));
    });
    // 정책 위반 · 필수 변수 검사 실패도 띄우지 않는다(TP118-03)
    if (!config || !results.at(-1).ok) throw new Error('config · 정책 검사 실패 — 띄우지 않습니다');

    step('기동', `docker compose -p ${project} up -d → api · web · erd-collab · job-worker healthy 대기`, (check) => {
      started = true; // up이 일부만 만들고 실패해도 이 실행이 만든 것이므로 내린다
      const up = dc(['up', '-d', '--pull', 'never', '--no-build'], { timeout: (upTimeoutSec + 120) * 1000 });
      check('up -d 종료 코드 0', up.code === 0, tail(up.stderr, 4));
      const deadline = Date.now() + upTimeoutSec * 1000;
      let states = [];
      do {
        states = waitTargets.map((n) => { const r = d(['inspect', n, '--format', '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}']); return r.code === 0 ? r.stdout.trim() : '없음'; });
        if (states.every((s) => s === 'running healthy')) break;
        sleep(2000);
      } while (Date.now() < deadline);
      check('api 2개 · web · erd-collab · job-worker running · healthy', states.every((s) => s === 'running healthy'), waitTargets.map((n, i) => `${short(n)} ${states[i]}`).join(' / '));
    });

    step('②', '일회성 db-migrate · worker-install 종료 코드 0 · 마이그레이션 기록 소유 neodb_owner', (check) => {
      // T-P6-701 — 일회성 서비스 둘 다 성공 종료 · 재시작 정책 no(worker-install = 큐 설치 — pg-boss 스키마 · 앱 계정 GRANT)
      const wi = inspect(names.install);
      check('worker-install 종료(exited) · 코드 0', wi.State.Status === 'exited' && wi.State.ExitCode === 0, `${wi.State.Status} ${wi.State.ExitCode}`);
      check('worker-install 재시작 정책 no', (wi.HostConfig.RestartPolicy?.Name || 'no') === 'no', wi.HostConfig.RestartPolicy?.Name);
      const m = inspect(names.migrate);
      check('db-migrate 종료(exited) · 코드 0', m.State.Status === 'exited' && m.State.ExitCode === 0, `${m.State.Status} ${m.State.ExitCode}`);
      check('재시작 정책 no', (m.HostConfig.RestartPolicy?.Name || 'no') === 'no', m.HostConfig.RestartPolicy?.Name);
      const logs = d(['logs', names.migrate]);
      check('로그: 소유 계정 주소로 실행', /DATABASE_OWNER_URL · 사용자 neodb_owner/.test(logs.stdout + logs.stderr) && /마이그레이션을 적용했습니다/.test(logs.stdout + logs.stderr), tail(logs.stdout + logs.stderr, 2));
      const journal = JSON.parse(readFileSync(join(root, 'packages/db/migrations/meta/_journal.json'), 'utf8')).entries.length;
      const rec = psql("select count(*) || ' ' || (select tableowner from pg_tables where schemaname = 'drizzle' and tablename = '__drizzle_migrations') from drizzle.__drizzle_migrations");
      check(`마이그레이션 기록 ${journal}건 · 기록 표 소유 neodb_owner`, rec === `${journal} neodb_owner`, rec);
      const owners = psql("select string_agg(distinct tableowner, ',') from pg_tables where schemaname not in ('pg_catalog', 'information_schema')");
      check('모든 업무 · 감사 표 소유 neodb_owner', owners === 'neodb_owner', owners);
      check('DB 소유 neodb_owner', psql("select pg_get_userbyid(datdba) from pg_database where datname = 'neodb'") === 'neodb_owner');
    });

    step('③', 'api 2개 /readyz 200 · compose 상태 — 실행 6개 healthy', (check) => {
      for (const n of names.api) {
        const r = d(['exec', n, 'node', '-e', READYZ_JS]);
        let j = {}; try { j = JSON.parse(r.stdout.trim()); } catch { /* 아래에서 실패 */ }
        check(`${n} /readyz 200 · db up`, j.status === 200 && j.body?.db === 'up', scrub(r.stdout.trim()).slice(0, 200) || tail(r.stderr, 1));
        check(`${n} healthy`, inspect(n).State.Health?.Status === 'healthy');
      }
      const ps = dc(['ps', '--format', 'json']);
      const rows = ps.stdout.trim().split(/\r?\n/).filter(Boolean).flatMap((l) => { const j = JSON.parse(l); return Array.isArray(j) ? j : [j]; });
      const running = rows.filter((r) => r.State === 'running');
      const want = runningNames().sort();
      check('compose ps: 실행 6개(postgres 1 · api 2 · erd-collab 1 · job-worker 1 · web 1) · 모두 healthy',
        JSON.stringify(running.map((r) => r.Name).sort()) === JSON.stringify(want) && running.every((r) => r.Health === 'healthy'), running.map((r) => `${short(r.Name)}=${r.Health}`).join(', '));
      const published = (r) => (r.Publishers ?? []).filter((p) => p.PublishedPort).map((p) => `${p.URL}:${p.PublishedPort}->${p.TargetPort}`).sort();
      const wantWeb = [`127.0.0.1:${edge.NEODB_HTTP_PORT}->8080`, `127.0.0.1:${edge.NEODB_HTTPS_PORT}->8443`].sort();
      check('compose ps: 게시 포트는 web의 443 · 80 자리 둘뿐(127.0.0.1) · 나머지 0', rows.every((r) => (r.Name === names.web ? JSON.stringify(published(r)) === JSON.stringify(wantWeb) : published(r).length === 0)),
        rows.map((r) => `${r.Name}:[${published(r).join(' ')}]`).join(', '));
    });

    step('④', 'api의 DB 사용자 = neodb_app(슈퍼유저 아님) · audit.events 수정 거부 · 역할 비밀번호 = SCRAM 검증값', (check) => {
      // T-P6-701 — 앱 계정으로 DB에 붙는 실행 컨테이너 = api 2 · erd-collab · job-worker(일회성은 끝나 연결 없음)
      const clients = [...names.api, names.collab, names.worker];
      // F-1765 — 연결이 실제로 있게 erd-collab · job-worker에 DB 질의를 유도한다(상태 확인 HTTP가 DB를 본다). api는 ③의 /readyz가 이미 유도했다
      for (const [n, port, path] of [[names.collab, 4320, '/healthz'], [names.worker, 4330, '/readyz']]) {
        const h = d(['exec', n, 'node', '-e', healthJs(port, path)]);
        let j = {}; try { j = JSON.parse(h.stdout.trim().split(/\r?\n/).pop()); } catch { /* 아래에서 실패 */ }
        check(`${n} ${path} 200(DB 질의 유도)`, j.status === 200, scrub(h.stdout.trim()).slice(0, 200) || tail(h.stderr, 1));
      }
      const ips = Object.fromEntries(clients.map((n) => [inspect(n).NetworkSettings.Networks[nets.data]?.IPAddress, n]));
      const act = psql("select ip || ' ' || usename || ' ' || n from (select host(client_addr) ip, usename, count(*) n from pg_stat_activity where datname = 'neodb' and client_addr is not null and host(client_addr) <> '127.0.0.1' group by 1, 2) t order by 1");
      const rows = act.split(/\r?\n/).filter(Boolean).map((l) => l.split(' '));
      const seen = new Set(rows.map(([ip]) => ips[ip]).filter(Boolean));
      const missing = clients.filter((n) => !seen.has(n));
      check('pg_stat_activity: 원격 연결은 api 2 · erd-collab · job-worker 주소뿐 · 모두 neodb_app · 넷 모두 연결 있음(F-1765)',
        rows.length > 0 && rows.every(([ip, user]) => ips[ip] && user === 'neodb_app') && missing.length === 0,
        [rows.map(([ip, user, n]) => `${ips[ip] ? short(ips[ip]) : `모르는 주소 ${ip}`} ${user} ×${n}`).join(' / '), ...(missing.length ? [`연결 없음: ${missing.join(', ')}`] : [])].join(' — '));
      check('neodb_app · neodb_owner 슈퍼유저 아님', psql("select string_agg(rolname || '=' || rolsuper, ',' order by rolname) from pg_roles where rolname in ('neodb_app', 'neodb_owner')") === 'neodb_app=false,neodb_owner=false');
      const r = d(['exec', names.api[0], 'neodb-api-entrypoint', 'node', '-e', APP_ROLE_JS]);
      let j = {}; try { j = JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch { /* 아래에서 실패 */ }
      check('앱 계정 접속: current_user neodb_app · 슈퍼유저 아님 · 소유 주소 없음', j.user === 'neodb_app' && j.superuser === false && j.ownerUrl === false, scrub(r.stdout.trim()).slice(0, 200) || tail(r.stderr, 2));
      check('audit.events SELECT 허용', Number.isInteger(j.select), String(j.select));
      check('audit.events UPDATE 거부(42501) — I-03', j.update === '42501', String(j.update));
      check('audit.events DELETE 거부(42501)', j.delete === '42501', String(j.delete));
      check('DDL(CREATE TABLE) 거부(42501)', j.ddl === '42501', String(j.ddl));
      // F-147: 서버에 저장된 값이 넘긴 검증값 그대로인가(값은 비교만 — md5로)
      const stored = Object.fromEntries(psql("select rolname || ' ' || md5(rolpassword) from pg_authid where rolname like 'neodb\\_%' order by 1").split(/\r?\n/).map((l) => l.split(' ')));
      for (const role of ['owner', 'app', 'ro', 'backup']) {
        const want = createHash('md5').update(secrets[DB_SECRETS[role].scram]).digest('hex');
        const same = stored[`neodb_${role}`] === want;
        check(`neodb_${role} 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로(F-147)`, same, same ? '' : stored[`neodb_${role}`] ? '다름' : '역할 없음');
      }
      const hba = psql("select string_agg(type || ':' || coalesce(address, '-') || ':' || auth_method, ' ' order by rule_number) from pg_hba_file_rules");
      check('pg_hba: trust 없음(소켓 peer · TCP scram-sha-256)', !/trust/.test(hba) && /peer/.test(hba) && /scram-sha-256/.test(hba), hba);
    });

    step('⑤', '비루트 · 읽기 전용 루트 · /tmp 쓰기 · 권한(capabilities) 0 · no-new-privileges · 자원 제한 · 로그 드라이버', (check) => {
      const targets = [
        { name: names.pg, svc: 'postgres', uid: '999', proc: d(['exec', names.pg, 'sh', '-c', PROC_SH]) },
        ...names.api.map((n) => ({ name: n, svc: 'api', uid: '1000', proc: d(['exec', n, 'sh', '-c', PROC_SH]) })),
        { name: names.web, svc: 'web', uid: '101', proc: d(['exec', names.web, 'sh', '-c', PROC_SH]) },
        // T-P6-701 — 공동 편집 · 작업 실행기
        { name: names.collab, svc: 'erd-collab', uid: '1000', proc: d(['exec', names.collab, 'sh', '-c', PROC_SH]) },
        { name: names.worker, svc: 'job-worker', uid: '1000', proc: d(['exec', names.worker, 'sh', '-c', PROC_SH]) },
        // db-migrate · worker-install은 끝난 컨테이너 — 같은 서비스 설정으로 한 번 더 띄워 프로세스 쪽을 본다(설정값은 끝난 컨테이너의 inspect)
        { name: names.migrate, svc: 'db-migrate', uid: '1000', proc: dc(['run', '--rm', '--no-deps', '-T', '--entrypoint', 'sh', 'db-migrate', '-c', PROC_SH]) },
        { name: names.install, svc: 'worker-install', uid: '1000', proc: dc(['run', '--rm', '--no-deps', '-T', '--entrypoint', 'sh', 'worker-install', '-c', PROC_SH]) },
      ];
      for (const t of targets) {
        const p = kv(t.proc.stdout);
        const who = t.svc === 'api' ? t.name.replace(`${project}-`, '') : t.svc;
        check(`${who}: UID ${t.uid}(루트 아님) · PID 1도 같음`, t.proc.code === 0 && p.uid === t.uid && p.gid === t.uid && p.pid1uid === t.uid, `uid=${p.uid} gid=${p.gid} pid1=${p.pid1uid} ${t.proc.code !== 0 ? tail(t.proc.stderr, 1) : ''}`);
        check(`${who}: 루트 파일 시스템 쓰기 거부(Read-only file system)`, /Read-only file system/.test(p.rootfs ?? ''), p.rootfs);
        check(`${who}: /tmp 쓰기 성공`, p.tmp === 'ok', p.tmp);
        check(`${who}: CapEff · CapPrm = 0`, /^0+$/.test(p.CapEff ?? '') && /^0+$/.test(p.CapPrm ?? ''), `CapEff=${p.CapEff} CapPrm=${p.CapPrm}`);
        check(`${who}: NoNewPrivs = 1`, p.NoNewPrivs === '1', p.NoNewPrivs);
        const h = inspect(t.name).HostConfig;
        const want = config.services[t.svc];
        check(`${who}: inspect — ReadonlyRootfs · CapDrop ALL · CapAdd 없음 · no-new-privileges · 비특권 · init`,
          h.ReadonlyRootfs === true && (h.CapDrop ?? []).includes('ALL') && !(h.CapAdd ?? []).length && (h.SecurityOpt ?? []).includes('no-new-privileges:true') && h.Privileged === false && h.Init === true,
          `ro=${h.ReadonlyRootfs} drop=${h.CapDrop} add=${h.CapAdd} sec=${h.SecurityOpt} init=${h.Init}`);
        check(`${who}: 자원 제한 = compose 값(메모리 ${toBytes(want.mem_limit)} · CPU ${want.cpus} · PID ${want.pids_limit})`,
          h.Memory === toBytes(want.mem_limit) && h.MemorySwap === toBytes(want.memswap_limit) && h.NanoCpus === Math.round(Number(want.cpus) * 1e9) && h.PidsLimit === Number(want.pids_limit),
          `Memory=${h.Memory} MemorySwap=${h.MemorySwap} NanoCpus=${h.NanoCpus} PidsLimit=${h.PidsLimit}`);
        check(`${who}: 로그 드라이버 local · 100m × 10`, h.LogConfig?.Type === 'local' && h.LogConfig?.Config?.['max-size'] === '100m' && h.LogConfig?.Config?.['max-file'] === '10', JSON.stringify(h.LogConfig));
        check(`${who}: 재시작 정책 ${want.restart ?? 'no'}`, (h.RestartPolicy?.Name || 'no') === (want.restart ?? 'no'), h.RestartPolicy?.Name);
      }
      const pg = inspect(names.pg).HostConfig;
      check('postgres: shm_size = compose 값', pg.ShmSize === toBytes(config.services.postgres.shm_size), String(pg.ShmSize));
      check('postgres: 운영 설정 파일로 떠 있음(shared_buffers 8GB · archive_mode on)', psql("select current_setting('config_file') || ' ' || current_setting('shared_buffers') || ' ' || current_setting('archive_mode')") === '/etc/postgresql/postgresql.conf 8GB on',
        psql("select current_setting('config_file') || ' ' || current_setting('shared_buffers') || ' ' || current_setting('archive_mode')"));
      const vol = d(['exec', names.api[0], 'sh', '-c', 'stat -c "%u %a" /data/files; touch /data/files/t18probe && rm /data/files/t18probe && echo files=ok']);
      check('api: 업로드 볼륨 /data/files 소유 1000 · 쓰기 성공', /^1000 750/.test(vol.stdout.trim()) && /files=ok/.test(vol.stdout), vol.stdout.trim().replace(/\r?\n/g, ' ') || tail(vol.stderr, 1));
    });

    step('⑥', '망 분리 — DB는 net-data에만 · net-data 바깥 차단 · 게시 포트는 web의 443 · 80 자리만', (check) => {
      // 기대 구성원 = compose 설정에서 그 네트워크에 붙는 실행 서비스의 컨테이너(끝난 일회성 컨테이너는 붙어 있지 않다) — T-P6-701: erd-collab · job-worker는 net-app · net-data 둘 다
      const onNet = (key) => runningNames().filter((c) => Object.keys(config.services[svcOf(c)]?.networks ?? {}).some((k) => k.endsWith(`net-${key}`))).sort();
      for (const [key, name] of Object.entries(nets)) {
        const n = JSON.parse(d(['network', 'inspect', name]).stdout)[0];
        const members = Object.values(n.Containers ?? {}).map((c) => c.Name).sort();
        const want = onNet(key);
        check(`${name}: internal · 붙은 컨테이너 = [${want.map(short).join(', ')}]`, want.length > 0 && n.Internal === true && JSON.stringify(members) === JSON.stringify(want), `internal=${n.Internal} [${members.join(', ')}]`);
      }
      const en = JSON.parse(d(['network', 'inspect', edgeNet]).stdout || '[]')[0];
      const edgeMembers = Object.values(en?.Containers ?? {}).map((c) => c.Name);
      check(`${edgeNet}: internal 아님(게시 포트의 길) · 붙은 컨테이너 = [web]`, en && en.Internal === false && JSON.stringify(edgeMembers) === JSON.stringify([names.web]), `internal=${en?.Internal} [${edgeMembers.join(', ')}]`);
      const webIp = inspect(names.web).NetworkSettings.Networks[nets.app]?.IPAddress;
      const apiTrust = (inspect(names.api[0]).Config.Env ?? []).find((e) => e.startsWith('NEODB_TRUST_PROXY='));
      check(`web의 net-app 주소 = ${edge.NEODB_WEB_APP_IP}(고정) = api NEODB_TRUST_PROXY`, webIp === edge.NEODB_WEB_APP_IP && apiTrust === `NEODB_TRUST_PROXY=${edge.NEODB_WEB_APP_IP}`, `web ${webIp} · api ${apiTrust}`);
      const a = probe('app', nets.app, { api: { http: 'http://api:4310/readyz' }, pgName: { dns: 'neodb-postgres' }, pgSvc: { dns: 'postgres' }, pgTcp: { host: 'neodb-postgres', port: 5432 } });
      check('net-app 탐침 → api:4310/readyz 200(탐침이 동작함)', a.api === 200, JSON.stringify(a));
      check('net-app 탐침 → neodb-postgres 이름 해석 · 5432 접속 실패', a.pgName !== 'resolved' && a.pgSvc !== 'resolved' && a.pgTcp !== 'open', JSON.stringify(a));
      const pgIp = inspect(names.pg).NetworkSettings.Networks[nets.data].IPAddress;
      const a2 = probe('app-ip', nets.app, { pgIp: { host: pgIp, port: 5432 } });
      check('net-app 탐침 → postgres의 net-data 주소로 직접 5432 접속 실패', a2.pgIp !== 'open', JSON.stringify(a2));
      const dt = probe('data', nets.data, { pg: { host: 'neodb-postgres', port: 5432 }, outIp: { host: '1.1.1.1', port: 443 }, outDns: { dns: 'example.com' }, outHttp: { http: 'http://example.com/' } });
      check('net-data 탐침 → neodb-postgres:5432 접속 성공(탐침이 동작함)', dt.pg === 'open', JSON.stringify(dt));
      check('net-data 탐침 → 바깥(1.1.1.1:443 · example.com) 접속 실패', dt.outIp !== 'open' && typeof dt.outHttp !== 'number', JSON.stringify(dt));
      const ap = probe('app-out', nets.app, { outIp: { host: '1.1.1.1', port: 443 }, outHttp: { http: 'http://example.com/' } });
      check('net-app 탐침 → 바깥 접속 실패(internal)', ap.outIp !== 'open' && typeof ap.outHttp !== 'number', JSON.stringify(ap));
      const ctl = probe('control', 'bridge', { outIp: { host: '1.1.1.1', port: 443 } });
      info.notes.push(`대조: 기본 bridge 네트워크의 같은 탐침은 1.1.1.1:443 = ${ctl.outIp}(이 PC가 인터넷에 닿으면 open — 닿지 않는 PC면 ‘바깥 접속 실패’ 확인은 internal 설정으로만 뒷받침된다)`);
      check('대조 탐침(bridge) 실행됨', typeof ctl.outIp === 'string', JSON.stringify(ctl));
      for (const n of [names.pg, ...names.api, names.collab, names.worker]) {
        const c = inspect(n);
        const bound = Object.values(c.NetworkSettings.Ports ?? {}).filter(Boolean).flat().length + Object.keys(c.HostConfig.PortBindings ?? {}).length;
        check(`${n.replace(`${project}-`, '')}: 게시 포트 0`, bound === 0 && c.HostConfig.PublishAllPorts !== true, `바인딩 ${bound}`);
      }
      const wc = inspect(names.web);
      const wb = Object.entries(wc.HostConfig.PortBindings ?? {}).flatMap(([k, v]) => (v ?? []).map((b) => `${b.HostIp}:${b.HostPort}->${k}`)).sort();
      check('web: 게시 = 127.0.0.1의 443 · 80 자리 → 8443 · 8080만', JSON.stringify(wb) === JSON.stringify([`127.0.0.1:${edge.NEODB_HTTP_PORT}->8080/tcp`, `127.0.0.1:${edge.NEODB_HTTPS_PORT}->8443/tcp`].sort()) && wc.HostConfig.PublishAllPorts !== true, wb.join(', '));
      const host = hostProbe([5432, 4310]);
      for (const [port, state] of Object.entries(host)) {
        if (state === 'open') info.notes.push(`호스트 127.0.0.1:${port}은 다른 프로세스가 열고 있다(이 스택의 게시 포트는 0 — 위 inspect)`);
        // 탐침 자체를 못 돌렸으면 확인하지 못한 것이다 — '접속 불가'로 통과시키지 않는다(TP118-09)
        const unknown = state === 'probe-failed';
        check(`호스트 127.0.0.1:${port} — 이 스택이 연 포트 아님`, !unknown, unknown ? '탐침을 실행하지 못해 확인하지 못함' : state === 'open' ? '열려 있으나 다른 프로세스(게시 포트 0)' : `접속 불가(${state})`);
      }
    });

    step('⑦', '비밀값 — inspect · history · 라벨 · config · 로그에 없음 · 파일 권한 · 진입 스크립트 오류 경로', (check) => {
      const texts = {};
      for (const n of [names.pg, names.migrate, names.install, ...names.api, names.collab, names.worker, names.web]) {
        texts[`inspect ${n}`] = d(['inspect', n]).stdout;
        const lg = d(['logs', n]); texts[`logs ${n}`] = lg.stdout + lg.stderr;
        if (n !== names.migrate && n !== names.install) texts[`exec env ${n}`] = d(['exec', n, 'env']).stdout;
      }
      for (const ref of [apiRef, pgRef, webRef, collabRef, workerRef]) { texts[`history ${ref}`] = d(['history', '--no-trunc', ref]).stdout; texts[`image inspect ${ref}`] = d(['image', 'inspect', ref]).stdout; }
      texts['compose config'] = dc(['config']).stdout;
      const leaked = Object.entries(texts).map(([k, v]) => [k, findSecretLeaks(v, secrets)]).filter(([, l]) => l.length);
      check(`${Object.keys(texts).length}곳(inspect · 로그 · exec env · history · 이미지 inspect · config)에 비밀값 9개 없음`, leaked.length === 0 && Object.values(texts).every((v) => v.length > 0), leaked.map(([k, l]) => `${k}: ${l.join(',')}`).join(' / '));
      check('컨테이너 설정 · exec 환경에 DATABASE_URL · DATABASE_OWNER_URL · PASSWORD 값 없음',
        Object.entries(texts).filter(([k]) => k.startsWith('exec env') || k.startsWith('inspect')).every(([, v]) => !/DATABASE_(OWNER_)?URL=|PASSWORD=/.test(v)));
      const envPid = kv(d(['exec', names.api[0], 'sh', '-c', 'p=$(for f in /proc/[0-9]*; do tr "\\0" " " < $f/cmdline 2>/dev/null | grep -q "^node apps/api/dist/main.js" && echo ${f#/proc/}; done | sort -n | head -1); '
        + 'echo node=$(tr "\\0" "\\n" < /proc/$p/environ | grep -c "^DATABASE_URL="); echo owner=$(tr "\\0" "\\n" < /proc/$p/environ | grep -c "^DATABASE_OWNER_URL="); echo init=$(tr "\\0" "\\n" < /proc/1/environ | grep -c "^DATABASE_")']).stdout);
      check('DB 주소는 api 프로세스 환경에만(DATABASE_URL 1 · 소유 주소 0) · PID 1(docker-init)에는 없음', envPid.node === '1' && envPid.owner === '0' && envPid.init === '0', JSON.stringify(envPid));
      info.notes.push('api 프로세스 자신의 환경(/proc/<pid>/environ)에는 DATABASE_URL이 있다 — 앱이 환경 변수로 읽는 구조라 피할 수 없고, 같은 UID · 루트만 읽을 수 있다. docker inspect · docker exec env · PID 1에는 없다');
      // 마운트된 비밀 파일: 컨테이너마다 자기 것만 — 앱 컨테이너(api · erd-collab · job-worker)는 compose 설정의 secrets 목록과 같아야 한다(T-P6-701: api 4 · collab 2 · worker 3)
      const mounts = {
        [names.pg]: d(['exec', names.pg, 'sh', '-c', 'ls /run/secrets | tr "\\n" " "; stat -c "%a %u" /run/secrets/* | sort -u | tr "\\n" " "']).stdout.trim(),
      };
      const secretNames = (svc) => (config.services[svc]?.secrets ?? []).map((x) => String(x.target ?? x.source).split('/').pop()).sort();
      for (const n of [names.api[0], names.collab, names.worker]) {
        mounts[n] = d(['exec', n, 'sh', '-c', 'ls /run/secrets | tr "\\n" " "; echo; stat -c "%a %u" /run/secrets/* | sort -u | tr "\\n" " "']).stdout.trim();
        const [list = '', modes = ''] = mounts[n].split(/\r?\n/);
        const got = list.trim().split(/\s+/).filter(Boolean).sort();
        const want = secretNames(svcOf(n));
        check(`${short(n)}: /run/secrets = compose 설정(${want.join(', ')})`, want.length > 0 && JSON.stringify(got) === JSON.stringify(want), `${got.join(' ')} · 모드 UID ${modes.trim()}`);
      }
      check('postgres: /run/secrets에 super + 검증값 5개만(평문 app · owner · ops-worker 없음)', /^neodb-secret-db-app-scram neodb-secret-db-backup-scram neodb-secret-db-ops-worker-scram neodb-secret-db-owner-scram neodb-secret-db-ro-scram neodb-secret-db-super /.test(mounts[names.pg]), mounts[names.pg].replace(/\r?\n/g, ' '));
      info.secretMounts = { api: mounts[names.api[0]].replace(/\r?\n/g, ' '), 'erd-collab': mounts[names.collab].replace(/\r?\n/g, ' '), 'job-worker': mounts[names.worker].replace(/\r?\n/g, ' '), postgres: mounts[names.pg].replace(/\r?\n/g, ' ') };
      check(`기동 때 권한 방식 ${info.permsCheck}`, info.permsCheck === 'enforce' || info.notes.some((n) => n.includes('NEODB_PERMS_CHECK=warn')), `마운트에서 본 모드 · UID = ${info.mountPerms}`);

      // 진입 스크립트(api) 오류 경로 — 값이 출력 · 오류 문구에 나오지 않는다
      const fake = oneShotSecret('fake', `Fake-${randomPassword()}@:/#`);
      const ok400 = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: fake, mode: '0400' } }, perms: 'enforce', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'sh -c \'case "$DATABASE_URL" in postgres://neodb_app:%*@neodb-postgres:5432/neodb) echo url-ok;; *) echo url-bad;; esac; [ -z "${DATABASE_OWNER_URL:-}" ] && echo no-owner\'' });
      check('진입(api) 0400 + enforce → 실행 · 주소 꼴 맞음 · 소유 주소 없음', ok400.code === 0 && /url-ok/.test(ok400.stdout) && /no-owner/.test(ok400.stdout), `${ok400.code} ${tail(ok400.stdout + ok400.stderr, 2)}`);
      const loose = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: fake, mode: '0444' } }, perms: 'enforce', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'echo started' });
      check('진입(api) 0444 + enforce → 종료 78 · 실행 안 함', loose.code === 78 && !/started/.test(loose.stdout) && /권한이 맞지 않습니다/.test(loose.stderr), `${loose.code} ${tail(loose.stderr, 1)}`);
      // 소유자 쓰기 비트(0600)도 0400이 아니다 — *00만 보던 검사를 막는다(TP118-05)
      const own600 = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: fake, mode: '0600' } }, perms: 'enforce', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'echo started' });
      check('진입(api) 0600 + enforce → 종료 78', own600.code === 78 && !/started/.test(own600.stdout) && /권한이 맞지 않습니다/.test(own600.stderr), `${own600.code} ${tail(own600.stderr, 1)}`);
      // CRLF로 끝나는 비밀 파일 — 만드는 쪽(prod-secrets)과 같이 거부한다(TP118-08)
      const crlf = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: fake, mode: '0400', end: '\\r\\n' } }, perms: 'enforce', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'echo started' });
      check('진입(api) CRLF로 끝나는 비밀 파일 → 종료 78', crlf.code === 78 && !/started/.test(crlf.stdout) && /CR\(CRLF 줄 끝\)/.test(crlf.stderr), `${crlf.code} ${tail(crlf.stderr, 1)}`);
      const warn = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: fake, mode: '0444' } }, perms: 'warn', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'echo started' });
      check('진입(api) 0444 + warn → 경고 뒤 실행', warn.code === 0 && /started/.test(warn.stdout) && /경고/.test(warn.stderr), `${warn.code} ${tail(warn.stderr, 1)}`);
      const missing = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: {}, perms: 'enforce', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'echo started' });
      check('진입(api) 비밀 파일 없음 → 종료 78', missing.code === 78 && /비밀 파일이 없습니다/.test(missing.stderr), `${missing.code} ${tail(missing.stderr, 1)}`);
      const empty = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: '', mode: '0400' } }, perms: 'enforce', envs: { NEODB_DB_ROLE: 'app' }, cmd: 'echo started' });
      check('진입(api) 빈 비밀 파일 → 종료 78', empty.code === 78 && /비어 있습니다/.test(empty.stderr), `${empty.code} ${tail(empty.stderr, 1)}`);
      const norole = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-app': { env: 'T18_A', value: fake, mode: '0400' } }, perms: 'enforce', cmd: 'echo started' });
      check('진입(api) NEODB_DB_ROLE 없음 → 종료 78', norole.code === 78 && !/started/.test(norole.stdout), `${norole.code} ${tail(norole.stderr, 1)}`);
      // 틀린 비밀번호로 실제 마이그레이션 → 실패하고, 출력에 그 값이 없다
      const wrong = entry(apiRef, 1000, 'neodb-api-entrypoint', { files: { 'neodb-secret-db-owner': { env: 'T18_A', value: fake, mode: '0400' } }, perms: 'enforce', network: nets.data,
        envs: { NEODB_DB_ROLE: 'owner', NODE_ENV: 'production' }, cmd: 'node packages/db/dist/scripts/migrate.js' });
      check('틀린 소유 비밀번호로 db-migrate → 실패(28P01) · 출력에 값 없음', wrong.code !== 0 && /28P01|password authentication failed/.test(wrong.stdout + wrong.stderr), `${wrong.code} ${tail(wrong.stderr, 1)}`);
      const outs = [ok400, loose, own600, crlf, warn, missing, empty, norole, wrong].map((r) => r.stdout + r.stderr).join('\n');
      check('진입 스크립트 · 마이그레이션 출력 9건에 넣은 값 없음', findSecretLeaks(outs, { fake }).length === 0 && findSecretLeaks(outs, secrets).length === 0);

      // 진입 스크립트(postgres) — 첫 기동 전 검사(데이터 폴더가 빈 일회용 컨테이너, 서버는 띄우지 않고 --version)
      const v = oneShotSecret('verifier', scramVerifier(oneShotSecret('verifierPlain', randomPassword())));
      const pgFiles = (mode, appScram) => ({ 'neodb-secret-db-super': { env: 'T18_S', value: fake, mode },
        ...Object.fromEntries(['owner', 'app', 'ro', 'backup'].map((r, i) => [`neodb-secret-db-${r}-scram`, { env: `T18_${i}`, value: r === 'app' ? appScram : v, mode }])) });
      const pgRun = (files, perms, pre = '') => entry(pgRef, 999, 'neodb-postgres-entrypoint', { files, perms, pre, cmd: 'postgres --version', extra: ['--tmpfs', '/var/lib/postgresql:uid=999,gid=999', '--tmpfs', '/var/run/postgresql:uid=999,gid=999'] });
      const pgOk = pgRun(pgFiles('0400', v), 'enforce');
      check('진입(postgres) 0400 + 검증값 → 통과', pgOk.code === 0 && /PostgreSQL/.test(pgOk.stdout), `${pgOk.code} ${tail(pgOk.stdout + pgOk.stderr, 1)}`);
      const pgLoose = pgRun(pgFiles('0444', v), 'enforce');
      check('진입(postgres) 0444 + enforce → 종료 78', pgLoose.code === 78 && /권한이 맞지 않습니다/.test(pgLoose.stderr), `${pgLoose.code} ${tail(pgLoose.stderr, 1)}`);
      // 데이터가 있는 볼륨으로 다시 기동해도 권한은 매번 본다(TP118-05)
      const restart = 'mkdir -p "$PGDATA" && echo 18 > "$PGDATA/PG_VERSION" && ';
      const pgRestart = pgRun(pgFiles('0444', v), 'enforce', restart);
      check('진입(postgres) 데이터가 있는 볼륨으로 다시 기동 · 0444 + enforce → 종료 78', pgRestart.code === 78 && /권한이 맞지 않습니다/.test(pgRestart.stderr), `${pgRestart.code} ${tail(pgRestart.stderr, 1)}`);
      const pgPlain = pgRun(pgFiles('0400', fake), 'enforce');
      check('진입(postgres) 검증값 자리에 평문 → 종료 78(F-147 — 평문으로 초기화하지 않음)', pgPlain.code === 78 && /검증값 꼴이 아닙니다/.test(pgPlain.stderr), `${pgPlain.code} ${tail(pgPlain.stderr, 1)}`);
      check('진입(postgres) 출력 4건에 넣은 값 없음', findSecretLeaks([pgOk, pgLoose, pgRestart, pgPlain].map((r) => r.stdout + r.stderr).join('\n'), { fake, v }).length === 0);
    });

    step('⑧', '이미지 내용 — 소스 · 개발 도구 · .env 없음 · OCI 라벨 7개 · 크기', (check) => {
      const r = d(['run', '--rm', '--network', 'none', '--pull', 'never', '--entrypoint', 'sh', apiRef, '-c',
        'cd /app; echo env=$(find /app /data /usr/local/bin -name ".env*" -not -path "*/node_modules/*" | wc -l); echo ts=$(find /app -name "*.ts" -not -path "*/node_modules/*" | wc -l); echo tests=$(find /app \\( -name "*.test.*" -o -name test -o -name docs -o -name mockups \\) -not -path "*/node_modules/*" | wc -l); '
        + 'for p in typescript vitest drizzle-kit react react-dom vite esbuild eslint testcontainers @playwright/cli @hey-api/openapi-ts; do [ -e "/app/node_modules/$p" ] && echo "has=$p"; done; '
        + 'echo pkgmgr=$(ls /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn 2>/dev/null | wc -l); echo sql=$(ls packages/db/migrations/*.sql | wc -l); echo journal=$(test -f packages/db/migrations/meta/_journal.json && echo ok); '
        + 'echo scripts=$(ls packages/db/dist/scripts | tr "\\n" ","); echo links=$(ls node_modules/@neodb | tr "\\n" ","); echo node=$(node -v); echo nodeenv=$NODE_ENV; echo owner=$(stat -c %u /app/apps/api/dist/main.js); '
        + 'node -e "import(\'@node-rs/argon2\').then(async (m) => { const h = await m.hash(\'t18-probe\'); console.log(\'argon2=\' + (await m.verify(h, \'t18-probe\'))); })"']);
      const p = kv(r.stdout);
      const has = r.stdout.split(/\r?\n/).filter((l) => l.startsWith('has=')).map((l) => l.slice(4));
      check('api 이미지: .env 파일 0 · .ts 파일 0 · 시험 · 문서 폴더 0', r.code === 0 && p.env === '0' && p.ts === '0' && p.tests === '0', `env=${p.env} ts=${p.ts} tests=${p.tests} ${r.code !== 0 ? tail(r.stderr, 1) : ''}`);
      check('api 이미지: typescript · vitest · drizzle-kit · react · vite · esbuild · eslint 등 없음', has.length === 0, has.join(', '));
      check('api 이미지: 패키지 관리자(npm · npx · corepack · yarn) 없음', p.pkgmgr === '0', p.pkgmgr);
      const sqlCount = JSON.parse(readFileSync(join(root, 'packages/db/migrations/meta/_journal.json'), 'utf8')).entries.length;
      check(`api 이미지: 마이그레이션 SQL ${sqlCount}개 · 기록 파일 · migrate 스크립트(시험 계정 시드 없음)`, p.sql === String(sqlCount) && p.journal === 'ok' && p.scripts === 'migrate.js,seed.js,', `sql=${p.sql} journal=${p.journal} scripts=${p.scripts}`);
      check('api 이미지: workspace 연결 api · db · domain · rules', p.links === 'api,db,domain,rules,', p.links);
      check('api 이미지: Node 26.14.x · NODE_ENV=production · 코드 소유 root(실행 UID가 못 고침) · argon2 네이티브 모듈 동작', /^v26\.14\./.test(p.node ?? '') && p.nodeenv === 'production' && p.owner === '0' && p.argon2 === 'true', `node=${p.node} env=${p.nodeenv} owner=${p.owner} argon2=${p.argon2}`);
      // 이미지의 VOLUME 자리에 tmpfs를 붙여 이름 없는 볼륨이 생기지 않게 한다
      const pgc = d(['run', '--rm', '--network', 'none', '--pull', 'never', '--tmpfs', '/var/lib/postgresql', '--entrypoint', 'sh', pgRef, '-c',
        'echo initdb=$(ls /docker-entrypoint-initdb.d | tr "\\n" ","); echo exec=$(find /docker-entrypoint-initdb.d -type f -perm /111 | wc -l); cr=$(printf "\\r"); echo crlf=$(cat /docker-entrypoint-initdb.d/* /etc/postgresql/postgresql.conf /usr/local/bin/neodb-postgres-entrypoint | grep -c "${cr}$"); echo conf=$(sha256sum /etc/postgresql/postgresql.conf | cut -c1-64); echo gosu=$(command -v gosu | wc -l); postgres --version']);
      const q = kv(pgc.stdout);
      const confSha = sha256(readFileSync(join(root, 'infra/postgres/postgresql.conf'), 'utf8').replace(/\r\n/g, '\n'));
      check('postgres 이미지: 초기화 파일 4개(00 · 10 · 15 · 20) · 실행 권한 없음(소싱) · CRLF 0', q.initdb === '00-neodb-role-secrets.sh,10-roles.sql,15-neodb-role-secrets-unset.sh,20-database.sql,' && q.exec === '0' && q.crlf === '0', `initdb=${q.initdb} exec=${q.exec} crlf=${q.crlf}`);
      check('postgres 이미지: postgresql.conf = 저장소 운영 설정(LF 기준 해시) · PostgreSQL 18', q.conf === confSha && /PostgreSQL\) 18\./.test(pgc.stdout), `conf ${q.conf === confSha ? '같음' : '다름'} ${tail(pgc.stdout, 1)}`);
      check('postgres 이미지: gosu 없음(루트로 시작해 사용자를 바꾸는 길 없음)', q.gosu === '0', q.gosu);
      // T-P1-19 web 이미지: 화면 파일만(소스 맵 · 진입 스크립트 · 기본 사이트 없음) · nginx 1.30 · 설정 · 화면은 root 소유(실행 UID가 못 고침)
      const wr = d(['run', '--rm', '--network', 'none', '--pull', 'never', '--entrypoint', 'sh', webRef, '-c',
        'echo maps=$(find / -xdev -name "*.map" 2>/dev/null | wc -l); echo entry=$(ls /docker-entrypoint.sh /docker-entrypoint.d 2>/dev/null | wc -l); echo confd=$(ls /etc/nginx/conf.d 2>/dev/null | wc -l); echo index=$(test -f /usr/share/nginx/html/index.html && echo ok); echo owner=$(stat -c %u /usr/share/nginx/html/index.html /etc/nginx/nginx.conf | sort -u | tr -d " "); echo node=$(command -v node | wc -l); echo uid=$(id -u); nginx -v 2>&1']);
      const wp = kv(wr.stdout);
      check('web 이미지: 화면 index.html 있음 · 소스 맵 0 · 진입 스크립트 · 기본 사이트 없음 · node 없음', wr.code === 0 && wp.index === 'ok' && wp.maps === '0' && wp.entry === '0' && wp.confd === '0' && wp.node === '0', wr.stdout.trim().replace(/[\r\n]+/g, ' '));
      check('web 이미지: nginx 1.30.x · 실행 UID 101 · 설정 · 화면 root 소유', /nginx\/1\.30\./.test(wr.stdout) && wp.uid === '101' && wp.owner === '0', `uid=${wp.uid} owner=${wp.owner} ${/nginx\/[\d.]+/.exec(wr.stdout)?.[0]}`);
      info.images = {};
      for (const ref of [apiRef, pgRef, webRef, collabRef, workerRef]) {
        const im = inspectImage(exec, root, ref);
        const lv = checkImageLabels(im?.labels, tag);
        check(`${ref}: OCI 라벨 7개 · version = 태그 · ${PLATFORM}`, im && lv.length === 0 && im.platform === PLATFORM, lv.join(' / '));
        info.images[ref] = { id: im?.id, size: im?.size, user: im?.user };
      }
    });

    // T-P1-19 — 사용자 입구 neodb-web(nginx): 설정 · TLS · 화면 · 80 → 443 · 보안 헤더 · 요청 ID · 속도 제한 · 본문 상한 · SSE · WS · 신뢰 프록시 · CSP(브라우저)
    step('⑩', 'neodb-web(nginx) — nginx -t · TLS · 화면 · 80→443 · /api · 보안 헤더 · 요청 ID · 429 · 413 · SSE · WS · 위조 XFF · CSP(Chromium)', (check) => {
      const probeOnApp = (req) => {
        const r = d(['run', '--rm', '--name', `${project}-probe-app-login`, '--network', nets.app, '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
          '--user', '1000:1000', '--pull', 'never', '--entrypoint', 'node', apiRef, '-e', APP_FETCH_JS, Buffer.from(JSON.stringify(req)).toString('base64')]);
        try { return JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch { return { error: tail(r.stderr, 2) }; }
      };
      // T-P6-701 — collab 중단 경우: 이 실행의 erd-collab만 멈췄다가 다시 띄우고 healthy까지 기다린다
      const collab = {
        stop: () => { const r = dc(['stop', 'erd-collab']); return { ok: r.code === 0, detail: r.code === 0 ? '' : `docker compose stop 실패: ${tail(r.stderr, 2)}` }; },
        start: () => {
          const r = dc(['start', 'erd-collab']);
          if (r.code !== 0) return { ok: false, detail: `docker compose start 실패: ${tail(r.stderr, 2)}` };
          const s = waitHealthy(names.collab);
          return { ok: s === 'running healthy', detail: s };
        },
      };
      runEdgeChecks({ d, psql, check, names, ports: { https: edge.NEODB_HTTPS_PORT, http: edge.NEODB_HTTP_PORT }, edge, cert, root, edgeClient, browserProbe, sleep, now: clock, info, oneShotSecret, probeOnApp, collab });
    });
  } catch (e) {
    results.push({ id: '중단', title: interrupt.signal ? `점검 중단(신호 ${interrupt.signal})` : '점검 중단', ok: false, checks: [{ name: '중단 이유', ok: false, detail: scrub(e.message) }] });
    log(`중단: ${scrub(e.message)}`);
  } finally {
    cleaning = true;
    step('⑨', `정리 — docker compose -p ${project} down -v --remove-orphans · 잔여물 0 · 개발 DB 그대로`, (check) => {
      if (started) {
        const down = dc(['down', '-v', '--remove-orphans', '--timeout', '30'], { timeout: 180000 });
        check('down -v 종료 코드 0', down.code === 0, tail(down.stderr, 2));
        d(['rm', '-f', ...['app', 'app-ip', 'app-out', 'data', 'control', 'app-login'].map((l) => `${project}-probe-${l}`)]);
      } else {
        // 띄우지 않았다 — 같은 이름으로 남아 있는 것은 이 실행이 만든 것이 아니므로 지우지 않는다(TP118-01)
        check('down -v를 실행하지 않음 — 이 실행은 띄우지 않았다(같은 이름의 다른 프로젝트 볼륨을 지우지 않는다)', true);
      }
      rmSync(secretsDir, { recursive: true, force: true });
      check('임시 비밀 폴더 지움', !existsSync(secretsDir));
      const left = !started ? {} : {
        컨테이너: d(['ps', '-a', '--filter', `name=^${project}-`, '--format', '{{.Names}}']).stdout.trim(),
        볼륨: d(['volume', 'ls', '--filter', `name=^${project}-`, '--format', '{{.Name}}']).stdout.trim(),
        네트워크: d(['network', 'ls', '--filter', `name=^${project}-`, '--format', '{{.Name}}']).stdout.trim(),
      };
      for (const [kind, v] of Object.entries(left)) check(`시험 프로젝트 ${kind} 잔여물 0`, v === '', v.replace(/\r?\n/g, ', '));
      if (before) {
        const dev = d(['inspect', devContainer, '--format', '{{.Id}} {{.State.Status}} {{.State.StartedAt}}']);
        check(`개발 DB(${devContainer}) 그대로(같은 컨테이너 · 같은 시작 시각)`, (dev.code === 0 ? dev.stdout.trim() : null) === before.dev, before.dev ? '' : '이 PC에 없음');
        const vols = d(['volume', 'ls', '--format', '{{.Name}}']).stdout.trim().split(/\r?\n/).filter(Boolean);
        const netsNow = d(['network', 'ls', '--format', '{{.Name}}']).stdout.trim().split(/\r?\n/).filter(Boolean);
        // 이름 없는 볼륨(64자리 해시)은 다른 작업(다른 worktree의 통합 시험 컨테이너 등)이 수시로 만들고 지운다 — 같은 Docker를 같이 쓰는 PC에서는
        // 이 점검과 무관하게 사라지므로 비교에서 빼고 참고로만 적는다. 이 점검이 지우는 것은 시험 프로젝트 이름의 것뿐이다(위 down -v).
        const named = (list) => list.filter((v) => !/^[0-9a-f]{64}$/.test(v));
        const lostV = named(before.volumes).filter((v) => !vols.includes(v));
        const lostN = before.networks.filter((v) => !netsNow.includes(v));
        const lostAnon = before.volumes.filter((v) => /^[0-9a-f]{64}$/.test(v) && !vols.includes(v)).length;
        if (lostAnon) info.notes.push(`점검하는 동안 이름 없는 볼륨 ${lostAnon}개가 사라졌다 — 이 점검이 만든 것이 아니다(점검 전부터 있던 것, 같은 Docker를 쓰는 다른 작업의 임시 볼륨)`);
        check(`점검 전 이름 있는 볼륨 ${named(before.volumes).length}개 · 네트워크 ${before.networks.length}개가 모두 남아 있음`, lostV.length === 0 && lostN.length === 0, [...lostV, ...lostN].join(', '));
      }
    });
  }
  // 기록 머리말에 들어가는 메타데이터(권한 탐침 원문 · 마운트 목록 · 참고)도 같은 마스킹을 거친다(TP118-15)
  const deep = (v) => (typeof v === 'string' ? scrub(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v);
  return { ok: results.every((r) => r.ok), interrupted: interrupt.signal ?? null, results, info: deep(info) };
}

/** 호스트에서 127.0.0.1:<포트> 접속 시도 — { 포트: 'open' | 오류 코드 } */
export function defaultHostProbe(ports) {
  const js = `const net=require('node:net');const ports=${JSON.stringify(ports)};const out={};let n=ports.length;for(const p of ports){const s=net.connect({host:'127.0.0.1',port:p});const t=setTimeout(()=>{s.destroy();done(p,'timeout')},3000);const done=(p,v)=>{if(out[p])return;out[p]=v;clearTimeout(t);if(--n===0)console.log(JSON.stringify(out))};s.once('connect',()=>{s.destroy();done(p,'open')});s.once('error',e=>done(p,e.code||'error'))}`;
  const r = spawnSync(process.execPath, ['-e', js], { encoding: 'utf8', timeout: 15000 });
  try { return JSON.parse(r.stdout.trim()); } catch { return Object.fromEntries(ports.map((p) => [p, 'probe-failed'])); }
}

/** 기동 점검 결과 → 기록 파일(markdown). 비밀값 · 임시 경로는 넣지 않는다 */
export function formatCheckReport({ ok, results, info }, { when = new Date(), revision = '', command = 'node scripts/prod-compose-check.mjs', docker = '' } = {}) {
  const lines = [];
  const n = results.reduce((a, r) => a + r.checks.length, 0);
  const failed = results.reduce((a, r) => a + r.checks.filter((c) => !c.ok).length, 0);
  lines.push('# 운영 compose 기동 점검(T-P1-18 · T-P1-19)', '');
  lines.push(`- 판정: **${ok ? '통과' : '실패'}** — 확인 ${n}건 · 통과 ${n - failed} · 실패 ${failed}`);
  lines.push(`- 실행: \`${command}\` · ${when.toISOString().slice(0, 19)}Z · 커밋 ${revision || '모름'}${docker ? ` · Docker ${docker}` : ''}`);
  lines.push(`- 대상: 이미지 태그 \`${info.tag}\` · compose \`${info.composeFiles.join(' + ')}\` · 시험 프로젝트 \`${info.project}\`(운영 이름 neodb와 따로)`);
  lines.push(`- 자원 · 설정: ${info.composeFiles.length === 1 ? '운영 값 그대로(덮어쓰기 파일 없음)' : '덮어쓰기 파일로 낮춘 값 — 운영 값은 config 검증만'}`);
  lines.push(`- 비밀 파일 권한 방식: \`NEODB_PERMS_CHECK=${info.permsCheck}\` (마운트에서 본 모드 · UID = ${info.mountPerms ?? '모름'})`);
  if (info.edge) lines.push(`- neodb-web(T-P1-19): 게시 127.0.0.1:${info.edge.https}(443 자리) · :${info.edge.http}(80 자리) · net-app ${info.edge.subnet} · web(신뢰 프록시) ${info.edge.webIp}`);
  if (info.images) for (const [ref, im] of Object.entries(info.images)) lines.push(`- 이미지 \`${ref}\`: ${(Number(im.size) / 1e6).toFixed(0)}MB · 사용자 ${im.user} · ${String(im.id).slice(0, 19)}…`);
  lines.push('', '| # | 항목 | 결과 | 확인 수 |', '|---|---|---|---|');
  for (const r of results) lines.push(`| ${r.id} | ${r.title} | ${r.ok ? '통과' : '**실패**'} | ${r.checks.filter((c) => c.ok).length}/${r.checks.length} |`);
  for (const r of results) {
    lines.push('', `## ${r.id} ${r.title}`, '');
    for (const c of r.checks) lines.push(`- ${c.ok ? '통과' : '**실패**'} — ${c.name}${c.detail ? ` \`${String(c.detail).replace(/`/g, "'").slice(0, 300)}\`` : ''}`);
  }
  if (info.notes?.length) { lines.push('', '## 참고', ''); for (const note of info.notes) lines.push(`- ${note}`); }
  lines.push('');
  return lines.join('\n');
}
