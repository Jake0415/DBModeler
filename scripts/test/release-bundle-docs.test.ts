// [T-P6-702] 설치 · 복구 · 배포 절차서와 설치기 구조의 정적 시험 — 설치기 전체는 돌리지 않고 빠르게 돈다(설치기 실행 시험은 release-bundle.test.ts).
// 신뢰 경계 캐시(TP6702-01)만 neodb.sh의 그 함수를 떼어 bash로 돌린다(가짜 stat).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { DOC_FILES } from '../release-bundle-lib.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const install = () => read('infra/release/INSTALL.md');
const upgrade = () => read('infra/release/UPGRADE.md');
/** 문서에서 머리말(시작 줄 앞부분)로 시작하는 한 줄 */
const line = (doc: string, head: string) => doc.split('\n').find((l) => l.startsWith(head)) ?? '';
/** §7 안에서만 찾는다 */
const sec7 = () => install().split('\n## 7.')[1] ?? '';

describe('[T-P6-702] 설치기 구조 — 묶음 원본 한 번 열기(F-262)', () => {
  it('[T-P6-702][F-262] verify_bundle은 묶음 원본을 시험 열기((: <>) 없이 한 번만 열고 그 fd를 검사 · 복사까지 쓴다', () => {
    const body = /\nverify_bundle\(\) \{([\s\S]*?)\n\}/.exec(read('infra/neodb.sh'))?.[1] ?? '';
    expect(body).not.toBe('');
    expect(body).not.toMatch(/\(: <>/);
    expect(body.match(/3<>"\$_bundle"/g) ?? []).toHaveLength(1);
  });
  it('[T-P6-702][F-260] install은 시작할 때 umask 022로 고정한다(호출자 umask를 따르지 않음)', () => {
    const body = /\ncmd_install\(\) \{([\s\S]*?)\n\}/.exec(read('infra/neodb.sh'))?.[1] ?? '';
    const i = body.indexOf('umask 022');
    expect(i).toBeGreaterThan(-1);
    expect(i).toBeLessThan(body.indexOf('check_paths'));
  });
});

describe('[T-P6-702] INSTALL.md — 신뢰 경계 예외 · §7 전환 · 되돌리기 순서(F-262 · F-293 · F-294)', () => {
  it('[T-P6-702][F-262] TMPDIR는 root 소유 sticky 폴더(/tmp)도 받는다는 예외를 적는다', () => {
    expect(install()).toMatch(/TMPDIR[^\n]*sticky[^\n]*root 소유[^\n]*\/tmp|sticky[^\n]*TMPDIR[^\n]*받는다/);
  });
  it('[T-P6-702][F-260] 게시 폴더 권한은 호출자 umask와 상관없이 0755 · 0644(umask 022 고정 · 게시 직전 권한 · 소유 검사)', () => {
    expect(install()).toMatch(/umask 022/);
    expect(install()).toMatch(/게시 직전[^\n]*(권한|소유)/);
  });
  it('[T-P6-702][F-261] 게시 같은 마운트 확인은 장치 번호가 아니라 하드 링크 시험으로(bind mount)', () => {
    expect(install()).toMatch(/하드 링크[^\n]*(bind mount|마운트)/);
  });
  it('[T-P6-702][F-293] 방법 ① 5단계 — 표준 볼륨으로 옮긴 뒤 postgres만 띄워 확인하고, 통과한 뒤에야 쓰기 서비스를 연다', () => {
    const s5 = line(sec7(), '5. 표준 볼륨');
    expect(s5).not.toBe('');
    const pg = s5.indexOf('`$DC up -d postgres`');
    const chk = s5.indexOf('**확인**', pg);
    const all = s5.indexOf('`$DC up -d`', chk);
    expect(pg).toBeGreaterThan(-1);
    expect(chk).toBeGreaterThan(pg);
    expect(all).toBeGreaterThan(chk);
    // 확인 실패 때의 복귀는 쓰기 서비스를 열기 전에만(전환 뒤 커밋 손실 없음) — 옛 순서(모두 연 뒤 확인)가 없어야 한다
    expect(s5.slice(chk)).toMatch(/다르면 쓰기 서비스를 열지 않은 채/);
    expect(s5).not.toMatch(/`\$DC up -d` → \*\*확인\*\*/);
  });
  it('[T-P6-702][F-294] 방법 ② 5단계 — 바꿔 끼운 뒤 서비스를 열기 전에 확인을 한 번 더', () => {
    const s5 = line(sec7().split('**② ')[1] ?? '', '5. 바꿔 끼우기');
    expect(s5).not.toBe('');
    expect(s5.indexOf('**확인**')).toBeGreaterThan(s5.indexOf('RENAME TO neodb"'));
    expect(s5.indexOf('`$DC up -d`')).toBeGreaterThan(s5.indexOf('**확인**'));
  });
  it('[T-P6-702][F-294] 되돌리기(②-후) — 전환 뒤 DB를 먼저 덤프해 새 커밋을 보존하고, 전환 뒤 DB는 지우지 않으며, 원본으로 그냥 돌아가지 않는다', () => {
    const after = line(sec7(), '- 되돌리기(②-후');
    expect(after).not.toBe('');
    const dump = after.indexOf('neodb-after-switch.dump');
    expect(dump).toBeGreaterThan(-1);
    expect(dump).toBeLessThan(after.indexOf('RENAME'));
    expect(after).not.toMatch(/DROP DATABASE neodb_bad/);
    expect(after).not.toMatch(/neodb_old RENAME TO neodb"/);
  });
  it('[T-P6-702][F-293] 서비스를 연 뒤의 되돌리기 원칙 — 이전 볼륨 · DB로 그냥 돌아가지 않고 그때의 DB를 덤프해 옮긴다', () => {
    expect(sec7()).toMatch(/쓰기 서비스를 연 뒤[^\n]*덤프/);
  });
  it('[T-P6-702] INSTALL.md는 배포 절차서(UPGRADE.md)를 가리키고, 묶음에 docs/UPGRADE.md로 들어간다', () => {
    expect(install()).toMatch(/UPGRADE\.md/);
    expect(DOC_FILES).toContainEqual(['infra/release/UPGRADE.md', 'docs/UPGRADE.md']);
  });
});

describe('[T-P6-702] UPGRADE.md — 배포(업그레이드) 절차서', () => {
  const doc = () => upgrade();
  /** 문서에서 a가 b보다 먼저 나온다 */
  const before = (a: RegExp, b: RegExp) => {
    const ia = doc().search(a);
    const ib = doc().search(b);
    expect(ia, String(a)).toBeGreaterThan(-1);
    expect(ib, String(b)).toBeGreaterThan(ia);
  };
  it('[T-P6-702][F-1117][F-1188] 옛 · 새 서버를 섞어 돌리지 않는다 — 모두 멈춘 뒤(실행 중 = postgres 하나 · 앱 접속 0 확인) 한꺼번에 바꾼다', () => {
    expect(doc()).toMatch(/한꺼번에/);
    expect(doc()).toMatch(/섞/);
    expect(doc()).toMatch(/ps --status running --services[^\n]*postgres/);
    expect(doc()).toMatch(/usename = 'neodb_app'/);
    before(/ps --status running --services/, /`\$DC2 up -d/);
  });
  it('[T-P6-702][F-1181] 큐 비우기 — 사용자 입구 · api를 먼저 닫고 job-worker가 남은 작업을 끝낸 뒤(pgboss.job 대기 · 재시도 · 실행 0) 멈춘다', () => {
    expect(doc()).toMatch(/pgboss\.job/);
    expect(doc()).toMatch(/'created', 'retry', 'active'/);
    before(/\$DC stop web api erd-collab/, /pgboss\.job/);
    before(/pgboss\.job/, /\$DC stop job-worker/);
  });
  it('[T-P6-702][F-1103][F-1169] 새 판마다 worker-install(worker:install)을 다시 돌린다 — 성공 종료 0 확인', () => {
    expect(doc()).toMatch(/worker-install[^\n]*(다시|매번)/);
    expect(doc()).toMatch(/worker:install/);
    expect(doc()).toMatch(/notify\.purge/);
    expect(doc()).toMatch(/rules\.impact/);
    expect(doc()).toMatch(/ExitCode[^\n]*worker-install|worker-install[^\n]*ExitCode/);
  });
  it('[T-P6-702][F-1145] 점검 — 시각 동기(같은 시계 원천 · NTP) 확인', () => {
    expect(doc()).toMatch(/시각 동기/);
    expect(doc()).toMatch(/timedatectl|chronyc/);
    expect(doc()).toMatch(/erd-collab[^\n]*api|api[^\n]*erd-collab/);
  });
  it('[T-P6-702][F-807] 점검 — 업그레이드 경로 점검 한 줄(이미 시드된 DB의 명명 기본 템플릿 판)', () => {
    expect(doc()).toMatch(/명명[^\n]*템플릿/);
  });
  it('[T-P6-702][F-1375] 허용 접속 경로 — 운영 설치 기본값은 내부망만, 빈 목록 = 제한 없음을 설치 직후 점검', () => {
    expect(doc() + install()).toMatch(/허용 접속 경로[^\n]*내부망/);
    expect(doc() + install()).toMatch(/빈 목록[^\n]*제한 없음/);
  });
  it('[T-P6-702] 백업 덤프가 전환보다 먼저 · 되돌리기는 덤프로(되돌릴 수 없는 마이그레이션)', () => {
    before(/pg_dump/, /`\$DC2 up -d/);
    expect(doc()).toMatch(/되돌리기/);
  });
});

// ───── T-P6-702 수정 1 — 리뷰 1 높음 5(TP6702-01 ~ 05) ─────
function findBash(): string {
  if (process.env.NEODB_TEST_BASH) return process.env.NEODB_TEST_BASH;
  if (process.platform !== 'win32') return 'bash';
  const ex = spawnSync('git', ['--exec-path'], { encoding: 'utf8' }).stdout.trim();
  return join(ex, '..', '..', '..', 'bin', 'bash.exe');
}

describe('[T-P6-702] 신뢰 경계 캐시 — 정확히 같은 경로만 재사용(TP6702-01)', () => {
  /** neodb.sh의 캐시 · trust_item만 떼어 가짜 stat(기록 · 경로별 소유)으로 돌린다 — 경로에 `|` · 줄바꿈이 든 칸은 윈도우에서 만들 수 없어 함수 단위로 본다 */
  const runItems = (calls: string[], own: Record<string, string>) => {
    const sh = read('infra/neodb.sh');
    const from = sh.indexOf('\nTRUST_OK=');
    const fn = sh.indexOf('\ntrust_item() {', from);
    const to = sh.indexOf('\n}\n', fn);
    expect(from, 'TRUST_OK').toBeGreaterThan(-1);
    expect(fn, 'trust_item').toBeGreaterThan(from);
    const prelude = [
      "NL='\n'",
      "CR=$(printf '\\r')",
      // 기록은 fd 3으로(neodb.sh가 stat의 표준 오류를 2>/dev/null로 버린다)
      'exec 3>&2',
      'stat() { printf "STAT[%s]\\n" "$3" >&3; case "$3" in',
      ...Object.entries(own).map(([p, v]) => `  '${p.split('\n').join(`'"$NL"'`)}') echo '${v}' ;;`),
      "  *) echo '0 755' ;; esac; }",
      'trust_fail() { printf "FAIL[%s]\\n" "$2"; exit 1; }',
    ].join('\n');
    const body = sh.slice(from + 1, to + 3);
    const script = `${prelude}\n${body}\n${calls.map((c) => `trust_item n ${c} ''`).join('\n')}\necho END\n`;
    // 스크립트는 표준 입력으로(윈도우 명령줄 인자는 따옴표가 바뀔 수 있다)
    const r = spawnSync(findBash(), ['-s'], { input: script, encoding: 'utf8' });
    return r.stderr + r.stdout;
  };
  it('[TP6702-01] `|`가 든 경로는 다른 두 경로의 캐시 항목으로 읽히지 않는다 — 비root면 거부', () => {
    const out = runItems(["'/a'", "'/b'", "'/a|/b'"], { '/a|/b': '1000 755' });
    expect(out).toContain('STAT[/a|/b]');
    expect(out).toContain('FAIL[/a|/b]');
    expect(out).not.toContain('END');
  });
  it('[TP6702-01] 줄바꿈이 든 경로도 캐시로 건너뛰지 않는다 · 같은 경로 두 번째는 다시 stat하지 않는다', () => {
    const out = runItems(["'/a'", "'/b'", "'/a'", '"/a$NL/b"'], { '/a\n/b': '1000 755' });
    expect(out.match(/STAT\[\/a\]/g) ?? []).toHaveLength(1);
    expect(out).toContain('FAIL[/a\n/b]');
  });
});

describe('[T-P6-702] UPGRADE.md 수정 1 — 남은 작업 · 백업 권한 · 되돌리기 DB 기동(TP6702-02 ~ 04)', () => {
  const sec = (n: number) => upgrade().split(`\n## ${n}.`)[1]?.split('\n## ')[0] ?? '';
  it('[TP6702-02] 30분이 지나도 남은 작업 — 일정으로 다시 생기는 작업만 취소하고, 나머지가 있으면 전환을 중단한다(이름만 적고 넘어가지 않는다)', () => {
    const s = sec(2);
    expect(s).not.toMatch(/기록하고[^\n]*넘어간다/);
    expect(s).toMatch(/pgboss\.schedule/);
    expect(s).toMatch(/state = 'cancelled'/);
    expect(s).toMatch(/전환을 중단/);
  });
  it('[TP6702-02] job-worker를 멈춘 뒤 남은 작업 0을 다시 확인하고, 0이 아니면 전환 중단', () => {
    const s = sec(2);
    const stop = s.indexOf('$DC stop job-worker');
    expect(stop).toBeGreaterThan(-1);
    const after = s.slice(stop);
    expect(after).toMatch(/pgboss\.job/);
    expect(after).toMatch(/= `0`/);
    expect(after).toMatch(/전환을 중단/);
  });
  it('[TP6702-03] 백업은 root 전용 0700 폴더에서 umask 077 하위 셸로 만든다(덤프 · 비밀 tar가 0644로 생기지 않음)', () => {
    const s = sec(4);
    expect(s).toMatch(/mkdir -m 0700/);
    expect(s).toMatch(/\(umask 077;[^)]*pg_dump/);
    expect(s).toMatch(/\(umask 077;[^)]*tar [^)]*secrets-V1\.tar/);
    expect(s).toMatch(/\(umask 077;[^)]*neodb\.env\.V1/);
    expect(s).not.toMatch(/`docker exec P-postgres pg_dump/);
  });
  it('[TP6702-04] 되돌리기 — $DC2 down 뒤 앱 서비스는 닫은 채 옛 판 postgres만 띄워 준비 확인 → 복원 · 행 수 · 권한 확인 · 이름 전환 → 그 뒤에 옛 서비스를 연다', () => {
    // 그 항목(하위 단계 포함) — 다음 ‘- **’ 항목 전까지
    const s = sec(7).split('\n- **새 판에서 쓰기 서비스를 연 적이 없을 때**')[1]?.split('\n- ')[0] ?? '';
    expect(s).not.toBe('');
    const down = s.indexOf('`$DC2 down`');
    const pg = s.indexOf('`$DC up -d postgres`');
    const ready = s.indexOf('healthy', pg);
    const restore = s.indexOf('pg_restore', pg);
    const own = s.indexOf('neodb_owner', restore);
    const rename = s.indexOf('RENAME', restore);
    const all = s.indexOf('`$DC up -d`', rename);
    expect(down).toBeGreaterThan(-1);
    expect(pg).toBeGreaterThan(down);
    expect(ready).toBeGreaterThan(pg);
    expect(restore).toBeGreaterThan(ready);
    expect(own).toBeGreaterThan(restore);
    expect(rename).toBeGreaterThan(restore);
    expect(all).toBeGreaterThan(rename);
  });
});

describe('[T-P6-702] UPGRADE.md 수정 2 — 재시도 시작점 · 경로(TP6702-RR1-01 · 02)', () => {
  const sec = (n: number) => upgrade().split(`\n## ${n}.`)[1]?.split('\n## ')[0] ?? '';
  // 하위 셸 `( … )` 안을 지운 나머지 — 거기 남은 `cd`는 뒤 단계의 작업 폴더를 바꾼다
  const outsideSubshell = (s: string) => {
    let t = s;
    for (let prev = ''; prev !== t; ) {
      prev = t;
      t = t.replace(/\([^()]*\)/g, '');
    }
    return t;
  };
  it('[TP6702-RR1-01] job-worker를 멈춘 뒤 남은 작업이 있으면 옛 판을 다시 열고 다음 점검 때 §2 1단계(입구 · 쓰는 서비스 닫기)부터 다시 한다', () => {
    const after = sec(2).slice(sec(2).indexOf('$DC stop job-worker'));
    expect(after).toMatch(/§2 1단계부터/);
    expect(after).not.toMatch(/(^|[^0-9.])2부터 다시/);
    expect(sec(2)).not.toMatch(/(^|[^§0-9.])1부터 한다/);
    expect(sec(2).match(/§2 1단계부터/g)?.length).toBe(2);
  });
  it('[TP6702-RR1-02] 백업 · 묶음 · 행 수 SQL은 절대 경로 변수 — `cd`는 하위 셸 안에만(뒤 단계 상대 경로가 바뀌지 않는다)', () => {
    const doc = upgrade();
    expect(doc).toMatch(/`B=\/var\/backups\/neodb-V2`/);
    expect(doc).toMatch(/`BUNDLE=\/[^`]+\/neodb-V2\.tar`/);
    expect(doc).toMatch(/`ROWSQL="\$B\/rowcount\.sql"`/);
    expect(doc).toMatch(/`NEW=\/[^`]+`/);
    for (const n of [4, 5, 6, 7]) expect(outsideSubshell(sec(n))).not.toMatch(/(^|[\s`;&|])cd /);
    expect(sec(4)).toMatch(/pg_dump[^)\n]*> "\$B\/neodb-before-V2\.dump"/);
    expect(sec(4)).toMatch(/< "\$ROWSQL" > "\$B\/rows-before-V2\.txt"/);
    expect(sec(5)).toMatch(/tar -xf "\$BUNDLE"/);
    expect(sec(5)).toMatch(/\(cd "\$NEW" && sha256sum -c SHA256SUMS\)/);
    expect(sec(5)).not.toMatch(/(^|[^/])images\/<파일>/);
    expect(sec(7)).toMatch(/< "\$ROWSQL"/);
    expect(sec(7)).toMatch(/< "\$B\/neodb-before-V2\.dump"/);
    expect(sec(7)).toMatch(/"\$B\/rows-before-V2\.txt"/);
    expect(doc).not.toMatch(/< rowcount\.sql/);
  });
});

describe('[T-P6-702] 비상 로그인 허용 접속 경로 — 계약대로 저장 · SSO 전용 전 필수(TP6702-05 · D-184)', () => {
  const bg = () => install().split('### 설치 직후 점검 — 비상 로그인')[1]?.split('\n## ')[0] ?? '';
  it('[TP6702-05] 수동 절차 — GET으로 ETag를 받아 If-Match로 PUT(mode · sso · breakGlassNets만) → 다시 GET으로 저장 확인', () => {
    const s = bg();
    const get = s.indexOf('GET /api/v1/auth/policy');
    const put = s.indexOf('PUT /api/v1/auth/policy', get);
    expect(get).toBeGreaterThan(-1);
    expect(s).toMatch(/ETag/);
    expect(s).toMatch(/If-Match/);
    expect(put).toBeGreaterThan(get);
    expect(s.indexOf('다시 `GET', put)).toBeGreaterThan(put);
    expect(s).toMatch(/CONFLICT_STALE_REVISION/);
    expect(s).toMatch(/`mode` · `sso` · `breakGlassNets`/);
  });
  it('[TP6702-05] SSO 전용 모드로 바꾸기 전에 기관 CIDR 적용이 필수 — 점검표 체크 항목', () => {
    expect(bg()).toMatch(/- \[ \][^\n]*SSO[^\n]*(전용|만)[^\n]*전[^\n]*breakGlassNets|- \[ \][^\n]*breakGlassNets[^\n]*SSO[^\n]*(전용|만)[^\n]*전/);
    expect(upgrade()).toMatch(/SSO[^\n]*(전용|만)[^\n]*전[^\n]*(필수|반드시)/);
  });
  it('[TP6702-05] install 결과 요약이 비상 로그인 허용 접속 경로가 빈 목록(제한 없음)임을 경고한다', () => {
    const body = /\ncmd_install\(\) \{([\s\S]*?)\n\}/.exec(read('infra/neodb.sh'))?.[1] ?? '';
    expect(body).toMatch(/say "[^"\n]*경고[^"\n]*비상 로그인 허용 접속 경로[^"\n]*빈 목록/);
  });
});
