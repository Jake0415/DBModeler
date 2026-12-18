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
  // F-1834 운영 쓰기 역할(neodb_ops_worker — 점검 · 알림 전이 · 보존). 평문 = job-worker(진입 스크립트가 OPS_DATABASE_URL로), 검증값 = postgres 초기화(LOGIN · 비밀번호)
  opsWorker: { plain: 'neodb-secret-db-ops-worker', scram: 'neodb-secret-db-ops-worker-scram' },
};

/** neodb-web의 TLS 인증서(체인 포함 PEM) · 개인 키 비밀 파일(T-P1-19 — 03 §5.1 neodb-tls-cert · §8) */
export const TLS_SECRETS = { cert: 'neodb-tls-cert', key: 'neodb-tls-key' };

/**
 * 앱 비밀 파일(T-P6-701 — 03 §8 ‘collab RPC 비밀 · 세션 서명 키는 파일로’). 모두 앱 컨테이너 UID 1000이 읽는다(api · erd-collab · job-worker).
 *   collabRpc  — api → erd-collab 내부 RPC 공유 비밀(@neodb/domain collab-rpc — 줄마다 값 하나, 교체 중에는 두 줄 · 첫 줄 새 값). 앱이 COLLAB_RPC_SECRET_FILE로 직접 읽는다
 *   erdRender  — 공식 ERD 인쇄 일회 토큰 서명(ERD_RENDER_SECRET, 32자 이상 — api · job-worker 같은 값). 진입 스크립트가 파일에서 이 프로세스에만 넣는다
 *   dictRowSig — 사전 엑셀 행 서명 키(DICT_ROW_SIG_KEY — api · job-worker 같은 값, F-991). 진입 스크립트가 같은 방식으로 넣는다
 */
export const APP_SECRETS = { collabRpc: 'neodb-secret-collab-rpc', erdRender: 'neodb-secret-erd-render', dictRowSig: 'neodb-secret-dict-row-sig' };

/**
 * 백업 저장소 암호화 키(T-P1-15b · T-P6-703 — 03 §7 · §17.1, pgBackRest repo1-cipher-pass). postgres(archive-push) · backup이 읽는다(UID 999 · 0400).
 * 잃으면 백업을 열 수 없다 — 설치 직후 기관 보관(봉인)에 사본을 두고, 새 장비 복원 때 그 사본을 비밀 폴더에 넣는다(docs/INSTALL.md §8)
 */
export const BACKUP_SECRET = 'neodb-secret-backup-cipher';

/**
 * 운영 compose 정책 표 — 03 §5.1(네트워크 소속) · §5.2(자원 · 재시작 · 상태 확인) · 03:159 ~ 161(비루트 · 읽기 전용 · 권한 제거 · 로그).
 * 이름의 `<project>`는 compose 프로젝트 이름(운영 = neodb)으로 바꿔 읽는다.
 */
