// Vitest 설정 파일(vitest.config.ts · vitest.integration.config.ts)이 속한 체크아웃 루트(F-1481, TP4G4F8-R101).
// 설정 파일 폴더 = 체크아웃 루트. 패키지 별칭(packages/<이름>/src)과 변환 모듈 캐시(.vitest-cache)가 이 경로 기준이다.
// jsdom 환경 시험이 설정 파일을 불러오면 import.meta.url 이 file: 이 아닐 수 있다(G4 7회째 — fileURLToPath 가 'The URL must be of scheme file').
// 예전에는 그때 실행 위치(cwd)를 썼는데, scripts/ 에서 돌리면 별칭 · 캐시가 scripts/ 기준으로 잡혔다. 이제 순서대로:
//   1. import.meta.url 이 file: → 그 파일의 폴더
//   2. import.meta.dirname(Node · Vite 모듈 실행기가 주는 값)이 있으면 그 폴더
//   3. 실행 위치에서 위로 올라가며 그 설정 파일(marker)이 있는 첫 폴더
//   4. 그래도 못 찾으면 원인을 말하며 멈춘다(조용히 cwd 를 쓰지 않는다)
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * @param {{ url?: string, dirname?: string }} meta 설정 파일의 import.meta
 * @param {string} [cwd] 실행 위치
 * @param {string} [marker] 찾을 설정 파일 이름
 * @returns {string}
 */
export function configCheckoutRoot(meta, cwd = process.cwd(), marker = 'vitest.config.ts') {
  const url = String(meta?.url ?? '');
  if (url.startsWith('file:')) return dirname(fileURLToPath(url));
  if (typeof meta?.dirname === 'string' && meta.dirname) return resolve(meta.dirname);
  let dir = resolve(cwd);
  for (;;) {
    if (existsSync(join(dir, marker)) && existsSync(join(dir, 'packages'))) return dir;
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  throw new Error(`Vitest 설정의 체크아웃 루트를 찾지 못했습니다 — import.meta.url(${url || '없음'})이 file: 이 아니고, ${resolve(cwd)} 에서 위로 ${marker} 가 있는 폴더가 없습니다.`);
}
