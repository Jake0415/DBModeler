// 운영 compose · 이미지(T-P1-18 — 인프라 03 §5 · §14 I-01 · I-04)의 정책 표와 순수 판정 함수.
// docker를 부르지 않는다 — 부르는 쪽은 scripts/prod-run-lib.mjs(실행기 주입), 시험은 scripts/test/compose-prod.test.ts.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

/** 이미지 태그 `<주.부.수정>-b<빌드일>`(03 §5.0) — `latest`는 쓰지 않는다 */
export const TAG_RE = /^\d+\.\d+\.\d+-b\d{8}$/;

/** OCI 라벨 7개(03 §5.0의 title · description · version · revision · vendor + created · source) */
export const OCI_LABELS = ['title', 'description', 'version', 'revision', 'created', 'source', 'vendor'].map((k) => `org.opencontainers.image.${k}`);

/** DB 역할 → 비밀 파일 이름. plain = 그 역할로 접속하는 쪽이 읽는 평문, scram = postgres 초기화가 읽는 SCRAM-SHA-256 검증값(F-147) */
export const DB_SECRETS = {
  super: { plain: 'neodb-secret-db-super' },
  owner: { plain: 'neodb-secret-db-owner', scram: 'neodb-secret-db-owner-scram' },
  app: { plain: 'neodb-secret-db-app', scram: 'neodb-secret-db-app-scram' },
  ro: { plain: 'neodb-secret-db-ro', scram: 'neodb-secret-db-ro-scram' },
  backup: { plain: 'neodb-secret-db-backup', scram: 'neodb-secret-db-backup-scram' },
};

/**
 * 운영 compose 정책 표 — 03 §5.1(네트워크 소속) · §5.2(자원 · 재시작 · 상태 확인) · 03:159 ~ 161(비루트 · 읽기 전용 · 권한 제거 · 로그).
 * 이름의 `<project>`는 compose 프로젝트 이름(운영 = neodb)으로 바꿔 읽는다.
 */
export const PROD_POLICY = {
  project: 'neodb',
  networks: {
    // edge는 neodb-web(T-P1-19)이 붙기 전까지 쓰는 서비스가 없다 — compose config는 쓰지 않는 네트워크를 결과에서 뺀다
    'neodb-net-edge': { internal: false, unusedOk: true },
    'neodb-net-app': { internal: true },
    'neodb-net-data': { internal: true },
  },
  volumes: ['neodb-pgdata', 'neodb-files'],
  services: {
    postgres: {
      image: 'neodb/postgres', containerName: '<project>-postgres', networks: ['neodb-net-data'], user: '999:999',
      cpus: 3, memory: 12 * GIB, restart: 'always', health: 'pg_isready', replicas: 1,
      secrets: ['neodb-secret-db-super', 'neodb-secret-db-owner-scram', 'neodb-secret-db-app-scram', 'neodb-secret-db-ro-scram', 'neodb-secret-db-backup-scram'],
      volumes: { 'neodb-pgdata': '/var/lib/postgresql' }, tmpfs: ['/tmp', '/var/run/postgresql'], dependsOn: {},
    },
    'db-migrate': {
      image: 'neodb/api', containerName: '<project>-db-migrate', networks: ['neodb-net-data'], user: '1000:1000',
      cpusMax: 1, memoryMax: 1 * GIB, restart: 'no', health: null, replicas: 1,
      secrets: ['neodb-secret-db-owner'], volumes: {}, tmpfs: ['/tmp'], dependsOn: { postgres: 'service_healthy' },
    },
    api: {
      image: 'neodb/api', containerName: null, networks: ['neodb-net-app', 'neodb-net-data'], user: '1000:1000',
      cpus: 1, memory: 1 * GIB, restart: 'always', health: '/readyz', replicas: 2,
      secrets: ['neodb-secret-db-app'], volumes: { 'neodb-files': '/data/files' }, tmpfs: ['/tmp'],
      dependsOn: { postgres: 'service_healthy', 'db-migrate': 'service_completed_successfully' },
    },
  },
  logging: { driver: 'local', 'max-size': '100m', 'max-file': '10' },
};

/** 환경 변수 이름이 비밀값 자리로 보이는가 — `_FILE`로 끝나고 값이 /run/secrets 경로면 비밀이 아니라 파일 위치다 */
const SECRET_ENV_RE = /PASSWORD|PASSWD|SECRET|TOKEN|DATABASE_(OWNER_)?URL|PRIVATE_KEY|PGPASS/i;

