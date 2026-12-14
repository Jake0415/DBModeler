import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SECRETS_DIR_ENV } from '@neodb/domain';
import { SecretRefError, readSecretRef } from '../../src/auth/secret-ref.js';
import { sameDriveTmpdir } from '../fixtures/secret-tmp.js';

// T-P4-302 — 비밀값 참조 읽기(D-136 ③): 비밀 폴더 아래 파일 · 정해진 환경 변수 이름만, 바로가기는 실제 경로로 다시 확인
const posix = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '');
let root: string, dir: string, outside: string;
beforeAll(() => {
  root = sameDriveTmpdir('neodb-secret-'); // 드라이브 없는 참조가 같은 파일을 가리키게 — 현재 드라이브에(G4: D: 저장소 · C: 임시 폴더)
  dir = join(root, 'secrets');
  outside = join(root, 'outside');
  mkdirSync(dir);
  mkdirSync(outside);
  writeFileSync(join(dir, 'idp.pem'), '  CERT-BODY\n');
  writeFileSync(join(dir, 'empty'), '\n');
  writeFileSync(join(outside, 'leak'), 'LEAK');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));
const env = (extra: Record<string, string> = {}) => ({ [SECRETS_DIR_ENV]: posix(dir), ...extra });

describe('[T-P4-302] 비밀값 참조 읽기', () => {
  it('비밀 폴더 아래 파일은 앞뒤 공백을 뺀 값', async () => {
    expect(await readSecretRef(`file:${posix(join(dir, 'idp.pem'))}`, env())).toBe('CERT-BODY');
  });

  it('폴더 밖 · .. 로 빠져나감 · 없는 파일 · 빈 파일은 SecretRefError(값을 담지 않는다)', async () => {
    await expect(readSecretRef(`file:${posix(join(outside, 'leak'))}`, env())).rejects.toBeInstanceOf(SecretRefError);
    await expect(readSecretRef(`file:${posix(dir)}/../outside/leak`, env())).rejects.toBeInstanceOf(SecretRefError);
    await expect(readSecretRef(`file:${posix(join(dir, 'nope'))}`, env())).rejects.toBeInstanceOf(SecretRefError);
    const e = await readSecretRef(`file:${posix(join(dir, 'empty'))}`, env()).catch((x: Error) => x);
    expect(e).toBeInstanceOf(SecretRefError);
    expect(String((e as Error).message)).not.toContain('LEAK');
  });

  it('바로가기(심볼릭 링크)가 폴더 밖을 가리키면 읽지 않는다', async () => {
    let made = true;
    try {
      symlinkSync(join(outside, 'leak'), join(dir, 'link'));
    } catch {
      made = false; // Windows 권한 없이 바로가기를 못 만드는 환경 — 실제 경로 확인은 아래 폴더 밖 시험이 같은 함수로 본다
    }
    if (made) await expect(readSecretRef(`file:${posix(join(dir, 'link'))}`, env())).rejects.toThrow(/실제 경로가 비밀 폴더 밖/);
    else await expect(readSecretRef(`file:${posix(join(outside, 'leak'))}`, env())).rejects.toBeInstanceOf(SecretRefError);
  });

  it('env: 참조는 정해진 이름만 · 비었으면 거절 · 값 자체(참조 아님)는 거절', async () => {
    expect(await readSecretRef('env:NEODB_SSO_CLIENT_SECRET', env({ NEODB_SSO_CLIENT_SECRET: 's3' }))).toBe('s3');
    await expect(readSecretRef('env:PATH', env({ PATH: 'x' }))).rejects.toBeInstanceOf(SecretRefError);
    await expect(readSecretRef('env:NEODB_SECRET_EMPTY', env())).rejects.toBeInstanceOf(SecretRefError);
    await expect(readSecretRef('-----BEGIN CERTIFICATE-----', env())).rejects.toBeInstanceOf(SecretRefError);
  });
});
