// 시나리오 DB 초기화 — 판정 함수와 실행 순서 (T-P1-11c, docs/impl/03-test-plan.md §4 '초기화')
// 진입점은 scripts/e2e-db-reset.mjs(npm run e2e:db:reset). QA · 역할 시나리오 · 권한 감사 fixture 는 resetScenarioDb() 를 시나리오 시작마다 부른다.
//   --snapshot : 지금 DB(시드 · 시험 계정 끝난 상태)를 TEMPLATE <DB>_tpl 로 만든다 — 원본 확인 → <DB>_tpl_new 로 복제 → 성공하면 기존 _tpl 을
//                표시 풀고 DROP … WITH (FORCE) → 새 사본을 _tpl 로 이름 바꾸고 표시(TP111C-04 — 복제가 실패하면 기존 TEMPLATE 은 그대로).
//   (인수 없음): <DB> 를 DROP … WITH (FORCE) → CREATE DATABASE <DB> TEMPLATE <DB>_tpl OWNER neodb_owner → 20-database.sql(DB 단위 권한 — 복제로 따라오지 않음).
//                TEMPLATE 이 없으면 아무것도 지우지 않고 실패 + --snapshot 안내.
//                → (T-P1-13s) 복제한 DB 에서 시험 계정 중 임시 비밀번호 계정(tdatmp)만 기한을 지금 + TEMP_PASSWORD_HOURS 로 새로 고침
//                  (스냅샷 하루 뒤에도 tdatmp 로그인 가능 — 시험 DB 이름만 · pw_temp_until 한 열만, e2e-db-prepare-lib tempPwRefreshSql).
//   --dry-run  : 대상 이름 · 실행할 SQL 만 출력(Docker 를 부르지 않음). 거부면 이유와 종료 2.
// 안전장치(e2e-db-prepare-lib 재사용): GIT_* 를 지운 환경으로 스크립트 위치에서 git-dir ≠ git-common-dir 이면 worktree.
//   worktree = scripts/worktree-env.ps1 배정 기록(<git 공용 디렉터리>/neodb-worktrees.json)의 이 worktree DB 와 .env 두 주소의 DB 가 같을 때 그 DB · _tpl 만.
//   main 체크아웃 = neodb_gate · neodb_gate_tpl 만 — e2e:db:prepare 의 judgeCheckout(기본 체크아웃 · main 브랜치)을 통과해야 한다(TP111C-03). 개발 DB neodb · 다른 worktree DB · 빈 이름 · 따옴표 섞인 이름은 거부.
//   첫 DB 변경 전에 두 주소의 접속 대상(루프백 · 개발 컨테이너 게시 주소+포트 · 사용자 · DB 이름)을 확인한다.
// 비밀번호는 명령 줄 · 출력에 쓰지 않는다 — docker exec 슈퍼유저 psql(worktree-env.ps1 과 같은 방식). 오류 출력은 가린 뒤 보인다.
// WITH (FORCE) 는 API 연결 풀의 연결을 끊는다 — pg 풀은 다음 요청에서 새로 붙는다(T-P1-11c 실제 확인: 서버를 띄운 채 초기화 → /healthz · 로그인).
// 종료 코드: 0 성공 · 2 인자 · 판정 거부(아무것도 바꾸지 않음) · 1 실행 실패(TEMPLATE 없음 포함 — DB 를 바꾼 뒤의 실패는 남은 상태와 복구 명령을 함께 알린다).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import {
  CONTAINER, DB_OWNER, DB_USERS, GATE_DB, LOCAL_HOSTS, checkDbTarget, gitEnv, isWorktree, judgeCheckout, loadTempPwPlan, nodeDeps, psqlArgs, publishedBindings, redactSecrets,
  runTempPwRefresh, tempPwRefreshLines, tempPwRefreshSql,
} from './e2e-db-prepare-lib.mjs';