const asArray = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

/** compose가 내는 크기 값(숫자 · "1073741824" · "1g")을 바이트로 */
export function toBytes(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return v;
  const m = /^(\d+(?:\.\d+)?)\s*([kmg]?)(?:i?b)?$/i.exec(String(v).trim());
  if (!m) return null;
  const unit = { '': 1, k: 1024, m: MIB, g: GIB }[m[2].toLowerCase()];
  return Math.round(Number(m[1]) * unit);
}

/**
 * `docker compose config --format json` 결과를 정책 표로 검사한다. 돌려주는 값 = 어긴 것 목록(비면 통과).
 * 표에 없는 서비스 · 네트워크도 어긴 것으로 센다(새 서비스는 정책 표에 먼저 올린다).
 */
export function checkComposePolicy(config, policy = PROD_POLICY) {
  const out = [];
  const bad = (where, msg) => out.push(`${where}: ${msg}`);
  const project = config?.name;
  if (!project) bad('compose', '프로젝트 이름(name)이 없습니다');

  // 네트워크 3개 · 내부 전용
  const nets = config?.networks ?? {};
  for (const [key, want] of Object.entries(policy.networks)) {
    const n = nets[key];
    const used = Object.values(config?.services ?? {}).some((s) => Object.keys(s?.networks ?? {}).includes(key));
    if (!n) { if (!want.unusedOk || used) bad(`네트워크 ${key}`, '정의가 없습니다(03 §5.1)'); continue; }
    if (n.name !== `${project}-${key.replace(/^neodb-/, '')}`) bad(`네트워크 ${key}`, `실제 이름이 ${project}-${key.replace(/^neodb-/, '')}가 아닙니다(지금 ${n.name})`);
    if (Boolean(n.internal) !== want.internal) bad(`네트워크 ${key}`, `internal이 ${want.internal}이어야 합니다`);
    if (n.external) bad(`네트워크 ${key}`, 'external 네트워크는 쓰지 않습니다');
  }
  for (const key of Object.keys(nets)) if (!policy.networks[key]) bad(`네트워크 ${key}`, '정책 표에 없는 네트워크입니다');

  // 볼륨 이름 고정
  const vols = config?.volumes ?? {};
  for (const key of policy.volumes) {
    if (!vols[key]) bad(`볼륨 ${key}`, '정의가 없습니다(03 §5.1)');
    else if (vols[key].name !== `${project}-${key.replace(/^neodb-/, '')}`) bad(`볼륨 ${key}`, `실제 이름이 ${project}-${key.replace(/^neodb-/, '')}가 아닙니다(지금 ${vols[key].name})`);
  }
  for (const key of Object.keys(vols)) if (!policy.volumes.includes(key)) bad(`볼륨 ${key}`, '정책 표에 없는 볼륨입니다');

  // 비밀값은 파일로만(03 §8)
  const secrets = config?.secrets ?? {};
  for (const [key, s] of Object.entries(secrets)) {
    if (!/^neodb-secret-[a-z-]+$/.test(key)) bad(`비밀 ${key}`, '이름이 neodb-secret-* 꼴이 아닙니다');
    if (!s.file) bad(`비밀 ${key}`, 'file 비밀이 아닙니다(환경 변수 · 내용 직접 쓰기 금지)');
    if (s.environment !== undefined || s.content !== undefined) bad(`비밀 ${key}`, '환경 변수 · content로 넣은 비밀입니다');
  }

  const services = config?.services ?? {};
  for (const name of Object.keys(services)) if (!policy.services[name]) bad(`서비스 ${name}`, '정책 표에 없는 서비스입니다');
  for (const [name, want] of Object.entries(policy.services)) {
    const s = services[name];
    const w = `서비스 ${name}`;
    if (!s) { bad(w, '정의가 없습니다'); continue; }

    // 이미지 이름 · 태그
    const m = /^([^:@]+):([^@]+)(@sha256:[0-9a-f]{64})?$/.exec(s.image ?? '');
    if (!m) bad(w, `이미지에 태그가 없습니다(${s.image})`);
    else {
      if (m[1] !== want.image) bad(w, `이미지 이름이 ${want.image}가 아닙니다(지금 ${m[1]})`);
      if (m[2] === 'latest') bad(w, 'latest 태그는 쓰지 않습니다(03 §5.0)');
      else if (!TAG_RE.test(m[2])) bad(w, `태그가 <주.부.수정>-b<빌드일> 꼴이 아닙니다(지금 ${m[2]})`);
    }
    if (s.build) bad(w, '운영 compose는 빌드하지 않습니다(반입한 이미지만)');
    if (s.pull_policy && s.pull_policy !== 'never') bad(w, `pull_policy는 never여야 합니다(지금 ${s.pull_policy})`);
    if (!s.pull_policy) bad(w, 'pull_policy: never가 없습니다(원격 pull 금지 — 03 §17.3)');

    // 컨테이너 이름(03 §5.0 표)
    if (want.containerName) {
      const cn = want.containerName.replace('<project>', project);
      if (s.container_name !== cn) bad(w, `컨테이너 이름이 ${cn}가 아닙니다(지금 ${s.container_name ?? '없음'})`);
    } else if (s.container_name) bad(w, '여러 개 띄우는 서비스에 container_name을 고정하면 안 됩니다');
    const replicas = s.deploy?.replicas ?? s.scale ?? 1;
    if (replicas !== want.replicas) bad(w, `개수가 ${want.replicas}가 아닙니다(지금 ${replicas})`);

    // 네트워크 소속 · 포트
    const joined = Object.keys(s.networks ?? {});
    if (!sameSet(joined, want.networks)) bad(w, `네트워크 소속이 [${want.networks.join(', ')}]가 아닙니다(지금 [${joined.join(', ')}])`);
    if (s.network_mode) bad(w, `network_mode(${s.network_mode})를 쓰지 않습니다`);
    if (asArray(s.ports).length) bad(w, '호스트 포트를 열지 않습니다(03:160 — api는 nginx 경유만)');

    // 보안(03:159)
    if (s.read_only !== true) bad(w, 'read_only: true가 아닙니다');
    if (!asArray(s.cap_drop).includes('ALL')) bad(w, 'cap_drop: [ALL]이 아닙니다');
    if (asArray(s.cap_add).length) bad(w, `cap_add(${asArray(s.cap_add).join(', ')})가 있습니다`);
    if (!asArray(s.security_opt).includes('no-new-privileges:true')) bad(w, 'security_opt에 no-new-privileges:true가 없습니다');
    if (s.privileged) bad(w, 'privileged입니다');
    if (!/^[1-9]\d*:[1-9]\d*$/.test(String(s.user ?? ''))) bad(w, `user가 루트가 아닌 숫자 UID:GID가 아닙니다(지금 ${s.user ?? '없음'})`);
    else if (s.user !== want.user) bad(w, `user가 ${want.user}가 아닙니다(지금 ${s.user})`);
    if (s.init !== true) bad(w, 'init: true가 아닙니다(PID 1 신호 · 좀비 처리)');
    for (const key of ['pid', 'ipc', 'userns_mode']) if (s[key] === 'host') bad(w, `${key}: host를 쓰지 않습니다`);

    // 자원 제한(03 §5.2)
    const cpus = Number(s.cpus ?? NaN);
    const mem = toBytes(s.mem_limit);
    if (want.cpus !== undefined && cpus !== want.cpus) bad(w, `cpus가 ${want.cpus}가 아닙니다(지금 ${s.cpus ?? '없음'})`);
    if (want.cpusMax !== undefined && !(cpus > 0 && cpus <= want.cpusMax)) bad(w, `cpus가 0 초과 ${want.cpusMax} 이하가 아닙니다(지금 ${s.cpus ?? '없음'})`);
    if (want.memory !== undefined && mem !== want.memory) bad(w, `mem_limit이 ${want.memory}바이트가 아닙니다(지금 ${s.mem_limit ?? '없음'})`);
    if (want.memoryMax !== undefined && !(mem > 0 && mem <= want.memoryMax)) bad(w, `mem_limit이 0 초과 ${want.memoryMax}바이트 이하가 아닙니다(지금 ${s.mem_limit ?? '없음'})`);
    if (mem !== null && toBytes(s.memswap_limit) !== mem) bad(w, 'memswap_limit이 mem_limit과 같지 않습니다(스왑으로 한도를 넘지 않게)');
    if (!(Number(s.pids_limit) > 0)) bad(w, 'pids_limit이 없습니다');

    // 재시작 · 상태 확인 · 기동 순서(04 §3.2 · §8.3)
    if ((s.restart ?? 'no') !== want.restart) bad(w, `restart가 ${want.restart}가 아닙니다(지금 ${s.restart ?? 'no'})`);
    const h = s.healthcheck;
    if (want.health) {
      const test = asArray(h?.test).join(' ');
      if (!h || h.disable) bad(w, 'healthcheck가 없습니다');
      else {
        if (!test.includes(want.health)) bad(w, `healthcheck가 ${want.health}를 보지 않습니다`);
        for (const key of ['interval', 'timeout', 'retries', 'start_period']) if (h[key] === undefined) bad(w, `healthcheck ${key}가 없습니다`);
      }
    }
    const deps = Object.fromEntries(Object.entries(s.depends_on ?? {}).map(([k, v]) => [k, v?.condition]));
    for (const [dep, cond] of Object.entries(want.dependsOn)) if (deps[dep] !== cond) bad(w, `depends_on ${dep}의 조건이 ${cond}가 아닙니다(지금 ${deps[dep] ?? '없음'})`);

    // 로그(03:161)
    const lg = s.logging ?? {};
    if (lg.driver !== policy.logging.driver) bad(w, `로그 드라이버가 ${policy.logging.driver}가 아닙니다(지금 ${lg.driver ?? '기본'})`);
    for (const key of ['max-size', 'max-file']) if (String(lg.options?.[key] ?? '') !== policy.logging[key]) bad(w, `로그 ${key}가 ${policy.logging[key]}가 아닙니다(지금 ${lg.options?.[key] ?? '없음'})`);

    // 비밀값 · 환경 변수(03 §8)
    for (const [key, val] of Object.entries(s.environment ?? {})) {
      const isFilePointer = /_FILE$/.test(key) && String(val ?? '').startsWith('/run/secrets/');
      if (SECRET_ENV_RE.test(key) && !isFilePointer) bad(w, `environment에 비밀값 자리(${key})가 있습니다 — 비밀은 /run/secrets 파일로만`);
      if (/^(SEED_|TEST_)/.test(key)) bad(w, `environment에 시드 · 시험 값(${key})이 있습니다`);
      if (/^postgres(ql)?:\/\//i.test(String(val ?? ''))) bad(w, `environment ${key}에 DB 주소가 있습니다`);
    }
    if (asArray(s.env_file).length) bad(w, 'env_file을 쓰지 않습니다(환경 변수 파일에 비밀값 금지)');
    const mounted = asArray(s.secrets).map((x) => (typeof x === 'string' ? x : x.source));
    if (!sameSet(mounted, want.secrets)) bad(w, `비밀이 [${want.secrets.join(', ')}]가 아닙니다(지금 [${mounted.join(', ')}])`);
    for (const x of asArray(s.secrets)) {
      if (typeof x !== 'string' && x.target && x.target !== x.source && x.target !== `/run/secrets/${x.source}`) bad(w, `비밀 ${x.source}의 자리가 /run/secrets/${x.source}가 아닙니다`);
    }

    // 볼륨 · tmpfs — 쓰기는 지정 볼륨 · tmpfs만, 호스트 경로 마운트 없음
    const got = {};
    for (const v of asArray(s.volumes)) {
      if (typeof v === 'string' || v.type !== 'volume') { bad(w, `이름 있는 볼륨이 아닌 마운트(${typeof v === 'string' ? v : `${v.type} ${v.source ?? ''}`})가 있습니다`); continue; }
      got[v.source] = v.target;
    }
    if (JSON.stringify(Object.entries(got).sort()) !== JSON.stringify(Object.entries(want.volumes).sort())) {
      bad(w, `볼륨이 ${JSON.stringify(want.volumes)}가 아닙니다(지금 ${JSON.stringify(got)})`);
    }
    const tmp = asArray(s.tmpfs).map((t) => String(t).split(':')[0]);
    if (!sameSet(tmp, want.tmpfs)) bad(w, `tmpfs가 [${want.tmpfs.join(', ')}]가 아닙니다(지금 [${tmp.join(', ')}])`);
    for (const t of asArray(s.tmpfs)) if (!/size=\d+/.test(String(t))) bad(w, `tmpfs ${String(t).split(':')[0]}에 크기 제한(size=)이 없습니다`);
  }
  return out;
}

/**
 * Dockerfile 정적 검사(I-04) — 기반 이미지는 `태그@sha256` 고정, 마지막 USER는 루트가 아닌 숫자, OCI 라벨 7개, 비밀값 자리 없음.
 * 돌려주는 값 = 어긴 것 목록.
 */
export function checkDockerfile(text, { user } = {}) {
  const out = [];
  // 줄 잇기(\) 합치고 주석 · 빈 줄 버리기
  const lines = text.replace(/\r\n/g, '\n').replace(/\\\n/g, ' ').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const stages = new Set();
  let lastUser = null;
  let froms = 0;
  for (const line of lines) {
    const [op, ...rest] = line.split(/\s+/);
    const OP = op.toUpperCase();
    if (OP === 'FROM') {
      froms++;
      const args = rest.filter((a) => !a.startsWith('--'));
      const ref = args[0] ?? '';
      const alias = args[1]?.toUpperCase() === 'AS' ? args[2] : null;
      if (!stages.has(ref)) {
        if (ref.includes('$')) out.push(`FROM ${ref}: 변수로 받은 기반 이미지는 고정이 아닙니다`);
        else if (!/^[^:@\s]+:[^@\s]+@sha256:[0-9a-f]{64}$/.test(ref)) out.push(`FROM ${ref}: 태그@sha256 다이제스트로 고정하지 않았습니다(01 §14.1)`);
        else if (/:latest@/.test(ref)) out.push(`FROM ${ref}: latest 태그는 쓰지 않습니다`);
      }
      if (alias) stages.add(alias);
      lastUser = null; // 단계마다 다시 센다 — 마지막 단계의 USER가 실행 사용자
    } else if (OP === 'USER') lastUser = rest.join(' ');
    else if (OP === 'ENV' || OP === 'ARG') {
      const names = OP === 'ARG' ? [rest[0]?.split('=')[0] ?? ''] : rest.join(' ').split(/\s+/).filter((t) => t.includes('=')).map((t) => t.split('=')[0]);
      for (const name of names) if (SECRET_ENV_RE.test(name) && !/_FILE$/.test(name)) out.push(`${OP} ${name}: 이미지에 비밀값 자리를 두지 않습니다(03 §8)`);
    } else if (OP === 'ADD' && /https?:\/\//.test(line)) out.push('ADD <주소>: 빌드 중 원격에서 받지 않습니다');
  }
  if (!froms) out.push('FROM이 없습니다');
  if (!lastUser) out.push('마지막 단계에 USER가 없습니다(루트로 돈다)');
  else if (!/^[1-9]\d*(:[1-9]\d*)?$/.test(lastUser)) out.push(`USER ${lastUser}: 루트가 아닌 숫자 UID가 아닙니다`);
  else if (user && lastUser !== user) out.push(`USER ${lastUser}: ${user}가 아닙니다`);
  const body = lines.join('\n');
  for (const key of OCI_LABELS) if (!body.includes(key)) out.push(`OCI 라벨 ${key}가 없습니다(03 §5.0)`);
  return out;
}

/** Dockerfile에서 다이제스트로 고정한 기반 이미지 목록(이미지 목록 JSON의 base 칸) */
export function baseImages(text) {
  const out = [];
  for (const m of text.matchAll(/^\s*FROM\s+(?:--\S+\s+)*([^\s:@]+):([^\s@]+)@(sha256:[0-9a-f]{64})/gim)) out.push({ name: `${m[1]}:${m[2]}`, digest: m[3] });
  return out;
}

/** 이미지 태그 `<주.부.수정>-b<YYYYMMDD>` — 빌드일은 UTC */
export function imageTag(version, date = new Date()) {
  if (!/^\d+\.\d+\.\d+$/.test(String(version))) throw new Error(`버전이 <주.부.수정> 꼴이 아닙니다: ${version}`);
  return `${version}-b${date.toISOString().slice(0, 10).replaceAll('-', '')}`;
}

/** 저장소 주소에서 계정 · 토큰을 떼고 .git을 뗀다(OCI source 라벨용). 주소가 아니면 빈 글자 */
export function cleanSourceUrl(raw) {
  const s = String(raw ?? '').trim();
  const ssh = /^git@([^:]+):(.+?)(?:\.git)?$/.exec(s);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol)) return '';
    return `${u.protocol}//${u.host}${u.pathname.replace(/\.git$/, '').replace(/\/$/, '')}`;
  } catch { return ''; }
}

