// E2E 시드 — 할당 업무 영역(T-P2-605 · D-044). 저장 API는 할당 넓히기를 기관 담당자 확인(409 — D-017)으로 막으므로
// E2E(settings-user-areas · 606 S-25)가 업무 담당자에게 할당을 미리 줄 때만 쓴다. packages/db replaceUserAreas(같은 트랜잭션 · 소문자 비교)로 바꾼다.
//   npm run e2e:seed:areas -- --user tbiz --area <uuid>[,<uuid>…]     (빈 값 --area "" = 할당 비우기)
// 안전장치: NODE_ENV=production 거부 · .env DATABASE_URL이 루프백의 개발(neodb) · worktree(neodb_<작업>_<해시>) · e2e(neodb_gate) DB가 아니면 거부
// (TEMPLATE _tpl · 스냅샷 _new 이름도 거부 — scripts/e2e-db-reset-lib.mjs와 같은 이름 규칙). 종료 코드: 0 성공 · 2 인자 · 판정 거부 · 1 실행 실패.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];
const DB_RE = /^neodb(_[a-z0-9_]+)?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_RE = /^[a-z][a-z0-9._-]{1,63}$/;

/** 인자 → { user, areas } 또는 { error } */
export function parseSeedArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k !== '--user' && k !== '--area') return { error: `모르는 인자 ${k}` };
    if (i + 1 >= argv.length) return { error: `${k} 값이 없다` };
    o[k.slice(2)] = argv[++i];
  }
  if (!o.user || !USER_RE.test(o.user)) return { error: '--user <로그인 ID>가 필요하다' };
  if (o.area === undefined) return { error: '--area <영역 uuid>[,…]가 필요하다(비우려면 --area "")' };
  const areas = o.area.split(',').map((a) => a.trim()).filter(Boolean);
  if (areas.some((a) => !UUID_RE.test(a))) return { error: '--area 값은 영역 id(uuid)를 쉼표로 이은 것이어야 한다' };
  return { user: o.user, areas };
}

/** 대상 판정 — 거부 이유 목록(빈 배열 = 통과). env = 프로세스 환경, url = .env DATABASE_URL */
export function seedTargetProblems(env, url) {
  const reasons = [];
  if (String(env.NODE_ENV ?? '').toLowerCase() === 'production') reasons.push('NODE_ENV=production — 운영에서는 실행하지 않는다');
  let u = null;
  try { u = new URL(String(url ?? '')); } catch { /* 아래에서 거부 */ }
  if (!u || !/^postgres(ql)?:$/.test(u.protocol)) {
    reasons.push('DATABASE_URL이 postgres:// 주소가 아니다');
    return reasons;
  }
  if (!LOCAL_HOSTS.includes(u.hostname)) reasons.push(`루프백이 아닌 호스트 ${u.hostname} — 개발 컨테이너 DB만`);
  const db = decodeURIComponent(u.pathname.replace(/^\//, ''));
  if (!DB_RE.test(db) || db.endsWith('_tpl') || db.endsWith('_new')) reasons.push(`허용하지 않는 DB 이름 ${JSON.stringify(db).slice(0, 80)} — 개발(neodb) · worktree(neodb_<작업>_<해시>) · e2e(neodb_gate) DB만`);
  return reasons;
}

async function main() {
  const args = parseSeedArgs(process.argv.slice(2));
  if (args.error) { console.error(`할당 업무 영역 시드: ${args.error}`); return 2; }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let fileEnv = {};
  try { fileEnv = parseEnv(readFileSync(path.join(root, '.env'), 'utf8')); } catch { /* .env 없음 — 프로세스 환경만 */ }
  const url = process.env.DATABASE_URL ?? fileEnv.DATABASE_URL;
  const problems = seedTargetProblems(process.env, url);
  if (problems.length) { console.error(`할당 업무 영역 시드 거부:\n- ${problems.join('\n- ')}`); return 2; }
  const { createDb, replaceUserAreas } = await import(pathToFileURL(path.join(root, 'packages/db/dist/index.js')).href);
  const { db, pool } = createDb(url, 1);
  try {
    const r = await db.transaction((tx) => replaceUserAreas(tx, args.user, args.areas, 'e2e-seed'));
    console.log(`할당 업무 영역 ${args.user}: 더함 ${r.added.length} · 뺌 ${r.removed.length}`);
    return 0;
  } catch (e) {
    console.error(`할당 업무 영역 시드 실패: ${e?.code ?? ''} ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`);
    return 1;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exitCode = await main();
