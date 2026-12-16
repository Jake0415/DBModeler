// 선택 시드 legacy 실행기(T-P5-952 수정 1 · TP5952-01 / 수정 2 · TP5952-RR1-01) — e2e/fixtures/legacy-seed.ts 가 초기화 잠금(DbLock.run)
// 아래 자식 프로세스(IPC 채널 포함)로 부른다. 잠금을 잃으면 부모가 이 프로세스 트리를 끝내고, 부모(잠금을 쥔 작업자)가 죽으면
// 이 프로세스가 스스로 끝난다(./parent-watch.mjs — 시드 시작 직전 확인 + 실행 중 IPC 끊김 이벤트). 시드 도구는 한 트랜잭션으로 넣으므로
// 도중에 끝나면 아무것도 남지 않는다(커밋 전 접속 끊김 = ROLLBACK).
// 이미 있는 시드 도구(@neodb/db seedFixtures — packages/db/src/test-accounts.ts)를 그대로 부른다: 개발 DB 판정(assertDevDatabase) ·
// 소유 계정 확인(ownerPreflight) · 시스템이 이미 있으면 건너뜀(다시 돌려도 같음)이 그 도구 안에 있다. 이 파일은 DB에 직접 쓰지 않는다.
// 입력: 환경 변수 DATABASE_OWNER_URL(부르는 쪽이 시나리오 DB 와 같은 DB 인지 먼저 확인) · 인자 1(선택) = 시드 모듈 경로(회귀 시험용 대체 —
// 기본 packages/db/dist/test-accounts.js). 출력: 넣은 선택 시드 이름 한 줄.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { withParentWatch } from './parent-watch.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = process.argv[2] ? resolve(process.argv[2]) : join(ROOT, 'packages/db/dist/test-accounts.js');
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
  // 시드 시작 직전에 부모 생존을 확인하고, 실행 중 IPC 채널이 끊기면 바로 끝낸다(IPC 없이 직접 실행하면 감시하지 않음)
  const deps = withParentWatch({ exec: () => seedFixtures({ url, password: '', fixtures: ['legacy'] }) }, process, '선택 시드 legacy');
  // legacy 는 계정을 만들지 않아 비밀번호를 쓰지 않는다(admin2 일 때만 해시)
  const done = await deps.exec();
  console.log(`선택 시드: ${done.join(', ')}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
