// 오프라인 설치 묶음 neodb-<버전>.tar(T-P1-15a — 인프라 03 §11.2 · §14 I-08 · §17.3)를 만드는 쪽.
// docker · git · openssl은 주입받은 실행기(exec)로만 부른다 — CLI(scripts/release-bundle.mjs)는 realExec을, 시험은 가짜 실행기를 넣는다.
// tar는 외부 프로그램 없이 여기서 쓴다(ustar — GNU tar · busybox tar · bsdtar 모두 읽는다). 설치는 infra/neodb.sh install.
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

/**
 * 묶음에 들어가는 이미지(03 §5.0 — 6종). required = 지금 compose가 쓰는 것(없으면 묶음 실패).
 * 아직 이미지가 없는 것은 목록에 ‘없음 — <after> 뒤’로 적고 묶음 만들기를 실패시키지 않는다.
 */
export const BUNDLE_IMAGES = [
  { name: 'neodb/web', required: true },
  { name: 'neodb/api', required: true },
  { name: 'neodb/postgres', required: true },
  // T-P6-701 — compose가 쓴다(erd-collab · job-worker · worker-install). 렌더러(Chromium · 한글 글꼴 Noto CJK)는 job-worker 이미지 안(01 §13.7 · F-1024)
  { name: 'neodb/erd-collab', required: true },
  { name: 'neodb/job-worker', required: true, note: '렌더러(Chromium · 한글 글꼴)가 이 이미지에 들어간다(01 §13.7)' },
  // T-P1-15b · T-P6-703 — compose의 backup 서비스(일시)가 쓴다. pgBackRest 설정 사본은 INSTALL_FILES(install/backup/pgbackrest.conf)
  { name: 'neodb/backup', required: true, note: 'DB 백업(pgBackRest) · 파일 스냅샷(rsync + manifest) · 복원(neodb.sh backup · restore)' },
];
/** 설치 파일 — [저장소 경로, 묶음 안 경로] */
export const INSTALL_FILES = [
  ['infra/compose.prod.yml', 'install/compose.prod.yml'],
  ['infra/neodb.sh', 'install/neodb.sh'],
  ['infra/.env.example', 'install/.env.example'],
  ['infra/nginx/nginx.conf', 'install/nginx/nginx.conf'],
  ['infra/nginx/neodb/proxy-api.conf', 'install/nginx/neodb/proxy-api.conf'],
  ['infra/nginx/neodb/security-headers.conf', 'install/nginx/neodb/security-headers.conf'],
  // T-P6-704 — 점검 페이지(이미지 /usr/share/nginx/maintenance)와 그 응답 헤더 조각의 참고 사본
  ['infra/nginx/neodb/maintenance-headers.conf', 'install/nginx/neodb/maintenance-headers.conf'],
  ['infra/nginx/maintenance/maintenance.html', 'install/nginx/maintenance/maintenance.html'],
  ['infra/postgres/postgresql.conf', 'install/postgres/postgresql.conf'],
  // T-P6-703 — 이미지 안 설정(neodb/postgres · neodb/backup)과 같은 참고 사본(SHA256SUMS 대상). 고치려면 이미지를 다시 만든다
  ['infra/docker/backup/pgbackrest.conf', 'install/backup/pgbackrest.conf'],
];
/** 비밀 파일 도구 — neodb.sh install이 neodb/api 이미지의 node로 돌린다(prod-secrets 방식 재사용, 운영 서버에 Node가 없어도 된다) */
export const TOOL_FILES = ['scripts/prod-secrets.mjs', 'scripts/prod-lib.mjs', 'scripts/prod-run-lib.mjs', 'scripts/prod-edge-lib.mjs'];
/** 문서(저장소에 쓴 고정 문서) */
export const DOC_FILES = [['infra/release/INSTALL.md', 'docs/INSTALL.md'], ['infra/release/UPGRADE.md', 'docs/UPGRADE.md'], ['infra/release/NOTICE.md', 'docs/NOTICE.md']];
/** 운영 시드 — 시험 계정 시드(seed-test)는 넣지 않는다(역할 지시서: 개발 · 시험 시드와 운영 시드를 섞지 않는다) */
export const SEED_FILES = [['packages/db/src/scripts/seed.ts', 'db/seed/seed.ts']];
/** 아직 없는 시드(03 §11.2) */
export const SEEDS_PENDING = ['공통표준 판', '기본 타입 매핑', 'DBMS 예약어'];
export const SIGN_KEY_ENV = 'NEODB_SIGN_KEY';
export const SUMS_FILE = 'SHA256SUMS';
export const SIG_FILE = 'SHA256SUMS.sig';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const tail = (s, n = 3) => String(s ?? '').trim().split(/\r?\n/).slice(-n).join(' ⏎ ');
/** 글 파일은 체크아웃(core.autocrlf)과 무관하게 LF로 넣는다 — CRLF면 sh 첫 줄이 깨지고 해시가 PC마다 달라진다(T-P1-19 병합 보완 교훈) */
export const toLf = (buf) => Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');

