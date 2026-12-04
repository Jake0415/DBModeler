// 운영 compose · 이미지(T-P1-18 — 인프라 03 §5 · §14 I-01 · I-04)의 정책 표와 순수 판정 함수.
// docker를 부르지 않는다 — 부르는 쪽은 scripts/prod-run-lib.mjs(실행기 주입), 시험은 scripts/test/compose-prod.test.ts.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { dirname, isAbsolute, resolve } from 'node:path';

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
 * `docker compose --profile '*' config --format json` 결과를 정책 표로 검사한다. 돌려주는 값 = 어긴 것 목록(비면 통과).
 * 모든 프로필을 켜고 보간 · 상속(extends)을 편 결과를 넣는다 — 프로필 뒤에 숨긴 서비스도 여기 들어온다.
 * 표에 없는 서비스 · 네트워크 · 볼륨 · 비밀도 어긴 것으로 센다(새 것은 정책 표에 먼저 올린다).
 * secretsDir(NEODB_SECRETS_DIR, 절대 경로)를 주면 비밀 파일의 실제 경로가 `<secretsDir>/<비밀 이름>`인지도 본다.
 */
export function checkComposePolicy(config, policy = PROD_POLICY, { secretsDir = null } = {}) {
  const out = [];
  const bad = (where, msg) => out.push(`${where}: ${msg}`);
  const project = config?.name;
  if (!project) bad('compose', '프로젝트 이름(name)이 없습니다');
  const optionKeys = (v) => Object.keys(v ?? {});

  // 네트워크 3개 · 내부 전용 · 기본 드라이버(bridge) — 드라이버 · 드라이버 옵션으로 격리를 푸는 길을 막는다
  const nets = config?.networks ?? {};
  for (const [key, want] of Object.entries(policy.networks)) {
    const n = nets[key];
    const used = Object.values(config?.services ?? {}).some((s) => Object.keys(s?.networks ?? {}).includes(key));
    if (!n) { if (!want.unusedOk || used) bad(`네트워크 ${key}`, '정의가 없습니다(03 §5.1)'); continue; }
    if (n.name !== `${project}-${key.replace(/^neodb-/, '')}`) bad(`네트워크 ${key}`, `실제 이름이 ${project}-${key.replace(/^neodb-/, '')}가 아닙니다(지금 ${n.name})`);
    if (Boolean(n.internal) !== want.internal) bad(`네트워크 ${key}`, `internal이 ${want.internal}이어야 합니다`);
    if (n.external) bad(`네트워크 ${key}`, 'external 네트워크는 쓰지 않습니다');
    if (n.driver !== undefined && n.driver !== 'bridge') bad(`네트워크 ${key}`, `드라이버가 bridge가 아닙니다(지금 ${n.driver})`);
    if (optionKeys(n.driver_opts).length) bad(`네트워크 ${key}`, `driver_opts(${optionKeys(n.driver_opts).join(', ')})를 쓰지 않습니다`);
  }
  for (const key of Object.keys(nets)) if (!policy.networks[key]) bad(`네트워크 ${key}`, '정책 표에 없는 네트워크입니다');

  // 볼륨 이름 고정 · 기본 드라이버(local) · 옵션 없음 — 이름 있는 볼륨으로 꾸민 호스트 경로 · 원격 저장소 마운트(driver_opts)를 막는다
  const vols = config?.volumes ?? {};
  for (const key of policy.volumes) {
    if (!vols[key]) bad(`볼륨 ${key}`, '정의가 없습니다(03 §5.1)');
    else if (vols[key].name !== `${project}-${key.replace(/^neodb-/, '')}`) bad(`볼륨 ${key}`, `실제 이름이 ${project}-${key.replace(/^neodb-/, '')}가 아닙니다(지금 ${vols[key].name})`);
  }
  for (const [key, v] of Object.entries(vols)) {
    if (!policy.volumes.includes(key)) bad(`볼륨 ${key}`, '정책 표에 없는 볼륨입니다');
    if (v?.external) bad(`볼륨 ${key}`, 'external 볼륨은 쓰지 않습니다');
    if (v?.driver !== undefined && v.driver !== 'local') bad(`볼륨 ${key}`, `드라이버가 local이 아닙니다(지금 ${v.driver})`);
    if (optionKeys(v?.driver_opts).length) bad(`볼륨 ${key}`, `driver_opts(${optionKeys(v.driver_opts).join(', ')})를 쓰지 않습니다 — 호스트 경로 · 원격 저장소를 볼륨으로 붙이지 않습니다`);
  }

  // 비밀값은 파일로만(03 §8) — 역할마다 자기 파일만: 비밀 이름 = 파일 이름, 모두 NEODB_SECRETS_DIR 바로 아래(03 §17.3)
  const secrets = config?.secrets ?? {};
  const wantSecrets = [...new Set(Object.values(policy.services).flatMap((s) => s.secrets))];
  const norm = (p) => (process.platform === 'win32' ? resolve(p).toLowerCase() : resolve(p));
  const baseDir = secretsDir && isAbsolute(secretsDir) ? norm(secretsDir) : null;
  if (secretsDir && !baseDir) bad('비밀', 'NEODB_SECRETS_DIR은 절대 경로여야 합니다');
  for (const key of wantSecrets) if (!secrets[key]) bad(`비밀 ${key}`, '정의가 없습니다');
  const dirs = {};
  for (const [key, s] of Object.entries(secrets)) {
    if (!wantSecrets.includes(key)) bad(`비밀 ${key}`, '정책 표에 없는 비밀입니다');
    if (!/^neodb-secret-[a-z-]+$/.test(key)) bad(`비밀 ${key}`, '이름이 neodb-secret-* 꼴이 아닙니다');
    if (s?.external) bad(`비밀 ${key}`, 'external 비밀은 쓰지 않습니다');
    if (s?.environment !== undefined || s?.content !== undefined) bad(`비밀 ${key}`, '환경 변수 · content로 넣은 비밀입니다');
    if (!s?.file) { bad(`비밀 ${key}`, 'file 비밀이 아닙니다(환경 변수 · 내용 직접 쓰기 금지)'); continue; }
    const base = String(s.file).split(/[\\/]/).pop();
    if (base !== key) bad(`비밀 ${key}`, `파일이 비밀 이름과 다릅니다(지금 ${base}) — 역할마다 자기 비밀 파일만 읽습니다`);
    dirs[key] = norm(dirname(resolve(String(s.file))));
    if (baseDir && dirs[key] !== baseDir) bad(`비밀 ${key}`, '파일이 NEODB_SECRETS_DIR 바로 아래가 아닙니다');
  }
  if (!baseDir) {
    // 비밀 폴더를 받지 못했으면 가장 많이 쓰인 폴더를 기준으로 — 한 폴더에 모여 있어야 한다
    const count = {};
    for (const d of Object.values(dirs)) count[d] = (count[d] ?? 0) + 1;
    const common = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0];
    for (const [key, d] of Object.entries(dirs)) if (d !== common) bad(`비밀 ${key}`, '다른 비밀 파일과 폴더가 다릅니다');
  }

  const services = config?.services ?? {};
  for (const name of Object.keys(services)) if (!policy.services[name]) bad(`서비스 ${name}`, '정책 표에 없는 서비스입니다');
  for (const [name, want] of Object.entries(policy.services)) {
    const s = services[name];
    const w = `서비스 ${name}`;
    if (!s) { bad(w, '정의가 없습니다'); continue; }
    // 늘 띄우는 서비스다 — 프로필 뒤에 두면 기본 기동에서 빠진다. 진입점은 이미지의 진입 스크립트(비밀 파일 권한 · 값 확인) 그대로
    if (asArray(s.profiles).length) bad(w, `profiles(${asArray(s.profiles).join(', ')})를 쓰지 않습니다 — 기본 기동에서 빠집니다`);
    if (s.entrypoint !== undefined && s.entrypoint !== null) bad(w, 'entrypoint를 바꾸지 않습니다(이미지의 진입 스크립트가 비밀 파일 권한 · 값을 확인합니다)');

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
    const otherOpts = asArray(s.security_opt).filter((o) => o !== 'no-new-privileges:true');
    if (otherOpts.length) bad(w, `security_opt에 다른 항목(${otherOpts.join(', ')})이 있습니다 — seccomp · apparmor 기본값을 풀지 않습니다`);
    if (s.privileged) bad(w, 'privileged입니다');
    for (const key of ['volumes_from', 'devices', 'device_cgroup_rules', 'configs']) if (asArray(s[key]).length) bad(w, `${key}를 쓰지 않습니다`);
    if (!/^[1-9]\d*:[1-9]\d*$/.test(String(s.user ?? ''))) bad(w, `user가 루트가 아닌 숫자 UID:GID가 아닙니다(지금 ${s.user ?? '없음'})`);
    else if (s.user !== want.user) bad(w, `user가 ${want.user}가 아닙니다(지금 ${s.user})`);
    if (s.init !== true) bad(w, 'init: true가 아닙니다(PID 1 신호 · 좀비 처리)');
    for (const key of ['pid', 'ipc', 'userns_mode', 'uts', 'cgroup']) if (s[key] === 'host') bad(w, `${key}: host를 쓰지 않습니다`);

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
    // 원본 하나를 여러 대상에 붙일 수 있다 — 원본별 표로 모으면 앞선 마운트가 덮인다. (원본, 대상) 쌍 전체로 대조한다(TP118-14)
    const got = [];
    for (const v of asArray(s.volumes)) {
      if (typeof v === 'string' || v.type !== 'volume') { bad(w, `이름 있는 볼륨이 아닌 마운트(${typeof v === 'string' ? v : `${v.type} ${v.source ?? ''}`})가 있습니다`); continue; }
      if (optionKeys(v.volume).length) bad(w, `볼륨 ${v.source}에 옵션(${optionKeys(v.volume).join(', ')})이 있습니다`);
      got.push([String(v.source), String(v.target)]);
    }
    const pairs = (list) => list.map(([a, b]) => `${a}:${b}`).sort();
    if (JSON.stringify(pairs(got)) !== JSON.stringify(pairs(Object.entries(want.volumes)))) {
      bad(w, `볼륨이 [${pairs(Object.entries(want.volumes)).join(', ')}]가 아닙니다(지금 [${pairs(got).join(', ')}])`);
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
 * 비밀 파일 내용 → 값. 만드는 쪽(scripts/prod-secrets.mjs)과 읽는 쪽(infra/docker/api-entrypoint.sh · postgres/neodb-postgres-entrypoint.sh)의 한 가지 규칙:
 *   끝의 LF 하나만 뗀다 · CR(CRLF 줄 끝)은 거부한다 · 남은 값은 보이는 ASCII(0x21 ~ 0x7E)만 · 비면 거부.
 * CRLF를 떼어 주지 않는 까닭: 공식 postgres 진입점은 슈퍼유저 비밀번호 파일을 `$(< 파일)`로 읽어 CR을 남긴다 — 한쪽만 떼면 값이 갈린다.
 * 오류 문구에는 값을 싣지 않는다.
 */
export function secretValue(raw) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw ?? ''), 'utf8');
  const body = buf.length && buf[buf.length - 1] === 0x0a ? buf.subarray(0, buf.length - 1) : buf;
  if (!body.length) throw new Error('비어 있습니다');
  if (body.includes(0x0d)) throw new Error('CR(CRLF 줄 끝)이 있습니다 — LF로 저장하거나 줄바꿈 없이 저장하세요(값은 표시하지 않습니다)');
  if (body.some((b) => b < 0x21 || b > 0x7e)) throw new Error('보이는 ASCII가 아닌 글자(공백 · 줄바꿈 · 제어 문자 · 한글 등)가 있습니다 — 끝의 줄바꿈(LF) 하나만 허용합니다(값은 표시하지 않습니다)');
  return body.toString('latin1');
}

