// T-P2-G6E — 기본 E2E 실행의 collab 환경 변수(F-574 · F-621 · F-616). playwright.config.ts 가 부르는 도우미만 직접 시험한다(Playwright 를 띄우지 않음).
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { applyCollabEnv, collabEnvDefaults, ensureCollabSecret, serverEnv, viteDeniesFile } from '../playwright-reporters.mjs';

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'collab-env-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('collabEnvDefaults', () => {
  it('값이 없으면 API_PORT 기준 포트 · 127.0.0.1 URL · test-results 절대 경로를 채운다', () => {
    const root = tmp();
    expect(collabEnvDefaults({ API_PORT: '4880' }, root)).toEqual({
      COLLAB_PORT: '6880',
      COLLAB_RPC_PORT: '7880',
      COLLAB_RPC_URL: 'http://127.0.0.1:7880',
      COLLAB_RPC_SECRET_FILE: resolve(root, 'test-results/collab-rpc-secret.key'),
    });
  });

  it('API_PORT 도 없으면 4310 기준(6310 · 7310)', () => {
    const d = collabEnvDefaults({}, tmp());
    expect([d.COLLAB_PORT, d.COLLAB_RPC_PORT, d.COLLAB_RPC_URL]).toEqual(['6310', '7310', 'http://127.0.0.1:7310']);
  });

  it('.env 의 COLLAB_PORT · COLLAB_RPC_PORT(worktree-env 배정)를 쓴다', () => {
    const d = collabEnvDefaults({ API_PORT: '4880', COLLAB_PORT: '6001', COLLAB_RPC_PORT: '7002' }, tmp());
    expect(d.COLLAB_PORT).toBeUndefined();
    expect(d.COLLAB_RPC_PORT).toBeUndefined();
    expect(d.COLLAB_RPC_URL).toBe('http://127.0.0.1:7002');
  });

  it('실행 명령으로 준 값은 덮지 않는다(URL 만 주면 RPC 포트는 URL 에서)', () => {
    const root = tmp();
    const file = join(root, 'test-results', 'mine.txt');
    const env = { API_PORT: '4880', COLLAB_PORT: '5999', COLLAB_RPC_URL: 'http://127.0.0.1:5998', COLLAB_RPC_SECRET_FILE: file };
    expect(collabEnvDefaults(env, root)).toEqual({ COLLAB_RPC_PORT: '5998' });
  });

  it('상대 경로 비밀 파일은 저장소 기준 절대 경로로 바꾼다(F-616)', () => {
    const root = tmp();
    const d = collabEnvDefaults({ COLLAB_RPC_SECRET_FILE: 'test-results/s25/secret.txt' }, root);
    expect(d.COLLAB_RPC_SECRET_FILE).toBe(resolve(root, 'test-results/s25/secret.txt'));
  });
});

describe('ensureCollabSecret · applyCollabEnv', () => {
  it('파일이 없으면 무작위 비밀을 만들고, 있으면 그대로 둔다', () => {
    const file = join(tmp(), 'test-results', 'collab-rpc.secret');
    expect(ensureCollabSecret(file)).toBe(true);
    const first = readFileSync(file, 'utf8');
    expect(first.trim()).toMatch(/^[0-9a-f]{48}$/);
    expect(statSync(file).size).toBeGreaterThan(0);
    expect(ensureCollabSecret(file)).toBe(false);
    expect(readFileSync(file, 'utf8')).toBe(first);
  });

  it('빈 파일이면 다시 쓴다', () => {
    const file = join(tmp(), 'empty.secret');
    writeFileSync(file, '\n');
    expect(ensureCollabSecret(file)).toBe(true);
    expect(readFileSync(file, 'utf8').trim()).toHaveLength(48);
  });

  it('env 를 채우고 비밀 파일을 준비한다 — 두 번째 호출은 아무것도 바꾸지 않는다(작업자 프로세스 재로딩)', () => {
    const root = tmp();
    const env: Record<string, string | undefined> = { API_PORT: '4500', COLLAB_RPC_SECRET_FILE: 'x/secret' };
    expect(applyCollabEnv(env, root, () => {}).sort()).toEqual(['COLLAB_PORT', 'COLLAB_RPC_PORT', 'COLLAB_RPC_SECRET_FILE', 'COLLAB_RPC_URL']);
    expect(env.COLLAB_RPC_SECRET_FILE).toBe(resolve(root, 'x/secret'));
    expect(readFileSync(env.COLLAB_RPC_SECRET_FILE!, 'utf8').trim()).toHaveLength(48);
    const before = { ...env };
    expect(applyCollabEnv(env, root, () => {})).toEqual([]);
    expect(env).toEqual(before);
  });
});

