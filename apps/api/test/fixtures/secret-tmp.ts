import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * 비밀 폴더 시험용 임시 폴더(T-P4-G4F) — 비밀값 참조(file:/…)는 드라이브 문자 없는 POSIX 경로다(D-136 ③ · domain normalizeAbsPath).
 * Windows에서 드라이브 없는 경로는 **이 프로세스의 현재 드라이브** 기준으로 풀린다(F-1434 — API도 같은 규칙으로 읽는다).
 * 그래서 임시 폴더(os.tmpdir — 보통 C:)가 현재 드라이브(G4: 저장소 D:)와 다르면, 드라이브를 버린 경로가 다른 드라이브를 가리켜 파일을 못 찾는다.
 * 그때는 현재 드라이브에 있는 저장소의 시험 산출물 폴더(test-results — .gitignore)에 만든다. 같은 드라이브면 os.tmpdir 그대로.
 */
export function sameDriveTmpdir(prefix: string): string {
  const drive = (p: string) => /^([A-Za-z]):/.exec(p)?.[1]?.toUpperCase() ?? '';
  let base = tmpdir();
  if (process.platform === 'win32' && drive(base) !== drive(process.cwd())) {
    base = resolve(import.meta.dirname, '../../../../test-results/vitest-tmp');
    mkdirSync(base, { recursive: true });
  }
  return mkdtempSync(join(base, prefix));
}
