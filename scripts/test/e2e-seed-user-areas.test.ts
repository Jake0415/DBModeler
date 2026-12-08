import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { SEED_ACTOR, parseSeedArgs, seedAuditRow, seedTarget, seedUserAreas } from '../e2e-seed-user-areas.mjs';

// T-P2-605 · D-044 — E2E 할당 업무 영역 시드: 인자 · 대상 판정(e2e-db-reset과 같은 판정 + 실제 접속 대상 — TP2605-02) ·
// 감사 이력(같은 트랜잭션 · 전 → 후 · 시드 주체 — TP2605-01). DB · Docker 없이 가짜 deps · lib로.
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const pgRequire = createRequire(createRequire(path.join(ROOT, 'packages', 'db', 'package.json')).resolve('pg'));
const realParse = (pgRequire('pg-connection-string') as { parse: (s: string) => Record<string, unknown> }).parse;

const WT = 'neodb_jake_t_x_0123456789ab';
const OTHER = 'neodb_jake_t_y_ba9876543210';
const appUrl = (db: string, host = 'localhost', q = '') => `postgres://neodb_app:app-pw@${host}:55432/${db}${q}`;
const envText = (db: string, app = appUrl(db)) => [`DATABASE_URL=${app}`, `DATABASE_OWNER_URL=postgres://neodb_owner:owner-pw@localhost:55432/${db}`, ''].join('\r\n');
const regText = (db = WT) => `\uFEFF${JSON.stringify({ 'c:\\wt\\t-x': { db }, 'c:\\wt\\t-y': { db: OTHER } })}`;
const slash = (p: string) => p.split(String.fromCharCode(92)).join('/');

type Over = { worktree?: boolean; env?: string; reg?: string | null; procEnv?: Record<string, string>; ports?: string; branch?: string };
function deps(over: Over = {}) {
  const wt = over.worktree ?? true;
  const files: Record<string, string> = { 'C:/wt/t-x/.env': over.env ?? envText(wt ? WT : 'neodb_gate') };
  if (over.reg !== null) files['C:/main/.git/neodb-worktrees.json'] = over.reg ?? regText();
  const calls: string[][] = [];
  const exec = (cmd: string, args: string[]) => {
    calls.push([cmd, ...args]);
    if (cmd === 'git' && args.includes('symbolic-ref')) return { code: 0, stdout: `${over.branch ?? 'refs/heads/main'}\n`, stderr: '' };
    if (cmd === 'git') {
      const v: Record<string, string> = wt
        ? { '--show-toplevel': 'C:/wt/t-x', '--git-dir': 'C:/main/.git/worktrees/t-x', '--git-common-dir': 'C:/main/.git' }
        : { '--show-toplevel': 'C:/wt/t-x', '--git-dir': 'C:/wt/t-x/.git', '--git-common-dir': 'C:/wt/t-x/.git' };
      return { code: 0, stdout: `${args.filter((a) => a in v).map((a) => v[a]).join('\n')}\n`, stderr: '' };
    }
    if (cmd === 'docker' && args[0] === 'port') return { code: 0, stdout: over.ports ?? '0.0.0.0:55432\n[::]:55432\n', stderr: '' };
    return { code: 1, stdout: '', stderr: '' };
  };
  return {
    calls,
    d: {
      cwd: 'C:/wt/t-x', scriptRoot: 'C:/wt/t-x', realpath: (p: string) => p, loadPgParse: () => realParse, platform: 'win32',
      env: (over.procEnv ?? {}) as Record<string, string | undefined>, exec,
      readFile: (raw: string) => { const p = slash(raw); if (!(p in files)) throw new Error('없음'); return files[p]; },
    },
  };
}
const why = (o: Over) => (seedTarget(deps(o).d).reasons as string[]).join(' | ');