// TP2G6E-01: 기본 비밀 파일이 웹 개발 서버(/@fs/)로 읽히지 않아야 한다 — 설치된 vite 의 실제 기본 server.fs.deny 와 같은 일치 함수(fsDenyGlob)로 본다
describe('비밀 파일 · vite 기본 server.fs.deny', () => {
  const repo = resolve(__dirname, '../..');
  const viteDeny = async () => {
    const { resolveConfig } = await import('vite');
    const c = (await resolveConfig({ configFile: false, root: repo, logLevel: 'silent' }, 'serve')) as unknown as { fsDenyGlob: (p: string) => boolean };
    return (p: string) => c.fsDenyGlob(p.replace(/\\/g, '/'));
  };

  it('기본 경로(test-results 아래)는 vite 기본 deny 에 걸린다', async () => {
    const denied = await viteDeny();
    const file = collabEnvDefaults({}, repo).COLLAB_RPC_SECRET_FILE;
    expect(file.replace(/\\/g, '/')).toContain('/test-results/');
    expect(denied(file)).toBe(true);
  });

  it('viteDeniesFile 은 vite fsDenyGlob 과 같은 판정을 한다(경고 기준)', async () => {
    const denied = await viteDeny();
    const samples = ['a.key', 'A.PEM', 'x.secret', 'collab-rpc.secret', '.env', '.env.collab', 'env.txt', '.npmrc', '.yarnrc.yml', 'x.cer', 'secret.txt'].map((n) => resolve(repo, 'test-results', n));
    samples.push(resolve(repo, '.git', 'secret.txt'));
    for (const s of samples) expect(viteDeniesFile(s), s).toBe(denied(s));
  });

  it('사용자가 준 경로가 차단 밖이면 경로만 담은 경고 한 줄 — 경로는 바꾸지 않는다', () => {
    const root = tmp();
    const warn: string[] = [];
    const env: Record<string, string | undefined> = { COLLAB_RPC_SECRET_FILE: join(root, 'test-results', 'mine.txt') };
    applyCollabEnv(env, root, (m: string) => warn.push(m));
    expect(env.COLLAB_RPC_SECRET_FILE).toBe(join(root, 'test-results', 'mine.txt'));
    expect(warn).toHaveLength(1);
    expect(warn[0]).toContain(join(root, 'test-results', 'mine.txt'));
    expect(warn[0]).not.toMatch(/[0-9a-f]{48}/);
    const quiet: string[] = [];
    applyCollabEnv({ API_PORT: '4500' }, tmp(), (m: string) => quiet.push(m));
    expect(quiet).toEqual([]);
  });
});

describe('serverEnv', () => {
  it('collab 값을 api · web 서버에 넘기고 ci:e2e 의 PGAPPNAME 은 그대로 더한다', () => {
    const env = { COLLAB_PORT: '6880', COLLAB_RPC_PORT: '7880', COLLAB_RPC_URL: 'http://127.0.0.1:7880', COLLAB_RPC_SECRET_FILE: 'C:/r/test-results/collab-rpc.secret', OTHER: 'x' };
    const collab = { COLLAB_PORT: '6880', COLLAB_RPC_PORT: '7880', COLLAB_RPC_URL: 'http://127.0.0.1:7880', COLLAB_RPC_SECRET_FILE: 'C:/r/test-results/collab-rpc.secret' };
    const pick = (o: Record<string, string>) => Object.fromEntries(Object.keys(collab).map((k) => [k, o[k]]));
    // api 는 모의 IdP 값(T-P4-G6S3 — playwright-server-env.test.ts가 덮음)도 받으므로 collab 4개 키만 골라 정확히 비교한다
    const api = serverEnv(env, 'api');
    expect(pick(api)).toEqual(collab);
    expect(api).not.toHaveProperty('OTHER');
    expect(Object.keys(api).filter((k) => !(k in collab)).every((k) => k === 'NODE_EXTRA_CA_CERTS' || k.startsWith('NEODB_SSO_') || k === 'NEODB_SECRETS_DIR')).toBe(true);
    // web 은 모의 IdP 값을 받지 않으므로 collab 4개와 정확히 같다
    expect(serverEnv(env, 'web')).toEqual(collab);
    expect(serverEnv({ ...env, NEODB_CI_RUN: 'run1' }, 'web').PGAPPNAME).toBe('run1-web');
  });
});
