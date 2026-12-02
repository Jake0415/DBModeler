import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { formatDbError } from '../src/index.js';

// 재리뷰 TP103b-04(수정 2) — pg(pg-connection-string)는 주소 쿼리의 password를 연결 비밀번호로 쓴다(사용자 정보 칸보다 우선).
// formatDbError가 사용자 정보 칸만 가려서, 오류 글에 주소 · 비밀번호가 섞이면 쿼리의 비밀번호가 로그에 남았다. 추적 ID 없음
describe('DB 오류 로그 — 주소 쿼리의 비밀 값도 가린다', () => {
  const Q = 'SECRET-Q';
  const U = 'SECRET-U';

  it('근거: 설치된 pg는 쿼리 password를 연결 비밀번호로 쓰고, 사용자 정보 칸보다 우선한다', () => {
    expect(new Client({ connectionString: `postgres://u@h:5432/db?password=${Q}` }).password).toBe(Q);
    expect(new Client({ connectionString: `postgres://u:${U}@h:5432/db?sslmode=disable&password=${Q}` }).password).toBe(Q);
  });

  it('쿼리 password만 있는 주소 — 오류 메시지의 주소 원문에서 값을 ***로, 나머지는 남긴다', () => {
    const url = `postgres://u@h:5432/db?password=${Q}`;
    const out = formatDbError(new Error(`연결 실패: ${url}`), { DATABASE_URL: url });
    expect(out).not.toContain(Q);
    expect(out).toContain('연결 실패: postgres://u@h:5432/db?password=***');
  });

  it('다른 쿼리 값 뒤의 password — sslmode는 남기고 password 값만 가린다', () => {
    const url = `postgres://u@h:5432/db?sslmode=require&password=${Q}&application_name=neodb`;
    const out = formatDbError(new Error(`연결 실패: ${url}`), { DATABASE_URL: url });
    expect(out).not.toContain(Q);
    expect(out).toContain('postgres://u@h:5432/db?sslmode=require&password=***&application_name=neodb');
  });

  it('사용자 정보 칸과 쿼리 둘 다 비밀번호 — 두 값 모두 가린다', () => {
    const url = `postgres://u:${U}@h:5432/db?password=${Q}`;
    const out = formatDbError(new Error(`연결 실패: ${url}`), { DATABASE_URL: url });
    expect(out).not.toContain(Q);
    expect(out).not.toContain(U);
    expect(out).toContain('postgres://u:***@h:5432/db?password=***');
  });

  it('주소 없이 따로 들어간 비밀번호 글자 — message · detail · hint · 스택 · 원인 사슬 모두 가린다', () => {
    const url = `postgres://u:${U}@h:5432/db?sslmode=require&password=${Q}`;
    const root = Object.assign(new Error(`인증 실패 (${Q})`), { code: '28P01', detail: `password=${Q}`, hint: `입력한 값: ${Q} / ${U}` });
    const mid = new Error(`재시도 실패: ${url}`, { cause: root });
    const top = new Error(`마이그레이션 실패 — ${U}`, { cause: mid });
    const out = formatDbError(top, { DATABASE_URL: url });
    expect(out).not.toContain(Q);
    expect(out).not.toContain(U);
    expect(out).toContain('인증 실패 (***)');
    expect(out).toContain('  detail: password=***');
    expect(out).toContain('  hint: 입력한 값: *** / ***');
    expect(out).toContain('28P01');
    expect(out).toContain('postgres://u:***@h:5432/db?sslmode=require&password=***');
  });

  it('원인이 오류 객체가 아닌 글자여도 쿼리 비밀번호를 가린다', () => {
    const url = `postgres://u@h:5432/db?password=${Q}`;
    const out = formatDbError(new Error('실패', { cause: `pw=${Q}` }), { DATABASE_URL: url });
    expect(out).not.toContain(Q);
    expect(out).toContain('원인: pw=***');
  });

  it('퍼센트 · + 로 적힌 쿼리 비밀번호 — 주소에 적힌 꼴과 pg가 푼 꼴을 모두 가린다', () => {
    const url = 'postgres://u@h:5432/db?password=S%40cret%2FQ+x';
    expect(new Client({ connectionString: url }).password).toBe('S@cret/Q x');
    const out = formatDbError(new Error(`주소 ${url} · 푼 값 S@cret/Q x · 적힌 값 S%40cret%2FQ+x`), { DATABASE_URL: url });
    expect(out).not.toContain('S@cret/Q x');
    expect(out).not.toContain('S%40cret%2FQ');
    expect(out).toContain('푼 값 *** · 적힌 값 ***');
  });

  it('한 비밀번호가 다른 비밀번호의 앞부분이어도 남는 글자가 없다(긴 값부터 가린다)', () => {
    const url = 'postgres://u:SECRET@h:5432/db?password=SECRET-TAIL9';
    const out = formatDbError(new Error('인증 실패 SECRET-TAIL9 / SECRET'), { DATABASE_URL: url });
    expect(out).not.toContain('SECRET');
    expect(out).not.toContain('TAIL9');
    expect(out).toContain('인증 실패 *** / ***');
  });

  it('password가 두 번 적힌 주소 — 두 값 모두 가린다', () => {
    const url = 'postgres://u@h:5432/db?password=FIRST-PW1&password=LAST-PW2';
    const out = formatDbError(new Error(`주소 ${url} · FIRST-PW1 · LAST-PW2`), { DATABASE_URL: url });
    expect(out).not.toContain('FIRST-PW1');
    expect(out).not.toContain('LAST-PW2');
    expect(out).toContain('postgres://u@h:5432/db?password=***&password=***');
  });

  it('비밀 값 키 목록 — sslpassword 같은 키도 가리고, 파일 경로(sslkey · sslrootcert)와 user는 남긴다', () => {
    const url = 'postgres://h:5432/db?user=app&sslpassword=KEY-PASS-7&sslkey=/etc/neodb/client.key&sslrootcert=/etc/neodb/ca.pem';
    const out = formatDbError(new Error(`연결 실패: ${url} (KEY-PASS-7)`), { DATABASE_URL: url });
    expect(out).not.toContain('KEY-PASS-7');
    expect(out).toContain('postgres://h:5432/db?user=app&sslpassword=***&sslkey=/etc/neodb/client.key&sslrootcert=/etc/neodb/ca.pem (***)');
  });

  it('형식이 틀린 주소(수정 1 경로)에서도 쿼리 비밀번호 글자를 가린다', () => {
    const bad = `postgres://u:${U}@local host:5432/db?sslmode=require&password=${Q}`;
    const out = formatDbError(new Error(`주소 ${bad} · ${Q} · ${U}`), { DATABASE_URL: bad });
    expect(out).not.toContain(Q);
    expect(out).not.toContain(U);
    expect(out).not.toContain('local host');
    expect(out).toContain('(DATABASE_URL — 표시하지 않음) · *** · ***');
  });

  it('DATABASE_URL과 다른 주소가 오류 글에 들어와도 주소 모양의 비밀번호(사용자 정보 · 쿼리)를 가린다', () => {
    const other = `postgres://app:${U}@db2.internal:5432/x?sslmode=require&password=${Q}`;
    for (const env of [{}, { DATABASE_URL: 'postgres://neodb:other-pw@localhost:55432/neodb_x' }]) {
      const out = formatDbError(new Error(`연결 실패: ${other}`), env);
      expect(out).not.toContain(Q);
      expect(out).not.toContain(U);
      expect(out).toContain('postgres://app:***@db2.internal:5432/x?sslmode=require&password=***');
    }
  });

  it('PGPASSWORD 환경 값 — pg가 주소에 비밀번호가 없을 때 쓰는 값도 가린다', () => {
    const out = formatDbError(new Error('인증 실패 ENV-PW-55'), { DATABASE_URL: 'postgres://u@h:5432/db', PGPASSWORD: 'ENV-PW-55' });
    expect(out).not.toContain('ENV-PW-55');
    expect(out).toContain('인증 실패 ***');
  });

  it('비밀 값이 없는 주소 · 비밀과 무관한 글은 바꾸지 않는다', () => {
    const url = 'postgres://u@h:5432/db?sslmode=require';
    const out = formatDbError(new Error(`연결 실패: ${url} — http://localhost:4564/health 확인`), { DATABASE_URL: url });
    expect(out).toContain(`연결 실패: ${url} — http://localhost:4564/health 확인`);
    expect(out).not.toContain('***');
  });
});
