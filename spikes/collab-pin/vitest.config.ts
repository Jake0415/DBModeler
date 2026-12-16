import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// 스파이크 전용 설정 — 루트 vitest.config.ts(packages/* · apps/* · scripts)와 겹치지 않는다.
// 시험 파일은 스키마 하나(spike_collab)와 서버 자식 프로세스를 쓰므로 파일을 차례로 돌린다.
// 변환 모듈 캐시는 이 폴더 안(F-1478, TP4G4F8-02) — 기본 위치는 루트 junction 너머 main의 공용 node_modules/.vitest-cache 라
// 다른 체크아웃과 섞인다(루트 vitest.config.ts 설명 참고). .gitignore 의 .vitest-cache/ 가 어느 깊이든 뺀다.
const here = dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fsModuleCachePath: resolve(here, '.vitest-cache'),
  },
});
