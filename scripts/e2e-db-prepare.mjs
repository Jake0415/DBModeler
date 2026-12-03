#!/usr/bin/env node
// npm run e2e:db:prepare — main 전용 관문 DB(neodb_gate)와 TEMPLATE(neodb_gate_tpl) 준비 (T-P1-11a).
// 판정 · 순서 · 실제 Node 연결(nodeDeps)은 scripts/e2e-db-prepare-lib.mjs(단위 시험). 여기서는 스크립트 위치만 넘긴다.
// 실행 허용: 이 스크립트의 실제 경로가 기본 체크아웃(worktree 아님)이고 브랜치가 main 일 때만(GIT_* 를 지운 환경으로 판정).
// worktree DB 는 scripts/worktree-env.ps1. --dry-run 은 어디서든 할 일과 판정 결과만 출력한다.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { nodeDeps, runPrepare } from './e2e-db-prepare-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.exitCode = await runPrepare(process.argv.slice(2), nodeDeps(root));
