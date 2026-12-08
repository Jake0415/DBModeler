// E2E 시드 — 할당 업무 영역(T-P2-605 · D-044). 저장 API는 할당 넓히기를 기관 담당자 확인(409 — D-017)으로 막으므로
// E2E(settings-user-areas · 606 S-25)가 업무 담당자에게 할당을 미리 줄 때만 쓴다. packages/db replaceUserAreas(같은 트랜잭션 · 소문자 비교)로 바꾼다.
//   npm run e2e:seed:areas -- --user tbiz --area <uuid>[,<uuid>…]     (빈 값 --area "" = 할당 비우기)
// 감사(TP2605-01 · D-044): 바뀌었으면 같은 트랜잭션에 API 할당 저장과 같은 감사 행(act ‘사용자 정보 수정’ · 사유 ‘할당 업무 영역 전 → 후’ — 영역 이름)을
//   시드 주체(e2e-seed)로 남긴다. 전후 영역 id는 before · after에.
// 대상 판정(TP2605-02): scripts/e2e-db-reset과 같은 판정을 그대로 쓴다 — dbNameFromUrl · registryKey · registryDb · resetTargets · assertResetDb
//   (worktree = 배정 기록의 이 worktree DB와 .env 두 주소의 DB가 같을 때만 · main 체크아웃 = main 브랜치의 neodb_gate만 · 개발 DB neodb · 다른 worktree DB 거부)
//   + pg가 실제로 쓰는 주소 풀이(pg-connection-string — 쿼리의 host · port가 주소 칸보다 우선)로 두 주소의 접속 대상(루프백 · 개발 컨테이너 게시 주소+포트 ·
//   사용자 · DB)을 확인(e2e-db-prepare-lib checkDbTarget). NODE_ENV=production이면 거부. 종료 코드: 0 성공 · 2 인자 · 판정 거부 · 1 실행 실패.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { CONTAINER, DB_USERS, checkDbTarget, gitEnv, isWorktree, judgeCheckout, publishedBindings } from './e2e-db-prepare-lib.mjs';
import { REGISTRY_FILE, assertResetDb, dbNameFromUrl, nodeResetDeps, registryDb, registryKey, resetTargets } from './e2e-db-reset-lib.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_RE = /^[a-z][a-z0-9._-]{1,63}$/;
const URL_KEYS = ['DATABASE_URL', 'DATABASE_OWNER_URL'];
/** 감사 주체 = 시드 계정(D-044 — act는 API와 같게, by · 주체만 시드 표시) */
export const SEED_ACTOR = Object.freeze({ id: 'e2e-seed', name: 'E2E 시드' });
/** API 할당 저장의 감사 act(apps/api iam/user-rules describeUserChange — 할당만 바뀐 때) */
export const SEED_AUDIT_ACT = '사용자 정보 수정';

/** 인자 → { user, areas } 또는 { error } */
export function parseSeedArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k !== '--user' && k !== '--area') return { error: `모르는 인자 ${k}` };
    if (i + 1 >= argv.length) return { error: `${k} 값이 없다` };
    // F-487: 같은 플래그를 두 번 주면 마지막 값으로 덮지 않고 거부한다
    if (Object.hasOwn(o, k.slice(2))) return { error: `${k} 를 두 번 주었다 — 한 번만 준다` };
    o[k.slice(2)] = argv[++i];
  }
  if (!o.user || !USER_RE.test(o.user)) return { error: '--user <로그인 ID>가 필요하다' };
  if (o.area === undefined) return { error: '--area <영역 uuid>[,…]가 필요하다(비우려면 --area "")' };
  // F-487: 전체 해제는 명시적 빈 문자열(--area "")만. 쉼표만 · 앞뒤 쉼표 · 공백 같은 빈 CSV 항목은 거부(모든 할당을 지우지 않게)
  if (o.area === '') return { user: o.user, areas: [] };
  const areas = o.area.split(',').map((a) => a.trim());
  if (areas.some((a) => !a)) return { error: '--area 에 빈 항목이 있다(쉼표만 · 앞뒤 쉼표 · 공백 금지) — 모두 비우려면 --area "" 를 준다' };
  if (areas.some((a) => !UUID_RE.test(a))) return { error: '--area 값은 영역 id(uuid)를 쉼표로 이은 것이어야 한다' };
  return { user: o.user, areas };
}

