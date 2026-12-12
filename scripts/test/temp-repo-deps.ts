// 임시 저장소(스크립트를 tmpdir 로 복사해 돌리는 시험)용 의존 패키지 잇기 — T-P4-009a
// trace-lib.mjs 가 `typescript` 를 불러오므로(T-P4-009), 복사된 scripts/ 에서도 패키지를 찾도록
// <임시 저장소>/node_modules/typescript 를 실제 설치 위치로 접합(junction)한다.
// 지울 때는 접합만 먼저 끊는다 — 실제 node_modules(main 체크아웃과 공유)를 따라가 지우지 않도록.
import { createRequire } from 'node:module';
import { existsSync, lstatSync, mkdirSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const LINKED = ['typescript'] as const;

const realDir = (pkg: string) => dirname(require.resolve(`${pkg}/package.json`));

/** 임시 저장소에 실제 패키지를 잇는다(이미 있으면 그대로). */
export function linkDeps(root: string): void {
  const nm = join(root, 'node_modules');
  mkdirSync(nm, { recursive: true });
  for (const pkg of LINKED) {
    const at = join(nm, pkg);
    if (!existsSync(at)) symlinkSync(realDir(pkg), at, 'junction');
  }
}

/** 접합을 먼저 끊고 임시 저장소를 지운다. */
export function removeRepo(root: string): void {
  for (const pkg of LINKED) {
    const at = join(root, 'node_modules', pkg);
    try {
      if (lstatSync(at).isSymbolicLink()) unlinkSync(at);
    } catch { /* 없음 */ }
  }
  rmSync(root, { recursive: true, force: true });
}
