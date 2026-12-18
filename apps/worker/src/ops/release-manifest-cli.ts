// 설치 매니페스트 만들기 명령(F-1834 · TP6201-09) — job-worker 이미지 빌드에서만 부른다(release-manifest.ts 머리말)
import { runReleaseManifestCli } from './release-manifest.js';

process.exitCode = runReleaseManifestCli(process.argv.slice(2));