/**
 * PostgreSQL SCRAM-SHA-256 검증값(`SCRAM-SHA-256$<반복>:<소금>$<StoredKey>:<ServerKey>`, RFC 5802 · 7677) — F-147.
 * `CREATE/ALTER ROLE … PASSWORD '<검증값>'`은 서버가 그대로 저장하므로 평문이 SQL · pg_stat_activity · 서버 로그에 나오지 않는다.
 * 비밀번호는 보이는 ASCII(0x21 ~ 0x7E)만 받는다 — 그 범위에서는 SASLprep이 글자를 바꾸지 않아 서버 · 클라이언트 계산이 같다.
 */
export function scramVerifier(password, { salt = randomBytes(16), iterations = 4096 } = {}) {
  if (typeof password !== 'string' || !/^[\x21-\x7e]{8,}$/.test(password)) {
    throw new Error('비밀번호는 보이는 ASCII 글자(공백 · 한글 · 제어 문자 제외) 8자 이상이어야 합니다(값은 표시하지 않습니다)');
  }
  const { storedKey, serverKey } = scramKeys(password, salt, iterations);
  return `SCRAM-SHA-256$${iterations}:${salt.toString('base64')}$${storedKey.toString('base64')}:${serverKey.toString('base64')}`;
}

/** SCRAM-SHA-256 StoredKey · ServerKey 계산(RFC 5802 §3) — 검사 없이 계산만 */
export function scramKeys(password, salt, iterations) {
  const salted = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const clientKey = createHmac('sha256', salted).update('Client Key').digest();
  return { storedKey: createHash('sha256').update(clientKey).digest(), serverKey: createHmac('sha256', salted).update('Server Key').digest() };
}