const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** %XX 묶음의 16진 글자는 대소문자를 가리지 않게(`%2f` = `%2F`), 나머지 글자는 그대로 맞춘다 */
const percentPattern = (text) => text.replace(/%([0-9a-fA-F]{2})|([\s\S])/g, (_m, hex, ch) => (hex
  ? `%${[...hex].map((c) => (/[a-f]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : c)).join('')}` : reEscape(ch)));

/**
 * 비밀값 하나가 글에 나타날 수 있는 표현 목록 — 누출 찾기(findSecretLeaks)와 가리기(maskSecrets)가 이 목록 하나를 같이 쓴다.
 * 원문 · JSON 문자열 안(" · 역슬래시 이스케이프 — docker inspect · compose config --format json) · URL 인코딩 · 모든 바이트 %XX(진입 스크립트가 주소에 넣는 꼴) ·
 * Base64 · Base64 URL. 긴 것부터. 8자보다 짧은 값은 우연히 겹칠 수 있어 보지 않는다(빈 목록).
 */
export function secretForms(value) {
  const v = String(value ?? '');
  if (v.length < 8) return [];
  const buf = Buffer.from(v, 'utf8');
  let url = v;
  try { url = encodeURIComponent(v); } catch { /* 짝 없는 대리 문자 — URL 인코딩 꼴은 건너뛴다 */ }
  const forms = [
    { kind: '원문', text: v, pattern: reEscape(v) },
    { kind: 'JSON 이스케이프', text: JSON.stringify(v).slice(1, -1), pattern: reEscape(JSON.stringify(v).slice(1, -1)) },
    { kind: 'URL 인코딩', text: url, pattern: percentPattern(url) },
    { kind: '전체 %XX', text: percentEncodeAll(v), pattern: percentPattern(percentEncodeAll(v)) },
    { kind: 'Base64', text: buf.toString('base64'), pattern: reEscape(buf.toString('base64')) },
    { kind: 'Base64 URL', text: buf.toString('base64url'), pattern: reEscape(buf.toString('base64url')) },
  ];
  const seen = new Set();
  return forms.filter((f) => !seen.has(f.pattern) && seen.add(f.pattern)).sort((a, b) => b.text.length - a.text.length);
}

/**
 * 글 안에 비밀값(secretForms의 모든 표현)이 들어 있는지 — 들어 있는 비밀의 이름만 돌려준다(값은 돌려주지 않는다).
 * secrets = { 이름: 값 }.
 */
export function findSecretLeaks(text, secrets) {
  const hay = String(text ?? '');
  const found = [];
  for (const [name, value] of Object.entries(secrets ?? {})) {
    if (secretForms(value).some((f) => new RegExp(f.pattern).test(hay))) found.push(name);
  }
  return found;
}

/** 글에서 비밀값의 모든 표현(secretForms)을 가린다 — 콘솔 출력 · 기록 저장 전에 쓴다. 긴 표현부터 바꿔 조각이 남지 않게 한다 */
export function maskSecrets(text, secrets, mask = '***') {
  let out = String(text ?? '');
  const forms = Object.values(secrets ?? {}).flatMap((v) => secretForms(v)).sort((a, b) => b.text.length - a.text.length);
  for (const f of forms) out = out.replace(new RegExp(f.pattern, 'g'), () => mask);
  return out;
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