export const PROD_POLICY = {
  project: 'neodb',
  networks: {
    // edge = neodb-web만(호스트 443 · 80 게시 — internal 아님). app은 서브넷 고정 — neodb-web 고정 주소가 api 신뢰 프록시(T-P1-19)
    'neodb-net-edge': { internal: false },
    'neodb-net-app': { internal: true, subnet: true },
    'neodb-net-data': { internal: true },
  },
  // T-P1-15b · T-P6-703: neodb-backup-repo = 백업 저장소(pgBackRest · 파일 스냅샷 — 운영은 기관 백업 저장소에 둔다) ·
  //   neodb-pgrun = postgres 소켓 폴더(backup 컨테이너가 같은 소켓으로 peer 접속 — pgBackRest는 로컬 소켓으로만 DB에 붙는다)
  //   F-1834: neodb-ops-host = 호스트 요약(host-summary.json — 호스트 예약 실행기가 쓰고 job-worker 점검이 읽기만)
  volumes: ['neodb-pgdata', 'neodb-files', 'neodb-backup-repo', 'neodb-pgrun', 'neodb-ops-host'],
  services: {
    postgres: {
      image: 'neodb/postgres', containerName: '<project>-postgres', networks: ['neodb-net-data'], user: '999:999',
      cpus: 3, memory: 12 * GIB, restart: 'always', health: 'pg_isready', replicas: 1,
      secrets: ['neodb-secret-db-super', 'neodb-secret-db-owner-scram', 'neodb-secret-db-app-scram', 'neodb-secret-db-ro-scram', 'neodb-secret-db-backup-scram', DB_SECRETS.opsWorker.scram, BACKUP_SECRET],
      volumes: { 'neodb-pgdata': '/var/lib/postgresql', 'neodb-backup-repo': '/var/lib/pgbackrest', 'neodb-pgrun': '/var/run/postgresql' }, tmpfs: ['/tmp'], dependsOn: {},
    },
    // T-P1-15b · T-P6-703 백업(03 §5.0 8번 · §5.2 · §17.1) — 일시(늘 떠 있지 않음): compose up 때는 상태 확인(status)만 하고 성공 종료,
    //   예약 · 복원은 neodb.sh backup · restore가 같은 서비스로 한 번씩 돌린다. DB · 파일은 읽기 전용, 쓰기는 백업 저장소만
    backup: {
      image: 'neodb/backup', containerName: '<project>-backup', networks: ['neodb-net-data'], user: '999:999',
      cpusMax: 1, memoryMax: 1 * GIB, restart: 'no', health: null, replicas: 1,
      secrets: [BACKUP_SECRET],
      volumes: { 'neodb-pgdata': '/var/lib/postgresql', 'neodb-files': '/data/files', 'neodb-backup-repo': '/var/lib/pgbackrest', 'neodb-pgrun': '/var/run/postgresql' },
      readOnly: ['neodb-pgdata', 'neodb-files'], tmpfs: ['/tmp'], dependsOn: { postgres: 'service_healthy' },
    },
    'db-migrate': {
      image: 'neodb/api', containerName: '<project>-db-migrate', networks: ['neodb-net-data'], user: '1000:1000',
      cpusMax: 1, memoryMax: 1 * GIB, restart: 'no', health: null, replicas: 1,
      secrets: ['neodb-secret-db-owner'], volumes: {}, tmpfs: ['/tmp'], dependsOn: { postgres: 'service_healthy' },
    },
    api: {
      image: 'neodb/api', containerName: null, networks: ['neodb-net-app', 'neodb-net-data'], user: '1000:1000',
      cpus: 1, memory: 1 * GIB, restart: 'always', health: '/readyz', replicas: 2,
      // T-P6-701: collab RPC(api → erd-collab) · 공식 ERD 렌더 서명 · 사전 행 서명 — worker와 같은 값
      secrets: ['neodb-secret-db-app', APP_SECRETS.collabRpc, APP_SECRETS.erdRender, APP_SECRETS.dictRowSig], volumes: { 'neodb-files': '/data/files' }, tmpfs: ['/tmp'],
      dependsOn: { postgres: 'service_healthy', 'db-migrate': 'service_completed_successfully' },
      // 출처 IP는 neodb-web이 넣은 X-Forwarded-For만(03 §17.4) — NEODB_TRUST_PROXY = web의 net-app 고정 주소 하나
      trustProxyFrom: { service: 'web', network: 'neodb-net-app' },
    },
    // T-P6-701 ERD 실시간 공동 편집(03 §5.0 4번 · §5.2) — nginx /collab → erd-collab:4320, api → 내부 RPC 4321(컨테이너 네트워크만)
    'erd-collab': {
      image: 'neodb/erd-collab', containerName: '<project>-erd-collab', networks: ['neodb-net-app', 'neodb-net-data'], user: '1000:1000',
      cpus: 1, memory: 2 * GIB, restart: 'always', health: '/healthz', replicas: 1,
      secrets: ['neodb-secret-db-app', APP_SECRETS.collabRpc], volumes: {}, tmpfs: ['/tmp'],
      dependsOn: { postgres: 'service_healthy', 'db-migrate': 'service_completed_successfully' },
    },
    // T-P6-701 job-worker 큐 설치(pg-boss 스키마 · 큐 · 앱 계정 GRANT) — 배포 때 한 번, db-migrate 뒤. 소유 계정(neodb_owner)을 쓰는 두 번째 일회성
    'worker-install': {
      image: 'neodb/job-worker', containerName: '<project>-worker-install', networks: ['neodb-net-data'], user: '1000:1000',
      cpusMax: 1, memoryMax: 1 * GIB, restart: 'no', health: null, replicas: 1,
      secrets: ['neodb-secret-db-owner'], volumes: {}, tmpfs: ['/tmp'],
      dependsOn: { postgres: 'service_healthy', 'db-migrate': 'service_completed_successfully' },
    },
    // T-P6-701 뒤에서 도는 작업(03 §5.0 5번 · §5.2) — 엑셀 · DDL · 산출물 · 공식 ERD 렌더(Chromium · 한글 글꼴) · 메일 · 만료 처리
    'job-worker': {
      image: 'neodb/job-worker', containerName: '<project>-job-worker', networks: ['neodb-net-app', 'neodb-net-data'], user: '1000:1000',
      cpus: 2, memory: 4 * GIB, restart: 'always', health: '/readyz', replicas: 1,
      // F-1834 — 운영 쓰기 역할 비밀(OPS_DATABASE_URL) · 호스트 요약 볼륨(호스트 예약 실행기가 쓰고 worker는 읽기만)
      secrets: ['neodb-secret-db-app', APP_SECRETS.erdRender, APP_SECRETS.dictRowSig, DB_SECRETS.opsWorker.plain],
      volumes: { 'neodb-files': '/data/files', 'neodb-ops-host': '/var/lib/neodb/ops' }, readOnly: ['neodb-ops-host'], tmpfs: ['/tmp'],
      dependsOn: { postgres: 'service_healthy', 'worker-install': 'service_completed_successfully' },
    },
    // T-P1-19 사용자 입구(nginx). 호스트에 게시하는 유일한 서비스 — 컨테이너 8443(HTTPS) · 8080(80 → 443 이동)만
    web: {
      image: 'neodb/web', containerName: '<project>-web', networks: ['neodb-net-edge', 'neodb-net-app'], user: '101:101',
      cpus: 0.5, memory: 256 * MIB, restart: 'always', health: '/healthz', replicas: 1,
      secrets: [TLS_SECRETS.cert, TLS_SECRETS.key], volumes: {}, tmpfs: ['/tmp'], dependsOn: { api: 'service_healthy' },
      ports: ['8443/tcp', '8080/tcp'], fixedIp: 'neodb-net-app',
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

/** 네트워크의 고정 서브넷(첫 ipam 설정) */
const subnetOf = (config, key) => config?.networks?.[key]?.ipam?.config?.[0]?.subnet;

/** IPv4 CIDR → { base, bits } (주소가 아니면 null) */
export function parseCidr4(cidr) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(String(cidr ?? ''));
  if (!m) return null;
  const oct = m.slice(1, 5).map(Number);
  const bits = Number(m[5]);
  if (oct.some((o) => o > 255) || bits < 8 || bits > 30) return null;
  return { base: oct.reduce((a, o) => a * 256 + o, 0), bits };
}

/** IPv4 주소가 CIDR(parseCidr4 결과) 안인가 — 네트워크 · 브로드캐스트 주소는 안으로 치지 않는다 */
export function inCidr4(ip, net) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip ?? ''));
  if (!m || !net) return false;
  const oct = m.slice(1, 5).map(Number);
  if (oct.some((o) => o > 255)) return false;
  const n = oct.reduce((a, o) => a * 256 + o, 0);
  const size = 2 ** (32 - net.bits);
  const start = Math.floor(net.base / size) * size;
  return n > start && n < start + size - 1;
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
    if (want.subnet && !parseCidr4(subnetOf(config, key))) bad(`네트워크 ${key}`, '서브넷(ipam.config[0].subnet, IPv4 CIDR)을 고정하지 않았습니다 — neodb-web 고정 주소 · api 신뢰 프록시의 바탕입니다(T-P1-19)');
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
    if (!/^neodb-(secret|tls)-[a-z-]+$/.test(key)) bad(`비밀 ${key}`, '이름이 neodb-secret-* · neodb-tls-* 꼴이 아닙니다');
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
    if (!want.ports && asArray(s.ports).length) bad(w, '호스트 포트를 열지 않습니다(03:160 — api는 nginx 경유만)');
    if (want.ports) {
      const got = asArray(s.ports).map((p) => (typeof p === 'object' && p && p.published !== undefined && p.published !== '' ? `${p.target}/${p.protocol ?? 'tcp'}` : `게시 안 됨 ${JSON.stringify(p)}`));
      if (!sameSet(got, want.ports)) bad(w, `게시 포트가 컨테이너 [${want.ports.join(', ')}]가 아닙니다(지금 [${got.join(', ')}])`);
    }
    if (want.fixedIp) {
      const ip = s.networks?.[want.fixedIp]?.ipv4_address;
      const net = parseCidr4(subnetOf(config, want.fixedIp));
      if (!ip) bad(w, `${want.fixedIp} 고정 주소(ipv4_address)가 없습니다 — api 신뢰 프록시 값입니다(03 §17.4)`);
      else if (!net || !inCidr4(ip, net)) bad(w, `${want.fixedIp} 고정 주소 ${ip}가 네트워크 서브넷(${subnetOf(config, want.fixedIp) ?? '없음'}) 안이 아닙니다`);
    }
    if (want.trustProxyFrom) {
      const { service, network } = want.trustProxyFrom;
      const proxyIp = services[service]?.networks?.[network]?.ipv4_address;
      const got = s.environment?.NEODB_TRUST_PROXY;
      if (!proxyIp || got !== proxyIp) bad(w, `NEODB_TRUST_PROXY가 ${service}의 ${network} 고정 주소(${proxyIp ?? '없음'}) 하나가 아닙니다(지금 ${got ?? '없음'}) — nginx만 신뢰 프록시(03 §17.4)`);
    }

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
      // 읽기만 하는 볼륨(T-P6-703 — backup의 DB · 파일)은 read_only로 붙인다
      if (asArray(want.readOnly).includes(String(v.source)) && v.read_only !== true) bad(w, `볼륨 ${v.source}를 읽기 전용(read_only)으로 붙이지 않았습니다`);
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
/** opts.rejectFlagValue — 값을 받지 않는 깃발(boolean)에 =가 붙으면 거부(scan-images만 켠다 — 다른 스크립트는 예전처럼 무시, TP118B-07) */
export function parseArgs(argv, spec, { rejectFlagValue = false } = {}) {
  const out = {};
  for (const [key, def] of Object.entries(spec)) out[key] = def.default;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const m = /^--([a-z][a-z0-9-]*)(?:=(.*))?$/.exec(a);
    if (!m || !spec[m[1]]) throw new Error(`모르는 인자: ${a} — 쓸 수 있는 인자: ${Object.keys(spec).map((k) => `--${k}`).join(' ')}`);
    if (spec[m[1]].type === 'boolean') {
      if (rejectFlagValue && m[2] !== undefined) throw new Error(`--${m[1]}은 값을 받지 않습니다(${a})`);
      out[m[1]] = true;
    }
    else {
      const v = m[2] ?? argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`--${m[1]}에 값이 없습니다`);
      out[m[1]] = v;
    }
  }
  return out;
}

// ─────────────────────────── nginx 설정 검사(T-P1-19 — 인프라 03 §4 ‘nginx 설정 요점’ · §8 · §17.4 · §14 I-02) ───────────────────────────

/** nginx 설정 파일 자리 — 저장소 infra/nginx → 이미지 /etc/nginx(web.Dockerfile) */
export const NGINX_MAIN = '/etc/nginx/nginx.conf';

/** 저장소의 nginx 파일 → 이미지 안 경로 표. readFile(저장소 기준 경로) · neodbFiles(infra/nginx/neodb 안 파일 이름들)를 받는다.
 * 줄 끝은 LF로 맞춘다 — core.autocrlf 체크아웃은 CRLF로 꺼낼 수 있고, 이미지(.gitattributes eol=lf) · `nginx -T` 결과는 LF다 */
