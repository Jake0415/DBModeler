// 설치 매니페스트(운영 대조 칸 — §8.5 · TP6201-09 · F-1834) 만들기. job-worker 이미지 빌드가 한 번 부른다(infra/docker/job-worker.Dockerfile):
//   node apps/worker/dist/ops/release-manifest-cli.js --version <이미지 태그> --journal packages/db/migrations/meta/_journal.json --out /app/ops-release.json
// 서비스별 기대 버전 = 그 판의 이미지 태그(neodb 서비스는 모두 같은 태그로 묶여 배포된다 — 설치 묶음 · compose NEODB_VERSION),
// 스키마 호환 범위 = 그 판의 마이그레이션 수(적용된 마이그레이션 수 = drizzle.__drizzle_migrations 행 수 — 정확히 그 수준).
// 읽는 쪽 = parseReleaseManifest · judgeVersion(measure.ts). 실제 관측 버전은 호스트 요약(OPS_HOST_SUMMARY)이 싣는다.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { OPS_SERVICES } from '@neodb/domain';
import { parseReleaseManifest, type ReleaseManifest } from './measure.js';

/** 이미지 태그 꼴(<주.부.수정>-b<빌드일> — scripts/prod-lib.mjs TAG_RE와 같다). latest · 빈 값은 받지 않는다 */
const TAG_RE = /^\d+\.\d+\.\d+-b\d{8}$/;

export function buildReleaseManifest(version: string, journal: unknown): ReleaseManifest {
  if (!TAG_RE.test(version)) throw new Error(`이미지 태그 꼴(<주.부.수정>-b<빌드일>)이 아닙니다: '${version}'`);
  const entries = journal && typeof journal === 'object' ? (journal as { entries?: unknown }).entries : undefined;
  if (!Array.isArray(entries) || entries.length === 0) throw new Error('마이그레이션 저널에 항목(entries)이 없습니다');
  const m: ReleaseManifest = {
    version,
    services: Object.fromEntries(OPS_SERVICES.map((s) => [s.name, version])),
    schema: { min: entries.length, max: entries.length },
  };
  // 읽는 쪽과 같은 규칙으로 한 번 더 — 읽지 못할 파일은 만들지 않는다
  if (!parseReleaseManifest(JSON.stringify(m))) throw new Error('만든 매니페스트를 읽는 쪽 규칙으로 읽지 못했습니다');
  return m;
}

interface CliIo { error: (s: string) => void; info: (s: string) => void }

/** 명령 — 0 = 썼음, 2 = 인자 · 입력 오류(쓰지 않음) */
export function runReleaseManifestCli(argv: string[], io: CliIo = { error: (s) => console.error(s), info: (s) => console.log(s) }): number {
  try {
    const { values } = parseArgs({ args: argv, options: { version: { type: 'string' }, journal: { type: 'string' }, out: { type: 'string' } }, strict: true });
    if (!values.version || !values.journal || !values.out) throw new Error('--version · --journal · --out이 모두 필요합니다');
    let journal: unknown;
    try { journal = JSON.parse(readFileSync(values.journal, 'utf8')); } catch (e) { throw new Error(`마이그레이션 저널을 읽지 못했습니다(${values.journal}): ${(e as Error).message}`); }
    const m = buildReleaseManifest(values.version, journal);
    writeFileSync(values.out, `${JSON.stringify(m, null, 2)}\n`);
    io.info(`설치 매니페스트: ${values.out} — 판 ${m.version} · 서비스 ${Object.keys(m.services).length}개 · 스키마 ${m.schema!.min}`);
    return 0;
  } catch (e) {
    io.error(`release-manifest: ${(e as Error).message}`);
    return 2;
  }
}
