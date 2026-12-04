#!/usr/bin/env node
// npm run ci:e2e — 한 번 실행으로 E2E 까지(T-P1-01b). 흐름 · 판정 · 종료 코드는 scripts/ci-e2e-lib.mjs 머리말(단위 시험 scripts/test/ci-e2e.test.ts).
// npm run ci(빠른 관문)와 따로 돈다 — G3 묶음 통합 · G6 main 관문에서 npm run ci 다음에.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { nodeCiDeps, runCiE2e } from './ci-e2e-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.exitCode = await runCiE2e(process.argv.slice(2), nodeCiDeps(root));
