import { readFile, realpath } from 'node:fs/promises';
import { SECRETS_DIR_ENV, secretFileInside, secretRefScope, secretsDirFromEnv } from '@neodb/domain';

/**
 * 비밀값 참조 읽기(D-136 ③ · TP4301-04) — SAML IdP 인증서 · OIDC 클라이언트 비밀값. 값은 이 프로세스 메모리에만 두고 로그 · 응답 · 감사에 싣지 않는다.
 * - 형식 · 범위는 domain secretRefScope(비밀 폴더 NEODB_SECRETS_DIR 아래 파일 · 정해진 환경 변수 이름)로 **읽기 직전에 다시** 본다(저장 뒤 환경이 바뀌었을 수 있다).
 * - `file:`은 바로가기(심볼릭 링크)를 풀어 실제 경로(fs.realpath)를 구하고, 그 경로도 비밀 폴더(실제 경로) 아래일 때만 읽는다.
 * 실패는 원인 글(참조 문자열만 — 값 없음)을 담은 SecretRefError — 부르는 쪽은 로그에만 남기고 화면에는 일반 오류를 보낸다.
 */
export class SecretRefError extends Error {}

export async function readSecretRef(ref: string, env: Readonly<Record<string, string | undefined>> = process.env): Promise<string> {
  const dir = secretsDirFromEnv(env[SECRETS_DIR_ENV]);
  const scope = secretRefScope(ref, dir);
  if (scope !== 'ok') throw new SecretRefError(`비밀값 참조 범위 밖(${scope}): ${ref}`);
  if (ref.startsWith('env:')) {
    const v = env[ref.slice(4)];
    if (v === undefined || v === '') throw new SecretRefError(`비밀값 환경 변수가 비었습니다: ${ref}`);
    return v;
  }
  const path = ref.slice(5);
  let real: string, realDir: string;
  try {
    [real, realDir] = await Promise.all([realpath(path), realpath(dir)]);
  } catch {
    throw new SecretRefError(`비밀값 파일을 찾지 못했습니다: ${ref}`);
  }
  // Windows 개발 환경의 realpath는 역슬래시 · 드라이브 문자를 돌려준다 — 같은 규칙(POSIX)으로 비교하려고 바꾼다
  const posix = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');
  if (!secretFileInside(posix(real), posix(realDir))) throw new SecretRefError(`비밀값 파일의 실제 경로가 비밀 폴더 밖입니다: ${ref}`);
  const v = (await readFile(real, 'utf8')).trim();
  if (!v) throw new SecretRefError(`비밀값 파일이 비었습니다: ${ref}`);
  return v;
}
