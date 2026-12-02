import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DATABASE_URL, describeDbTarget } from '../src/index.js';

// T-P1-03b 재발 방지 — migrate · seed가 .env를 읽지 않아 개발 DB(neodb)에 붙은 사고. 추적 ID 없음
describe('마이그레이션 · 시드 대상 DB 알림', () => {
  it('DATABASE_URL이 있으면 그 DB · 호스트를 비밀번호 없이 알린다', () => {
    const line = describeDbTarget({ DATABASE_URL: 'postgres://neodb:secret-pw@localhost:55432/neodb_wt_abc' });
    expect(line).toBe('대상 DB: neodb_wt_abc (localhost:55432, DATABASE_URL)');
    expect(line).not.toContain('secret-pw');
  });

  it('DATABASE_URL이 없으면 기본값(개발 DB neodb)에 붙는다고 경고한다', () => {
    expect(DEFAULT_DATABASE_URL.endsWith('/neodb')).toBe(true);
    expect(describeDbTarget({})).toBe(
      '대상 DB: neodb (localhost:55432, DATABASE_URL 없음 — 기본값인 개발 DB입니다. 작업 worktree라면 .env를 확인하세요)');
  });

  it('migrate · seed 스크립트는 루트 .env를 읽는다(seed:test와 같은 방식)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    for (const name of ['migrate', 'seed', 'seed:test']) {
      expect(pkg.scripts[name], name).toMatch(/node --env-file-if-exists=\.\.\/\.\.\/\.env dist\/scripts\//);
    }
  });
});
