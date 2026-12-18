#!/usr/bin/env node
// 운영 DB 비밀 파일 만들기(T-P1-18 — 인프라 03 §8 · §17.3, followups F-147).
//   node scripts/prod-secrets.mjs --dir <저장소 밖 폴더> [--chown]
// 만드는 것: neodb-secret-db-{super,owner,app,ro,backup,ops-worker}(평문) · neodb-secret-db-{owner,app,ro,backup,ops-worker}-scram(SCRAM-SHA-256 검증값) ·
//   앱 비밀 3개 · 백업 저장소 키 neodb-secret-backup-cipher(T-P6-703 — UID 999). ops-worker = 운영 쓰기 역할 neodb_ops_worker(F-1834).
// 있는 평문 파일은 그대로 쓴다(기관이 정한 비밀번호를 먼저 넣어 둘 수 있다 — 보이는 ASCII 8자 이상). 값은 화면에 출력하지 않는다.
// --chown: 루트로 실행할 때 읽는 컨테이너 UID 소유로 바꾼다(*-app · *-owner · *-ops-worker = 1000, *-super · *-scram = 999). 아니면 아래 안내대로 직접.
import { fileURLToPath } from 'node:url';
import { parseArgs } from './prod-lib.mjs';
import { writeSecrets } from './prod-run-lib.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
try {
  const args = parseArgs(process.argv.slice(2), { dir: { type: 'string', default: null }, chown: { type: 'boolean', default: false } });
  const made = writeSecrets({ dir: args.dir, root, owners: args.chown ? { api: 1000, postgres: 999 } : null });
  for (const m of made) console.log(`  ${m.file}: ${m.action}`);
  console.log(`비밀 파일 ${made.length}개 — 값은 표시하지 않습니다. 운영 서버에서는 읽는 컨테이너 UID 소유 · 0400으로 둡니다(03 §17.3):`);
  console.log('  chown 1000:1000 neodb-secret-db-app neodb-secret-db-owner neodb-secret-db-ops-worker neodb-secret-collab-rpc neodb-secret-erd-render neodb-secret-dict-row-sig && chown 999:999 neodb-secret-db-super neodb-secret-db-*-scram neodb-secret-backup-cipher && chmod 0400 neodb-secret-*');
  console.log('  neodb-secret-backup-cipher(백업 저장소 키)는 잃으면 백업을 열 수 없습니다 — 사본을 기관 보관(봉인)에 둡니다(docs/INSTALL.md §8)');
} catch (e) {
  console.error(`prod-secrets: ${e.message}`);
  process.exit(1);
}