describe('e2e:seed:areas 인자(D-044)', () => {
  it('[FB-7] --user · --area(쉼표 · 빈 값 = 비우기) · 틀린 값 거부', () => {
    expect(parseSeedArgs(['--user', 'tbiz', '--area', `${A},${A.toUpperCase()}`])).toEqual({ user: 'tbiz', areas: [A, A.toUpperCase()] });
    expect(parseSeedArgs(['--user', 'tbiz', '--area', ''])).toEqual({ user: 'tbiz', areas: [] });
    expect(parseSeedArgs(['--user', 'tbiz'])).toHaveProperty('error');
    expect(parseSeedArgs(['--user', 'tbiz', '--area', 'e_hr'])).toHaveProperty('error');
    expect(parseSeedArgs(['--who', 'tbiz'])).toHaveProperty('error');
  });

  it('[F-487] 쉼표만 · 빈 CSV 항목은 거부(전체 해제는 명시적 빈 문자열 --area "" 만) · 중복 플래그 거부', () => {
    for (const v of [',', ' , ', `${A},`, `,${A}`, `${A},,${A}`, ' ']) {
      expect(parseSeedArgs(['--user', 'tbiz', '--area', v]), JSON.stringify(v)).toEqual({ error: expect.stringMatching(/빈 항목/) });
    }
    expect(parseSeedArgs(['--user', 'tbiz', '--area', A, '--area', ''])).toEqual({ error: expect.stringMatching(/--area.*두 번/) });
    expect(parseSeedArgs(['--user', 'tbiz', '--user', 'tmod', '--area', A])).toEqual({ error: expect.stringMatching(/--user.*두 번/) });
    expect(parseSeedArgs(['--user', 'tbiz', '--area', ''])).toEqual({ user: 'tbiz', areas: [] });
    expect(parseSeedArgs(['--user', 'tbiz', '--area', ` ${A} , ${A.toUpperCase()}`])).toEqual({ user: 'tbiz', areas: [A, A.toUpperCase()] });
  });
});

describe('e2e:seed:areas 대상 판정 — e2e-db-reset과 같은 판정 + 실제 접속 대상(TP2605-02)', () => {
  it('[TP2605-02] worktree — 배정 기록의 이 worktree DB · 루프백 · 게시 포트면 통과(접속 주소 = .env DATABASE_URL)', () => {
    const r = seedTarget(deps().d);
    expect(r).toEqual({ reasons: [], url: appUrl(WT), db: WT });
  });

  it('[TP2605-02] 다른 worktree DB · 배정 기록 없음 · 개발 DB neodb는 거부', () => {
    expect(why({ env: envText(OTHER) })).toContain('배정 기록의 이 worktree DB');
    expect(why({ reg: regText(OTHER) })).toContain('배정 기록의 이 worktree DB');
    expect(why({ reg: null })).toContain('배정 기록에 이 worktree 가 없다');
    expect(why({ env: envText('neodb') })).toContain('허용하지 않는 DB 이름');
  });

  it('[TP2605-02] main 체크아웃 — neodb_gate · main 브랜치만(개발 DB neodb 거부)', () => {
    expect(seedTarget(deps({ worktree: false }).d).reasons).toEqual([]);
    expect(why({ worktree: false, env: envText('neodb') })).toContain('neodb_gate 만');
    expect(why({ worktree: false, branch: 'refs/heads/feat' })).toContain('main 브랜치가 아니다');
  });

  it('[TP2605-02] 실제 접속 대상 — 쿼리 host · 원격 호스트 · 게시되지 않은 포트는 거부(DB 이름이 맞아도)', () => {
    expect(why({ env: envText(WT, appUrl(WT, 'localhost', '?host=db.example.com')) })).toContain('호스트 db.example.com');
    expect(why({ env: envText(WT, appUrl(WT, 'db.example.com')) })).toContain('호스트 db.example.com');
    expect(why({ ports: '0.0.0.0:55433\n' })).toContain('포트 55432');
    expect(why({ env: envText(WT, appUrl(WT).replace('neodb_app', 'neodb_owner')) })).toContain('사용자 neodb_owner');
  });

  it('[TP2605-02] 운영(NODE_ENV=production) · 프로세스 환경 주소가 .env와 다른 DB는 거부 — Docker를 부르지 않는다', () => {
    const p = deps({ procEnv: { NODE_ENV: 'production' } });
    expect(seedTarget(p.d).reasons).toEqual([expect.stringContaining('production')]);
    expect(p.calls).toEqual([]);
    const o = deps({ procEnv: { DATABASE_URL: appUrl(OTHER) } });
    expect(seedTarget(o.d).reasons.join()).toContain('프로세스 환경의 DATABASE_URL DB 가 .env 와 다르다');
    expect(o.calls.some((c) => c[0] === 'docker')).toBe(false);
  });
});