export const TPL_SUFFIX = '_tpl';
// 스냅샷을 먼저 만드는 새 이름(TP111C-04) — 복제가 끝난 뒤에만 기존 TEMPLATE 과 바꿔 끼운다.
// TP111C-11: <DB>_new(TEMPLATE 이름 뒤가 아니라 DB 이름 뒤) — worktree-env.ps1 의 가장 긴 DB 이름(59바이트)에도 63바이트 안이고 _tpl 과 다르다.
export const STAGE_SUFFIX = '_new';
// PostgreSQL 식별자 한도(NAMEDATALEN - 1) — 넘는 이름은 서버가 잘라서 다른 DB 와 같아질 수 있다
export const PG_IDENT_MAX = 63;
const identBytes = (n) => Buffer.byteLength(String(n ?? ''), 'utf8');
const identCut = (n) => Buffer.from(String(n ?? ''), 'utf8').subarray(0, PG_IDENT_MAX).toString('latin1');
/** 대상 · TEMPLATE · 새 사본 이름의 식별자 문제(바이트 길이 63 기준) — 넘거나, 잘린 뒤 서로 같으면 이유 목록 */
export function identifierProblems(names) {
  const out = [];
  for (const n of names) if (identBytes(n) > PG_IDENT_MAX) out.push(`DB 이름 ${show(n)} 이 ${identBytes(n)}바이트다(PostgreSQL 식별자 ${PG_IDENT_MAX}바이트 넘음 — 잘려서 다른 DB 를 가리킬 수 있다)`);
  if (new Set(names.map(identCut)).size !== names.length) out.push(`DB · TEMPLATE · 새 사본 이름이 ${PG_IDENT_MAX}바이트 안에서 서로 다르지 않다(${names.map(show).join(' · ')})`);
  return out;
}
export const REGISTRY_FILE = 'neodb-worktrees.json';
const URL_KEYS = ['DATABASE_URL', 'DATABASE_OWNER_URL'];
const SAFE_DB = /^neodb_[a-z0-9_]+$/;
const CREATE_TRIES = 3;

export const USAGE = [
  '사용법: npm run e2e:db:reset [-- --snapshot] [-- --dry-run]',
  '  시나리오 DB 초기화 — .env 의 DB 를 TEMPLATE <DB>_tpl 에서 다시 만든다(worktree = 배정된 그 worktree DB, main = neodb_gate).',
  '  --snapshot  지금 DB(시드 · 시험 계정 끝난 상태)로 TEMPLATE <DB>_tpl 을 새로 만든다(worktree 시드 뒤 한 번)',
  '  --dry-run   대상 이름과 실행할 SQL 만 출력(DB · Docker 를 건드리지 않음)',
].join('\n');

export function parseResetArgs(argv) {
  const o = { snapshot: false, dryRun: false, help: false };
  for (const a of argv) {
    if (a === '--snapshot') o.snapshot = true;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else throw new Error(`알 수 없는 인자: ${a}`);
  }
  return o;
}