/** 검증값 꼴(진입 스크립트의 검사와 같은 규칙) */
export const SCRAM_RE = /^SCRAM-SHA-256\$\d+:[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*:[A-Za-z0-9+/]+=*$/;

/** 무작위 비밀번호 — URL에 그대로 써도 되는 글자(base64url) 43자(256비트) */
export function randomPassword() { return randomBytes(32).toString('base64url'); }

/** 진입 스크립트가 주소에 넣는 꼴 — 모든 바이트를 %XX로(infra/docker/api-entrypoint.sh와 같은 규칙) */
export function percentEncodeAll(s) { return [...Buffer.from(String(s), 'utf8')].map((b) => `%${b.toString(16).padStart(2, '0')}`).join(''); }

/**
 * 글 안에 비밀값(원문 · URL 인코딩 · 모든 바이트 %XX · base64)이 들어 있는지 — 들어 있는 비밀의 이름만 돌려준다(값은 돌려주지 않는다).
 * secrets = { 이름: 값 }. 8자보다 짧은 값은 우연히 겹칠 수 있어 보지 않는다.
 */
export function findSecretLeaks(text, secrets) {
  const hay = String(text ?? '');
  const lower = hay.toLowerCase();
  const found = [];
  for (const [name, value] of Object.entries(secrets ?? {})) {
    const v = String(value ?? '');
    if (v.length < 8) continue;
    const forms = [v, encodeURIComponent(v), Buffer.from(v, 'utf8').toString('base64')];
    if (forms.some((f) => hay.includes(f)) || lower.includes(percentEncodeAll(v))) found.push(name);
  }
  return found;
}

/** `--이름 값` · `--이름=값` · `--깃발` 인자 풀이. 모르는 이름은 오류 */
export function parseArgs(argv, spec) {
  const out = {};
  for (const [key, def] of Object.entries(spec)) out[key] = def.default;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const m = /^--([a-z][a-z0-9-]*)(?:=(.*))?$/.exec(a);
    if (!m || !spec[m[1]]) throw new Error(`모르는 인자: ${a} — 쓸 수 있는 인자: ${Object.keys(spec).map((k) => `--${k}`).join(' ')}`);
    if (spec[m[1]].type === 'boolean') out[m[1]] = true;
    else {
      const v = m[2] ?? argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`--${m[1]}에 값이 없습니다`);
      out[m[1]] = v;
    }
  }
  return out;
}
