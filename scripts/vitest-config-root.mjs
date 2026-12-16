// Vitest 설정 파일(vitest.config.ts · vitest.integration.config.ts)이 속한 체크아웃 루트(F-1481, TP4G4F8-R101, TP6601-01).
// 설정 파일 폴더 = 체크아웃 루트. 패키지 별칭(packages/<이름>/src)과 변환 모듈 캐시(.vitest-cache)가 이 경로 기준이다.
// 호출부(설정 파일)는 `{ url: import.meta.url, dirname: import.meta.dirname }` 처럼 **값을 직접 읽어** 넘긴다.
//   왜(TP6601-01): Vite 기본 bundle 설정 로더는 설정을 CommonJS 로 묶으며(루트 package.json 에 "type" 없음)
//   `import.meta.url` · `import.meta.dirname` 같은 직접 읽기만 실제 값으로 바꾸고 통째로 넘긴 `import.meta` 는 `{}` 로 만든다.
// jsdom 환경 시험이 설정 파일을 불러오면 import.meta.url 이 file: 이 아닐 수 있다(G4 7회째 — fileURLToPath 가 'The URL must be of scheme file').
// 순서대로:
//   1. url 이 file: → 그 파일의 폴더
//   2. dirname(Node · Vite 모듈 실행기 · bundle 로더가 주는 값)이 있으면 그 폴더
//   3. 둘 다 없으면 원인을 말하며 멈춘다 — 실행 위치(cwd)로 폴백하지 않는다(다른 체크아웃을 가리킬 수 있다)
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * @param {{ url?: string, dirname?: string }} meta 설정 파일에서 직접 읽은 import.meta.url · import.meta.dirname
 * @param {string} [marker] 설정 파일 이름(오류 메시지용)
 * @returns {string}
 */
export function configCheckoutRoot(meta, marker = 'vitest.config.ts') {
  const url = String(meta?.url ?? '');
  if (url.startsWith('file:')) return dirname(fileURLToPath(url));
  if (typeof meta?.dirname === 'string' && meta.dirname) return resolve(meta.dirname);
  throw new Error(`Vitest 설정(${marker})의 체크아웃 루트를 찾지 못했습니다 — import.meta.url(${url || '없음'})이 file: 이 아니고 import.meta.dirname 도 없습니다. 설정 파일에서 import.meta.url · import.meta.dirname 을 직접 읽어 넘기세요(실행 위치로 대신하지 않습니다).`);
}