/** postgres 주소의 DB 이름(경로, 퍼센트 해석) — postgres:// 주소가 아니면 null */
export function dbNameFromUrl(url) {
  const m = /^postgres(?:ql)?:\/\/[^/?#]*\/?([^?#]*)/i.exec(String(url ?? ''));
  if (!m || url == null) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

/** 배정 기록 키 — worktree-env.ps1 Get-NormPath(전체 경로 · 끝 구분자 없음 · 소문자)와 같게 */
export function registryKey(top, platform = process.platform) {
  const p = platform === 'win32' ? path.win32.resolve(top) : path.posix.resolve(top);
  return p.replace(/[\\/]+$/, '').toLowerCase();
}

/** 배정 기록 글(PowerShell 이 쓴 JSON — BOM 가능)에서 그 키의 DB 이름. 없거나 읽을 수 없으면 null */
export function registryDb(text, key) {
  if (text == null) return null;
  try {
    const db = JSON.parse(String(text).replace(/^\uFEFF/, ''))?.[key]?.db;
    return typeof db === 'string' ? db : null;
  } catch {
    return null;
  }
}

const show = (v) => (/^[\w.-]{1,80}$/.test(String(v ?? '')) ? String(v) : JSON.stringify(String(v ?? '')).slice(0, 80));
/**
 * 대상 판정 — { ok, db, tpl, reasons }. app · owner = .env 두 주소의 DB 이름, registry = 배정 기록의 이 worktree DB(main 은 쓰지 않음).
 */
export function resetTargets({ worktree, app, owner, registry }) {
  const reasons = [];
  if (app !== owner) reasons.push(`두 주소의 DB 이름이 다르다(DATABASE_URL ${show(app)} · DATABASE_OWNER_URL ${show(owner)})`);
  if (worktree) {
    if (typeof app !== 'string' || !SAFE_DB.test(app)) reasons.push(`허용하지 않는 DB 이름 ${show(app)} — worktree-env.ps1 이 배정한 이 worktree DB(neodb_<작업>_<해시>)만`);
    else if (app.endsWith(TPL_SUFFIX)) reasons.push(`TEMPLATE 이름(${TPL_SUFFIX})을 .env 가 직접 가리킨다 — 업무 DB 이름이어야 한다`);
    else if (app === GATE_DB || app.startsWith(`${GATE_DB}_`)) reasons.push(`관문 DB(${GATE_DB})는 main 체크아웃에서만`);
    else if (registry == null) reasons.push('배정 기록에 이 worktree 가 없다 — scripts/worktree-env.ps1 을 먼저 실행한다');
    else if (registry !== app) reasons.push(`.env 의 DB ${show(app)} 가 배정 기록의 이 worktree DB ${show(registry)} 와 다르다(다른 worktree DB 를 건드리지 않는다)`);
  } else if (app !== GATE_DB) {
    reasons.push(`main 에서는 ${GATE_DB} 만 초기화한다(.env 의 DB ${show(app)} — 개발 DB neodb 는 건드리지 않는다)`);
  }
  const tpl = `${app ?? ''}${TPL_SUFFIX}`;
  const stage = `${app ?? ''}${STAGE_SUFFIX}`;
  // TP111C-11: 첫 변경 전에 세 이름을 바이트 길이 63 기준으로 검사 — 넘거나 같아지면 거부(종료 2 · 아무것도 바꾸지 않음)
  if (typeof app === 'string' && app) reasons.push(...identifierProblems([app, tpl, stage]));
  return { ok: reasons.length === 0, db: app, tpl, stage, reasons };
}

/** 판정된 세 이름(DB · TEMPLATE · 스냅샷 새 이름)만 통과 — 그 밖 · 따옴표 섞인 이름은 던진다 */
export function assertResetDb(name, t) {
  if (!t?.ok || typeof name !== 'string' || !SAFE_DB.test(name) || (name !== t.db && name !== t.tpl && name !== t.stage)) {
    throw new Error(`허용하지 않는 DB 이름: ${show(name)} — 판정된 대상(${show(t?.db)} · ${show(t?.tpl)})만 만들거나 지운다`);
  }
  const ident = identifierProblems([t.db, t.tpl, t.stage]);
  if (ident.length) throw new Error(`허용하지 않는 DB 이름: ${ident.join(' · ')}`);
  return name;
}

/** 할 일 목록 — 실행 · --dry-run 이 같은 목록을 쓴다 */
export function resetSteps(t, { snapshot, tempPw }) {
  const q = (n) => `"${assertResetDb(n, t)}"`;
  const head = [
    { id: 'container', title: `개발 컨테이너 ${CONTAINER} 실행 중인지 확인`, kind: 'container' },
    { id: 'check-targets', title: `두 주소의 접속 대상 확인 — 호스트 ${LOCAL_HOSTS.join(' · ')} · ${CONTAINER} 게시 주소+포트 · 사용자 neodb_app · ${DB_OWNER} · DB ${t.db}`, kind: 'check-targets' },
  ];
  if (snapshot) {
    // TP111C-04: 원본 확인 → 새 이름으로 복제 → 성공한 뒤에만 기존 TEMPLATE 을 지우고 바꿔 끼운다. 복제까지 실패하면 기존 TEMPLATE 은 그대로.
    const again = `원인을 고친 뒤 npm run e2e:db:reset -- --snapshot 을 다시 실행한다(${t.db} 는 그대로라 다시 만들 수 있다)`;
    return [...head,
      { id: 'need-source', title: `원본 ${t.db} 가 있는지 확인(없으면 아무것도 바꾸지 않음)`, kind: 'need-source' },
      { id: 'drop-staging', title: `지난 실패로 남은 ${t.stage} 가 있으면 지운다`, kind: 'sql', sql: `DROP DATABASE IF EXISTS ${q(t.stage)} WITH (FORCE)`,
        state: `기존 TEMPLATE ${t.tpl} 은 그대로다. 복구: ${again}` },
      { id: 'create-staging', title: `${t.db} 의 다른 연결을 끊고 ${t.stage} 로 복제(연결이 다시 붙어 실패하면 ${CREATE_TRIES}번까지)`, kind: 'create-from', source: t.db,
        sql: `CREATE DATABASE ${q(t.stage)} TEMPLATE ${q(t.db)} OWNER ${DB_OWNER}`,
        state: `기존 TEMPLATE ${t.tpl} 은 그대로다(표시 · 내용). 복구: ${again}` },
      { id: 'drop-template', title: `기존 TEMPLATE ${t.tpl} 이 있으면 표시를 풀고 지운다`, kind: 'drop-template', sql: `DROP DATABASE IF EXISTS ${q(t.tpl)} WITH (FORCE)`,
        state: `새 사본 ${t.stage} 는 만들어졌고, 기존 TEMPLATE ${t.tpl} 은 남았을 수 있다(TEMPLATE 표시가 풀렸을 수 있음). 복구: ${again}` },
      { id: 'rename-template', title: `${t.stage} 를 ${t.tpl} 로 이름 바꾸기`, kind: 'sql', sql: `ALTER DATABASE ${q(t.stage)} RENAME TO ${q(t.tpl)}`,
        state: `TEMPLATE ${t.tpl} 이 없고 새 사본 ${t.stage} 만 남았다 — 초기화(npm run e2e:db:reset)는 TEMPLATE 이 없어 멈춘다. 복구: ${again}` },
      { id: 'mark-template', title: `${t.tpl} 을 TEMPLATE 으로 표시`, kind: 'sql', sql: `ALTER DATABASE ${q(t.tpl)} IS_TEMPLATE true`,
        state: `${t.tpl} 은 만들어졌지만 TEMPLATE 표시가 없다(초기화에는 쓸 수 있다). 복구: ${again}` },
    ];
  }
  // TP111C-04: DROP 뒤 단계가 실패하면 대상 DB 가 없거나 권한이 빠진 채 끝난다 — 남은 상태와 복구 명령을 오류에 적는다
  const redo = `원인을 고친 뒤 npm run e2e:db:reset 을 다시 실행한다(TEMPLATE ${t.tpl} 에서 ${t.db} 를 다시 만든다)`;
  if (!tempPw) throw new Error('초기화 단계에는 임시 비밀번호 기한 새로 고침 계획(tempPw)이 있어야 한다');
  const refreshSql = tempPwRefreshSql(assertResetDb(t.db, t), tempPw);
  return [...head,
    { id: 'need-template', title: `TEMPLATE ${t.tpl} 이 있는지 확인(없으면 --snapshot 먼저)`, kind: 'need-template' },
    { id: 'drop-db', title: `${t.db} 를 지운다(연결 중인 API 연결도 끊는다)`, kind: 'sql', sql: `DROP DATABASE IF EXISTS ${q(t.db)} WITH (FORCE)`,
      state: `${t.db} 는 남았을 수 있고 TEMPLATE ${t.tpl} 은 그대로다. 복구: ${redo}` },
    { id: 'create-db', title: `${t.db} 를 ${t.tpl} 에서 복제`, kind: 'sql', sql: `CREATE DATABASE ${q(t.db)} TEMPLATE ${q(t.tpl)} OWNER ${DB_OWNER}`,
      state: `${t.db} 가 지워진 채다(API · 시나리오가 접속하지 못한다). TEMPLATE ${t.tpl} 은 그대로다. 복구: ${redo}` },
    { id: 'db-sql', title: `${t.db} 에 infra/postgres/initdb/20-database.sql 적용(DB 접속 권한 — 복제로 따라오지 않음)`, kind: 'sql-file', db: t.db,
      state: `${t.db} 는 다시 만들었지만 DB 접속 권한(20-database.sql)이 빠졌을 수 있다. TEMPLATE ${t.tpl} 은 그대로다. 복구: ${redo}` },
    { id: 'refresh-temp-pw', title: `${t.db} 의 시험 계정 임시 비밀번호 기한을 지금 기준으로 새로 고침(${tempPw.ids.join(', ')} · ${tempPw.hours}시간)`, kind: 'temp-refresh', db: t.db, sql: refreshSql,
      state: `${t.db} 는 다시 만들었지만 임시 비밀번호 기한은 TEMPLATE 그대로다(지났으면 ${tempPw.ids.join(', ')} 로그인 401). 복구: ${redo}` },
  ];
}

/** 진입점 · fixture 가 쓰는 실제 Node 연결 — e2e-db-prepare 의 nodeDeps 에 플랫폼 · 기다리기를 더한다 */
export function nodeResetDeps(root) {
  return { ...nodeDeps(root), platform: process.platform, sleep: (ms) => new Promise((ok) => setTimeout(ok, ms)) };
}

/** 판정 — git(worktree 여부 · 공용 디렉터리) · .env · 배정 기록 → { targets, env, reasons } */
function judge(deps) {
  const { exec, cwd } = deps;
  const scriptRoot = deps.scriptRoot ?? cwd;
  const platform = deps.platform ?? process.platform;
  const g = exec('git', ['-C', scriptRoot, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'], { env: gitEnv(deps.env) });
  const [top, gitDir, commonDir] = String(g.stdout ?? '').split(/\r?\n/).filter(Boolean);
  if (g.code !== 0 || !top || !gitDir || !commonDir) return { reasons: [`git 판정 실패(rev-parse 종료 코드 ${g.code})`] };
  const real = (p) => registryKey(deps.realpath ? deps.realpath(p) : p, platform);
  if (real(top) !== real(scriptRoot)) return { reasons: [`스크립트가 체크아웃 최상위(${top})에 있지 않다`] };
  const worktree = isWorktree({ gitDir, commonDir, cwd: scriptRoot, platform });
  // TP111C-03: 기본 체크아웃은 관문 DB 전용 — e2e:db:prepare 와 같은 판정(기본 체크아웃 · main 브랜치)을 그대로 쓴다. worktree 는 브랜치를 보지 않는다.
  if (!worktree) {
    const jc = judgeCheckout({ exec, env: deps.env, scriptRoot, realpath: deps.realpath, platform });
    if (!jc.ok) return { reasons: [...jc.reasons, `관문 DB(${GATE_DB})는 main 체크아웃 · main 브랜치에서만`] };
  }
  let envText = null;
  try { envText = deps.readFile(path.join(cwd, '.env')); } catch { envText = null; }
  if (envText === null) return { reasons: ['.env 가 없다 — worktree 는 scripts/worktree-env.ps1, main 은 npm run e2e:db:prepare 로 먼저 맞춘다'] };
  const fileEnv = parseEnv(envText);
  const reasons = [];
  // 프로세스 환경의 주소가 .env 와 다른 DB 를 가리키면 거부 — API(.env) 와 다른 DB 를 지우지 않게
  for (const k of URL_KEYS) {
    if (deps.env?.[k] != null && dbNameFromUrl(deps.env[k]) !== dbNameFromUrl(fileEnv[k])) reasons.push(`프로세스 환경의 ${k} DB 가 .env 와 다르다`);
  }
  const env = { ...fileEnv, ...deps.env };
  let registry = null;
  if (worktree) {
    let regText = null;
    try { regText = deps.readFile(path.join(commonDir, REGISTRY_FILE)); } catch { regText = null; }
    registry = registryDb(regText, registryKey(top, platform));
  }
  const targets = resetTargets({ worktree, app: dbNameFromUrl(env.DATABASE_URL), owner: dbNameFromUrl(env.DATABASE_OWNER_URL), registry });
  return { targets, env, worktree, reasons: [...reasons, ...targets.reasons] };
}

async function resetCore(argv, deps) {
  const { exec, log, error } = deps;
  let args;
  try { args = parseResetArgs(argv); } catch (e) { error(`${e.message}\n${USAGE}`); return { code: 2 }; }
  if (args.help) { log(USAGE); return { code: 0 }; }
  const j = judge(deps);
  const what = args.snapshot ? '스냅샷(--snapshot)' : '초기화';
  if (j.reasons.length) {
    error(`e2e:db:reset ${what} 거부 — ${j.reasons.join(' · ')}. 아무것도 바꾸지 않았다.`);
    return { code: 2 };
  }
  const t = j.targets;
  let tempPw;
  if (!args.snapshot) {
    try { tempPw = await (deps.loadTempPwPlan ?? loadTempPwPlan)(); tempPwRefreshSql(t.db, tempPw); } catch (e) {
      error(`e2e:db:reset ${what} — 시험 계정 정의(@neodb/domain)를 읽지 못했다(${e?.message ?? e}). 아무것도 바꾸지 않았다.`);
      return { code: 1 };
    }
  }
  const steps = resetSteps(t, { snapshot: args.snapshot, tempPw });
  if (args.dryRun) {
    log(`e2e:db:reset ${what} --dry-run — 할 일만 출력한다(DB · Docker 를 건드리지 않음)`);
    log(`  대상: ${t.db} · TEMPLATE ${t.tpl} (${j.worktree ? 'worktree — 배정 기록과 .env 일치' : 'main 관문 DB'})`);
    steps.forEach((s, i) => log(`  ${i + 1}. ${s.title}${s.sql ? `\n       SQL: ${s.sql}` : ''}`));
    return { code: 0, targets: t };
  }
  const q = (n) => `"${assertResetDb(n, t)}"`;
  const lit = (n) => `'${assertResetDb(n, t)}'`;
  const psql = (db, extra) => exec('docker', psqlArgs(db, extra), {});
  const fail = (s, r) => { error(`실패: ${s.title} (종료 코드 ${r.code})${r.stderr ? ` — ${redactSecrets(String(r.stderr)).trim()}` : ''}${s.state ? `\n남은 상태: ${s.state}` : ''}`); return { code: 1 }; };
  const exists = (n) => psql('postgres', ['-tA', '-c', `SELECT 1 FROM pg_database WHERE datname = ${lit(n)}`]);
  for (const [i, s] of steps.entries()) {
    log(`[${i + 1}/${steps.length}] ${s.title}`);
    if (s.kind === 'container') {
      const r = exec('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER], {});
      if (r.code !== 0 || String(r.stdout).trim() !== 'true') { error(`개발 컨테이너 ${CONTAINER} 가 실행 중이 아니다 — main 에서 npm run db:up. 아무것도 바꾸지 않았다.`); return { code: 1 }; }
    } else if (s.kind === 'check-targets') {
      const p = exec('docker', ['port', CONTAINER, '5432/tcp'], {});
      const bindings = p.code === 0 ? publishedBindings(p.stdout) : [];
      if (!bindings.length) { error(`접속 대상 확인 불가 — ${CONTAINER} 의 게시 포트를 알 수 없다. 아무것도 바꾸지 않았다.`); return { code: 2 }; }
      let parse;
      try { parse = deps.loadPgParse(); } catch { error('접속 대상 확인 불가 — pg-connection-string 을 찾지 못했다(npm install). 아무것도 바꾸지 않았다.'); return { code: 2 }; }
      const reasons = URL_KEYS.flatMap((key) => checkDbTarget(j.env[key], { key, user: DB_USERS[key], db: t.db, bindings, parse }));
      if (reasons.length) { error(`접속 대상이 개발 컨테이너의 ${t.db} 가 아니다 — ${reasons.join(' · ')}. 아무것도 바꾸지 않았다.`); return { code: 2 }; }
    } else if (s.kind === 'need-template') {
      const r = exists(t.tpl);
      if (r.code !== 0) return fail(s, r);
      if (String(r.stdout).trim() !== '1') {
        error(`TEMPLATE ${t.tpl} 이 없다 — 시드 · 시험 계정이 끝난 상태에서 npm run e2e:db:reset -- --snapshot 을 먼저 한 번 실행한다. ${t.db} 는 그대로다.`);
        return { code: 1 };
      }
    } else if (s.kind === 'need-source') {
      const r = exists(t.db);
      if (r.code !== 0) return fail(s, r);
      if (String(r.stdout).trim() !== '1') {
        error(`원본 DB ${t.db} 가 없다 — 스냅샷을 만들 수 없다. 기존 TEMPLATE ${t.tpl} 은 그대로다(아무것도 바꾸지 않았다).`);
        return { code: 1 };
      }
    } else if (s.kind === 'drop-template') {
      const r = exists(t.tpl);
      if (r.code !== 0) return fail(s, r);
      if (String(r.stdout).trim() === '1') {
        const a = psql('postgres', ['-c', `ALTER DATABASE ${q(t.tpl)} IS_TEMPLATE false`]);
        if (a.code !== 0) return fail(s, a);
      }
      const d = psql('postgres', ['-c', s.sql]);
      if (d.code !== 0) return fail(s, d);
    } else if (s.kind === 'create-from') {
      // 복제 원본에 다른 연결이 있으면 CREATE DATABASE … TEMPLATE 이 실패한다 — 끊고 바로 복제, 다시 붙었으면 몇 번 더
      let r;
      for (let n = 1; n <= CREATE_TRIES; n++) {
        const k = psql('postgres', ['-tA', '-c', `SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = ${lit(s.source)} AND pid <> pg_backend_pid()`]);
        if (k.code !== 0) return fail(s, k);
        r = psql('postgres', ['-c', s.sql]);
        if (r.code === 0) break;
        if (n < CREATE_TRIES) await (deps.sleep ?? (async () => {}))(300 * n);
      }
      if (r.code !== 0) return fail(s, r);
    } else if (s.kind === 'temp-refresh') {
      const res = runTempPwRefresh(exec, assertResetDb(s.db, t), tempPw);
      if (!res.ok) return fail(s, res.r);
      const lines = tempPwRefreshLines(s.db, tempPw, res);
      lines.log.forEach((l) => log(l));
      lines.error.forEach((l) => error(l));
    } else if (s.kind === 'sql') {
      const r = psql('postgres', ['-c', s.sql]);
      if (r.code !== 0) return fail(s, r);
    } else {
      const dst = `/tmp/neodb-reset-20-database-${assertResetDb(s.db, t)}.sql`;
      const c = exec('docker', ['cp', deps.sqlFile, `${CONTAINER}:${dst}`], {});
      if (c.code !== 0) return fail(s, c);
      const r = psql(s.db, ['-f', dst]);
      exec('docker', ['exec', CONTAINER, 'rm', '-f', dst], {});
      if (r.code !== 0) return fail(s, r);
    }
  }
  log(args.snapshot ? `스냅샷 끝: ${t.tpl} ← ${t.db}` : `초기화 끝: ${t.db} ← ${t.tpl}`);
  return { code: 0, targets: t };
}

/** 실행. deps = nodeResetDeps 꼴({ cwd, scriptRoot, env, exec, realpath, readFile, log, error, sqlFile, loadPgParse, platform, sleep }). 종료 코드는 머리말. */
export async function runReset(argv, deps) {
  return (await resetCore(argv, deps)).code;
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/**
 * 시나리오 시작마다 부르는 도우미(QA · 역할 시나리오 · 권한 감사 fixture) — 이 체크아웃의 .env DB 를 TEMPLATE 에서 다시 만든다.
 * 성공이면 { db, template }, 실패면 이유를 담아 던진다(시나리오를 멈춘다). 진행 줄은 opts.log 가 있을 때만 보인다.
 * @param {{ root?: string, deps?: object, log?: (s: string) => void }} [opts]
 */
export async function resetScenarioDb(opts = {}) {
  const base = opts.deps ?? { ...nodeResetDeps(opts.root ?? REPO_ROOT), log: opts.log ?? (() => {}) };
  const errors = [];
  const deps = { ...base, error: (s) => { errors.push(s); base.error?.(s); } };
  const r = await resetCore([], deps);
  if (r.code !== 0) throw new Error(`시나리오 DB 초기화 실패(종료 코드 ${r.code}) — ${errors.join(' / ')}`);
  return { db: r.targets.db, template: r.targets.tpl };
}
