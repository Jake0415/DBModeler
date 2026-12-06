#!/usr/bin/env node
// npm run e2e:db:reset — 시나리오 DB 초기화(TEMPLATE 복제) (T-P1-11c). 판정 · 순서는 scripts/e2e-db-reset-lib.mjs(단위 시험).
//   worktree 시드 뒤 한 번: npm run e2e:db:reset -- --snapshot   → 그 뒤 시나리오마다: npm run e2e:db:reset (또는 fixture 에서 resetScenarioDb())
//   --dry-run 은 대상 이름과 SQL 만 출력한다.
//   fixture(잠금을 쥔 작업자)가 IPC 채널로 띄웠으면 부모가 죽은 뒤 다음 명령을 시작하지 않는다(T-P1-13 수정 5 · D-013 — e2e/fixtures/parent-watch.mjs).
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { withParentWatch } from '../e2e/fixtures/parent-watch.mjs';
import { nodeResetDeps, runReset } from './e2e-db-reset-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.exitCode = await runReset(process.argv.slice(2), withParentWatch(nodeResetDeps(root)));
