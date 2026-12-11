import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DBMS_LIST, DEFAULT_NAMING_TEMPLATE, type Dbms } from '@neodb/domain';
import { ddl, provenanceLine, type DdlInput } from '../src/index.js';
import { A, E, HEADER, base, input, model } from './fixtures/ddl/model.js';

/**
 * T-P2-701 DDL 생성기 — 골든(test/fixtures/ddl/<dbms>.<create|alter>.sql) + 목업 ddl.html draw() 동작(BH-ddl-010 ~ 015 · 037).
 * 골든 갱신은 의도한 변경일 때만: DDL_GOLDEN_UPDATE=1 npx vitest run packages/rules/test/ddl.test.ts (DDL_RENDERER_VER도 올린다).
 */
const DIR = resolve(__dirname, 'fixtures/ddl');
const KEY: Record<Dbms, string> = { Oracle: 'oracle', Tibero: 'tibero', PostgreSQL: 'postgresql', MySQL: 'mysql' };
function golden(name: string, text: string) {
  const f = resolve(DIR, `${name}.sql`);
  if (process.env.DDL_GOLDEN_UPDATE === '1') writeFileSync(f, `${text}\n`, 'utf8');
  expect(existsSync(f), `골든 없음: ${name}.sql — DDL_GOLDEN_UPDATE=1로 만든 뒤 내용을 검토`).toBe(true);
  expect(text).toBe(readFileSync(f, 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, ''));
}
const alterIn = (d: Dbms, o: Partial<DdlInput> = {}) => input(d, { base: base(), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' }, ...o });
const stmts = (r: ReturnType<typeof ddl>) => r.lines.filter((l) => l.kind === 'stmt').map((l) => l.text.replace(/ -- .*$/, ''));

describe('DDL 골든 — DBMS 4종 × CREATE · ALTER', () => {
  for (const d of DBMS_LIST) {
    it(`[OUT-R02][BH-ddl-010][BH-ddl-014][BH-ddl-015] ${d} CREATE 골든 — 머리 주석 · 테이블 물리명 순 · PK · UK · 기본값 · 주석 · FK`, () => {
      const r = ddl(input(d));
      golden(`${KEY[d]}.create`, r.text);
      expect(r.lineCount).toBe(r.lines.length);
      expect(r.text.split('\n').length).toBe(r.lineCount);
    });
    it(`[OUT-R02][BH-ddl-012][BH-ddl-037] ${d} ALTER 골든 — 테이블 · 컬럼 이름 변경 · ADD · 타입 · 기본값 · 재추가 · 변경 없음`, () => {
      golden(`${KEY[d]}.alter`, ddl(alterIn(d)).text);
    });
  }
  it('골든 파일 8개가 모두 있다(남는 파일 없음)', () => {
    expect(readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort()).toEqual(
      ['mysql', 'oracle', 'postgresql', 'tibero'].flatMap((k) => [`${k}.alter.sql`, `${k}.create.sql`]).sort(),
    );
  });
});

describe('결정성 · 입력 순서 · 제외', () => {
  it('[OUT-R02][BH-ddl-010] 두 번 실행한 결과가 같다 · 엔터티 · 관계 입력 순서를 섞어도 같다(테이블 = 물리명 순, FK = 자식 → 이름 순)', () => {
    for (const d of DBMS_LIST) {
      const a = ddl(input(d)).text;
      expect(ddl(input(d)).text).toBe(a);
      const m = model();
      const shuffled = { ...m, entities: [...m.entities].reverse(), relations: [...m.relations].reverse() };
      expect(ddl(input(d, { model: shuffled })).text).toBe(a);
    }
    const t = ddl(input('Oracle')).text;
    expect(t.indexOf('CREATE TABLE ERP.CUSTOMER')).toBeLessThan(t.indexOf('CREATE TABLE ERP.ORD ('));
    expect(t.indexOf('CREATE TABLE ERP.ORD (')).toBeLessThan(t.indexOf('CREATE TABLE ERP.ORD_ITEM'));
  });

  it('[OUT-R02] 지운 항목 · 참조 사본은 DDL에 나오지 않는다(지운 관계의 FK도) — 참조 사본을 부모로 한 관계는 FK 판정에 쓴다', () => {
    const t = ddl(input('Oracle')).text;
    expect(t).not.toContain('GONE_T');
    expect(t).not.toContain('CREATE TABLE ERP.PRODUCT');
    expect(t).toContain('-- FK 제외: ORD_ITEM → PRODUCT · 다른 영역 마스터 — 연계로 관리');
  });

  it('[OUT-R02][BH-ddl-014] 주석 끄기 — COMMENT 문이 빠진다(MySQL은 COMMENT 절)', () => {
    for (const d of DBMS_LIST) {
      const t = ddl(input(d, { opts: { preset: 'create', comments: false, fk: true, scope: 'area' } })).text;
      expect(t).not.toMatch(/COMMENT ON|COMMENT '|COMMENT='/);
    }
  });

  it('[OUT-R02][BH-ddl-015] FK 끄기 — FK 문 · 제외 · 누락 주석이 빠지고 누락 경고도 없다', () => {
    const r = ddl(input('Oracle', { opts: { preset: 'create', comments: true, fk: false, scope: 'area' } }));
    expect(r.text).not.toMatch(/FOREIGN KEY|FK 제외|FK 누락/);
    expect(r.gate.warn.some((w) => w.id === 'GB-FK-MISSING')).toBe(false);
  });

  it('[OUT-R02][BH-ddl-015] FK 판정 — cascade → ON DELETE CASCADE · setnull → ON DELETE SET NULL · 막기 → 절 없음, 이름 = 명명 템플릿(Seq)', () => {
    const s = stmts(ddl(input('Oracle')));
    expect(s).toContain('ALTER TABLE ERP.ORD ADD CONSTRAINT ORD_CUSTOMER_FK1 FOREIGN KEY (CUST_ID) REFERENCES ERP.CUSTOMER (CUST_ID) ON DELETE CASCADE;');
    expect(s).toContain('ALTER TABLE ERP.ORD_ITEM ADD CONSTRAINT ORD_ITEM_CUSTOMER_FK1 FOREIGN KEY (CUST_ID) REFERENCES ERP.CUSTOMER (CUST_ID) ON DELETE SET NULL;');
    expect(s).toContain('ALTER TABLE ERP.ORD_ITEM ADD CONSTRAINT ORD_ITEM_ORD_FK2 FOREIGN KEY (ORD_NO) REFERENCES ERP.ORD (ORD_NO);');
  });

  it('[OUT-R02][BH-ddl-015] FK 누락 — 주석 ‘-- FK 누락: 자식 → 부모 · 이유’ + 경고 ‘<자식> → <부모>: FK 누락 · 이유’', () => {
    const m = model();
    m.relations[0] = { ...m.relations[0]!, fk: [] };
    const r = ddl(input('Oracle', { model: m }));
    expect(r.text).toContain('-- FK 누락: ORD → CUSTOMER · FK 컬럼 없음');
    expect(r.gate.warn.map((w) => w.msg)).toContain('주문 → 고객: FK 누락 · FK 컬럼 없음');
    // M:N은 FK 문도 경고도 없다
    m.relations[0] = { ...m.relations[0]!, kind: 'mn' };
    const r2 = ddl(input('Oracle', { model: m }));
    expect(r2.text).not.toContain('ORD → CUSTOMER');
    expect(r2.gate.warn.some((w) => w.id === 'GB-FK-MISSING')).toBe(false);
  });

  it('[OUT-R02][BH-ddl-010] 머리 주석 두 줄 — 출처 주석 4가지(확정본 · 검토용 · 반려 · 회수 · 작업본), 이름은 글자 그대로 · 줄바꿈은 공백', () => {
    const r = ddl(input('Oracle'));
    expect(r.lines[0]!.text).toBe('-- NeoDB · ERP 시스템 / 주문관리 · v3 확정본 · 신규 생성(CREATE)');
    expect(r.lines[1]!.text).toBe('-- 공식 DDL · 기준 v3 확정본 · 결재 AP-2026-0012 · 스냅숏 sha256:9f2c41d0');
    expect(provenanceLine({ kind: 'confirmed', ver: 2, docId: null, snapshotHash: 'h' })).toBe('-- 공식 DDL · 기준 v2 확정본 · 결재 문서 기록 없음 · 스냅숏 h');
    expect(provenanceLine({ kind: 'review', ver: 4, docId: 'AP-9', snapshotHash: 'h' })).toBe('-- 검토용 · 결재 중 제출 사본 AP-9 · 스냅숏 h — 승인 전이라 운영에 반영하지 마세요');
    expect(provenanceLine({ kind: 'ended', ver: 4, docId: 'AP-9', snapshotHash: 'h', step: 'rejected' })).toBe('-- 반려됨 제출 사본 AP-9 · 스냅숏 h — 공식 DDL 아님');
    expect(provenanceLine({ kind: 'ended', ver: 4, docId: 'AP-9', snapshotHash: 'h', step: 'withdrawn' })).toBe('-- 회수됨 제출 사본 AP-9 · 스냅숏 h — 공식 DDL 아님');
    expect(provenanceLine({ kind: 'work', ver: 4, docId: null, snapshotHash: null })).toBe('-- 미리보기 — 승인 전(비공식) · 결재 문서 없음 — 운영에 반영하지 마세요');
    const inj = ddl(input('Oracle', { header: { ...HEADER, area: '주문<b>\nDROP TABLE X;' } }));
    expect(inj.lines[0]!.text).toBe('-- NeoDB · ERP 시스템 / 주문<b> DROP TABLE X; · v3 확정본 · 신규 생성(CREATE)');
    expect(inj.text.split('\n').filter((l) => l.startsWith('DROP'))).toEqual([]);
  });

  it('[OUT-R02][BH-ddl-014] 표 주석 = 논리명 — 정의(F-010) · 정의 없으면 논리명만 · 작은따옴표 두 번 · MySQL은 역슬래시도 이스케이프', () => {
    const t = ddl(input('Oracle')).text;
    expect(t).toContain("COMMENT ON TABLE ERP.CUSTOMER IS '고객 — 고객 기본 정보';");
    expect(t).toContain("COMMENT ON TABLE ERP.ORD_ITEM IS '주문항목';");
    expect(t).toContain("COMMENT ON COLUMN ERP.CUSTOMER.CUST_NM IS '고객''s 이름 — 실명 ''그대로''';");
    const m = model();
    m.entities[2]!.attrs[3] = { ...m.entities[2]!.attrs[3]!, desc: 'a\\b' };
    expect(ddl(input('MySQL', { model: m })).text).toContain("EMAIL               VARCHAR(200) COMMENT '이메일 — a\\\\b'");
    expect(ddl(input('Oracle', { model: m })).text).toContain("IS '이메일 — a\\b';");
    // 주석 줄(--)에 든 논리명 줄바꿈은 공백으로 — 다음 줄이 문장이 되지 않게
    const m2 = model();
    m2.entities[0] = { ...m2.entities[0]!, name: '주문\nDROP TABLE ERP.CUSTOMER;' };
    expect(ddl(input('Oracle', { model: m2 })).text).toContain('-- ORD 주문 DROP TABLE ERP.CUSTOMER;');
  });

  it('[OUT-R02][BH-ddl-010][BH-ddl-011] PK 없음 · 물리명 무효 · 예외 컬럼 주석, 마지막 요소 뒤 쉼표 없음', () => {
    const m = model();
    m.entities = [E('e9', '로그', 'LOG_T', [A('x1', '내용', 'MSG', 'V', 100), A('x2', '나쁜', 'bad name', 'V', 10)])];
    m.relations = [];
    m.extra = { attrs: { x1: { s: 'ex', exReason: '자유 형식' } } };
    const r = ddl(input('Oracle', { model: m }));
    expect(r.text).toContain('  MSG                 VARCHAR2(100), -- 예외: 자유 형식');
    expect(r.text).toContain('  bad name            VARCHAR2(10) -- 오류: 물리명 없음·무효');
    expect(r.text).toContain('  -- PK 없음\n);');
    expect(r.lines.find((l) => l.text.includes('-- 오류:'))!.kind).toBe('error');
  });

  it('[OUT-R02][BH-ddl-010] 두 엔터티가 같은 속성 id를 쓰면 기본값은 각 속성의 defaultValue — CREATE · ALTER 모두 서로 섞이지 않는다', () => {
    const at = (phys: string, defaultValue?: string) => ({ ...A('x1', '값', phys, 'V', 10), ...(defaultValue === undefined ? {} : { defaultValue }) });
    const m = (a?: string, b?: string) => ({ entities: [E('e1', '가', 'T_A', [at('C_A', a)]), E('e2', '나', 'T_B', [at('C_B', b)]), E('e3', '다', 'T_C', [at('C_C')])], relations: [] });
    for (const d of DBMS_LIST) {
      const t = ddl(input(d, { model: m("'A'", "'B'") })).text;
      expect(t).toMatch(/C_A +\S+ DEFAULT 'A'/);
      expect(t).toMatch(/C_B +\S+ DEFAULT 'B'/);
      expect(t).not.toMatch(/C_C +\S+ DEFAULT/);
    }
    const alter = stmts(ddl(input('Oracle', { model: m("'A'", "'Z'"), base: m("'A'", "'B'"), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } })));
    expect(alter).toEqual(["ALTER TABLE ERP.T_B MODIFY (C_B DEFAULT 'Z');"]);
  });

  it('[OUT-R02][BH-ddl-010] UK 이름이 PK 이름(대소문자 무시 · 다른 테이블 것도)과 겹치면 다음 번호, 겹치지 않는 UK는 그대로', () => {
    const cons = (uks: string[][], pk: string) => {
      const m = model();
      m.entities = [
        E('e1', '가', 'T_A', [A('k1', '번호', 'NO', 'N', 5, { pk: true }), A('k2', '이름', 'NM', 'V', 10), A('k3', '코드', 'CD', 'V', 10)]),
        E('e2', '나', 'T_A_X', [A('k9', '번호', 'NO', 'N', 5, { pk: true })]),
      ];
      m.relations = [];
      m.extra = { entities: { e1: { uks } } };
      return [...ddl(input('Oracle', { model: m, naming: { ...DEFAULT_NAMING_TEMPLATE, pk } })).text.matchAll(/CONSTRAINT (\S+) (PRIMARY KEY|UNIQUE)/g)].map((x) => x[1]);
    };
    expect(cons([['k2']], '%(TableName)_UK1')).toEqual(['T_A_UK1', 'T_A_UK2', 'T_A_X_UK1']);
    expect(cons([['k2'], ['k3']], '%(TableName)_uk1')).toEqual(['T_A_uk1', 'T_A_UK3', 'T_A_UK2', 'T_A_X_uk1']);
    expect(cons([['k2'], ['k3']], '%(TableName)_PK')).toEqual(['T_A_PK', 'T_A_UK1', 'T_A_UK2', 'T_A_X_PK']);
  });

  it('[OUT-R02][BH-ddl-010] 다른 테이블의 PK 이름 · UK 이름과도 겹치지 않는다', () => {
    const m = model();
    m.entities = [E('e1', '가', 'T_A', [A('k1', '이름', 'NM', 'V', 10)]), E('e2', '나', 'T_A_UK1', [A('k9', '번호', 'NO', 'N', 5, { pk: true })])];
    m.relations = [];
    m.extra = { entities: { e1: { uks: [['k1']] } } };
    const t = ddl(input('Oracle', { model: m, naming: { ...DEFAULT_NAMING_TEMPLATE, pk: '%(TableName)' } })).text;
    expect(t).toContain('CONSTRAINT T_A_UK1 PRIMARY KEY');
    expect(t).toContain('CONSTRAINT T_A_UK2 UNIQUE (NM)');
  });
});

describe('ALTER — 짝짓기 · 이름 변경 순서 · 임시 이름 · 비교 사본 없음', () => {
  const two = (pairs: Array<[string, string, string]>) => ({
    entities: pairs.map(([id, phys, name]) => E(id, name, phys, [A(`${id}a`, '아이디', 'ID', 'V', 10, { pk: true })])),
    relations: [],
  });

  it('[OUT-R02][BH-ddl-012] 연쇄 A→B · B→C는 B→C 먼저, 머리 주석 ‘테이블 이름 변경 n건 — 겹치지 않는 순서’', () => {
    const r = ddl(input('Oracle', { model: two([['t1', 'TB', '일'], ['t2', 'TC', '이']]), base: two([['t1', 'TA', '일'], ['t2', 'TB', '이']]), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    const s = stmts(r);
    expect(r.text).toContain('-- 테이블 이름 변경 2건 — 겹치지 않는 순서');
    expect(s.indexOf('ALTER TABLE ERP.TB RENAME TO TC;')).toBeLessThan(s.indexOf('ALTER TABLE ERP.TA RENAME TO TB;'));
    expect(s.indexOf('ALTER TABLE ERP.TA RENAME TO TB;')).toBeGreaterThanOrEqual(0);
    expect(r.renames.map((x) => `${x.from}>${x.to}`)).toEqual(['TB>TC', 'TA>TB']);
  });

  it('[OUT-R02][BH-ddl-012] 맞바꾸기는 대상 스키마에 없는 임시 이름 <이름>_TMP$n — takenNames(같은 시스템 다른 영역)까지 피한다 · MySQL은 RENAME TABLE', () => {
    const cur = two([['t1', 'TB', '일'], ['t2', 'TA', '이']]);
    const old = two([['t1', 'TA', '일'], ['t2', 'TB', '이']]);
    const opts = { preset: 'alter' as const, comments: true, fk: true, scope: 'area' as const };
    const r = ddl(input('Oracle', { model: cur, base: old, opts, takenNames: ['TB_TMP$1'] }));
    expect(r.text).toContain('-- 테이블 이름 변경 2건 — 겹치지 않는 순서 · 맞바꾸기는 임시 이름을 거침');
    expect(stmts(r).slice(0, 3)).toEqual(['ALTER TABLE ERP.TB RENAME TO TB_TMP$2;', 'ALTER TABLE ERP.TA RENAME TO TB;', 'ALTER TABLE ERP.TB_TMP$2 RENAME TO TA;']);
    expect(r.lines.find((l) => l.text.startsWith('ALTER TABLE ERP.TB RENAME TO TB_TMP$2;'))!.text).toContain('-- 임시 이름');
    const my = ddl(input('MySQL', { model: cur, base: old, opts }));
    expect(stmts(my)[0]).toBe('RENAME TABLE ERP.TB TO ERP.TB_TMP$1;');
  });

  it('[OUT-R02][BH-ddl-012] 컬럼 이름 맞바꾸기도 같은 규칙(그 테이블 컬럼 이름) — 테이블 문장 맨 앞', () => {
    const mk = (p1: string, p2: string) => ({ entities: [E('t1', '표', 'T1', [A('c1', '가', p1, 'V', 10), A('c2', '나', p2, 'V', 10)])], relations: [] });
    const r = ddl(input('PostgreSQL', { model: mk('CB', 'CA'), base: mk('CA', 'CB'), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    expect(stmts(r)).toEqual(['ALTER TABLE ERP.T1 RENAME COLUMN CA TO CA_TMP$1;', 'ALTER TABLE ERP.T1 RENAME COLUMN CB TO CA;', 'ALTER TABLE ERP.T1 RENAME COLUMN CA_TMP$1 TO CB;']);
  });

  it('[OUT-R02][BH-ddl-013] 비교할 확정본이 없으면 주석 후 전체 CREATE', () => {
    const r = ddl(input('Oracle', { opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    expect(r.lines[0]!.text).toBe('-- NeoDB · ERP 시스템 / 주문관리 · v3 확정본 · 변경분(ALTER) — v2 확정본 대비');
    expect(r.lines[2]!.text).toBe('-- 비교할 v2 확정본 사본이 없어 전체를 CREATE로 냅니다');
    expect(r.text).toContain('CREATE TABLE ERP.CUSTOMER (');
    expect(r.text).not.toContain('FOREIGN KEY');
  });

  it('[OUT-R02][BH-ddl-012] 변경 없음 — ‘-- 변경 없음 — vN 확정본과 같습니다’, 지운 테이블 DROP은 내지 않는다', () => {
    const m = model();
    const r = ddl(input('Oracle', { model: m, base: model(), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    expect(stmts(r)).toEqual([]);
    expect(r.lines.filter((l) => l.text === '-- 변경 없음 — v2 확정본과 같습니다')).toHaveLength(3);
    const less = { ...m, entities: m.entities.filter((e) => e.id !== 'e1') };
    expect(ddl(input('Oracle', { model: less, base: model(), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } })).text).not.toMatch(/DROP/);
  });

  it('[OUT-R02][BH-ddl-037] 같은 물리명 · 다른 id — 재추가 주석 + 경고(테이블 · 컬럼), 같은 id로 되살리면 경고 없음(BH-ddl-045)', () => {
    const r = ddl(alterIn('Oracle'));
    expect(r.text).toContain('-- 재추가: 운영 데이터 확인 필요 (같은 물리명 ORD_ITEM을(를) 지우고 다시 만든 엔터티 — 기존 테이블에 맞춰 ALTER로 냅니다)');
    expect(r.text).toContain('-- 재추가: 운영 데이터 확인 필요 (컬럼 CUST_ID을(를) 지우고 다시 추가함)');
    expect(r.gate.warn.filter((w) => w.id === 'GB-READD').map((w) => w.msg)).toEqual([
      '주문항목: 같은 테이블명으로 다시 추가됨 — 운영 데이터 확인 필요',
      '주문항목.고객ID: 같은 컬럼명으로 다시 추가됨 — 운영 데이터 확인 필요',
    ]);
    const same = ddl(input('Oracle', { base: model(), opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } }));
    expect(same.gate.warn.some((w) => w.id === 'GB-READD')).toBe(false);
  });

  it('[OUT-R02][BH-ddl-012] 방언 — 타입 · 기본값 변경: Oracle MODIFY · PostgreSQL ALTER COLUMN TYPE / SET DEFAULT · MySQL MODIFY COLUMN 정의 전체', () => {
    expect(stmts(ddl(alterIn('Oracle')))).toEqual(expect.arrayContaining(['ALTER TABLE ERP.CUSTOMER MODIFY (GRADE_CD CHAR(2));', "ALTER TABLE ERP.CUSTOMER MODIFY (GRADE_CD DEFAULT '01');"]));
    expect(stmts(ddl(alterIn('PostgreSQL')))).toEqual(expect.arrayContaining(['ALTER TABLE ERP.CUSTOMER ALTER COLUMN GRADE_CD TYPE CHAR(2);', "ALTER TABLE ERP.CUSTOMER ALTER COLUMN GRADE_CD SET DEFAULT '01';"]));
    expect(stmts(ddl(alterIn('MySQL')))).toContain("ALTER TABLE ERP.CUSTOMER MODIFY COLUMN GRADE_CD CHAR(2) DEFAULT '01' COMMENT '등급코드';");
    // 기본값을 지우면 Oracle DEFAULT NULL · PostgreSQL DROP DEFAULT
    const b = base();
    const m = model();
    m.extra!.attrs!.a13 = {};
    expect(stmts(ddl(input('Oracle', { model: m, base: b, opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } })))).toContain('ALTER TABLE ERP.ORD MODIFY (ORD_AMT DEFAULT NULL);');
    expect(stmts(ddl(input('PostgreSQL', { model: m, base: b, opts: { preset: 'alter', comments: true, fk: true, scope: 'area' } })))).toContain('ALTER TABLE ERP.ORD ALTER COLUMN ORD_AMT DROP DEFAULT;');
  });
});