/** 묶음 판 = 루트 package.json 판 + 짧은 커밋(+ 수정 중이면 -dirty) */
export function bundleVersion(version, shortRev, dirty) {
  if (!/^\d+\.\d+\.\d+$/.test(String(version))) throw new Error(`package.json 판이 주.부.수정 꼴이 아닙니다: ${version}`);
  if (!/^[0-9a-f]{7,12}$/.test(String(shortRev))) throw new Error(`짧은 커밋 값이 이상합니다: ${shortRev}`);
  return `${version}-${shortRev}${dirty ? '-dirty' : ''}`;
}

// ─────────────────────────────────────────── 마이그레이션 ───────────────────────────────────

/** SQL에서 주석을 뺀다(-- 줄 주석 · /* *\/ 블록) — 문자열 안의 -- 는 드물어 무시한다(판정은 보수적으로 ‘있음’ 쪽) */
const stripSql = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const DESTRUCTIVE = [
  [/\bDROP\s+TABLE\b/i, 'DROP TABLE'],
  [/\bDROP\s+SCHEMA\b/i, 'DROP SCHEMA'],
  [/\bDROP\s+COLUMN\b/i, 'DROP COLUMN'],
  [/\bDROP\s+MATERIALIZED\s+VIEW\b/i, 'DROP MATERIALIZED VIEW'],
  [/\bTRUNCATE\b/i, 'TRUNCATE'],
  [/\bDELETE\s+FROM\b/i, 'DELETE FROM'],
  [/\bALTER\s+COLUMN\s+[\w"]+\s+(?:SET\s+DATA\s+)?TYPE\b/i, 'ALTER COLUMN … TYPE'],
];
/** 데이터를 잃는(되돌릴 수 없는) 문 — 이름 바꾸기 · 권한 · 함수는 들지 않는다 */
export function destructiveOps(sql) {
  const body = stripSql(String(sql));
  return DESTRUCTIVE.filter(([re]) => re.test(body)).map(([, label]) => label);
}

/** 정방향 마이그레이션 목록(drizzle 기록 순서) — 파일 · 해시 · 되돌릴 수 없는 변경 · 사람이 쓰는 되돌리기 파일 */
export function migrationsInfo(root) {
  const dir = join(root, 'packages/db/migrations');
  const journal = JSON.parse(readFileSync(join(dir, 'meta/_journal.json'), 'utf8'));
  const rollbackDir = join(root, 'packages/db/rollback');
  const rollbacks = existsSync(rollbackDir) ? readdirSync(rollbackDir) : [];
  return journal.entries.map((e) => {
    const file = `${e.tag}.sql`;
    const data = toLf(readFileSync(join(dir, file)));
    const ops = destructiveOps(data.toString('utf8'));
    const num = e.tag.split('_')[0];
    const down = rollbacks.find((f) => f.startsWith(`${num}-down`)) ?? null;
    return { idx: e.idx, tag: e.tag, file: `db/migrations/${file}`, sha256: sha256(data), irreversible: ops.length > 0, destructive: ops, rollback: down ? `db/rollback/${down}` : null };
  });
}

// ─────────────────────────────────────────── tar(ustar) ─────────────────────────────────────

const BLOCK = 512;
function octal(n, width) {
  const s = Math.floor(n).toString(8);
  if (s.length > width - 1) throw new Error(`tar 값이 너무 큽니다(${n})`);
  return `${s.padStart(width - 1, '0')}\0`;
}
/** 경로 → ustar name(100) · prefix(155) */
function splitPath(p) {
  if (Buffer.byteLength(p) <= 100) return { name: p, prefix: '' };
  const i = p.lastIndexOf('/', p.length - 2);
  for (let k = i; k > 0; k = p.lastIndexOf('/', k - 1)) {
    const prefix = p.slice(0, k);
    const name = p.slice(k + 1);
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) return { name, prefix };
  }
  throw new Error(`tar 경로가 너무 깁니다: ${p}`);
}
export function tarHeader({ path, size = 0, mode = 0o644, mtime = 0, type = '0', linkname = '' }) {
  const h = Buffer.alloc(BLOCK, 0);
  const { name, prefix } = splitPath(path);
  h.write(name, 0, 100, 'utf8');
  h.write(octal(mode, 8), 100, 8, 'ascii');
  h.write(octal(0, 8), 108, 8, 'ascii');
  h.write(octal(0, 8), 116, 8, 'ascii');
  h.write(octal(size, 12), 124, 12, 'ascii');
  h.write(octal(mtime, 12), 136, 12, 'ascii');
  h.write('        ', 148, 8, 'ascii');
  h.write(type, 156, 1, 'ascii');
  if (linkname) h.write(linkname, 157, 100, 'utf8');
  h.write('ustar\0', 257, 6, 'ascii');
  h.write('00', 263, 2, 'ascii');
  h.write('root', 265, 32, 'ascii');
  h.write('root', 297, 32, 'ascii');
  h.write(prefix, 345, 155, 'utf8');
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return h;
}

/** 폴더(srcDir)를 top/ 아래로 담은 tar를 쓴다 — 이름 순서 고정 · mtime 고정(같은 내용 = 같은 바이트) */
export function writeTarDir(outFile, srcDir, top, { mtime = 0 } = {}) {
  const fd = openSync(outFile, 'w');
  const buf = Buffer.alloc(1024 * 1024);
  try {
    // top이 ''이면 폴더 안 항목을 tar 맨 위에 둔다(docker save 꼴)
    const walk = (dir, rel) => {
      if (rel) writeSync(fd, tarHeader({ path: `${rel}/`, mode: 0o755, mtime, type: '5' }));
      for (const name of readdirSync(dir).sort()) {
        const abs = join(dir, name);
        const r = rel ? `${rel}/${name}` : name;
        const st = statSync(abs);
        if (st.isDirectory()) { walk(abs, r); continue; }
        const mode = name.endsWith('.sh') ? 0o755 : 0o644;
        writeSync(fd, tarHeader({ path: r, size: st.size, mode, mtime }));
        const src = openSync(abs, 'r');
        try {
          let n;
          while ((n = readSync(src, buf, 0, buf.length, null)) > 0) writeSync(fd, buf, 0, n);
        } finally { closeSync(src); }
        const pad = (BLOCK - (st.size % BLOCK)) % BLOCK;
        if (pad) writeSync(fd, Buffer.alloc(pad));
      }
    };
    walk(srcDir, top);
    writeSync(fd, Buffer.alloc(BLOCK * 2));
  } finally { closeSync(fd); }
}

/** tar 목록(경로 · 종류 · 크기 · 자료 위치) — pax(x) 경로와 GNU 긴 이름(L)을 따른다 */
export function readTarIndex(file) {
  const fd = openSync(file, 'r');
  const out = [];
  try {
    const h = Buffer.alloc(BLOCK);
    let pos = 0;
    let nextPath = null;
    for (;;) {
      if (readSync(fd, h, 0, BLOCK, pos) < BLOCK) break;
      if (h.every((b) => b === 0)) break;
      const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
      const sizeField = h.subarray(124, 136);
      const size = sizeField[0] & 0x80 ? Number(sizeField.subarray(1).readBigUInt64BE(3)) : parseInt(str(124, 136).trim() || '0', 8);
      const type = String.fromCharCode(h[156] || 48);
      const prefix = str(345, 500);
      const name = prefix ? `${prefix}/${str(0, 100)}` : str(0, 100);
      const dataAt = pos + BLOCK;
      if (type === 'x' || type === 'L') {
        const d = Buffer.alloc(size);
        readSync(fd, d, 0, size, dataAt);
        if (type === 'L') nextPath = d.toString('utf8').replace(/\0.*$/s, '');
        else { const m = /\d+ path=([^\n]*)\n/.exec(d.toString('utf8')); if (m) nextPath = m[1]; }
      } else if (type !== 'g') {
        out.push({ path: nextPath ?? name, type, size, offset: dataAt });
        nextPath = null;
      }
      pos = dataAt + Math.ceil(size / BLOCK) * BLOCK;
    }
  } finally { closeSync(fd); }
  return out;
}
export function readTarEntry(file, entry) {
  const fd = openSync(file, 'r');
  try { const d = Buffer.alloc(entry.size); readSync(fd, d, 0, entry.size, entry.offset); return d; } finally { closeSync(fd); }
}

/**
 * docker save 결과에서 다이제스트 두 가지를 읽는다 — 이미지 설정(manifest.json Config) · 매니페스트(index.json).
 * 불러온 뒤 `docker image inspect .Id`는 이미지 저장 방식에 따라 둘 중 하나다(containerd 저장소 = 매니페스트, 예전 저장소 = 설정).
 */
export function saveDigests(tarFile) {
  const idx = readTarIndex(tarFile);
  const get = (p) => { const e = idx.find((x) => x.path === p || x.path === `./${p}`); return e ? JSON.parse(readTarEntry(tarFile, e).toString('utf8')) : null; };
  const manifest = get('manifest.json');
  const index = get('index.json');
  const cfg = manifest?.[0]?.Config ?? '';
  const configDigest = /([0-9a-f]{64})(?:\.json)?$/.exec(cfg)?.[1];
  const manifestDigest = index?.manifests?.[0]?.digest ?? null;
  if (!configDigest) throw new Error(`${basename(tarFile)}: docker save 결과에 manifest.json Config가 없습니다`);
  return { configDigest: `sha256:${configDigest}`, manifestDigest, repoTags: manifest[0].RepoTags ?? [] };
}

// ─────────────────────────────────────────── 해시 · 서명 ────────────────────────────────────

/** 폴더 안 모든 파일(SHA256SUMS · 서명 파일 제외)의 `sha256sum -c` 꼴 목록 — 경로는 / 구분 · 이름 순 */
export function sumsOf(dir) {
  const files = [];
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const abs = join(d, name);
      if (statSync(abs).isDirectory()) walk(abs);
      else files.push(relative(dir, abs).split(sep).join('/'));
    }
  };
  walk(dir);
  const lines = [];
  for (const f of files.filter((x) => x !== SUMS_FILE && x !== SIG_FILE).sort()) lines.push(`${hashFile(join(dir, f))}  ${f}`);
  return lines;
}
export function hashFile(file) {
  const h = createHash('sha256');
  const fd = openSync(file, 'r');
  const buf = Buffer.alloc(1024 * 1024);
  try { let n; while ((n = readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); } finally { closeSync(fd); }
  return h.digest('hex');
}

/**
 * 서명 자리(03 §11.2 ‘기관 요구 시’ · §17.3 — 방식은 D-8 결정 전). 환경 변수 NEODB_SIGN_KEY에 개인 키(PEM) 경로가 있으면
 * openssl로 SHA256SUMS에 서명해 SHA256SUMS.sig를 만들고, 없으면 ‘서명 없음’으로 적는다. 키를 만들거나 저장소에 두지 않는다.
 */
export function signaturePlan(env = process.env) {
  const key = env[SIGN_KEY_ENV];
  if (!key) return { status: 'unsigned', reason: `서명 없음 — ${SIGN_KEY_ENV}(서명 개인 키 경로)를 주지 않음. 서명 방식 · 키 관리는 D-8 결정 전` };
  if (!existsSync(key)) throw new Error(`${SIGN_KEY_ENV}가 가리키는 키 파일이 없습니다`);
  return { status: 'signed', file: SIG_FILE, algorithm: 'openssl dgst -sha256 -sign(개인 키 PEM) — 검증: openssl dgst -sha256 -verify <공개 키> -signature SHA256SUMS.sig SHA256SUMS' };
}
/** signaturePlan이 signed일 때만 SHA256SUMS에 서명한다 */
export function signSums({ exec, dir, env = process.env }) {
  const plan = signaturePlan(env);
  if (plan.status !== 'signed') return plan;
  const key = env[SIGN_KEY_ENV];
  const r = exec('openssl', ['dgst', '-sha256', '-sign', key, '-out', join(dir, SIG_FILE), join(dir, SUMS_FILE)], { env: { ...env, MSYS_NO_PATHCONV: '1' } });
  if (r.code !== 0 || !existsSync(join(dir, SIG_FILE))) throw new Error(`서명 실패(openssl ${r.code}): ${tail(r.stderr, 2)}`);
  return plan;
}

// ─────────────────────────────────────────── 묶음 만들기 ────────────────────────────────────

function inspect(exec, root, ref) {
  const r = exec('docker', ['image', 'inspect', ref], { cwd: root });
  if (r.code !== 0) return null;
  const j = JSON.parse(r.stdout)[0];
  return { id: j.Id, platform: `${j.Os}/${j.Architecture}`, size: j.Size, labels: j.Config?.Labels ?? {} };
}

/**
 * 묶음 neodb-<판>.tar를 만든다. 입력: 이미지 목록(prod-images.mjs의 images.json — 태그 · 이미지 ID · SBOM · 스캔) 또는 태그.
 * 결과 폴더(outDir)에 neodb-<판>.tar · neodb-<판>.tar.sha256. 돌려주는 값 = { ok, problems, warnings, version, file, size, manifest, sums }.
 * 필수 이미지(web · api · postgres)가 없거나 목록의 이미지 ID와 다르면 실패. 아직 없는 이미지는 ‘없음 — … 뒤’로 적고 계속한다.
 */
export function buildBundle({ exec, root, outDir, imagesList = null, imagesDir = null, tag = null, sbom = null, env = process.env, now = new Date(), log = () => {} }) {
  const problems = [];
  const warnings = [];
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const shortRev = exec('git', ['rev-parse', '--short=7', 'HEAD'], { cwd: root });
  const fullRev = exec('git', ['rev-parse', 'HEAD'], { cwd: root });
  const st = exec('git', ['status', '--porcelain'], { cwd: root });
  if (shortRev.code !== 0 || fullRev.code !== 0) throw new Error(`git 커밋을 읽지 못했습니다: ${tail(shortRev.stderr, 1)}`);
  const dirty = st.code === 0 ? st.stdout.trim() !== '' : true;
  const version = bundleVersion(pkg.version, shortRev.stdout.trim(), dirty);
  if (dirty) warnings.push('작업 트리에 커밋하지 않은 변경이 있습니다 — 판에 -dirty를 붙였습니다(출고용 묶음은 깨끗한 커밋에서)');
  const imageTag = imagesList?.tag ?? tag;
  if (!imageTag) throw new Error('이미지 태그를 모릅니다 — --images <images.json>(prod-images.mjs 결과) 또는 --tag <태그>');
  const top = `neodb-${version}`;
  mkdirSync(outDir, { recursive: true });
  const stage = join(outDir, top);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(join(stage, 'images'), { recursive: true });
  const file = join(outDir, `${top}.tar`);
  const createdAt = `${now.toISOString().slice(0, 19)}Z`;
  try {
    return fill();
  } catch (e) { rmSync(stage, { recursive: true, force: true }); throw e; }

  function fill() {
  const manifest = {
    schema: 1, product: 'NeoDB', version, packageVersion: pkg.version, revision: fullRev.stdout.trim(), dirty, createdAt, imageTag,
    platform: 'linux/amd64', images: [], missingImages: [], renderer: null, prerequisites: {
      docker: '기관 제공 전제 — Docker Engine 29 이상 · Docker Compose v2(5.x) · sha256sum · tar · openssl(서명 확인 때). 엔진 · Compose 오프라인 패키지는 묶음에 넣지 않았다',
      internalCA: '기관 제공 — TLS 인증서(내부 CA 체인 포함 PEM)를 비밀 폴더 neodb-tls-cert · neodb-tls-key로 둔다',
    },
    migrations: [], seeds: { files: [], pending: SEEDS_PENDING.map((s) => `${s} — 없음(해당 작업 뒤)`) },
    lockfile: { file: 'package-lock.json', sha256: existsSync(join(root, 'package-lock.json')) ? sha256(readFileSync(join(root, 'package-lock.json'))) : null },
    sbom: [], scan: null, signature: null, warnings,
  };

  // 1) 이미지 — docker save · 다이제스트
  const digests = [];
  for (const im of BUNDLE_IMAGES) {
    const ref = `${im.name}:${imageTag}`;
    const info = inspect(exec, root, ref);
    if (!info) {
      if (im.required) problems.push(`${ref}: 이미지가 없습니다 — node scripts/prod-images.mjs 먼저`);
      else manifest.missingImages.push({ name: im.name, status: `없음 — ${im.after} 뒤`, ...(im.note ? { note: im.note } : {}) });
      continue;
    }
    const listed = imagesList?.images?.find((x) => x.name === im.name);
    if (imagesList && listed && listed.id !== info.id) { problems.push(`${ref}: 이미지 ID가 목록(images.json)과 다릅니다 — 다시 빌드됐습니다(목록 ${listed.id.slice(0, 19)}… · 지금 ${info.id.slice(0, 19)}…)`); continue; }
    if (info.platform !== manifest.platform) problems.push(`${ref}: 플랫폼이 ${manifest.platform}이 아닙니다(${info.platform})`);
    const rev = info.labels['org.opencontainers.image.revision'];
    if (rev && rev !== manifest.revision) warnings.push(`${ref}: 이미지 커밋(${rev.slice(0, 7)})이 묶음 커밋(${manifest.revision.slice(0, 7)})과 다릅니다`);
    const out = `images/${im.name.replace('/', '-')}_${imageTag}.tar`;
    log(`docker save ${ref} → ${out}`);
    const s = exec('docker', ['save', '-o', join(stage, out), ref], { cwd: root });
    if (s.code !== 0 || !existsSync(join(stage, out))) { problems.push(`${ref}: docker save 실패(${s.code}) — ${tail(s.stderr, 2)}`); continue; }
    const d = saveDigests(join(stage, out));
    if (!d.repoTags.includes(ref) && !d.repoTags.includes(`docker.io/${ref}`)) problems.push(`${out}: 저장한 tar의 태그가 ${ref}가 아닙니다(${d.repoTags.join(', ')})`);
    if (info.id !== d.configDigest && info.id !== d.manifestDigest) problems.push(`${ref}: 저장한 tar의 다이제스트가 이미지 ID와 다릅니다`);
    const size = statSync(join(stage, out)).size;
    manifest.images.push({ name: im.name, ref, status: '포함', file: out, bytes: size, imageId: info.id, configDigest: d.configDigest, manifestDigest: d.manifestDigest,
      platform: info.platform, revision: rev ?? null });
    digests.push(`${ref} ${d.configDigest} ${d.manifestDigest ?? '-'} ${out} ${info.platform}`);
  }
  const jw = manifest.missingImages.find((m) => m.name === 'neodb/job-worker');
  manifest.renderer = jw ? { status: '렌더러 작업 뒤', note: 'Chromium · 한글 글꼴은 neodb/job-worker 이미지에 들어간다 — 이미지가 아직 없다(01 §13.7)' } : { status: '포함', image: 'neodb/job-worker', note: 'Debian chromium(CHROMIUM_PATH=/usr/bin/chromium) · 한글 글꼴 fonts-noto-cjk — 이미지 안(오프라인 설치에 따로 받을 것 없음, F-1024)' };
  writeFileSync(join(stage, 'images/DIGESTS'), `# <이미지> <설정 다이제스트> <매니페스트 다이제스트> <파일> <플랫폼> — neodb.sh install이 compose 이미지 · tar 태그와 맞춰 보고, 모두 불러온 뒤 image inspect .Id · 플랫폼과 대조한다\n${digests.join('\n')}\n`);

  // 2) 설치 파일 · 비밀 도구 · 문서 · 시드 · 마이그레이션 — 글 파일은 LF로
  const copyText = (src, dst) => {
    const abs = join(root, src);
    if (!existsSync(abs)) { problems.push(`${src}: 파일이 없습니다`); return; }
    mkdirSync(join(stage, dst, '..'), { recursive: true });
    writeFileSync(join(stage, dst), toLf(readFileSync(abs)));
  };
  for (const [src, dst] of INSTALL_FILES) copyText(src, dst);
  for (const src of TOOL_FILES) copyText(src, `tools/${src}`);
  for (const [src, dst] of DOC_FILES) copyText(src, dst);
  for (const [src, dst] of SEED_FILES) { copyText(src, dst); manifest.seeds.files.push({ file: dst, source: src, run: 'neodb/api 이미지의 packages/db/dist/scripts/seed.js(최초 관리자 — neodb.sh admin-bootstrap 작업 뒤)' }); }
  manifest.migrations = migrationsInfo(root);
  for (const m of manifest.migrations) copyText(`packages/db/migrations/${basename(m.file)}`, m.file);
  copyText('packages/db/migrations/meta/_journal.json', 'db/migrations/meta/_journal.json');
  for (const m of manifest.migrations) if (m.rollback) copyText(`packages/db/rollback/${basename(m.rollback)}`, m.rollback);

  // 3) SBOM · 스캔(prod-images 결과를 그대로 첨부 — 고위험 해소는 Q-8 사람 결정 대기)
  const sbomList = sbom ?? imagesList?.sbom ?? [];
  for (const s of sbomList) {
    const src = join(imagesDir ?? '', s.path);
    if (!imagesDir || !existsSync(src)) { warnings.push(`SBOM ${s.path}: 파일을 찾지 못해 넣지 않았습니다`); continue; }
    mkdirSync(join(stage, 'docs/sbom'), { recursive: true });
    copyFileSync(src, join(stage, 'docs', s.path));
    manifest.sbom.push({ image: s.image, file: `docs/${s.path}`, format: s.format, components: s.components, sha256: s.sha256 });
  }
  if (!manifest.sbom.length) warnings.push('SBOM 없음 — prod-images.mjs 결과(images.json · sbom/)가 없거나 --sbom을 주지 않음');
  const scan = imagesList?.scan;
  if (scan?.status === 'done') {
    mkdirSync(join(stage, 'docs/scan'), { recursive: true });
    for (const r of scan.results) { const src = join(imagesDir ?? '', r.path); if (existsSync(src)) copyFileSync(src, join(stage, 'docs', r.path)); }
    manifest.scan = { status: 'done', highOrCritical: scan.highOrCritical, results: scan.results.map((r) => ({ image: r.image, file: `docs/${r.path}`, counts: r.counts, highOrCritical: r.highOrCritical })), note: '고위험 해소는 Q-8 사람 결정 대기 — 결과만 첨부' };
  } else manifest.scan = { status: 'not-run', reason: scan?.reason ?? '이미지 스캔 결과가 없음(prod-images.mjs --scan)' };

  // 4) 서명 자리 → 명세 · 요약 문서 → 해시 목록 → 서명 → tar
  manifest.signature = signaturePlan(env);
  if (manifest.signature.status === 'unsigned') writeFileSync(join(stage, 'SIGNATURE-NONE.txt'), `${manifest.signature.reason}\n`);
  writeFileSync(join(stage, 'release-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(stage, 'docs/RELEASE.md'), releaseDoc(manifest));
  const sums = sumsOf(stage);
  writeFileSync(join(stage, SUMS_FILE), `${sums.join('\n')}\n`);
  signSums({ exec, dir: stage, env });
  // 목록 밖 파일은 SHA256SUMS · SHA256SUMS.sig뿐 — neodb.sh는 그 밖의 목록 밖 파일이 있으면 거부한다
  if (problems.length) { rmSync(stage, { recursive: true, force: true }); return { ok: false, problems, warnings, version, manifest }; }
  log(`tar ${basename(file)}`);
  writeTarDir(file, stage, top, { mtime: Math.floor(now.getTime() / 1000) });
  rmSync(stage, { recursive: true, force: true });
  const digest = hashFile(file);
  writeFileSync(`${file}.sha256`, `${digest}  ${basename(file)}\n`);
  return { ok: true, problems, warnings, version, file, size: statSync(file).size, sha256: digest, manifest, sums };
  }
}

/** docs/RELEASE.md — 묶음 내용 요약(사람이 반입 검사 때 본다) */
export function releaseDoc(m) {
  const L = [`# NeoDB ${m.version} 설치 묶음`, '', `- 커밋 ${m.revision}${m.dirty ? ' (커밋하지 않은 변경 포함 — 출고용 아님)' : ''} · 만든 때 ${m.createdAt} · 이미지 태그 \`${m.imageTag}\` · 플랫폼 ${m.platform}`,
    `- 무결성: \`SHA256SUMS\`(묶음 안 모든 파일) · 서명 ${m.signature?.status === 'signed' ? '있음(SHA256SUMS.sig)' : '없음 — D-8 결정 전'}`, '', '## 이미지', '', '| 이미지 | 상태 | 파일 | 설정 다이제스트 |', '|---|---|---|---|'];
  for (const i of m.images) L.push(`| \`${i.ref}\` | 포함 | \`${i.file}\` | \`${i.configDigest}\` |`);
  for (const i of m.missingImages) L.push(`| \`${i.name}\` | ${i.status} | — | — |`);
  L.push('', `- 렌더러(Chromium · 한글 글꼴): ${m.renderer?.status}`, '', '## DB 마이그레이션(정방향)', '', '| 순서 | 파일 | 되돌릴 수 없는 변경 | 되돌리기 파일 |', '|---|---|---|---|');
  for (const g of m.migrations) L.push(`| ${g.idx} | \`${g.file}\` | ${g.irreversible ? `**있음** — ${g.destructive.join(', ')}` : '없음'} | ${g.rollback ? `\`${g.rollback}\`` : '—'} |`);
  L.push('', '## 시드', '', ...m.seeds.files.map((s) => `- \`${s.file}\` — ${s.run}`), ...m.seeds.pending.map((s) => `- ${s}`));
  L.push('', '## SBOM · 이미지 스캔', '', m.sbom.length ? m.sbom.map((s) => `- \`${s.file}\` (${s.format}, 구성 요소 ${s.components})`).join('\n') : '- SBOM 없음',
    m.scan?.status === 'done' ? `- 스캔: 고위험(High + Critical) ${m.scan.highOrCritical} — ${m.scan.note}` : `- 스캔: 미실행 — ${m.scan?.reason}`);
  L.push('', '## 전제', '', `- ${m.prerequisites.docker}`, `- ${m.prerequisites.internalCA}`, `- 잠금 파일 package-lock.json sha256 ${m.lockfile.sha256 ?? '없음'}`);
  if (m.warnings.length) L.push('', '## 경고', '', ...m.warnings.map((w) => `- ${w}`));
  return `${L.join('\n')}\n`;
}
