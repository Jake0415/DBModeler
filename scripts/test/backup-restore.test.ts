// [T-P1-15b] 백업 · 복원(I-06 · I-05 backup · restore) 단위 시험 — T-P6-703.
// 셸 판정 구간(neodb-backup.sh의 target_check · pick_snapshot · prune_list · manifest_compare, neodb.sh의 restore_guard)만 떼어
// bash로 돌린다(neodb-ready.test.ts와 같은 방식 — docker · pgBackRest는 부르지 않는다). 설정 · 정책 표는 파일을 그대로 읽어 본다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BACKUP_SECRET, PROD_POLICY, checkComposePolicy } from '../prod-lib.mjs';
import { IMAGES, writeSecrets } from '../prod-run-lib.mjs';
import { BUNDLE_IMAGES, INSTALL_FILES } from '../release-bundle-lib.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

function findBash(): string {
  if (process.env.NEODB_TEST_BASH) return process.env.NEODB_TEST_BASH;
  if (process.platform !== 'win32') return 'bash';
  const ex = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  const cand = join(ex, '..', '..', '..', 'bin', 'bash.exe');
  if (!existsSync(cand)) throw new Error(`Git Bash를 찾지 못했습니다(${cand}) — NEODB_TEST_BASH로 지정`);
  return cand;
}
const BASH = findBash();

/** 파일에서 # >>> 이름 ~ # <<< 이름 구간 */
function block(file: string, name: string): string {
  const m = new RegExp(`# >>> ${name}[^\\n]*\\n([\\s\\S]*?)# <<< ${name}`).exec(read(file));
  return m?.[1] ?? '';
}
const BACKUP_SH = 'infra/docker/backup/neodb-backup.sh';