/**
 * 대상 판정 — e2e-db-reset과 같은 판정 + 실제 접속 대상 확인. { reasons, url, db } (reasons 빈 배열 = 통과, url = 시드가 붙을 DATABASE_URL).
 * deps = nodeResetDeps 꼴({ cwd, scriptRoot, env, exec, realpath, readFile, loadPgParse, platform }).
 */
export function seedTarget(deps) {
  const { exec, cwd } = deps;
  const scriptRoot = deps.scriptRoot ?? cwd;
  const platform = deps.platform ?? process.platform;
  if (String(deps.env?.NODE_ENV ?? '').toLowerCase() === 'production') return { reasons: ['NODE_ENV=production — 운영에서는 실행하지 않는다'] };
  const g = exec('git', ['-C', scriptRoot, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'], { env: gitEnv(deps.env) });
  const [top, gitDir, commonDir] = String(g.stdout ?? '').split(/\r?\n/).filter(Boolean);
  if (g.code !== 0 || !top || !gitDir || !commonDir) return { reasons: [`git 판정 실패(rev-parse 종료 코드 ${g.code})`] };
  const real = (p) => registryKey(deps.realpath ? deps.realpath(p) : p, platform);
  if (real(top) !== real(scriptRoot)) return { reasons: [`스크립트가 체크아웃 최상위(${top})에 있지 않다`] };
  const worktree = isWorktree({ gitDir, commonDir, cwd: scriptRoot, platform });
  if (!worktree) {
    const jc = judgeCheckout({ exec, env: deps.env, scriptRoot, realpath: deps.realpath, platform });
    if (!jc.ok) return { reasons: [...jc.reasons, '관문 DB(neodb_gate)는 main 체크아웃 · main 브랜치에서만'] };
  }
  let envText = null;
  try { envText = deps.readFile(path.join(cwd, '.env')); } catch { envText = null; }
  if (envText === null) return { reasons: ['.env 가 없다 — worktree 는 scripts/worktree-env.ps1, main 은 npm run e2e:db:prepare 로 먼저 맞춘다'] };
  const fileEnv = parseEnv(envText);
  const reasons = [];
  // 프로세스 환경의 주소가 .env 와 다른 DB 를 가리키면 거부(e2e-db-reset과 같게)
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
  const t = resetTargets({ worktree, app: dbNameFromUrl(env.DATABASE_URL), owner: dbNameFromUrl(env.DATABASE_OWNER_URL), registry });
  reasons.push(...t.reasons);
  if (reasons.length) return { reasons };
  // 실제 접속 대상 — pg가 쓰는 주소 풀이로 호스트 · 게시 포트 · 사용자 · DB(첫 연결 전에)
  const p = exec('docker', ['port', CONTAINER, '5432/tcp'], {});
  const bindings = p.code === 0 ? publishedBindings(p.stdout) : [];
  if (!bindings.length) return { reasons: [`접속 대상 확인 불가 — ${CONTAINER} 의 게시 포트를 알 수 없다`] };
  let parse;
  try { parse = deps.loadPgParse(); } catch { return { reasons: ['접속 대상 확인 불가 — pg-connection-string 을 찾지 못했다'] }; }
  const bad = URL_KEYS.flatMap((key) => checkDbTarget(env[key], { key, user: DB_USERS[key], db: t.db, bindings, parse }));
  if (bad.length) return { reasons: bad.map((r) => `접속 대상이 개발 컨테이너의 ${t.db} 가 아니다 — ${r}`) };
  return { reasons: [], url: env.DATABASE_URL, db: assertResetDb(t.db, t) };
}

/** 감사 행(AuditRowInput) — API 할당 저장과 같은 act · 사유 꼴(영역 이름, 없으면 id · 빈 할당 ‘—’), 주체 = 시드 */
export function seedAuditRow({ user, name, prev, next, names }) {
  const text = (xs) => xs.map((a) => names.get(a) ?? a).join(', ') || '—';
  return {
    act: SEED_AUDIT_ACT, target: `${name} (${user})`, why: `할당 업무 영역 ${text(prev)} → ${text(next)}`,
    kind: 'admin', actor: { ...SEED_ACTOR }, ip: null, before: { areas: [...prev] }, after: { areas: [...next] },
  };
}

/**
 * 할당 바꾸기 + 감사 — 한 트랜잭션(tx) 안에서. lib = { lockUser(사용자 행 FOR UPDATE + 이름), areaNames, loadUserAreas, replaceUserAreas, insertAudit }(packages/db).
 * 없는 사용자면 던진다(아무것도 바꾸지 않음). 바뀐 것이 없으면 감사를 남기지 않는다(API와 같게).
 */
export async function seedUserAreas(tx, { user, areas }, lib) {
  // F-492: 사용자 행 잠금 → 변경 전 값 읽기 → 교체 순서(같은 트랜잭션). 잠금 전에 읽으면 동시 변경 때 감사의 ‘전’ 값이 틀린다.
  const name = await lib.lockUser(tx, user);
  if (name == null) throw new Error(`사용자 ${user} 가 없다`);
  const prev = (await lib.loadUserAreas(tx, [user])).get(user) ?? [];
  const r = await lib.replaceUserAreas(tx, user, areas, SEED_ACTOR.id);
  if (!r.added.length && !r.removed.length) return { ...r, audited: false };
  const next = (await lib.loadUserAreas(tx, [user])).get(user) ?? [];
  const names = await lib.areaNames(tx, [...new Set([...prev, ...next])]);
  await lib.insertAudit(tx, seedAuditRow({ user, name, prev, next, names }));
  return { ...r, audited: true };
}

async function main() {
  const args = parseSeedArgs(process.argv.slice(2));
  if (args.error) { console.error(`할당 업무 영역 시드: ${args.error}`); return 2; }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const target = seedTarget(nodeResetDeps(root));
  if (target.reasons.length) { console.error(`할당 업무 영역 시드 거부:\n- ${target.reasons.join('\n- ')}`); return 2; }
  const dbLib = await import(pathToFileURL(path.join(root, 'packages/db/dist/index.js')).href);
  const { eq } = await import('drizzle-orm');
  const lib = {
    loadUserAreas: dbLib.loadUserAreas, replaceUserAreas: dbLib.replaceUserAreas, insertAudit: dbLib.insertAudit,
    // 사용자 행 잠금(replaceUserAreas와 같은 잠금 — 같은 트랜잭션이라 다시 잠가도 막히지 않는다) + 이름
    lockUser: async (tx, id) => {
      const u = dbLib.schema.users;
      return (await tx.select({ name: u.name }).from(u).where(eq(u.id, id)).for('update'))[0]?.name ?? null;
    },
    areaNames: async (tx, ids) => (ids.length
      ? new Map((await tx.query.areas.findMany({ columns: { id: true, name: true }, where: (a, { inArray }) => inArray(a.id, ids) })).map((x) => [x.id, x.name]))
      : new Map()),
  };
  const { db, pool } = dbLib.createDb(target.url, 1);
  try {
    const r = await db.transaction((tx) => seedUserAreas(tx, args, lib));
    console.log(`할당 업무 영역 ${args.user}(${target.db}): 더함 ${r.added.length} · 뺌 ${r.removed.length}${r.audited ? ' · 감사 남김' : ''}`);
    return 0;
  } catch (e) {
    console.error(`할당 업무 영역 시드 실패: ${e?.code ?? ''} ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`);
    return 1;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main();
