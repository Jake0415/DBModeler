import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDbError } from '../index.js';
import { ROLE_SQL_FILES, planRoles } from '../roles.js';

/**
 * npm run db:roles — 이미 있는 개발 DB(초기화 SQL이 돌지 않는 기존 볼륨)에 역할 · 소유 · 접속 권한을 맞춘다(T-P1-17).
 * 개발 DB 컨테이너 안에서 슈퍼유저(neodb)로 infra/postgres/initdb 의 SQL 두 개를 차례로 실행한다 — 새 컨테이너 초기화와 같은 SQL.
 * 다시 실행해도 안전하다(있는 역할은 건너뛰고 속성 · 권한만 다시 맞춘다). 행은 건드리지 않는다(개체 소유만 neodb_owner로 옮긴다).
 * 업무 표 권한(GRANT) · SECURITY DEFINER는 마이그레이션 0002가 맞춘다 — 이 스크립트 다음에 npm run db:migrate.
 */
const root = new URL('../../../../', import.meta.url);

function docker(args: string[], env: NodeJS.ProcessEnv = process.env): string {
  const r = spawnSync('docker', args, { env, encoding: 'utf8' });
  if (r.error) throw new Error(`docker를 실행하지 못했습니다(Docker Desktop · PATH 확인): ${r.error.message}`);
  // psql 알림(NOTICE)은 stderr로 나온다 — 'psql:<파일>:<줄>: ' 머리를 떼고 보여 준다
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/^psql:[^:]+:\d+: /gm, '').trim();
  if (r.status !== 0) throw new Error(`docker ${args[0]} 실패(종료 코드 ${r.status}): ${out}`);
  return out;
}

function main() {
  const plan = planRoles(process.argv.slice(2), process.env);
  const names = Object.keys(plan.passwords);
  console.log(`역할 맞추기 대상: DB ${plan.db} · 컨테이너 ${plan.container} · 슈퍼유저 ${plan.superuser}`);
  console.log(`비밀번호를 넘기는 역할 변수: ${names.length ? names.join(' · ') : '없음'} (넘기지 않은 역할은 컨테이너 환경 변수 값 — 그것도 없으면 있는 역할은 그대로, 새 역할은 비밀번호 없이 · 로그인 불가)`);
  for (const f of ROLE_SQL_FILES) {
    const inContainer = `/tmp/neodb-roles-${process.pid}-${basename(f)}`;
    docker(['cp', fileURLToPath(new URL(f, root)), `${plan.container}:${inContainer}`]);
    try {
      const out = docker(plan.psqlArgs(inContainer), { ...process.env, ...plan.passwords });
      console.log(`— ${basename(f)}${out ? `\n${out}` : ''}`);
    } finally {
      docker(['exec', plan.container, 'rm', '-f', inContainer]);
    }
  }
  console.log(`역할 · 소유 · 접속 권한을 맞췄습니다(DB ${plan.db}). 다음: npm run db:migrate (소유 주소 DATABASE_OWNER_URL — 업무 표 권한은 마이그레이션 0002)`);
}

try { main(); } catch (e) { console.error(formatDbError(e)); process.exit(1); }