/** 구간 + 실행 줄을 bash(--posix)로 — 표준 출력 · 오류 · 종료 코드 */
function run(code: string, env: Record<string, string> = {}, cwd?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-backup-'));
  try {
    const f = join(dir, 't.sh');
    writeFileSync(f, `set -u\nNL='\n'\n${code}\n`);
    const r = spawnSync(BASH, ['--posix', f], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', ...env }, cwd: cwd ?? dir });
    return { out: r.stdout.trim(), err: r.stderr.trim(), code: r.status };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const NOW = String(Date.UTC(2026, 11, 17, 6, 0, 0) / 1000); // 2026-12-17T06:00:00Z
const target = (arg: string) => run(`${block(BACKUP_SH, 'target_check')}\nif target_check ${JSON.stringify(arg)}; then echo "$TARGET_KIND|$TARGET_PG|$TARGET_EPOCH"; else echo "rc=$?"; fi`, { NEODB_NOW: NOW });

describe('[T-P1-15b][I-06] 복구 시점 인자 검사(target_check)', () => {
  it('latest는 지금 시각을 기준으로 받는다', () => {
    expect(target('latest').out).toBe(`latest||${NOW}`);
  });
  it('시간대가 있는 ISO-8601 시각을 pgBackRest 꼴로 바꾸고 같은 순간은 같은 초가 된다', () => {
    const z = target('2026-12-17T03:15:00Z');
    expect(z.out).toBe(`time|2026-12-17 03:15:00+00:00|${Date.UTC(2026, 11, 17, 3, 15) / 1000}`);
    expect(target('2026-12-17 12:15:00+09:00').out).toBe(`time|2026-12-17 12:15:00+09:00|${Date.UTC(2026, 11, 17, 3, 15) / 1000}`);
    expect(target('2026-12-17T12:15:00+0900').out).toBe(`time|2026-12-17 12:15:00+09:00|${Date.UTC(2026, 11, 17, 3, 15) / 1000}`);
    expect(target('2026-12-17T12:15:00+09').out).toBe(`time|2026-12-17 12:15:00+09:00|${Date.UTC(2026, 11, 17, 3, 15) / 1000}`);
  });
  it.each([
    ['시간대 없음(서버 시간대에 따라 달라짐)', '2026-12-17 03:15:00', /시간대/],
    ['달 범위 밖', '2026-13-01T00:00:00Z', /범위|날짜/],
    ['없는 날짜(2월 30일)', '2026-02-30T00:00:00Z', /범위|날짜/],
    ['시 범위 밖', '2026-12-17T24:00:00Z', /범위|날짜/],
    ['시간대 범위 밖', '2026-12-17T03:15:00+15:00', /시간대/],
    ['미래 시각(복구할 WAL이 아직 없음)', '2026-12-17T06:00:01Z', /미래|지금보다/],
    ['다른 글자(셸 주입)', "2026-12-17T03:15:00Z'; rm -rf /", /꼴/],
    ['줄바꿈', '2026-12-17T03:15:00Z\nlatest', /꼴/],
    ['빈 값', '', /꼴/],
  ])('%s → 거부(반환 1 · 이유 안내)', (_n, arg, re) => {
    const r = target(arg);
    expect(r.out).toBe('rc=1');
    expect(r.err).toMatch(re);
  });
});

describe('[T-P1-15b][I-06] 파일 스냅샷 고르기(pick_snapshot) · 보관 정리(prune_list)', () => {
  const pick = (names: string[], epoch: number) => run(`${block(BACKUP_SH, 'pick_snapshot')}\nif pick_snapshot "${names.join(' ')}" ${epoch}; then :; else echo "rc=$?"; fi`);
  const T = Date.UTC(2026, 11, 17, 3, 15) / 1000;
  it('시점 이전(같음 포함) 중 가장 늦은 끝난 스냅샷을 고른다 — 이름이 꼴이 아니면(작업 중 .partial-*) 보지 않는다', () => {
    expect(pick(['20261215T020000Z', '20261216T020000Z', '20261217T020000Z', '20261217T040000Z', '.partial-20261217T030000Z'], T).out).toBe('20261217T020000Z');
    expect(pick(['20261217T031500Z'], T).out).toBe('20261217T031500Z');
  });
  it('시점 이전 스냅샷이 없으면 반환 1(파일 복구 확인 필요)', () => {
    expect(pick(['20261218T020000Z'], T).out).toBe('rc=1');
    expect(pick([], T).out).toBe('rc=1');
  });
  // prune_list는 같은 파일의 snap_epoch(pick_snapshot 구간)를 쓴다
  const prune = (names: string[], now: number) => run(`${block(BACKUP_SH, 'pick_snapshot')}\n${block(BACKUP_SH, 'prune_list')}\nprune_list "${names.join(' ')}" ${now}`).out.split('\n').filter(Boolean).sort();
  it('30일 안은 모두 · 최근 12개월은 달마다 마지막 하나만 남기고 나머지를 정리 대상으로 낸다(설계 §7 — 30일 + 월말 12개월)', () => {
    const now = Date.UTC(2026, 11, 17, 6) / 1000;
    const names = ['20261201T020000Z', '20261117T070000Z', '20261116T020000Z', '20261130T020000Z', '20261101T020000Z',
      '20260131T020000Z', '20260115T020000Z', '20251231T020000Z', '20251201T020000Z'];
    // 남김: 12-01 · 11-17(30일 안) · 11-30(11월 마지막 · 30일 안) · 2026-01-31(1월 마지막 · 12개월 안)
    // 정리: 11-16 · 11-01(30일 밖 · 달 마지막 아님) · 01-15(달 마지막 아님) · 2025-12-31 · 2025-12-01(12개월 밖)
    expect(prune(names, now)).toEqual(['20251201T020000Z', '20251231T020000Z', '20260115T020000Z', '20261101T020000Z', '20261116T020000Z']);
  });
  it('가장 늦은 스냅샷은 오래돼도 남긴다(백업이 멈춰도 마지막 사본을 지우지 않음)', () => {
    expect(prune(['20240101T020000Z'], Date.UTC(2026, 11, 17) / 1000)).toEqual([]);
  });
});

describe('[T-P1-15b][I-06] 파일 manifest 대조(manifest_compare) — 없는 파일은 ‘복구 확인 필요’', () => {
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');
  const line = (key: string, body: string | null, bytes?: number | null) =>
    JSON.stringify({ key, bytes: bytes === undefined ? Buffer.byteLength(body ?? '') : bytes, sha256: sha(body ?? '') });
  function compare(files: Record<string, string>, manifest: string[]) {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-mf-'));
    try {
      const rootDir = join(dir, 'files');
      for (const [k, v] of Object.entries(files)) { mkdirSync(join(rootDir, k, '..'), { recursive: true }); writeFileSync(join(rootDir, k), v); }
      mkdirSync(rootDir, { recursive: true });
      writeFileSync(join(dir, 'manifest.jsonl'), manifest.join('\n') + '\n');
      return run(`${block(BACKUP_SH, 'manifest_compare')}\nmanifest_compare ${JSON.stringify(join(dir, 'manifest.jsonl').replace(/\\/g, '/'))} ${JSON.stringify(rootDir.replace(/\\/g, '/'))}; echo "rc=$?"`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  it('모두 맞으면 반환 0 · 요약 ok 수', () => {
    const r = compare({ 'uploads/2026/12/a.xlsx': 'AAA', 'exports/b.sql': 'BB' }, [line('uploads/2026/12/a.xlsx', 'AAA'), line('exports/b.sql', 'BB')]);
    expect(r.out.split('\n')).toEqual(['SUMMARY ok=2 missing=0 changed=0 bad=0', 'rc=0']);
  });
  it('없는 파일은 MISSING · 내용이 다르면 CHANGED · 반환 1', () => {
    const r = compare({ 'exports/b.sql': 'XX' }, [line('uploads/a.xlsx', 'AAA'), line('exports/b.sql', 'BB')]);
    expect(r.out.split('\n')).toEqual(['MISSING uploads/a.xlsx', 'CHANGED exports/b.sql', 'SUMMARY ok=0 missing=1 changed=1 bad=0', 'rc=1']);
  });
  it('크기가 같아도 sha256이 다르면 CHANGED, 크기 모름(null — DB 참조)이면 sha256만 본다', () => {
    const r = compare({ 'a.txt': 'AB', 'b.txt': 'CD' }, [line('a.txt', 'BA'), line('b.txt', 'CD', null)]);
    expect(r.out.split('\n')).toEqual(['CHANGED a.txt', 'SUMMARY ok=1 missing=0 changed=1 bad=0', 'rc=1']);
  });
  it('뿌리 밖 경로(..) · 절대 경로 · 꼴이 아닌 줄은 열지 않고 BAD', () => {
    const r = compare({ 'ok.txt': 'O' }, [line('../escape', 'x'), line('/etc/passwd', 'x'), '{"key":"a b","bytes":1,"sha256":"00"}', 'garbage', line('ok.txt', 'O')]);
    expect(r.out.split('\n')).toEqual(['BAD 1', 'BAD 2', 'BAD 3', 'BAD 4', 'SUMMARY ok=1 missing=0 changed=0 bad=4', 'rc=1']);
  });
  it('링크는 파일로 보지 않는다(MISSING)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-mfl-'));
    try {
      const r = run(`${block(BACKUP_SH, 'manifest_compare')}\nmkdir -p f; printf x > outside; ln -s ../outside f/l.txt 2>/dev/null || exit 0\n` +
        `printf '%s\\n' '${line('l.txt', 'x')}' > m.jsonl; manifest_compare m.jsonl f; echo "rc=$?"`, { MSYS: 'winsymlinks:nativestrict' }, dir);
      if (r.out === '') return; // 링크를 못 만드는 환경
      expect(r.out.split('\n').at(-1)).toBe('rc=1');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('[T-P1-15b][I-05] neodb.sh restore 거부 조건(restore_guard) — 대상이 비어 있지 않으면 --force 없이 덮지 않는다', () => {
  const guard = (force: 0 | 1, pg: string, files: string, running: number) =>
    run(`${block('infra/neodb.sh', 'restore_guard')}\nif restore_guard ${force} ${pg} ${files} ${running}; then echo ok; else echo "rc=$?"; fi`);
  it('빈 대상(데이터 · 파일 없음 · 실행 중 컨테이너 없음)은 --force 없이도 진행', () => {
    expect(guard(0, 'empty', 'empty', 0).out).toBe('ok');
  });
  it.each([
    ['DB 데이터 있음', 'data', 'empty', 0],
    ['파일 있음', 'empty', 'data', 0],
    ['컨테이너 실행 중', 'empty', 'empty', 3],
  ] as const)('%s + --force 없음 → 거부(반환 1) · 아무것도 바꾸지 않았다고 안내', (_n, pg, files, running) => {
    const r = guard(0, pg, files, running);
    expect(r.out).toBe('rc=1');
    expect(r.err).toMatch(/--force/);
    expect(r.err).toMatch(/아무것도 바꾸지 않았습니다/);
  });
  it('--force면 비어 있지 않아도 진행하되 덮는다고 알린다', () => {
    const r = guard(1, 'data', 'data', 8);
    expect(r.out).toBe('ok');
    expect(r.err).toMatch(/덮/);
  });
  it('값이 꼴이 아니면 거부(판정 불가)', () => {
    expect(guard(0, 'unknown', 'empty', 0).out).toBe('rc=1');
  });
});

// ───── 수정 1(리뷰 1 TP6703-01 ~ 03) — 가짜 docker · find · rsync · sha256sum으로 실패를 넣는다 ─────
/** 윈도우 경로 → Git Bash 경로(PATH에 넣을 때 — C: 콜론이 PATH 구분자와 겹친다) */
const posix = (p: string) => p.replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`).replace(/\\/g, '/');
/** dir/fake 아래 가짜 명령들 — Git Bash 경로를 돌려준다 */
function fakeBin(dir: string, bins: Record<string, string>) {
  const b = join(dir, 'fake');
  mkdirSync(b, { recursive: true });
  for (const [n, s] of Object.entries(bins)) writeFileSync(join(b, n), s, { mode: 0o755 });
  return posix(b);
}
const logLines = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : []);
/** 가짜 docker — 부른 인자를 FAKE_LOG에 적는다. ps: FAKE_PS = 실행 중 수 | fail. run: FAKE_RUN=fail이면 125, 아니면 -c 스크립트를 이 셸에서 돌린다(가짜 find가 PATH 앞에) */
const FAKE_DOCKER = [
  '#!/bin/sh',
  'printf "%s\\n" "$*" >> "$FAKE_LOG"',
  'case "$1" in',
  '  ps) [ "${FAKE_PS:-0}" != fail ] || { echo "Cannot connect to the Docker daemon" >&2; exit 1; }; i=0; while [ "$i" -lt "${FAKE_PS:-0}" ]; do echo "c$i"; i=$((i + 1)); done; exit 0 ;;',
  '  run) [ "${FAKE_RUN:-ok}" != fail ] || { echo "Unable to find image" >&2; exit 125; }',
  '    while [ $# -gt 0 ]; do if [ "$1" = -c ]; then exec sh -c "$2"; fi; shift; done; exit 0 ;;',
  'esac',
  'exit 99',
].join('\n') + '\n';
/** 가짜 find — FAKE_FIND = empty(파일 없음 · 0) | data(파일 하나 · 0) | fail(권한 오류 · 1, 출력 없음) */
const FAKE_FIND = [
  '#!/bin/sh',
  'case "${FAKE_FIND:-empty}" in',
  '  fail) echo "find: /v/x: Permission denied" >&2; exit 1 ;;',
  '  data) echo /v/a; exit 0 ;;',
  'esac',
  'exit 0',
].join('\n') + '\n';

describe('[T-P1-15b][I-05] neodb.sh restore 대상 조회(restore_probe) — 조회 실패는 빈 대상이 아니다(TP6703-01)', () => {
  function probe(env: Record<string, string>, force: 0 | 1 = 0) {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-probe-'));
    try {
      const bin = fakeBin(dir, { docker: FAKE_DOCKER, find: FAKE_FIND });
      const log = join(dir, 'docker.log');
      const r = run(`PATH="${bin}:$PATH"\nFAKE_LOG='${posix(log)}'; export FAKE_LOG\nBACKUP_ID=sha256:img\nNEODB_PROJECT=p\n` +
        `${block('infra/neodb.sh', 'restore_guard')}\n${block('infra/neodb.sh', 'restore_probe')}\nif restore_target_ok ${force}; then echo ok; else echo "rc=$?"; fi`, env);
      return { ...r, calls: logLines(log) };
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  /** 대상 조회는 읽기만 — docker ps · 읽기 전용(:ro · --read-only) run만 부른다 */
  const readOnly = (calls: string[]) => calls.length > 0 && calls.every((c) => /^ps /.test(c) || (/^run /.test(c) && /:ro /.test(c) && /--read-only/.test(c)));
  it('모두 비었고(find 성공 · 파일 없음) 실행 중 0개면 --force 없이 진행 — 읽기 전용 조회만 불렀다', () => {
    const r = probe({ FAKE_PS: '0', FAKE_FIND: 'empty' });
    expect(r.out).toBe('ok');
    expect(r.calls.filter((c) => c.startsWith('run '))).toHaveLength(2);
    expect(readOnly(r.calls)).toBe(true);
  });
  it('docker ps 실패 → 실행 중 수를 판정하지 못함 → 종료 1(빈 대상으로 보지 않음) · 쓰기 없음', () => {
    const r = probe({ FAKE_PS: 'fail', FAKE_FIND: 'empty' });
    expect(r.out).toBe('rc=1');
    expect(r.err).toMatch(/실행 중 컨테이너 수를 읽지 못했습니다/);
    expect(r.err).toMatch(/아무것도 바꾸지 않았습니다/);
    expect(readOnly(r.calls)).toBe(true);
  });
  it('볼륨 탐색(find) 실패 → 대상 상태를 판정하지 못함 → 종료 1 · 쓰기 없음', () => {
    const r = probe({ FAKE_PS: '0', FAKE_FIND: 'fail' });
    expect(r.out).toBe('rc=1');
    expect(r.err).toMatch(/판정하지 못했습니다\(DB unknown · 파일 unknown\)/);
    expect(readOnly(r.calls)).toBe(true);
  });
  it('조회 컨테이너 실행 실패(docker run 125) → 판정 불가 · 종료 1', () => {
    expect(probe({ FAKE_PS: '0', FAKE_RUN: 'fail' }).out).toBe('rc=1');
  });
  it('--force여도 판정할 수 없으면 거부(덮을지 말지를 모른 채 쓰지 않음)', () => {
    expect(probe({ FAKE_PS: 'fail' }, 1).out).toBe('rc=1');
    expect(probe({ FAKE_PS: '0', FAKE_FIND: 'fail' }, 1).out).toBe('rc=1');
  });
  it('파일이 있으면 data — --force 없이 거부 · --force면 진행', () => {
    expect(probe({ FAKE_PS: '0', FAKE_FIND: 'data' }).out).toBe('rc=1');
    expect(probe({ FAKE_PS: '2', FAKE_FIND: 'data' }, 1).out).toBe('ok');
  });
});

/** 가짜 rsync — 인자를 FAKE_LOG에, FAKE_RSYNC=fail이면 23(쓰기 실패), 아니면 마지막 두 인자(원본/ → 대상/) 내용을 복사 */
const FAKE_RSYNC = [
  '#!/bin/sh',
  'printf "%s\\n" "$*" >> "$FAKE_LOG"',
  '[ "${FAKE_RSYNC:-ok}" != fail ] || { echo "rsync: write failed: No space left on device (28)" >&2; exit 23; }',
  'src=; dst=; for a; do src=$dst; dst=$a; done',
  'mkdir -p "$dst" && cp -R "$src". "$dst"',
].join('\n') + '\n';
const FAKE_SHA_FAIL = '#!/bin/sh\necho "sha256sum: read error: Input/output error" >&2\nexit 1\n';

/** neodb-backup.sh 전체를 명령 하나로(저장소 · 파일 폴더는 임시 폴더) — 가짜 명령을 PATH 앞에 */
function backupCmd(cmd: string, { snaps = {}, files = {}, bins = {}, env = {}, stdin = null, setup = '' }: {
  snaps?: Record<string, { data: Record<string, string>; manifest?: string[] | null }>; files?: Record<string, string>;
  bins?: Record<string, string>; env?: Record<string, string>; stdin?: string | null;
  /** 실행 전 셸 줄(NEODB_FILES · NEODB_BACKUP_REPO 사용 가능) — 노드로 못 만드는 이름(줄바꿈)을 셸로 만든다 */
  setup?: string;
}) {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-bk-'));
  const put = (base: string, m: Record<string, string>) => { mkdirSync(base, { recursive: true }); for (const [k, v] of Object.entries(m)) { mkdirSync(join(base, k, '..'), { recursive: true }); writeFileSync(join(base, k), v); } };
  try {
    const repo = join(dir, 'repo');
    mkdirSync(join(repo, 'files'), { recursive: true });
    for (const [n, s] of Object.entries(snaps)) {
      put(join(repo, 'files', n, 'data'), s.data);
      if (s.manifest) writeFileSync(join(repo, 'files', n, 'manifest.jsonl'), s.manifest.join('\n') + '\n');
    }
    put(join(dir, 'files'), files);
    const bin = fakeBin(dir, { rsync: FAKE_RSYNC, ...bins });
    const log = join(dir, 'tool.log');
    if (stdin !== null) writeFileSync(join(dir, 'in.jsonl'), stdin);
    const r = run(`${setup}\nPATH="${bin}:$PATH"\nFAKE_LOG='${posix(log)}'; export FAKE_LOG\n${stdin !== null ? `exec < '${posix(join(dir, 'in.jsonl'))}'\n` : ''}set -- ${cmd}\n${read(BACKUP_SH)}`,
      { NEODB_BACKUP_REPO: posix(repo), NEODB_FILES: posix(join(dir, 'files')), ...env });
    const ls = readdirSync(join(repo, 'files')).sort();
    const pub = ls.filter((n) => /^\d{8}T\d{6}Z$/.test(n));
    const manifests = Object.fromEntries(pub.map((n) => [n, existsSync(join(repo, 'files', n, 'manifest.jsonl')) ? readFileSync(join(repo, 'files', n, 'manifest.jsonl'), 'utf8') : null]));
    return { ...r, ls, pub, manifests, filesNow: readdirSync(join(dir, 'files')) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const mline = (key: string, body: string) => JSON.stringify({ key, bytes: Buffer.byteLength(body), sha256: sha(body) });

describe('[T-P1-15b][I-06] 파일 복원 종료 코드 — 복사 실패 · 대조 실행 실패 · 확인된 불일치를 구분(TP6703-02)', () => {
  const SNAP = '20261216T000000Z';
  it('정상: 스냅샷 복사 → manifest 대조 모두 맞음 → 종료 0', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A' }, manifest: [mline('a.txt', 'A')] } } });
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/SUMMARY ok=1 missing=0 changed=0 bad=0/);
  });
  it('rsync(복사) 실패 → 종료 1 · 대조하지 않음(SUMMARY 없음)', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A' }, manifest: [mline('a.txt', 'A')] } }, env: { FAKE_RSYNC: 'fail' } });
    expect(r.code).toBe(1);
    expect(r.out).not.toMatch(/SUMMARY/);
    expect(r.err).toMatch(/파일 복원\(rsync\)이 실패했습니다/);
  });
  it('확인된 불일치(manifest의 파일이 스냅샷에 없음) → 종료 3(복구 확인 필요 — 실패 1과 다름)', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A' }, manifest: [mline('a.txt', 'A'), mline('b.txt', 'B')] } } });
    expect(r.code).toBe(3);
    expect(r.out).toMatch(/MISSING b\.txt/);
  });
  it('manifest가 없으면 대조를 실행할 수 없음 → 종료 1(맞음 0으로 넘기지 않음)', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A' }, manifest: null } } });
    expect(r.code).toBe(1);
    expect(r.out).not.toMatch(/SUMMARY ok=0 missing=0/);
  });
  it('시점 이전 스냅샷 없음 → 종료 2(그대로)', () => {
    expect(backupCmd('restore-files latest', {}).code).toBe(2);
  });
  it('check-files(DB 참조 대조): 모두 맞으면 0 · 없는 파일은 3', () => {
    expect(backupCmd('check-files', { files: { 'x/a.bin': 'A' }, stdin: `${mline('x/a.bin', 'A')}\n` }).code).toBe(0);
    const r = backupCmd('check-files', { files: { 'x/a.bin': 'A' }, stdin: `${mline('x/a.bin', 'A')}\n${mline('x/gone.bin', 'G')}\n` });
    expect(r.code).toBe(3);
    expect(r.out).toMatch(/MISSING x\/gone\.bin/);
  });
});

describe('[T-P1-15b][I-06] 대조 중 실행 실패(stat · sha256sum)는 불일치(3)가 아니라 실패(1) — 3은 모두 실제로 비교한 뒤 값이 다를 때만(TP6703-RR1-01)', () => {
  const SNAP = '20261216T000000Z';
  const FAKE_STAT_FAIL = '#!/bin/sh\necho "stat: cannot statx: Input/output error" >&2\nexit 1\n';
  it('스냅샷 복원 대조 중 sha256sum 실패 → 종료 1(3 아님) · CHANGED로 세지 않음 · 요약 없음', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A' }, manifest: [mline('a.txt', 'A')] } }, bins: { sha256sum: FAKE_SHA_FAIL } });
    expect(r.code).toBe(1);
    expect(r.out).not.toMatch(/CHANGED/);
    expect(r.out).not.toMatch(/SUMMARY/);
    expect(r.err).toMatch(/해시.*a\.txt/);
  });
  it('스냅샷 복원 대조 중 stat(크기) 실패 → 종료 1(3 아님)', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A' }, manifest: [mline('a.txt', 'A')] } }, bins: { stat: FAKE_STAT_FAIL } });
    expect(r.code).toBe(1);
    expect(r.out).not.toMatch(/CHANGED/);
    expect(r.err).toMatch(/크기.*a\.txt/);
  });
  it('DB 참조 대조(check-files) 중 sha256sum 실패 → 종료 1(3 아님)', () => {
    const r = backupCmd('check-files', { files: { 'x/a.bin': 'A' }, stdin: `${mline('x/a.bin', 'A')}\n`, bins: { sha256sum: FAKE_SHA_FAIL } });
    expect(r.code).toBe(1);
    expect(r.out).not.toMatch(/CHANGED|SUMMARY/);
  });
  it('진짜 값 다름(크기 같고 내용 다름) → 모두 비교한 뒤 종료 3 · CHANGED', () => {
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a.txt': 'A', 'b.txt': 'B' }, manifest: [mline('a.txt', 'Z'), mline('b.txt', 'B')] } } });
    expect(r.code).toBe(3);
    expect(r.out).toMatch(/CHANGED a\.txt/);
    expect(r.out).toMatch(/SUMMARY ok=1 missing=0 changed=1 bad=0/);
  });
  it('check-files는 키마다 결과를 낸다 — 맞는 파일은 OK <키>(리허설이 키별로 판정 — TP6703-RR1-04)', () => {
    const r = backupCmd('check-files', { files: { 'x/a.bin': 'A' }, stdin: `${mline('x/a.bin', 'A')}\n${mline('x/gone.bin', 'G')}\n` });
    expect(r.out.split('\n')).toEqual(['OK x/a.bin', 'MISSING x/gone.bin', 'SUMMARY ok=1 missing=1 changed=0 bad=0']);
  });
});

describe('[T-P1-15b][I-05] neodb.sh 파일 단계 판정(files_verdict) — 실패면 기동 전에 멈춤, 확인된 불일치만 보고 후 진행(TP6703-02)', () => {
  function verdict(kind: string, rc: number, out: string) {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-fv-'));
    try {
      writeFileSync(join(dir, 'o.out'), out);
      return run(`${block('infra/neodb.sh', 'restore_verdict')}\nif v=$(files_verdict ${kind} ${rc} '${posix(join(dir, 'o.out'))}'); then echo "$v"; else echo "rc=$?"; fi`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  const OK = 'SUMMARY ok=2 missing=0 changed=0 bad=0\n';
  const NEED = 'MISSING a\nSUMMARY ok=1 missing=1 changed=0 bad=0\n';
  it('스냅샷 복원: 0 + 요약 → ok · 3 + 요약 → need · 2 → nosnap', () => {
    expect(verdict('files', 0, OK).out).toBe('ok');
    expect(verdict('files', 3, NEED).out).toBe('need');
    expect(verdict('files', 2, 'RESTORE_FILES none\n').out).toBe('nosnap');
  });
  it('스냅샷 복원: 복사 실패(1) · 컨테이너 실패(125) · 요약 없는 0 · 요약 없는 3 → 실패(반환 1)', () => {
    for (const [rc, out] of [[1, 'neodb-backup: 파일 복원(rsync)이 실패했습니다\n'], [125, 'Unable to find image\n'], [0, ''], [3, 'MISSING a\n']] as const) {
      const r = verdict('files', rc, out);
      expect(r.out, `rc ${rc}`).toBe('rc=1');
      expect(r.err).toMatch(/파일 복원/);
    }
  });
  it('DB 참조 대조: 0 → ok · 3 → need · 실행 실패(1 · 2 · 125) · 요약 없음 → 실패', () => {
    expect(verdict('dbref', 0, OK).out).toBe('ok');
    expect(verdict('dbref', 3, NEED).out).toBe('need');
    for (const [rc, out] of [[1, ''], [2, OK], [125, 'docker: error\n'], [0, 'no summary\n']] as const) expect(verdict('dbref', rc, out).out, `rc ${rc}`).toBe('rc=1');
  });
});

describe('[T-P1-15b][I-06] 파일 스냅샷 — manifest를 완성 · 검증한 뒤에만 게시 · 보관 정리(TP6703-03)', () => {
  // 보관 정리 대상이 되는 오래된 스냅샷 두 개(가장 늦은 것은 남긴다 → 앞의 것이 정리 대상)
  const OLD = { '20240101T000000Z': { data: { 'o.txt': 'O' }, manifest: [mline('o.txt', 'O')] }, '20240201T000000Z': { data: { 'o.txt': 'O' }, manifest: [mline('o.txt', 'O')] } };
  const FILES = { 'uploads/a.xlsx': 'AAA', 'exports/b.sql': 'BB' };
  it('정상: 새 스냅샷 게시 · manifest 행 수 = 파일 수 · 오래된 것 정리(가장 늦은 것 = 새 스냅샷이므로 2024년 둘 다 정리)', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: FILES });
    expect(r.code, r.err).toBe(0);
    expect(r.pub).toHaveLength(1);
    const fresh = r.pub[0] as string;
    expect(fresh.startsWith('2024')).toBe(false);
    expect(r.manifests[fresh]?.trim().split('\n').sort()).toEqual([mline('exports/b.sql', 'BB'), mline('uploads/a.xlsx', 'AAA')]);
    expect(r.ls.filter((n) => n.startsWith('.partial-'))).toEqual([]);
  });
  it('해시 계산 실패 → 종료 ≠ 0 · 새 스냅샷 게시 없음 · 보관 정리 없음 · 작업 폴더 치움', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: FILES, bins: { sha256sum: FAKE_SHA_FAIL } });
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/manifest/);
    expect(r.pub).toEqual(['20240101T000000Z', '20240201T000000Z']);
    expect(r.ls.filter((n) => n.startsWith('.partial-'))).toEqual([]);
  });
  it('파일 열거(find) 실패 → 종료 ≠ 0 · 게시 · 정리 없음', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: FILES, bins: { find: FAKE_FIND }, env: { FAKE_FIND: 'fail' } });
    expect(r.code).not.toBe(0);
    expect(r.pub).toEqual(['20240101T000000Z', '20240201T000000Z']);
  });
  // 목록 가공(NUL 구분 목록 → 16진 바이트 od → 한 줄에 하나)의 od만 가짜로: 일부만 내고 실패(fail) · 첫 이름 하나를 빠뜨리고 성공(drop). 그 밖은 진짜 od로 넘긴다(F-1872)
  const FAKE_OD = [
    '#!/bin/bash',
    'f="${@: -1}"',
    'case "${FAKE_OD:-pass}" in',
    '  fail) /usr/bin/od "$@" | head -n 1; echo "od: read error: Input/output error" >&2; exit 1 ;;',
    "  drop) { IFS= read -r -d '' _; cat; } < \"$f\" | /usr/bin/od -An -v -tx1; exit 0 ;;",
    'esac',
    'exec /usr/bin/od "$@"',
  ].join('\n') + '\n';
  it('목록 가공(od)이 일부만 내고 실패 → 종료 ≠ 0 · 게시 · 보관 정리 없음 · 작업 폴더 치움(TP6703-RR1-02)', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: FILES, bins: { od: FAKE_OD }, env: { FAKE_OD: 'fail' } });
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/manifest/);
    expect(r.pub).toEqual(['20240101T000000Z', '20240201T000000Z']);
    expect(r.ls.filter((n) => n.startsWith('.partial-'))).toEqual([]);
  });
  it('목록 가공이 성공 종료하면서 한 이름을 빠뜨림 → 원본 파일 수(가공과 따로 센 값)와 달라 게시 · 정리 없음(TP6703-RR1-02)', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: FILES, bins: { od: FAKE_OD }, env: { FAKE_OD: 'drop' } });
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/파일 2개/);
    expect(r.pub).toEqual(['20240101T000000Z', '20240201T000000Z']);
    expect(r.ls.filter((n) => n.startsWith('.partial-'))).toEqual([]);
  });
});

// ───── T-P6-704 F-1872(TP6703-RR2-01) — 허용 글자 밖 이름(공백 · 줄바꿈)도 건너뛰지 않는다. 행 수 = 원본 수일 때만 게시 ─────
/** 허용 글자(영문 · 숫자 · . _ / -) 밖 이름의 manifest 행 — 이름 바이트를 16진으로(keyhex) */
const hline = (key: string, body: string) => JSON.stringify({ keyhex: Buffer.from(key, 'utf8').toString('hex'), bytes: Buffer.byteLength(body), sha256: sha(body) });
/** sha256sum 가짜 — 내용이 BADHASH인 파일 하나만 실패, 나머지는 진짜로 */
const FAKE_SHA_ONE = ['#!/bin/sh', 't=$(mktemp)', 'cat > "$t"', 'if [ "$(cat "$t")" = BADHASH ]; then rm -f "$t"; echo "sha256sum: read error: Input/output error" >&2; exit 1; fi',
  '/usr/bin/sha256sum < "$t"; r=$?; rm -f "$t"; exit $r'].join('\n') + '\n';
describe('[T-P1-15b][I-06] 파일 스냅샷 manifest — 공백 · 줄바꿈 이름도 모두 담고, 행 수 = 원본 수일 때만 게시(F-1872 · TP6703-RR2-01)', () => {
  const OLD = { '20240101T000000Z': { data: { 'o.txt': 'O' }, manifest: [mline('o.txt', 'O')] }, '20240201T000000Z': { data: { 'o.txt': 'O' }, manifest: [mline('o.txt', 'O')] } };
  const NL_NAME = 'exports/c\nd.txt';
  const MK_NL = 'mkdir -p "$NEODB_FILES/exports" && printf NL > "$NEODB_FILES/exports/$(printf \'c\\nd\').txt"';
  it('공백 · 줄바꿈 이름 파일이 있는 원본 → manifest에 모두 있음(허용 글자 밖은 keyhex) · 게시 · 건너뜀 경고 없음 · 보관 정리', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: { 'uploads/a b.xlsx': 'SP', 'exports/plain.sql': 'PL' }, setup: MK_NL });
    expect(r.code, r.err).toBe(0);
    expect(r.pub).toHaveLength(1);
    const rows = (r.manifests[r.pub[0] as string] ?? '').trim().split('\n');
    expect(rows.sort()).toEqual([mline('exports/plain.sql', 'PL'), hline(NL_NAME, 'NL'), hline('uploads/a b.xlsx', 'SP')].sort());
    expect(`${r.out}\n${r.err}`).not.toMatch(/넣지 못한|건너/);
    expect(r.out).toMatch(/파일 3개/);
  });
  it('한 파일(공백 이름) 해시 실패 → 종료 ≠ 0 · 게시 없음 · 보관 정리 없음 · 작업 폴더 치움', () => {
    const r = backupCmd('files-snapshot', { snaps: OLD, files: { 'uploads/a b.xlsx': 'BADHASH', 'exports/b.sql': 'BB' }, bins: { sha256sum: FAKE_SHA_ONE } });
    expect(r.code).not.toBe(0);
    expect(r.err).toMatch(/manifest/);
    expect(r.pub).toEqual(['20240101T000000Z', '20240201T000000Z']);
    expect(r.ls.filter((n) => n.startsWith('.partial-'))).toEqual([]);
  });
  it('복원 대조(restore-files)도 같은 형식으로 읽는다 — keyhex 행(공백 · 줄바꿈 이름) 맞으면 종료 0', () => {
    const SNAP = '20261216T000000Z';
    const setup = `mkdir -p "$NEODB_BACKUP_REPO/files/${SNAP}/data/exports" && printf NL > "$NEODB_BACKUP_REPO/files/${SNAP}/data/exports/$(printf 'c\\nd').txt"`;
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'a b.txt': 'X', 'p.txt': 'P' }, manifest: [hline('a b.txt', 'X'), mline('p.txt', 'P'), hline(NL_NAME, 'NL')] } }, setup });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toMatch(/SUMMARY ok=3 missing=0 changed=0 bad=0/);
  });
  it('복원 대조: keyhex 파일이 없으면 MISSING hex:<16진>(종료 3) · 00 바이트 · 뿌리 밖(..) · 홀수 길이 keyhex는 BAD', () => {
    const SNAP = '20261216T000000Z';
    const hx = (s: string) => Buffer.from(s).toString('hex');
    const bad = (h: string) => JSON.stringify({ keyhex: h, bytes: 1, sha256: sha('X') });
    const r = backupCmd('restore-files latest', { snaps: { [SNAP]: { data: { 'p.txt': 'P' }, manifest: [mline('p.txt', 'P'), hline('gone file.txt', 'G'), bad(`${hx('a')}00${hx('b')}`), bad(hx('../x y')), bad('616')] } } });
    expect(r.code).toBe(3);
    expect(r.out.split('\n').filter((l) => /^(MISSING|CHANGED|BAD|SUMMARY) /.test(l))).toEqual([`MISSING hex:${hx('gone file.txt')}`, 'BAD 3', 'BAD 4', 'BAD 5', 'SUMMARY ok=1 missing=1 changed=0 bad=3']);
  });
});

describe('[T-P1-15b][I-06] 설정 — WAL 보관 · 저장소 암호화 · 보관 기간 · 버전 고정', () => {
  const conf = read('infra/postgres/postgresql.conf');
  const pgb = read('infra/docker/backup/pgbackrest.conf');
  it('postgresql.conf: archive_command = 이미지 안 pgBackRest archive-push(키 보조 실행 파일) · archive_timeout 900초(RPO 15분)', () => {
    expect(conf).toMatch(/^archive_mode = on/m);
    expect(conf).toMatch(/^archive_command = 'neodb-pgbackrest --stanza=neodb archive-push %p'/m);
    expect(conf).toMatch(/^archive_timeout = 900\b/m);
  });
  it('pgbackrest.conf: aes-256-cbc 암호화 · 키 값은 파일에 없음 · 전체 4개 · 차등 14개 보관 · 로그 · 잠금은 /tmp(읽기 전용 루트)', () => {
    expect(pgb).toMatch(/^repo1-cipher-type=aes-256-cbc$/m);
    expect(pgb).not.toMatch(/^\s*repo1-cipher-pass\s*=/m);
    expect(pgb).toMatch(/^repo1-retention-full=4$/m);
    expect(pgb).toMatch(/^repo1-retention-diff=14$/m);
    expect(pgb).toMatch(/^repo1-path=\/var\/lib\/pgbackrest\/pg$/m);
    expect(pgb).toMatch(/^lock-path=\/tmp\/pgbackrest$/m);
    expect(pgb).toMatch(/^pg1-path=\/var\/lib\/postgresql\/18\/docker$/m);
  });
  it('키 보조 실행 파일은 비밀 파일(0400 · 이 UID 소유)에서 키를 읽어 이 프로세스에만 넘기고 값을 출력하지 않는다', () => {
    const w = read('infra/docker/backup/neodb-pgbackrest');
    expect(w).toMatch(/\/run\/secrets\/neodb-secret-backup-cipher/);
    expect(w).toMatch(/PGBACKREST_REPO1_CIPHER_PASS=.* exec \/usr\/bin\/pgbackrest "\$@"/);
    expect(w).not.toMatch(/echo "\$_v"|printf '%s\\n' "\$_v"/);
  });
  it('postgres · backup 이미지가 같은 pgBackRest 판(2.60.1)을 고정해 설치하고 설정 · 키 보조 실행 파일을 넣는다', () => {
    for (const f of ['infra/docker/postgres.Dockerfile', 'infra/docker/backup.Dockerfile']) {
      const d = read(f);
      expect(d, f).toMatch(/pgbackrest=2\.60\.1-1\.pgdg13\+1/);
      expect(d, f).toMatch(/COPY .*infra\/docker\/backup\/pgbackrest\.conf \/etc\/pgbackrest\/pgbackrest\.conf/);
      expect(d, f).toMatch(/infra\/docker\/backup\/neodb-pgbackrest/);
    }
    expect(read('infra/docker/backup.Dockerfile')).toMatch(/rsync=3\.5\.0\+ds1-0\+deb13u2/);
  });
  it('설정 폴더 /etc/pgbackrest는 0755로 고친다(COPY --chmod=0644가 만든 상위 폴더는 실행 비트가 없어 postgres(999)가 설정을 못 읽음 — 리허설에서 찾음)', () => {
    for (const f of ['infra/docker/postgres.Dockerfile', 'infra/docker/backup.Dockerfile']) {
      const d = read(f);
      expect(d.indexOf('chmod 0755 /etc/pgbackrest'), f).toBeGreaterThan(d.indexOf('/etc/pgbackrest/pgbackrest.conf'));
    }
  });
});

describe('[T-P1-15b][I-06] 운영 compose · 묶음 · 비밀 — neodb-backup', () => {
  it('정책 표: backup 서비스(일시 · 999 · net-data · 키 비밀 · DB · 파일 읽기 전용) · postgres가 저장소 · 소켓 볼륨과 키를 받는다', () => {
    const b = PROD_POLICY.services.backup;
    expect(b).toMatchObject({ image: 'neodb/backup', containerName: '<project>-backup', user: '999:999', restart: 'no', health: null, networks: ['neodb-net-data'] });
    expect(b.secrets).toEqual([BACKUP_SECRET]);
    expect(b.volumes).toEqual({ 'neodb-pgdata': '/var/lib/postgresql', 'neodb-files': '/data/files', 'neodb-backup-repo': '/var/lib/pgbackrest', 'neodb-pgrun': '/var/run/postgresql' });
    expect(b.readOnly).toEqual(['neodb-pgdata', 'neodb-files']);
    expect(PROD_POLICY.services.postgres.secrets).toContain(BACKUP_SECRET);
    expect(PROD_POLICY.services.postgres.volumes).toMatchObject({ 'neodb-backup-repo': '/var/lib/pgbackrest', 'neodb-pgrun': '/var/run/postgresql' });
    expect(PROD_POLICY.volumes).toEqual(expect.arrayContaining(['neodb-backup-repo', 'neodb-pgrun']));
  });
  it('정책 검사: 읽기 전용이어야 할 볼륨을 쓰기로 붙이면 잡는다', () => {
    const svc = { image: 'neodb/backup:1.0.0-b20261217', volumes: [{ type: 'volume', source: 'neodb-pgdata', target: '/var/lib/postgresql' }] };
    const out = checkComposePolicy({ name: 'neodb', services: { backup: svc } });
    expect(out.join('\n')).toMatch(/서비스 backup: 볼륨 neodb-pgdata를 읽기 전용\(read_only\)으로 붙이지 않았습니다/);
  });
  it('이미지 빌드 · 묶음 목록에 neodb/backup(필수) · pgBackRest 설정 사본이 들어간다', () => {
    expect(IMAGES.find((i: { name: string }) => i.name === 'neodb/backup')).toMatchObject({ dockerfile: 'infra/docker/backup.Dockerfile', user: '999:999' });
    expect(BUNDLE_IMAGES.find((i: { name: string }) => i.name === 'neodb/backup')).toMatchObject({ required: true });
    expect(INSTALL_FILES).toContainEqual(['infra/docker/backup/pgbackrest.conf', 'install/backup/pgbackrest.conf']);
  });
  it('neodb.sh: backup은 일회성 서비스(성공 종료 0) · backup · restore는 더 이상 ‘아직 없음’이 아니다', () => {
    const sh = read('infra/neodb.sh');
    expect(sh).toMatch(/^ONESHOT_SVCS='db-migrate worker-install backup'$/m);
    expect(sh).toMatch(/^ {2}backup\) cmd_backup "\$@" ;;$/m);
    expect(sh).toMatch(/^ {2}restore\) cmd_restore "\$@" ;;$/m);
    expect(sh).not.toMatch(/upgrade\|rollback\|backup\|restore/);
  });
  it('neodb.sh restore: 키 파일은 root 소유 검사(check_trust file)가 아니라 링크 아님 · 999 · 0400으로 본다(키는 postgres 소유가 정상 — 리허설에서 찾음)', () => {
    const sh = read('infra/neodb.sh');
    expect(sh).not.toMatch(/check_trust 'neodb-secret-backup-cipher'/);
    expect(sh).toMatch(/'999 400'\) ;;/);
  });
  it('neodb.sh restore: 세션 무효화 뒤 역할 비밀번호를 이 서버 비밀 파일(SCRAM)로 다시 맞춘다 — 10-roles.sql 다시 맞춤 · 출력 버림(복원 DB는 원래 서버 검증값 — 리허설에서 찾음)', () => {
    const sh = read('infra/neodb.sh');
    const i = sh.indexOf('step_mark sessions');
    const j = sh.indexOf('NEODB_RESET_ROLE_PASSWORDS=1 exec psql');
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
    expect(j).toBeLessThan(sh.indexOf('step_mark files-check'));
    expect(sh.slice(j, j + 300)).toMatch(/10-roles\.sql' <\/dev\/null >\/dev\/null 2>&1/);
  });
  it('neodb.sh restore ⑧: 키별 대조 결과 전체를 $NEODB_HOME/restore-dbref.out에 남기고 경로를 알린다 · 리허설은 그 파일로 키별 판정(TP6703-RR1-04)', () => {
    const sh = read('infra/neodb.sh');
    const i = sh.indexOf('files_verdict dbref');
    const j = sh.indexOf('step_mark files-check');
    expect(sh.slice(i, j)).toMatch(/cp "\$STAGE\/dbcheck\.out" "\$NEODB_HOME\/restore-dbref\.out"/);
    const rh = read('scripts/restore-rehearsal.mjs');
    expect(rh).toMatch(/restore-dbref\.out/);
    expect(rh).toMatch(/okKeys: \[refOk\.key\]/);
    expect(rh).not.toMatch(/okKey: /);
  });
  it('writeSecrets: 저장소 복호화 키(neodb-secret-backup-cipher)를 만들고 postgres · backup UID(999) 소유 · 0400 — 있으면 그대로', () => {
    const dir = mkdtempSync(join(tmpdir(), 'neodb-bk-sec-'));
    try {
      const made = writeSecrets({ dir, root: ROOT }) as Array<{ file: string; action: string }>;
      expect(made).toContainEqual({ file: BACKUP_SECRET, action: '새로 만듦' });
      const v = readFileSync(join(dir, BACKUP_SECRET), 'utf8');
      expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
      if (process.platform !== 'win32') expect(statSync(join(dir, BACKUP_SECRET)).mode & 0o777).toBe(0o400);
      const again = writeSecrets({ dir, root: ROOT }) as Array<{ file: string; action: string }>;
      expect(again).toContainEqual({ file: BACKUP_SECRET, action: '있음 — 그대로' });
      expect(readFileSync(join(dir, BACKUP_SECRET), 'utf8')).toBe(v);
      const owners: Array<[string, number]> = [];
      const fsx = { chmodSync: () => {}, chownSync: (f: string, u: number) => owners.push([f.split(/[\\/]/).pop() as string, u]), statSync };
      writeSecrets({ dir, root: ROOT, owners: { api: 1000, postgres: 999 }, fsx, platform: 'win32' });
      expect(owners).toContainEqual([BACKUP_SECRET, 999]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