describe('e2e:seed:areas 감사 이력(TP2605-01)', () => {
  function fakeLib(start: string[], user: string | null = '시험 업무 담당자') {
    let cur = [...start];
    const log: string[] = [];
    const audits: unknown[] = [];
    const tx = { id: 'tx1' };
    const lib = {
      lockUser: async (t: unknown, id: string) => { expect(t).toBe(tx); log.push(`lock ${id}`); return user; },
      areaNames: async (t: unknown, ids: string[]) => { expect(t).toBe(tx); return new Map(ids.filter((i) => i !== B).map((i) => [i, i === A ? '인사관리' : i])); },
      loadUserAreas: async (t: unknown, ids: string[]) => { expect(t).toBe(tx); log.push('load'); return new Map(cur.length ? [[ids[0]!, [...cur]]] : []); },
      replaceUserAreas: async (t: unknown, _u: string, want: string[], by: string) => {
        expect(t).toBe(tx);
        log.push(`replace by ${by}`);
        const w = want.map((a) => a.toLowerCase());
        const r = { added: w.filter((a) => !cur.includes(a)), removed: cur.filter((a) => !w.includes(a)) };
        cur = w;
        return r;
      },
      insertAudit: async (t: unknown, row: unknown) => { expect(t).toBe(tx); audits.push(row); },
    };
    return { tx, lib, log, audits };
  }

  it('[TP2605-01] 비우기 — 같은 트랜잭션에 감사(act 사용자 정보 수정 · 전 → 후 영역 이름 · 주체 = 시드)', async () => {
    const f = fakeLib([A]);
    const r = await seedUserAreas(f.tx, { user: 'tbiz', areas: [] }, f.lib);
    expect(r).toMatchObject({ added: [], removed: [A], audited: true });
    // F-492: 사용자 행 잠금 → 변경 전 값 읽기 → 교체 → 변경 뒤 값 읽기(같은 트랜잭션)
    expect(f.log).toEqual(['lock tbiz', 'load', `replace by ${SEED_ACTOR.id}`, 'load']);
    expect(f.audits).toEqual([{
      act: '사용자 정보 수정', target: '시험 업무 담당자 (tbiz)', why: '할당 업무 영역 인사관리 → —', kind: 'admin',
      actor: { id: 'e2e-seed', name: 'E2E 시드' }, ip: null, before: { areas: [A] }, after: { areas: [] },
    }]);
  });

  it('[TP2605-01] 넣기 · 바꾸기 — 이름 없는 영역은 id · 바뀐 것이 없으면 감사 없음 · 없는 사용자는 아무것도 하지 않음', async () => {
    const f = fakeLib([]);
    await seedUserAreas(f.tx, { user: 'tbiz', areas: [A.toUpperCase(), B] }, f.lib);
    expect(f.audits).toEqual([expect.objectContaining({ why: `할당 업무 영역 — → 인사관리, ${B}`, before: { areas: [] }, after: { areas: [A, B] } })]);
    const same = await seedUserAreas(f.tx, { user: 'tbiz', areas: [A, B] }, f.lib);
    expect(same.audited).toBe(false);
    expect(f.audits).toHaveLength(1);
    const g = fakeLib([A], null);
    await expect(seedUserAreas(g.tx, { user: 'nobody', areas: [] }, g.lib)).rejects.toThrow('nobody');
    expect(g.log).toEqual(['lock nobody']);
    expect(g.audits).toEqual([]);
  });

  it('[F-492] 변경 전 할당은 사용자 행 잠금 뒤에 읽는다 — 잠금 전 읽기 없음', async () => {
    const f = fakeLib([A]);
    await seedUserAreas(f.tx, { user: 'tbiz', areas: [B] }, f.lib);
    expect(f.log.indexOf('lock tbiz')).toBe(0);
    expect(f.log.indexOf('load')).toBeGreaterThan(0);
    expect(f.audits).toEqual([expect.objectContaining({ before: { areas: [A] }, after: { areas: [B] } })]);
  });

  it('[TP2605-01] seedAuditRow — 전후 영역 이름(없으면 id), 빈 할당은 ‘—’', () => {
    expect(seedAuditRow({ user: 'u', name: '이름', prev: [A, B], next: [B], names: new Map([[A, '인사관리']]) }).why).toBe(`할당 업무 영역 인사관리, ${B} → ${B}`);
  });
});
