// [F-1834][TP6201-09] 설치 매니페스트(운영 대조 칸) 만들기 — job-worker 이미지 빌드가 이미지 태그 · 마이그레이션 저널로 /app/ops-release.json을 쓴다.
// 서비스별 기대 버전 = 그 판의 이미지 태그(모든 neodb 서비스가 같은 태그로 묶여 배포된다), 스키마 호환 범위 = 그 판의 마이그레이션 수(정확히 그 수준).
// 만든 파일은 worker 점검(parseReleaseManifest · judgeVersion)이 그대로 읽는다.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { OPS_SERVICES } from '@neodb/domain';
import { judgeVersion, parseReleaseManifest } from '../../src/ops/measure.js';
import { buildReleaseManifest, runReleaseManifestCli } from '../../src/ops/release-manifest.js';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const TAG = '1.4.3-b20261219';
const journal = (n: number) => ({ version: '7', dialect: 'postgresql', entries: Array.from({ length: n }, (_, i) => ({ idx: i, tag: `${String(i).padStart(4, '0')}_x` })) });
const tmp = mkdtempSync(join(tmpdir(), 'neodb-f1834-man-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('[F-1834][TP6201-09] 설치 매니페스트 만들기', () => {
  it('[F-1834] 모든 운영 서비스의 기대 버전 = 이미지 태그 · 스키마 = 저널 항목 수(min = max) — worker 점검이 그대로 읽는다', () => {
    const m = buildReleaseManifest(TAG, journal(52));
    expect(m).toEqual({ version: TAG, services: Object.fromEntries(OPS_SERVICES.map((s) => [s.name, TAG])), schema: { min: 52, max: 52 } });
    expect(parseReleaseManifest(JSON.stringify(m))).toEqual(m);
  });

  it('[F-1834] 저장소 저널(packages/db/migrations/meta/_journal.json)로 만든 스키마 수준 = 마이그레이션 SQL 파일 수', () => {
    const j = JSON.parse(readFileSync(join(ROOT, 'packages/db/migrations/meta/_journal.json'), 'utf8')) as { entries: unknown[] };
    expect(buildReleaseManifest(TAG, j).schema).toEqual({ min: j.entries.length, max: j.entries.length });
  });

  it('[F-1834] 판정 — 관측 버전이 모두 태그와 같고 스키마 수준이 같으면 정상, 하나라도 다르면 불일치', () => {
    const m = buildReleaseManifest(TAG, journal(3));
    const host = (v: (n: string) => string) => ({ at: new Date().toISOString(), disks: {}, ntpSynced: true, services: Object.fromEntries(OPS_SERVICES.map((s) => [s.name, { version: v(s.name) }])) });
    expect(judgeVersion(host(() => TAG) as never, m, 3)).toEqual({ version: TAG, same: true });
    expect(judgeVersion(host(() => TAG) as never, m, 2).same).toBe(false);
    expect(judgeVersion(host((n) => (n === 'neodb-job-worker' ? '1.4.2-b20261201' : TAG)) as never, m, 3).same).toBe(false);
  });

  it.each([
    ['latest', journal(1), /이미지 태그/],
    ['', journal(1), /이미지 태그/],
    [TAG, { entries: [] }, /마이그레이션/],
    [TAG, { nope: 1 }, /마이그레이션/],
    [TAG, null, /마이그레이션/],
  ])('[F-1834] 잘못된 입력(태그 %j) → 오류(빈 · 틀린 매니페스트를 만들지 않는다)', (tag, j, msg) => {
    expect(() => buildReleaseManifest(tag, j)).toThrow(msg);
  });

  it('[F-1834] 명령 — --version · --journal · --out으로 파일을 쓰고 0, 인자가 빠지거나 틀리면 쓰지 않고 2', () => {
    const jf = join(tmp, 'journal.json');
    writeFileSync(jf, JSON.stringify(journal(4)));
    const out = join(tmp, 'ops-release.json');
    const errs: string[] = [];
    const io = { error: (s: string) => errs.push(s), info: () => {} };
    expect(runReleaseManifestCli(['--version', TAG, '--journal', jf, '--out', out], io)).toBe(0);
    expect(parseReleaseManifest(readFileSync(out, 'utf8'))).toMatchObject({ version: TAG, schema: { min: 4, max: 4 } });
    const out2 = join(tmp, 'never.json');
    expect(runReleaseManifestCli(['--version', TAG, '--out', out2], io)).toBe(2);
    expect(runReleaseManifestCli(['--version', 'latest', '--journal', jf, '--out', out2], io)).toBe(2);
    expect(runReleaseManifestCli(['--version', TAG, '--journal', join(tmp, 'missing.json'), '--out', out2], io)).toBe(2);
    expect(() => readFileSync(out2)).toThrow();
    expect(errs.length).toBe(3);
  });
});
