// [T-P1-15a][I-08] 망 분리 설치 확인(scripts/release-install-check.mjs)의 기대값 — 묶음 목록 · 운영 compose에서 읽는다(T-P6-703 수정 1, TP6703-04).
// docker를 부르지 않는다. 설치 확인 스크립트가 쓰는 기대값(이미지 · 서비스 · 컨테이너 수 · 비밀 파일)이 지금 구성과 같은지 본다.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { APP_SECRETS, BACKUP_SECRET } from '../prod-lib.mjs';
import { writeSecrets } from '../prod-run-lib.mjs';
import { BUNDLE_IMAGES } from '../release-bundle-lib.mjs';
import { SECRET_UIDS, composeSecrets, composeServices, installExpect, secretOwners } from '../release-install-check-lib.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COMPOSE = readFileSync(join(ROOT, 'infra/compose.prod.yml'), 'utf8').replace(/\r\n/g, '\n');

describe('[T-P1-15a][I-08] 설치 확인 기대값 = 지금 묶음 · compose 구성(TP6703-04)', () => {
  it('compose 서비스 · 이미지 · 기대 개수(deploy.replicas) · 일회성(restart "no") 읽기', () => {
    expect(composeServices(COMPOSE)).toEqual([
      { name: 'postgres', image: 'neodb/postgres', count: 1, oneshot: false },
      { name: 'db-migrate', image: 'neodb/api', count: 1, oneshot: true },
      { name: 'backup', image: 'neodb/backup', count: 1, oneshot: true },
      { name: 'api', image: 'neodb/api', count: 2, oneshot: false },
      { name: 'erd-collab', image: 'neodb/erd-collab', count: 1, oneshot: false },
      { name: 'worker-install', image: 'neodb/job-worker', count: 1, oneshot: true },
      { name: 'job-worker', image: 'neodb/job-worker', count: 1, oneshot: false },
      { name: 'web', image: 'neodb/web', count: 1, oneshot: false },
    ]);
  });
  it('설치 기대값: 이미지 = 묶음 목록 전부(6개 — compose가 쓰는 이미지와 같은 집합) · 컨테이너 9개', () => {
    const e = installExpect(COMPOSE, BUNDLE_IMAGES);
    expect(e.images).toEqual([...BUNDLE_IMAGES.map((b) => b.name)].sort());
    expect(e.images).toHaveLength(6);
    expect(e.images).toEqual([...new Set(composeServices(COMPOSE).map((s) => s.image))].sort());
    expect(e.containers).toBe(9);
  });
  it('묶음에 없는 이미지를 compose가 쓰면 기대값을 만들지 않는다(설정 어긋남)', () => {
    expect(() => installExpect(COMPOSE, BUNDLE_IMAGES.filter((b) => b.name !== 'neodb/backup'))).toThrow(/neodb\/backup/);
  });
  it('비밀 파일 기대 목록 17개 = 설치가 실제로 만드는 파일(writeSecrets — DB 11(F-1834 운영 쓰기 역할 2 포함) · 저장소 키 · 앱 3 + TLS 사본 2) — compose secrets(15)를 모두 포함, 앱 비밀은 UID 1000', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-sec-'));
    try {
      const fsx = { chmodSync: () => {}, chownSync: () => {}, statSync };
      writeSecrets({ dir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx, platform: 'win32' });
      const made = [...readdirSync(dir), 'neodb-tls-cert', 'neodb-tls-key'].sort();
      expect(made).toHaveLength(17);
      expect(Object.keys(SECRET_UIDS).sort()).toEqual(made);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    const names = composeSecrets(COMPOSE);
    expect(names).toHaveLength(15);
    // F-1834 — 운영 쓰기 역할 평문은 job-worker(1000), 검증값은 postgres(999)
    expect([SECRET_UIDS['neodb-secret-db-ops-worker' as keyof typeof SECRET_UIDS], SECRET_UIDS['neodb-secret-db-ops-worker-scram' as keyof typeof SECRET_UIDS]]).toEqual([1000, 999]);
    for (const n of names) expect(Object.keys(SECRET_UIDS)).toContain(n);
    for (const n of Object.values(APP_SECRETS)) expect(SECRET_UIDS[n as keyof typeof SECRET_UIDS]).toBe(1000);
    expect(SECRET_UIDS[BACKUP_SECRET as keyof typeof SECRET_UIDS]).toBe(999);
  });
  it('secretOwners: 17개가 모두 0400 · 기대 UID면 통과, 앱 비밀이 빠진 14개(옛 기대)는 실패', () => {
    const rows = Object.entries(SECRET_UIDS).map(([n, u]) => `400 ${u} ${n}`);
    expect(secretOwners({ code: 0, stdout: rows.join('\n') })).toMatchObject({ ok: true, matched: 17, total: 17 });
    const old = rows.filter((l) => !Object.values(APP_SECRETS).some((n) => l.endsWith(` ${n}`)));
    const r = secretOwners({ code: 0, stdout: old.join('\n') });
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/빠짐: .*neodb-secret-collab-rpc/);
    const bad = rows.map((l) => (l.endsWith(' neodb-secret-dict-row-sig') ? l.replace(/^400 1000/, '400 0') : l));
    expect(secretOwners({ code: 0, stdout: bad.join('\n') }).ok).toBe(false);
  });
});