export function repoNginxFiles(readFile, neodbFiles) {
  const read = (p) => String(readFile(p)).replace(/\r\n/g, '\n');
  const out = { [NGINX_MAIN]: read('infra/nginx/nginx.conf') };
  for (const f of neodbFiles.filter((n) => n.endsWith('.conf'))) out[`/etc/nginx/neodb/${f}`] = read(`infra/nginx/neodb/${f}`);
  return out;
}

/** `nginx -T` 출력 → { 경로: 내용 } — ‘# configuration file <경로>:’ 줄로 나눈다 */
export function nginxFilesFromDump(dump) {
  const out = {};
  const parts = String(dump ?? '').replace(/\r\n/g, '\n').split(/^# configuration file (.+):$/m);
  for (let i = 1; i < parts.length; i += 2) out[parts[i]] = parts[i + 1].replace(/^\n/, '').replace(/\n\n$/, '\n');
  return out;
}

/**
 * nginx 설정 → 지시어 나무 [{ name, args, children? }]. 주석 · 따옴표 · 블록을 풀고 include를 그 자리에 편다.
 * 표에 없는 include는 /etc/nginx/mime.types(이미지 기본 파일)만 건너뛰고 나머지는 오류다.
 */
export function parseNginx(files, entry = NGINX_MAIN, depth = 0) {
  if (depth > 8) throw new Error('include가 너무 깊습니다');
  const text = files[entry];
  if (text === undefined) throw new Error(`include 파일이 없습니다: ${entry}`);
  const tokens = [];
  const re = /\s+|#[^\n]*|'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|([{};])|([^\s{};'"#]+(?:#[^\s{};]*)*)/gy;
  let m;
  while (re.lastIndex < text.length && (m = re.exec(text))) {
    if (m[1] !== undefined) tokens.push({ word: m[1] });
    else if (m[2] !== undefined) tokens.push({ word: m[2] });
    else if (m[3]) tokens.push({ sym: m[3] });
    else if (m[4]) tokens.push({ word: m[4] });
  }
  let i = 0;
  const block = (inside) => {
    const out = [];
    let words = [];
    while (i < tokens.length) {
      const t = tokens[i++];
      if (t.word !== undefined) { words.push(t.word); continue; }
      if (t.sym === ';') {
        if (!words.length) continue;
        const [name, ...args] = words;
        words = [];
        if (name === 'include') {
          const target = args[0];
          if (files[target] === undefined && target === '/etc/nginx/mime.types') continue;
          if (target.includes('*')) {
            // 글롭 — nginx처럼 맞는 파일이 없으면 건너뛰고, 있으면 이름 순으로(한 폴더 안 · * 는 / 를 넘지 않는다)
            const re = new RegExp(`^${target.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
            for (const f of Object.keys(files).filter((k) => re.test(k)).sort()) out.push(...parseNginx(files, f, depth + 1));
            continue;
          }
          out.push(...parseNginx(files, target, depth + 1));
        } else out.push({ name, args });
      } else if (t.sym === '{') {
        const [name, ...args] = words;
        words = [];
        out.push({ name, args, children: block(true) });
      } else if (t.sym === '}') {
        if (!inside) throw new Error(`짝 없는 }: ${entry}`);
        return out;
      }
    }
    if (inside) throw new Error(`닫히지 않은 블록이 있습니다: ${entry}`);
    return out;
  };
  return block(false);
}

const ALL_SECURITY_HEADERS = ['Strict-Transport-Security', 'Content-Security-Policy', 'X-Content-Type-Options', 'Referrer-Policy', 'X-Request-Id'];
/** 접근 로그에 넣지 않는 변수 — 쿠키 · 인증 머리 · 질의 문자열(비밀 값이 실릴 수 있다) · 이전 페이지 주소(질의 포함) */
const LOG_FORBIDDEN = ['$http_cookie', '$cookie_', '$http_authorization', '$request_uri', '$args', '$arg_', '$query_string', '$is_args', '$http_referer', '$request '];

/**
 * nginx limit_req(nodelay) 한 칸을 nginx 정수 계산 그대로 흉내 낸다(ngx_http_limit_req_module: rate = n·1000/척도 버림,
 * excess = 앞 excess − rate·ms/1000 + 1000, burst·1000을 넘으면 거절 · 거절은 칸을 바꾸지 않는다). 빈 칸에서 ms마다 되는 만큼 보내는
 * 가장 욕심 많은 출처로 — immediate: 같은 순간에 바로 통과하는 수, perWindow: 어떤 windowMs 구간에서든 통과하는 최대 수
 * (빈 칸에서 시작할 때가 최대), refillMs: 칸을 다 쓴 뒤 하나가 다시 열리기까지. rate 꼴이 틀리면 null(TP119-02).
 */
export function limitReqWindow(rate, burst, windowMs = 60_000) {
  const m = /^(\d+)r\/([sm])$/.exec(String(rate));
  if (!m) return null;
  const perMs = Math.floor((Number(m[1]) * 1000) / (m[2] === 'm' ? 60 : 1)); // nginx ctx->rate(1000배)
  const limit = Number(burst) * 1000;
  let excess = null;
  let last = 0;
  const tryAt = (t) => {
    if (excess === null) { excess = 0; last = t; return true; }
    const ms = t - last;
    let e = excess - Math.floor((perMs * ms) / 1000) + 1000;
    if (e < 0) e = 0;
    if (e > limit) return false;
    excess = e;
    if (ms) last = t;
    return true;
  };
  let immediate = 0;
  while (tryAt(0)) immediate++;
  let perWindow = immediate;
  let refillMs = null;
  for (let t = 1; t < Math.max(windowMs, 4 * 60 * 60 * 1000) && (t < windowMs || refillMs === null); t++) {
    while (tryAt(t)) {
      if (refillMs === null) refillMs = t;
      if (t < windowMs) perWindow++;
    }
  }
  return { immediate, perWindow, refillMs };
}

/** nginx 오류 로그 수준 — 낮은 것부터. 요청 처리 중의 줄(info ~ error)에는 원본 요청 줄 · Referer · 업스트림 주소가 붙는다(TP119-01) */
const ERROR_LOG_LEVELS = ['debug', 'info', 'notice', 'warn', 'error', 'crit', 'alert', 'emerg'];
const errorLogLevel = (d) => (d ? (ERROR_LOG_LEVELS.includes(d.args[1]) ? d.args[1] : 'error') : null);

/**
 * nginx 설정(파일 표 — 저장소 또는 `nginx -T`)을 03 §4 요점으로 검사한다. 돌려주는 값 = 어긴 것 목록(비면 통과).
 */
export function checkNginxConf(files) {
  const out = [];
  const bad = (where, msg) => out.push(`${where}: ${msg}`);
  let tree;
  try { tree = parseNginx(files ?? {}); } catch (e) { return [`nginx.conf: 읽지 못했습니다 — ${e.message}`]; }
  const find = (list, name) => (list ?? []).filter((d) => d.name === name);
  const one = (list, name) => find(list, name)[0];
  const argsOf = (list, name) => one(list, name)?.args ?? null;
  /** 한 블록의 limit_req 칸 이름들(zone=이름) */
  const reqZones = (children) => find(children, 'limit_req').map((d) => String(d.args.find((x) => x.startsWith('zone=')) ?? '').slice(5));
  /** 모든 server 안의 match 위치(이름이 같은 위치가 여러 server에 있을 수 있다) */
  const locsNamed = (list, match) => find(list, 'server').flatMap((s) => find(s.children, 'location').filter((l) => l.args.join(' ') === match));
  const http = one(tree, 'http');

  // 실행 — 비루트 · 읽기 전용 루트
  if (one(tree, 'user')) bad('nginx.conf', 'user 지시어가 있습니다 — 비루트(101)로 시작하므로 두지 않습니다');
  if (!String(argsOf(tree, 'pid')?.[0] ?? '').startsWith('/tmp/')) bad('nginx.conf', 'pid가 /tmp(tmpfs) 아래가 아닙니다(읽기 전용 루트)');
  if (!http) { bad('nginx.conf', 'http 블록이 없습니다'); return out; }
  const h = http.children;
  if (argsOf(h, 'server_tokens')?.[0] !== 'off') bad('http', 'server_tokens off가 아닙니다(판 숨김)');
  for (const key of ['client_body_temp_path', 'proxy_temp_path']) if (!String(argsOf(h, key)?.[0] ?? '').startsWith('/tmp/')) bad('http', `${key}가 /tmp 아래가 아닙니다(읽기 전용 루트)`);

  // 오류 로그(TP119-01 · 03 §8) — 요청 처리 중의 줄(info ~ error)에는 원본 요청 줄(질의) · Referer · 업스트림 주소가 붙고 형식을 바꿀 수 없다.
  // http(없으면 main을 물려받음)는 crit 이상, server · location도 그보다 낮추지 않는다
  const lowLevel = (lvl) => ERROR_LOG_LEVELS.indexOf(lvl) < ERROR_LOG_LEVELS.indexOf('crit');
  const httpLevel = errorLogLevel(one(h, 'error_log')) ?? errorLogLevel(one(tree, 'error_log')) ?? 'error';
  if (lowLevel(httpLevel)) bad('오류 로그', `http 수준 ${httpLevel} — crit보다 낮으면 429 · 413 · 502 등의 오류 줄에 원본 요청 줄(질의 문자열) · Referer가 stderr에 남습니다(error_log /dev/stderr crit)`);
  const walkErrorLog = (children, where) => {
    for (const d of find(children, 'error_log')) if (lowLevel(errorLogLevel(d))) bad('오류 로그', `${where} 수준 ${errorLogLevel(d)} — http의 crit보다 낮춰 요청 줄 · 질의가 남습니다`);
    for (const l of find(children, 'location')) walkErrorLog(l.children, `위치 ${l.args.join(' ')}`);
  };
  for (const s of find(h, 'server')) {
    const ls = find(s.children, 'listen').map((d) => d.args[0]).join(',');
    walkErrorLog(s.children, /(^|:)8443$/.test(ls) ? '443 server' : /(^|:)8080$/.test(ls) ? '80 server' : `server ${ls}`);
  }

  // 접근 로그 — 요청 ID 있음 · 쿠키 · 인증 · 질의 문자열 없음
  const formats = Object.fromEntries(find(h, 'log_format').map((d) => [d.args[0], d.args.slice(1).filter((a) => !a.startsWith('escape=')).join('')]));
  const access = find(h, 'access_log').filter((d) => d.args[0] !== 'off');
  if (!access.length) bad('http', '접근 로그(access_log)가 없습니다');
  for (const a of access) {
    const fmt = formats[a.args[1]];
    if (!fmt) { bad('접근 로그', `형식 ${a.args[1] ?? '(기본 combined — 질의 문자열 · 이전 주소가 들어간다)'}을 정의하지 않았습니다`); continue; }
    if (!fmt.includes('$request_id')) bad('접근 로그', '$request_id(요청 ID)가 없습니다 — api로 넘기는 X-Request-Id와 같은 값이어야 합니다');
    for (const v of LOG_FORBIDDEN) if (`${fmt} `.includes(v)) bad('접근 로그', `${v.trim()}를 기록합니다 — 쿠키 · Authorization · 질의 문자열은 기록하지 않습니다(03 §8)`);
  }

  // 속도 제한(03 §4)
  const zones = Object.fromEntries(find(h, 'limit_req_zone').map((d) => [String(d.args.find((x) => x.startsWith('zone=')) ?? '').replace(/^zone=/, '').split(':')[0],
    { key: d.args[0], rate: String(d.args.find((x) => x.startsWith('rate=')) ?? '').replace(/^rate=/, '') }]));
  const apiZone = Object.entries(zones).find(([, z]) => z.rate === '50r/s')?.[0];
  // 로그인 칸 = 로그인 위치가 쓰는 API 전체 칸 아닌 칸. 없으면 API 칸 · 문서 칸(index.html 위치가 쓰는 칸, TP6704-RR1-02)이 아닌 것
  const docZones = new Set(locsNamed(h, '= /index.html').flatMap((l) => reqZones(l.children)));
  const loginZone = locsNamed(h, '= /api/v1/auth/login').flatMap((l) => reqZones(l.children)).find((z) => z !== apiZone && z in zones)
    ?? Object.keys(zones).find((z) => z !== apiZone && !docZones.has(z)) ?? null;
  if (!loginZone) bad('로그인 속도 제한', 'API 전체 칸 말고 로그인 limit_req_zone이 없습니다(출처 IP당 60초에 10회)');
  if (!apiZone) bad('API 속도 제한', 'rate=50r/s인 limit_req_zone이 없습니다(초당 50회)');
  for (const [name, z] of Object.entries(zones)) if (z.key !== '$binary_remote_addr') bad(`속도 제한 ${name}`, `키가 $binary_remote_addr(출처 IP)가 아닙니다(지금 ${z.key})`);
  if (argsOf(h, 'limit_req_status')?.[0] !== '429') bad('http', 'limit_req_status 429가 아닙니다');

  // 업스트림 — api 두 개(이름 하나 · 내장 DNS), collab은 이름이 없어도 뜨게(resolve)
  const ups = Object.fromEntries(find(h, 'upstream').map((u) => [u.args[0], u.children]));
  const upServer = (host) => Object.entries(ups).find(([, c]) => find(c, 'server').some((s) => s.args[0] === host));
  const apiUp = upServer('api:4310');
  const collabUp = upServer('erd-collab:4320');
  if (!apiUp) bad('upstream', 'api:4310 서버가 없습니다');
  if (!collabUp) bad('upstream', 'erd-collab:4320 서버가 없습니다');
  else if (!find(collabUp[1], 'server').some((s) => s.args.includes('resolve'))) bad('upstream', 'erd-collab:4320에 resolve가 없습니다 — collab 서비스가 없으면 nginx가 기동하지 못합니다');
  if ((apiUp || collabUp) && !one(h, 'resolver')) bad('http', 'resolver가 없습니다(업스트림 이름을 기동 뒤에도 다시 찾기)');

  const servers = find(h, 'server');
  const listens = (s) => find(s.children, 'listen').map((d) => d.args);
  const plain = servers.find((s) => listens(s).some((a) => /(^|:)8080$/.test(a[0])));
  const tls = servers.find((s) => listens(s).some((a) => /(^|:)8443$/.test(a[0]) && a.includes('ssl')));

  // 80 → 443 이동만
  if (!plain) bad('80 → 443', '8080(호스트 80)을 듣는 server가 없습니다');
  else {
    const locs = find(plain.children, 'location');
    const onlyRedirect = locs.length > 0 && locs.every((l) => l.children.length === 1 && l.children[0].name === 'return' && l.children[0].args[0] === '301' && String(l.children[0].args[1]).startsWith('https://'))
      && !one(plain.children, 'root') && !one(plain.children, 'proxy_pass');
    if (!onlyRedirect) bad('80 → 443', '8080 server가 https로 301 이동만 하지 않습니다(화면 · API를 평문으로 내주면 안 됩니다)');
    // 이동 주소의 포트 = HTTPS 게시 포트(TP119-03) — 진입 스크립트가 NEODB_HTTPS_PORT로 만든 조각(/tmp/neodb-runtime/*.conf)이 기본값("")을 덮는다
    const target = String(locs[0]?.children[0]?.args[1] ?? '');
    const hasDefault = find(plain.children, 'set').some((d) => d.args[0] === '$neodb_https_port_suffix');
    const hasInclude = /include\s+\/tmp\/neodb-runtime\/\*\.conf\s*;/.test(String(files?.[NGINX_MAIN] ?? ''));
    if (onlyRedirect && !(target.startsWith('https://$host$neodb_https_port_suffix') && hasDefault && hasInclude)) {
      bad('80 → 443', `이동 주소(${target})에 HTTPS 게시 포트(set $neodb_https_port_suffix "" + include /tmp/neodb-runtime/*.conf — 진입 스크립트 조각)가 없습니다 — NEODB_HTTPS_PORT가 443이 아니면 엉뚱한 포트로 보냅니다`);
    }
  }

  // 공식 ERD 인쇄 전용 입구(T-P6-701 · F-1038) — 8082 평문(호스트에 게시하지 않음 · net-app 안 job-worker Chromium만).
  // 출처 허용 조각(진입 스크립트가 만드는 /tmp/neodb-runtime/print/*.conf) + deny all · 화면 파일 · 렌더 입력 GET 하나만 api로 · 보안 헤더 · 로그 형식 그대로(rt를 남기지 않음 — F-1054)
  const print = servers.find((s) => listens(s).some((a) => /(^|:)8082$/.test(a[0])));
  if (!print) bad('인쇄 입구', '8082를 듣는 server가 없습니다(job-worker Chromium의 공식 ERD 인쇄 — F-1038)');
  else {
    const pc = print.children;
    const w = '인쇄 입구';
    if (listens(print).some((a) => a.join(' ') !== '8082')) bad(w,`listen이 8082 평문(컨테이너 안)이 아닙니다(지금 ${listens(print).map((a) => a.join(' ')).join(', ')})`);
    const access = pc.filter((d) => d.name === 'allow' || d.name === 'deny');
    if (!access.length || access.at(-1).name !== 'deny' || access.at(-1).args[0] !== 'all') bad(w, '마지막 접근 규칙이 deny all이 아닙니다 — net-app 서브넷 밖은 모두 거부');
    if (access.some((d) => d.name === 'allow' && d.args[0] === 'all')) bad(w, 'allow all이 있습니다 — 출처를 net-app 서브넷으로만 엽니다');
    if (!/include\s+\/tmp\/neodb-runtime\/print\/\*\.conf\s*;/.test(String(files?.[NGINX_MAIN] ?? ''))) bad(w, 'include /tmp/neodb-runtime/print/*.conf(진입 스크립트가 NEODB_NET_APP_SUBNET으로 만드는 allow 조각)가 없습니다');
    if (find(pc, 'access_log').some((d) => d.args[0] !== 'off' && d.args[1] !== 'neodb_json') || find(pc, 'log_format').length) bad(w, '접근 로그 형식을 바꿉니다 — http의 neodb_json(질의 없음)만 써야 rt가 남지 않습니다(F-1054)');
    const hdr = Object.fromEntries(find(pc, 'add_header').map((d) => [d.args[0].toLowerCase(), d.args.includes('always')]));
    for (const key of ALL_SECURITY_HEADERS) if (!hdr[key.toLowerCase()]) bad(w, `보안 헤더 ${key}(always)가 없습니다`);
    const plocs = find(pc, 'location');
    for (const l of plocs) {
      const m = l.args.join(' ');
      if (find(l.children, 'add_header').length) bad(w, `위치 ${m}이 add_header를 씁니다 — server의 보안 헤더가 물려지지 않습니다`);
      if (!find(l.children, 'proxy_pass').length) continue;
      if (m !== '~ ^/api/v1/exports/[^/]+/render-input$') bad(w, `위치 ${m}이 api로 보냅니다 — 렌더 입력(GET /api/v1/exports/<id>/render-input) 하나만 엽니다`);
      // 정확히 GET만(F-1760) — limit_except GET은 HEAD도 허용한다(api가 GET 라우트에 HEAD를 자동 등록 → HEAD로 일회 토큰 소모). 위치 첫 줄의 if로 GET 밖을 405
      const gate = l.children?.[0];
      if (!(gate?.name === 'if' && gate.args.join(' ') === '($request_method != GET)' && argsOf(gate.children, 'return')?.[0] === '405' && gate.children.length === 1)) {
        bad(w, `위치 ${m}이 정확히 GET만 받지 않습니다 — 첫 줄에 if ($request_method != GET) { return 405; }(F-1760)`);
      }
      if (one(l.children, 'limit_except')) bad(w, `위치 ${m}에 limit_except가 있습니다 — limit_except GET은 HEAD도 허용합니다(F-1760). if ($request_method != GET) { return 405; }만 씁니다`);
      const ph = Object.fromEntries(find(l.children, 'proxy_set_header').map((d) => [d.args[0].toLowerCase(), d.args[1]]));
      if (ph['x-forwarded-for'] !== '$remote_addr' || ph['x-request-id'] !== '$request_id') bad(w, `위치 ${m}이 X-Forwarded-For · X-Request-Id를 덮어쓰지 않습니다`);
    }
    const printSpa = plocs.find((l) => /\/print\/erd\/$/.test(l.args.at(-1)));
    if (!printSpa || !(argsOf(printSpa.children, 'try_files') ?? []).includes('/index.html')) bad(w, '/print/erd/ 위치가 화면(index.html)을 내주지 않습니다');
    const rest = plocs.find((l) => l.args.join(' ') === '/');
    if (!rest || argsOf(rest.children, 'return')?.[0] !== '404') bad(w, '나머지 경로(location /)가 404가 아닙니다 — 인쇄 화면 · 렌더 입력 밖은 내주지 않습니다');
  }

  if (!tls) { bad('443', '8443 ssl을 듣는 server가 없습니다'); return out; }
  const sv = tls.children;
  if (argsOf(sv, 'http2')?.[0] !== 'on') bad('443', 'http2 on이 아닙니다');
  const protos = argsOf(sv, 'ssl_protocols') ?? argsOf(h, 'ssl_protocols') ?? [];
  if (!(protos.length && protos.every((p) => p === 'TLSv1.2' || p === 'TLSv1.3') && protos.includes('TLSv1.2'))) bad('443', `ssl_protocols가 TLSv1.2 · TLSv1.3만이 아닙니다(지금 ${protos.join(' ') || '없음'})`);
  for (const key of ['ssl_certificate', 'ssl_certificate_key']) if (!String(argsOf(sv, key)?.[0] ?? '').startsWith('/run/secrets/')) bad('443', `${key}가 /run/secrets(비밀 파일) 아래가 아닙니다 — 인증서 · 키를 이미지에 넣지 않습니다(03 §8)`);

  // 위치 목록 — 이름 있는 위치(@)도 같이
  const locations = find(sv, 'location').map((l) => ({ match: l.args.join(' '), children: l.children }));
  const loc = (pred) => locations.find((l) => pred(l.match));
  const proxyHeaders = (children) => {
    const own = find(children, 'proxy_set_header');
    const list = own.length ? own : find(sv, 'proxy_set_header').length ? find(sv, 'proxy_set_header') : find(h, 'proxy_set_header');
    return Object.fromEntries(list.map((d) => [d.args[0].toLowerCase(), d.args[1]]));
  };
  const headersOf = (children) => {
    const own = find(children, 'add_header');
    const list = own.length ? own : find(sv, 'add_header');
    return Object.fromEntries(list.map((d) => [d.args[0].toLowerCase(), { value: d.args[1], always: d.args.includes('always') }]));
  };

  // 보안 헤더(03 §4) — server와, add_header를 쓴 위치마다(nginx는 add_header를 물려주지 않는다)
  const checkHeaders = (where, hdrs) => {
    for (const key of ALL_SECURITY_HEADERS) {
      const v = hdrs[key.toLowerCase()];
      if (!v) { bad(where, `보안 헤더 ${key}가 없습니다`); continue; }
      if (!v.always) bad(where, `보안 헤더 ${key}에 always가 없습니다 — 오류 응답에도 붙어야 합니다`);
    }
    const hsts = hdrs['strict-transport-security']?.value ?? '';
    if (hsts && !(Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0) >= 15552000)) bad(where, 'Strict-Transport-Security max-age가 180일보다 짧습니다');
    if (hdrs['x-content-type-options'] && hdrs['x-content-type-options'].value !== 'nosniff') bad(where, 'X-Content-Type-Options가 nosniff가 아닙니다');
    if (hdrs['x-request-id'] && hdrs['x-request-id'].value !== '$request_id') bad(where, 'X-Request-Id가 $request_id가 아닙니다');
    const csp = hdrs['content-security-policy']?.value;
    if (csp) {
      const dirs = Object.fromEntries(csp.split(';').map((p) => p.trim()).filter(Boolean).map((p) => { const [k, ...v] = p.split(/\s+/); return [k, v]; }));
      if (JSON.stringify(dirs['default-src']) !== JSON.stringify(["'self'"])) bad(where, "Content-Security-Policy default-src가 'self'만이 아닙니다");
      if (JSON.stringify(dirs['frame-ancestors']) !== JSON.stringify(["'none'"])) bad(where, "Content-Security-Policy에 frame-ancestors 'none'이 없습니다");
      if (JSON.stringify(dirs['object-src']) !== JSON.stringify(["'none'"])) bad(where, "Content-Security-Policy object-src 'none'이 없습니다");
      for (const [k, v] of Object.entries(dirs)) {
        if (v.some((x) => /^'(unsafe-inline|unsafe-eval|unsafe-hashes|wasm-unsafe-eval)'$/.test(x))) bad(where, `Content-Security-Policy ${k}에 ${v.join(' ')} — 인라인 · eval을 허용하지 않습니다`);
        if (v.some((x) => /^(https?:|wss?:|\*|[a-z0-9.-]+\.[a-z]{2,})/i.test(x) && x !== 'data:')) bad(where, `Content-Security-Policy ${k}가 바깥 출처(${v.join(' ')})를 허용합니다 — 자기 출처만`);
      }
    }
  };
  checkHeaders('443 server', headersOf([]));
  for (const l of locations) if (find(l.children, 'add_header').length) checkHeaders(`위치 ${l.match}`, headersOf(l.children));

  // 점검 페이지(T-P6-704 · BH-ops-status-034 ~ 036) — api에 닿지 못하면(502 · 503 · 504) 상태 코드 그대로 정적 한 파일. 오류 처리로만 닿고(internal) · 앱 번들과 다른 폴더 · 캐시 안 함
  {
    const w = '점검 페이지';
    // TP6704-01 · 04 §8.3: 문서 요청(index.html)만 준비 확인(auth_request → 내부 /readyz) → 실패면 503 점검 페이지. API는 HTML이 아니라 503 JSON
    if (find(sv, 'error_page').some((d) => d.args.at(-1) === '/maintenance.html')) bad(w, 'server에 error_page …/maintenance.html이 있습니다 — /api/ 응답(연결 실패 502 · 504)이 HTML이 됩니다. API는 503 JSON(@api_unavailable)을 유지하고 점검 페이지는 location = /index.html에만 둡니다');
    const sep = find(sv, 'error_page').find((d) => d.args.at(-1) === '@api_unavailable');
    if (!sep || !['502', '503', '504'].every((c) => sep.args.includes(c))) bad(w, 'server에 error_page 502 503 504 = @api_unavailable이 없습니다 — api에 닿지 못할 때 API 요청이 503 JSON(SERVER_UNAVAILABLE)을 받지 못합니다');
    if (!loc((m) => m === '@api_unavailable')) bad(w, 'location @api_unavailable(503 JSON SERVER_UNAVAILABLE · Retry-After)이 없습니다');
    const idx = loc((m) => m === '= /index.html');
    if (!idx) bad(w, 'location = /index.html이 없습니다 — 문서 요청의 준비 확인 · 점검 페이지를 둘 곳');
    else {
      const ar = argsOf(idx.children, 'auth_request')?.[0];
      if (ar !== '/_neodb_ready') bad(w, `location = /index.html에 auth_request /_neodb_ready가 없습니다(지금 ${ar ?? '없음'}) — api가 내려가도 화면이 200으로 열려 점검 페이지가 나오지 않습니다`);
      const iep = find(idx.children, 'error_page').find((d) => d.args.at(-1) === '/maintenance.html');
      if (!iep || !['500', '502', '503', '504'].every((c) => iep.args.includes(c)) || !iep.args.includes('=503')) bad(w, `location = /index.html의 error_page가 500 502 503 504 =503 /maintenance.html이 아닙니다(지금 ${iep?.args.join(' ') ?? '없음'}) — 준비 확인 실패(500)를 503 점검 페이지로 내보냅니다`);
      // TP6704-RR1-02: 문서 요청은 API · 로그인 칸이 아닌 따로 된 칸으로 센다(auth_request 앞 단계) · 넘치면 429 JSON(이 위치의 error_page가 server 것을 가리므로 다시 적는다)
      const dz = reqZones(idx.children);
      if (!dz.some((z) => z in zones && z !== apiZone && z !== loginZone) || dz.some((z) => z === apiZone || z === loginZone)) bad(w, `location = /index.html에 문서 전용 limit_req(API · 로그인 칸이 아닌 limit_req_zone)가 없습니다(지금 ${dz.join(' ') || '없음'}) — 화면 열기가 몰리면 /readyz DB 확인이 그대로 늘거나 /api/ · /collab 한도를 먹습니다`);
      const e429 = find(idx.children, 'error_page').find((d) => d.args.includes('429'));
      if (!e429 || e429.args.at(-1) !== '@rate_limited') bad(w, `location = /index.html에 error_page 429 = @rate_limited가 없습니다(지금 ${e429?.args.join(' ') ?? '없음'}) — 문서 한도 초과가 429 JSON이 아니라 nginx 기본 HTML이 됩니다`);
      // F-1891: 같은 까닭으로 413 = @too_large도 다시 적는다(없으면 /index.html에 큰 본문을 보낼 때 nginx 기본 413 HTML)
      const e413 = find(idx.children, 'error_page').find((d) => d.args.includes('413'));
      if (!e413 || e413.args.at(-1) !== '@too_large') bad(w, `location = /index.html에 error_page 413 = @too_large가 없습니다(지금 ${e413?.args.join(' ') ?? '없음'}) — 이 위치의 error_page가 server 것을 가려 본문 상한 초과가 413 JSON이 아니라 nginx 기본 HTML이 됩니다`);
    }
    const rl = loc((m) => m === '= /_neodb_ready');
    if (!rl) bad(w, 'location = /_neodb_ready(준비 확인 내부 위치)가 없습니다');
    else {
      if (!one(rl.children, 'internal')) bad(w, 'location = /_neodb_ready에 internal이 없습니다 — 바깥에서 준비 상태(/readyz)를 부를 수 있습니다');
      // F-1892(TP6704-RR2-01): 준비 확인은 전용 upstream으로 — /readyz 503(http_503 = 실패한 시도)이 /api/ 쪽 실패 기록이 되면
      // 두 api가 잠깐 준비 안 됨일 때 회복 뒤에도 fail_timeout(10s) 동안 /api/ · /api/healthz가 빠진다. 같은 api:4310 서버 · max_fails=0 · 다른 위치는 쓰지 않음
      const rp = argsOf(rl.children, 'proxy_pass')?.[0] ?? '';
      const rm = /^http:\/\/([^/]+)\/readyz$/.exec(rp);
      if (!rm) bad(w, `location = /_neodb_ready가 api /readyz를 확인하지 않습니다(지금 ${rp || '없음'})`);
      else if (!(rm[1] in ups)) bad(w, `location = /_neodb_ready의 upstream ${rm[1]}이 없습니다 — 준비 확인 전용 upstream(server api:4310 resolve max_fails=0)을 둡니다`);
      else if (rm[1] === apiUp?.[0] || rm[1] === collabUp?.[0]) bad(w, `location = /_neodb_ready가 /api/와 같은 upstream ${rm[1]}을 씁니다 — 준비 확인 전용 upstream(같은 api 서버 · max_fails=0)으로 보냅니다. 공유하면 /readyz 503이 /api/ 실패 기록이 되어 두 api가 10초 동안 /api/에서 빠집니다(F-1892)`);
      else {
        const rname = rm[1];
        const rs = find(ups[rname], 'server');
        if (!rs.length || rs.some((s) => s.args[0] !== 'api:4310')) bad(w, `upstream ${rname}(준비 확인 전용)의 server가 api:4310이 아닙니다(지금 ${rs.map((s) => s.args[0]).join(' ') || '없음'}) — /api/와 같은 api 서버들을 확인합니다`);
        if (!rs.length || rs.some((s) => !s.args.includes('max_fails=0'))) bad(w, `upstream ${rname}(준비 확인 전용)의 server에 max_fails=0이 없습니다 — 503 한 번에 그 api가 10초 동안 준비 확인에서 빠져, api가 돌아와도 점검 페이지가 남습니다`);
        const usesReady = (p) => new RegExp(`^https?://${rname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/|$)`).test(String(p ?? ''));
        for (const s of find(h, 'server')) for (const l of find(s.children, 'location')) {
          const m = l.args.join(' ');
          if (m !== '= /_neodb_ready' && usesReady(argsOf(l.children, 'proxy_pass')?.[0])) bad(w, `upstream ${rname}(준비 확인 전용)을 위치 ${m}도 씁니다 — 실패 기록이 다시 섞입니다. /api/ 등은 ${apiUp?.[0] ?? 'api upstream'}을 씁니다`);
        }
      }
      if (argsOf(rl.children, 'proxy_pass_request_body')?.[0] !== 'off') bad(w, 'location = /_neodb_ready에 proxy_pass_request_body off가 없습니다 — 준비 확인에 요청 본문을 보내지 않습니다');
      for (const [k, max] of [['proxy_connect_timeout', 2], ['proxy_read_timeout', 3]]) {
        const v = argsOf(rl.children, k)?.[0];
        const sec = v && /^\d+s?$/.test(v) ? Number.parseInt(v, 10) : NaN;
        if (!(sec > 0 && sec <= max)) bad(w, `location = /_neodb_ready의 ${k}가 ${max}s 이하가 아닙니다(지금 ${v ?? '없음 — nginx 기본 60s'}) — api가 멈추면 화면 열기가 오래 멈춥니다`);
      }
      // TP6704-RR1-02: 준비 확인에는 한도를 걸지 않는다(문서 칸은 index.html에서) — API 칸이면 /api/ · /collab 한도를 먹고, 하위 요청의 429는 503 점검 화면이 된다
      if (find(rl.children, 'limit_req').length) bad(w, `location = /_neodb_ready에 limit_req(${reqZones(rl.children).join(' ')})가 있습니다 — 하위 요청의 429가 503 점검 화면이 되고 API 칸이면 /api/ · /collab 한도를 먹습니다. 문서 한도는 location = /index.html에 둡니다`);
      // TP6704-RR1-01 · 04 §8.3: 한 대가 준비 안 됨(503) · 502 · 504 · 연결 오류 · 시간 초과면 다른 api로 — 기본(error timeout)만이면 api-1 503 · api-2 200인데 점검 페이지
      const nu = argsOf(rl.children, 'proxy_next_upstream') ?? [];
      if (nu.includes('off') || !['error', 'timeout', 'http_502', 'http_503', 'http_504'].every((c) => nu.includes(c))) bad(w, `location = /_neodb_ready의 proxy_next_upstream이 error timeout http_502 http_503 http_504가 아닙니다(지금 ${nu.join(' ') || '없음 — nginx 기본 error timeout'}) — 한 api가 준비 안 됨(503)이면 다른 api가 준비돼도 점검 페이지가 나옵니다`);
      const tries = argsOf(rl.children, 'proxy_next_upstream_tries')?.[0];
      // TP6705-01 · F-1893: 정확히 2 — api 두 대를 한 번씩. 3 이상이면 넘길 시간 6s(연결 2s + 읽기 3s) 안에서 같은 api를 다시 시도하는 셈이고, 1 · 0(제한 없음)은 두 번째 api를 못 보거나 끝없이 넘긴다
      if (tries !== '2') bad(w, `location = /_neodb_ready의 proxy_next_upstream_tries가 2가 아닙니다(지금 ${tries ?? '없음'}) — api 두 대를 한 번씩 확인합니다(넘길 시간 6s와 맞물림)`);
      const nto = argsOf(rl.children, 'proxy_next_upstream_timeout')?.[0];
      const ntoSec = nto && /^\d+s?$/.test(nto) ? Number.parseInt(nto, 10) : NaN;
      // F-1893: 짧으면(1s 등) 첫 api가 멈췄을 때(연결 2s + 읽기 3s) 두 번째 api를 시도하지 못한다 — 6s 그대로(길면 화면 열기가 오래 멈춘다)
      if (ntoSec !== 6) bad(w, `location = /_neodb_ready의 proxy_next_upstream_timeout이 6s가 아닙니다(지금 ${nto ?? '없음 — 제한 없음'}) — 짧으면 첫 api가 멈췄을 때 두 번째 api를 시도하지 못하고, 길면 — 두 대가 모두 멈추면 화면 열기가 오래 멈춥니다`);
    }
    for (const l of locations) {
      if (l.match === '= /index.html') continue;
      if (one(l.children, 'auth_request')) bad(w, `위치 ${l.match}에 auth_request가 있습니다 — 준비 확인은 문서 요청(location = /index.html)만 합니다(/api/ · /assets/ · /collab은 그대로)`);
    }
    const ml = loc((m) => m === '= /maintenance.html');
    if (!ml) bad(w, 'location = /maintenance.html이 없습니다 — error_page가 가리킬 정적 파일 위치');
    else {
      if (!one(ml.children, 'internal')) bad(w, 'location = /maintenance.html에 internal이 없습니다 — 오류 처리로만 닿아야 합니다(바깥에서 직접 부르면 404)');
      const mroot = argsOf(ml.children, 'root')?.[0];
      if (mroot !== '/usr/share/nginx/maintenance') bad(w, `root가 /usr/share/nginx/maintenance가 아닙니다(지금 ${mroot ?? '없음'}) — 화면 빌드(앱 번들)와 다른 폴더에 둡니다(web.Dockerfile)`);
      const cc = headersOf(ml.children)['cache-control'];
      if (!(cc && /\bno-store\b/.test(cc.value) && cc.always)) bad(w, 'Cache-Control "no-store" always가 없습니다 — 오류 상태의 안내를 브라우저 · 프록시가 저장하지 않게 합니다');
    }
  }

  // 본문 상한 — 기본 2MB 이하, 업로드 위치만 25MB, dbcat 미리보기 올리기만 101MB(F-1580 — 파일 합계 100MB + 머리 여유 1MB, 본문 흘리기)
  const maxBody = toBytes(argsOf(sv, 'client_max_body_size')?.[0] ?? argsOf(h, 'client_max_body_size')?.[0] ?? '1m');
  if (!(maxBody > 0 && maxBody <= 2 * MIB)) bad('443', `기본 client_max_body_size가 2m 이하가 아닙니다(지금 ${argsOf(sv, 'client_max_body_size')?.[0] ?? '없음'})`);
  const DBCAT_UPLOAD = '~ ^/api/v1/dbcat/sources/[^/]+/previews$';
  for (const l of locations) {
    const v = argsOf(l.children, 'client_max_body_size')?.[0];
    if (v === undefined) continue;
    if (l.match === DBCAT_UPLOAD) {
      if (toBytes(v) !== 101 * MIB) bad(`위치 ${l.match}`, `dbcat 미리보기 올리기 client_max_body_size가 101m이 아닙니다(지금 ${v}) — 파일 합계 100MB + 머리 여유 1MB`);
      if (argsOf(l.children, 'proxy_request_buffering')?.[0] !== 'off') bad(`위치 ${l.match}`, 'dbcat 미리보기 올리기에 proxy_request_buffering off가 없습니다 — 100MB 본문을 nginx에 쌓지 않고 흘립니다');
      // TP6G6B5-02: 상한만 맞고 api로 보내지 않으면(return 404 · 다른 업스트림) 올리기가 api에 닿지 않는다 — 이름 경계까지 견준다(neodb_api_ready가 통과하지 않게)
      const pass = find(l.children, 'proxy_pass').map((d) => String(d.args[0] ?? ''));
      if (!(pass.length === 1 && new RegExp(`^http://${apiUp?.[0] ?? '?'}$`).test(pass[0]))) bad(`위치 ${l.match}`, `dbcat 미리보기 올리기가 api 업스트림(proxy_pass http://${apiUp?.[0] ?? '?'};)으로 보내지 않습니다(지금 ${pass.join(', ') || '없음'})`);
      if (find(l.children, 'return').length) bad(`위치 ${l.match}`, 'dbcat 미리보기 올리기에 return이 있습니다 — api로 보내기 전에 답해 올리기가 api에 닿지 않습니다');
    } else if (!/\/uploads?\//.test(l.match)) bad(`위치 ${l.match}`, `업로드 위치가 아닌데 client_max_body_size(${v})를 바꿉니다`);
    else if (toBytes(v) !== 25 * MIB) bad(`위치 ${l.match}`, `업로드 client_max_body_size가 25m이 아닙니다(지금 ${v})`);
  }
  if (!locations.some((l) => /\/uploads?\//.test(l.match) && argsOf(l.children, 'client_max_body_size')?.[0])) bad('업로드', '업로드 위치(client_max_body_size 25m)가 없습니다');
  if (!locations.some((l) => l.match === DBCAT_UPLOAD && argsOf(l.children, 'client_max_body_size')?.[0])) bad('업로드', `dbcat 미리보기 올리기 위치(location ${DBCAT_UPLOAD} — client_max_body_size 101m)가 없습니다 — 기본 2MB에 걸려 413(F-1580)`);

  // 화면(SPA)
  const root = loc((m) => m === '/');
  if (!root || !(argsOf(root.children, 'try_files') ?? []).includes('/index.html')) bad('위치 /', '모르는 경로를 index.html로 돌리지 않습니다(try_files … /index.html)');
  const noCache = (children) => argsOf(children, 'expires')?.[0] === 'epoch' || /no-cache|no-store/.test(String(argsOf(children, 'add_header')?.join(' ') ?? ''));
  const idx = loc((m) => m === '= /index.html');
  if (!idx || !noCache(idx.children)) bad('위치 = /index.html', 'index.html이 no-cache가 아닙니다(expires epoch)');
  if (root && !noCache(root.children)) bad('위치 /', 'SPA 대체 응답(index.html)이 no-cache가 아닙니다');
  const assets = loc((m) => m === '/assets/' || m === '^~ /assets/');
  const exp = argsOf(assets?.children, 'expires')?.[0];
  if (!assets || !(exp === 'max' || /^\d+[dy]$/.test(String(exp)))) bad('위치 /assets/', '해시 파일을 오래 캐시하지 않습니다(expires max)');
  if (assets && !(argsOf(assets.children, 'try_files') ?? []).includes('=404')) bad('위치 /assets/', '없는 해시 파일을 index.html로 돌립니다(try_files $uri =404)');

  // API 위치 — XFF 덮어쓰기 · 요청 ID · 속도 제한
  const limits = (children) => find(children, 'limit_req').map((d) => ({ zone: String(d.args.find((x) => x.startsWith('zone=')) ?? '').slice(5), burst: Number(String(d.args.find((x) => x.startsWith('burst=')) ?? 'burst=0').slice(6)), nodelay: d.args.includes('nodelay') }));
  for (const l of locations.filter((x) => find(x.children, 'proxy_pass').length)) {
    const ph = proxyHeaders(l.children);
    if (ph['x-forwarded-for'] !== '$remote_addr') bad(`위치 ${l.match}`, `X-Forwarded-For를 $remote_addr로 덮어쓰지 않습니다(지금 ${ph['x-forwarded-for'] ?? '없음'}) — 사용자가 위조한 값이 api에 닿습니다(03 §17.4)`);
    if (ph['x-request-id'] !== '$request_id') bad(`위치 ${l.match}`, `X-Request-Id를 $request_id로 넘기지 않습니다(지금 ${ph['x-request-id'] ?? '없음'})`);
    if (!/^\$http_host$|^\$host$/.test(String(ph.host ?? ''))) bad(`위치 ${l.match}`, 'Host를 브라우저 값으로 넘기지 않습니다(api 가드가 Origin host와 견준다)');
    // 준비 확인 내부 위치는 API 칸을 쓰지 않는다(TP6704-RR1-02 — 위 점검 페이지 검사가 한도가 없는지 본다)
    if (l.match === '= /_neodb_ready') continue;
    if (apiZone && !limits(l.children).some((z) => z.zone === apiZone && z.burst === 100 && z.nodelay)) bad(`위치 ${l.match}`, `API 전체 limit_req(zone=${apiZone} burst=100 nodelay)가 없습니다`);
  }
  const api = loc((m) => m === '/api/');
  if (!api) bad('위치 /api/', '없습니다');
  // 이름 경계까지 견준다 — http://neodb_api_ready(준비 확인 전용, F-1892)가 startsWith로 통과하지 않게
  else if (!new RegExp(`^http://${apiUp?.[0] ?? '?'}(/|$)`).test(String(argsOf(api.children, 'proxy_pass')?.[0] ?? ''))) bad('위치 /api/', 'api 업스트림으로 보내지 않습니다');
  const login = loc((m) => m === '= /api/v1/auth/login');
  const ll = login ? limits(login.children).find((z) => z.zone === loginZone) : null;
  if (!login || !ll || !ll.nodelay) bad('로그인 속도 제한', `= /api/v1/auth/login 위치에 limit_req zone=${loginZone ?? '?'} … nodelay가 없습니다(10번까지 바로, 11번째 429)`);
  else {
    // 출처 IP당 어떤 60초 구간에서도 10번 · 처음 10번은 바로(03 §4, TP119-02) — nginx 정수 계산 그대로 센다
    const w = limitReqWindow(zones[loginZone]?.rate, ll.burst);
    if (!w || w.immediate !== 10 || w.perWindow > 10) {
      bad('로그인 속도 제한', `rate=${zones[loginZone]?.rate} burst=${ll.burst} — 처음 ${w?.immediate ?? '?'}번 바로 · 어떤 60초 구간에서 최대 ${w?.perWindow ?? '?'}번(처음 10번 바로 · 60초에 10번 이하여야 합니다)`);
    }
  }
  if (!loc((m) => m === '= /api/healthz')) bad('위치 = /api/healthz', '없습니다(api 살아 있음 프록시)');

  // SSE — 버퍼링 끔 · 1시간 · X-Accel-Buffering: no
  const sse = loc((m) => m.includes('/api/v1/events'));
  if (!sse) bad('SSE', '/api/v1/events 위치가 없습니다');
  else {
    if (argsOf(sse.children, 'proxy_buffering')?.[0] !== 'off') bad('SSE', 'proxy_buffering off가 아닙니다');
    if (!['1h', '3600s', '3600', '60m'].includes(argsOf(sse.children, 'proxy_read_timeout')?.[0])) bad('SSE', `proxy_read_timeout이 1h가 아닙니다(지금 ${argsOf(sse.children, 'proxy_read_timeout')?.[0] ?? '기본 60s'})`);
    if (headersOf(sse.children)['x-accel-buffering']?.value !== 'no') bad('SSE', 'X-Accel-Buffering: no가 없습니다');
  }

  // WebSocket /collab — 업그레이드 · 1시간 · 버퍼링 끔 · collab 없으면 503
  const ws = loc((m) => m === '/collab' || m === '/collab/' || m === '^~ /collab');
  if (!ws) bad('/collab', '위치가 없습니다');
  else {
    const ph = proxyHeaders(ws.children);
    if (argsOf(ws.children, 'proxy_http_version')?.[0] !== '1.1') bad('/collab', 'proxy_http_version 1.1이 아닙니다');
    if (ph.upgrade !== '$http_upgrade') bad('/collab', 'Upgrade 머리를 넘기지 않습니다');
    if (!ph.connection || ph.connection === '""' || ph.connection === '') bad('/collab', 'Connection 머리(업그레이드)를 넘기지 않습니다');
    if (!['1h', '3600s', '3600', '60m'].includes(argsOf(ws.children, 'proxy_read_timeout')?.[0])) bad('/collab', `proxy_read_timeout이 1h가 아닙니다(지금 ${argsOf(ws.children, 'proxy_read_timeout')?.[0] ?? '기본 60s'})`);
    if (argsOf(ws.children, 'proxy_buffering')?.[0] !== 'off') bad('/collab', 'proxy_buffering off가 아닙니다');
    if (!String(argsOf(ws.children, 'proxy_pass')?.[0] ?? '').startsWith(`http://${collabUp?.[0] ?? '?'}`)) bad('/collab', 'collab 업스트림으로 보내지 않습니다');
    const ep = find(ws.children, 'error_page').find((d) => d.args.includes('502'));
    const named = ep ? locations.find((l) => l.match === ep.args.at(-1)) : null;
    const ret = named ? argsOf(named.children, 'return') : null;
    if (!ep || !named || ret?.[0] !== '503') bad('/collab', 'collab이 없거나 닿지 않을 때 502 대신 503(준비 안 됨)으로 답하지 않습니다');
  }
  return out;
}
