// 선택 시드 legacy 실행기(T-P5-952 수정 1 · TP5952-01) — e2e/fixtures/legacy-seed.ts 가 자식 프로세스로 부른다.
// 이미 있는 시드 도구(@neodb/db seedFixtures — packages/db/src/test-accounts.ts)를 그대로 부른다: 개발 DB 판정(assertDevDatabase) ·
// 소유 계정 확인(ownerPreflight) · 시스템이 이미 있으면 건너뜀(다시 돌려도 같음)이 그 도구 안에 있다. 이 파일은 DB에 직접 쓰지 않는다.
// 입력: 환경 변수 DATABASE_OWNER_URL(부르는 쪽이 시나리오 DB 와 같은 DB 인지 먼저 확인). 출력: 넣은 선택 시드 이름 한 줄.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = join(ROOT, 'packages/db/dist/test-accounts.js');
if (!existsSync(dist)) {
  console.error(`시드 도구가 빌드되지 않았습니다(${dist}) — npm run build 뒤 다시`);
  process.exit(2);
}
const url = process.env.DATABASE_OWNER_URL;
if (!url) {
  console.error('DATABASE_OWNER_URL 이 없습니다(.env)');
  process.exit(2);
}
try {
  const { seedFixtures } = await import(pathToFileURL(dist).href);
  // legacy 는 계정을 만들지 않아 비밀번호를 쓰지 않는다(admin2 일 때만 해시)
  const done = await seedFixtures({ url, password: '', fixtures: ['legacy'] });
  console.log(`선택 시드: ${done.join(', ')}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
