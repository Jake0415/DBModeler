import { describe, expect, it } from 'vitest';
import {
  DBCAT_LIMIT, dbcatCheckSchemas, dbcatCounts, dbcatCsvRows, dbcatDecode, dbcatDiff, dbcatDiffText, dbcatFingerprint, dbcatIsSysSchema, dbcatKindOf, dbcatParse,
  dbcatParseRows, dbcatPickSource, dbcatSizeBlock, dbcatSnapshotId, dbcatSourceId, dbcatSql, dbcatSqlFileName, dbcatTypeText, dbcatWarnText, dbcatWriteGate,
  type DbcatData, type DbcatInputFile, type DbcatSourceInput,
} from '../src/dbcat.js';

/**
 * T-P5-202 DB 카탈로그 C1 순수 함수 — 03-test-plan §7 ‘반드시 시험할 사례’(CSV 읽기 · 인코딩 · 상한 · 검증 · 원천 · 추출 SQL 글).
 * 기대값은 03-c1-contract §3 · §4 · 목업 assets/dbcat.js와 같다.
 */
const ORA: DbcatSourceInput = { id: 'SRC-RQMS-OP', dbms: 'Oracle', schemas: ['RQMS'] };
const TH = 'SCHEMA_NAME,TABLE_NAME,TABLE_TYPE,COMMENTS';
const CH = 'SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME,DATA_TYPE,DATA_LENGTH,CHAR_USED,DATA_PRECISION,DATA_SCALE,NULLABLE,COMMENTS';
const KH = 'SCHEMA_NAME,TABLE_NAME,CONSTRAINT_NAME,CONSTRAINT_TYPE,COLUMN_NAME,POSITION,R_SCHEMA_NAME,R_TABLE_NAME,R_COLUMN_NAME';
const f = (name: string, lines: string[]): DbcatInputFile => { const text = lines.join('\r\n') + '\r\n'; return { name, size: text.length, text }; };
const base = (o: { t?: string[]; c?: string[]; k?: string[] } = {}) => [
  f('tables.csv', [TH, ...(o.t ?? ['RQMS,PRJ_M,TABLE,프로젝트', 'RQMS,EMP_M,TABLE,사원'])]),
  f('columns.csv', [CH, ...(o.c ?? ['RQMS,PRJ_M,1,PRJ_ID,VARCHAR2,10,B,,,N,프로젝트ID', 'RQMS,EMP_M,1,EMP_NO,NUMBER,,,6,0,N,사원번호'])]),
  f('constraints.csv', [KH, ...(o.k ?? ['RQMS,PRJ_M,PRJ_M_PK,P,PRJ_ID,1,,,', 'RQMS,EMP_M,EMP_M_PK,P,EMP_NO,1,,,'])]),
];
const warnOf = (p: ReturnType<typeof dbcatParse>, k: RegExp) => p.warns.find((w) => k.test(w.k));

describe('CSV 읽기(RFC 4180 · R-01 · V1-01)', () => {
  it('[BH-db-catalog-012][SC-50] 칸 중간 " 는 글자, "" 는 따옴표 하나, 여러 줄 값의 레코드 줄 번호를 지킨다', () => {
    const r = dbcatCsvRows('a,b"c,"x""y"\r\n"멀티\n줄",2,3\n끝,,\n');
    expect(r.err).toBeNull();
    expect(r.rows.map((x) => [x.n, x.v])).toEqual([[1, ['a', 'b"c', 'x"y']], [2, ['멀티\n줄', '2', '3']], [4, ['끝', '', '']]]);
  });
  it('[BH-db-catalog-012] 닫히지 않은 따옴표 · 닫는 따옴표 뒤 글자는 줄 번호와 함께 오류', () => {
    expect(dbcatCsvRows('a,b\n"열림,c\n').err).toBe('2행에서 연 따옴표가 파일 끝까지 닫히지 않았습니다');
    expect(dbcatCsvRows('a\n"x"y,1\n').err).toBe('2행: 닫는 따옴표 뒤에 다른 글자가 있습니다');
  });
  it('[BH-db-catalog-012] 칸 하나뿐인 빈 줄만 건너뛰고 `,` 레코드와 `""` 한 칸 레코드는 남긴다 · BOM은 뗀다', () => {
    const r = dbcatCsvRows('\uFEFFa,b\n\n,\n""\nx,y');
    expect(r.rows.map((x) => [x.n, x.v, x.q])).toEqual([[1, ['a', 'b'], false], [3, ['', ''], false], [4, [''], true], [5, ['x', 'y'], false]]);
  });
});

describe('인코딩 · 상한(R-12 · R-08)', () => {
  it('[BH-db-catalog-012] 엄격한 UTF-8(BOM 허용) → 안 되면 CP949 → 둘 다 안 되면 읽지 못함', () => {
    const utf = dbcatDecode(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('가,나')]));
    expect(utf).toEqual({ text: '가,나', enc: 'utf-8' });
    expect(dbcatDecode(new Uint8Array([0xb0, 0xa1, 0x2c, 0xb3, 0xaa]))).toEqual({ text: '가,나', enc: 'cp949' }); // EUC-KR ‘가,나’
    expect(dbcatDecode(new Uint8Array([0xff, 0xff, 0xff]))).toEqual({ err: 'UTF-8로도 CP949(EUC-KR)로도 풀 수 없는 글자가 있습니다' });
  });
  it('[T-P5-211][TP5211-01] CP949 확장 글자(UHC)를 원문대로 푼다 — 표준 바이트(windows-949) 대표 글자 · € · ®', () => {
    // 기준: Windows 코드 페이지 949(= WHATWG index-euc-kr) 바이트. Node(ICU) euc-kr 디코더는 확장 영역을 C1 제어 글자로 넘긴다
    const REF: Array<[string, number[]]> = [
      ['똠', [0x8c, 0x63]], ['갂', [0x81, 0x41]], ['갃', [0x81, 0x42]], ['꽦', [0x84, 0xb1]], ['뷁', [0x94, 0xee]], ['샾', [0x98, 0xde]],
      ['쓔', [0x9d, 0x6f]], ['퓛', [0xbf, 0x86]], ['햏', [0xc1, 0x64]], ['힣', [0xc6, 0x52]], ['힝', [0xc8, 0xfe]], ['€', [0xa2, 0xe6]], ['®', [0xa2, 0xe7]],
    ];
    for (const [ch, b] of REF) expect(dbcatDecode(new Uint8Array(b)), ch).toEqual({ text: ch, enc: 'cp949' });
    // 원문 복원 — ‘가 똠방각하,갂’
    expect(dbcatDecode(new Uint8Array([0xb0, 0xa1, 0x20, 0x8c, 0x63, 0xb9, 0xe6, 0xb0, 0xa2, 0xc7, 0xcf, 0x2c, 0x81, 0x41]))).toEqual({ text: '가 똠방각하,갂', enc: 'cp949' });
  });
  it('[T-P5-211][TP5211-01] 확장 영역 8822자 = KS X 1001에 없는 한글 음절을 유니코드 순서대로 — KS 2350자와 합쳐 11172자 모두 한 번씩', () => {
    const ext: number[] = [];
    for (let lead = 0x81; lead <= 0xc6; lead++) {
      for (let tr = 0x41; tr <= 0xfe; tr++) {
        const ok = (tr >= 0x41 && tr <= 0x5a) || (tr >= 0x61 && tr <= 0x7a) || (tr >= 0x81 && tr <= (lead <= 0xa0 ? 0xfe : 0xa0));
        if (ok && !(lead === 0xc6 && tr > 0x52)) ext.push(lead, tr);
      }
    }
    const ks: number[] = [];
    for (let lead = 0xb0; lead <= 0xc8; lead++) for (let tr = 0xa1; tr <= 0xfe; tr++) ks.push(lead, tr);
    const e = dbcatDecode(new Uint8Array(ext)) as { text: string; enc: string };
    const k = dbcatDecode(new Uint8Array(ks)) as { text: string; enc: string };
    expect([e.enc, k.enc]).toEqual(['cp949', 'cp949']);
    expect([e.text.length, k.text.length]).toEqual([8822, 2350]);
    const ec = [...e.text].map((c) => c.charCodeAt(0));
    expect(ec.every((c, i) => i === 0 || c > ec[i - 1]!)).toBe(true);
    const all = new Set([...e.text, ...k.text].map((c) => c.charCodeAt(0)));
    expect(all.size).toBe(11172);
    expect(Math.min(...all)).toBe(0xac00);
    expect(Math.max(...all)).toBe(0xd7a3);
  });
  it('[T-P5-211] 0x80 · 0xFF · 정의 없는 두 바이트 · 끝에 남은 앞 바이트 · 확장 영역 밖(C6 53)은 읽지 못함', () => {
    const E = { err: 'UTF-8로도 CP949(EUC-KR)로도 풀 수 없는 글자가 있습니다' };
    expect(dbcatDecode(new Uint8Array([0xb0, 0xa1, 0x80, 0x80]))).toEqual(E);
    expect(dbcatDecode(new Uint8Array([0xb0, 0xa1, 0xc6, 0x53]))).toEqual(E);
    expect(dbcatDecode(new Uint8Array([0x81, 0x5b]))).toEqual(E);
    expect(dbcatDecode(new Uint8Array([0x8c, 0x0a]))).toEqual(E);
    expect(dbcatDecode(new Uint8Array([0xb0, 0xa1, 0xb0]))).toEqual(E);
    expect(dbcatDecode(new Uint8Array([0xc2, 0x85]))).toEqual({ text: '\u0085', enc: 'utf-8' }); // UTF-8 글의 U+0085는 그대로
  });
  it('[BH-db-catalog-012] 100MB는 읽기 전에 크기로 막고(텍스트 없이도), 읽지 못한 파일은 이유와 함께 막는다', () => {
    expect(dbcatSizeBlock(DBCAT_LIMIT.bytes)).toBeNull();
    expect(dbcatSizeBlock(DBCAT_LIMIT.bytes + 1)).toBe('파일 합계가 상한(100MB)을 넘어 읽지 않았습니다 — 100.0MB');
    const big = dbcatParse([{ name: 'big.csv', size: DBCAT_LIMIT.bytes + 1 }], ORA);
    expect(big.ok).toBe(false);
    expect(big.blocks).toEqual(['파일 합계가 상한(100MB)을 넘어 읽지 않았습니다 — 100.0MB']);
    const bad = dbcatParse([{ name: 'x.csv', size: 3, err: '인코딩' }, ...base().slice(1)], ORA);
    expect(bad.blocks[0]).toBe('x.csv: 읽지 못했습니다 — 인코딩');
  });
  it('[BH-db-catalog-012] 행 상한은 원본 데이터 행 수(빼기 전) — 50만 1행이면 막는다', () => {
    const lines = Array.from({ length: DBCAT_LIMIT.rows + 1 }, (_, i) => `OTHER,T${i}`);
    const p = dbcatParse([f('tables.csv', [TH.split(',').slice(0, 2).join(','), ...lines]), ...base().slice(1)], ORA);
    expect(p.blocks).toContain('tables.csv(테이블): 데이터 행이 상한(50만 행)을 넘습니다 — 500,001행');
  });
});

describe('종류 판별(R-06)', () => {
  it('[BH-db-catalog-035] 필수 열 조합 · 근접 종류 · 둘 다 · 모름', () => {
    expect(dbcatKindOf(['SCHEMA_NAME', 'TABLE_NAME'])).toEqual({ kind: 'tables' });
    expect(dbcatKindOf(['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE'])).toEqual({ kind: 'columns' });
    expect(dbcatKindOf(['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME']).err).toBe('컬럼 파일로 보이지만 필수 열이 없습니다 — DATA_TYPE');
    expect(dbcatKindOf(['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE']).err).toMatch(/^컬럼 파일과 제약 파일의 필수 열이 함께/);
    expect(dbcatKindOf(['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'POSITION']).err).toMatch(/^컬럼 열과 제약 열이 섞여/);
    expect(dbcatKindOf(['A']).err).toMatch(/^어떤 파일인지 알 수 없습니다/);
  });
  it('[BH-db-catalog-035] 테이블 파일의 모르는 열은 경고, 근접 종류는 막되 ‘파일 없음’을 겹쳐 내지 않는다', () => {
    const p = dbcatParse([f('tables.csv', [TH + ',COLUMN_NAME', 'RQMS,PRJ_M,TABLE,프로젝트,X', 'RQMS,EMP_M,TABLE,사원,Y']), f('c.csv', ['SCHEMA_NAME,TABLE_NAME,COLUMN_ID,COLUMN_NAME', 'RQMS,PRJ_M,1,PRJ_ID']), base()[2]!], ORA);
    expect(p.blocks).toEqual(['c.csv: 컬럼 파일로 보이지만 필수 열이 없습니다 — DATA_TYPE']);
    expect(dbcatWarnText(warnOf(p, /모르는 열/)!)).toBe('모르는 열(무시) 1건 — tables.csv: COLUMN_NAME');
  });
});

describe('검증 — 막음 / 경고(계약 §4)', () => {
  it('[BH-db-catalog-014][SC-50] 정상 세 파일 — 저장 가능 · 수 · 종류 · 묶음 지문', () => {
    const p = dbcatParse(base(), ORA);
    expect(p.ok).toBe(true);
    expect(p.counts).toEqual({ t: 2, c: 2, k: 2 });
    expect(p.kinds).toEqual({ tables: 'tables.csv', columns: 'columns.csv', cons: 'constraints.csv' });
    expect(p.bind).toEqual({ src: 'SRC-RQMS-OP', sch: 'RQMS', fingerprint: 'SRC-RQMS-OP|RQMS' });
    expect(p.data.columns[0]).toEqual({ s: 'RQMS', t: 'PRJ_M', i: 1, c: 'PRJ_ID', dt: 'VARCHAR2', len: 10, cu: 'B', p: null, sc: null, nl: 'N', df: '', cm: '프로젝트ID' });
  });
  it('[BH-db-catalog-015] 파일 없음 · 같은 종류 둘 · 세 종류 중 빠짐 · 첫 줄 열 이름 중복 · 칸 수 다른 행 · 내용 없음', () => {
    expect(dbcatParse([], ORA).blocks).toEqual(['파일을 고르세요']);
    const two = dbcatParse([...base(), f('t2.csv', [TH, 'RQMS,X,TABLE,x'])], ORA);
    expect(two.blocks).toEqual(['테이블 파일이 둘입니다 — tables.csv · t2.csv']);
    expect(dbcatParse(base().slice(0, 2), ORA).blocks).toEqual(['제약 파일이 없습니다 — 추출 SQL의 3) 결과를 함께 올리세요']);
    expect(dbcatParse([f('tables.csv', ['SCHEMA_NAME,TABLE_NAME,table_name', 'RQMS,A,A']), ...base().slice(1)], ORA).blocks[0]).toBe('tables.csv: 첫 줄에 같은 열 이름이 두 번 이상 있습니다 — TABLE_NAME');
    expect(dbcatParse([f('tables.csv', [TH, 'RQMS,A,TABLE', 'RQMS,B,TABLE,b']), ...base().slice(1)], ORA).blocks[0]).toBe('tables.csv: 칸 수가 첫 줄(4칸)과 다른 행 1개 — 2행(3칸)');
    expect(dbcatParse([{ name: 'e.csv', size: 0, text: '' }, ...base().slice(1)], ORA).blocks[0]).toBe('e.csv: 내용이 없습니다');
    expect(dbcatParse([f('tables.csv', [TH]), ...base().slice(1)], ORA).blocks).toContain('tables.csv(테이블): 데이터 행이 없습니다');
    expect(dbcatParse([f('tables.csv', [TH, '"RQMS,A']), ...base().slice(1)], ORA).blocks).toEqual(['tables.csv: CSV 형식 오류 — 2행에서 연 따옴표가 파일 끝까지 닫히지 않았습니다']);
  });
  it('[BH-db-catalog-016] 필수 값이 빈 행(공백만 포함)은 빼고 경고 — 행 번호 예시', () => {
    const p = dbcatParse(base({ t: ['RQMS,PRJ_M,TABLE,프로젝트', 'RQMS,EMP_M,TABLE,사원', 'RQMS,   ,TABLE,빈'] }), ORA);
    expect(p.ok).toBe(true);
    expect(warnOf(p, /필수 값/)).toEqual({ k: '필수 값이 빈 행(빼고 저장)', n: 1, sample: 'tables.csv 4행' });
  });
  it('[BH-db-catalog-016] 모르는 제약 종류는 빼고 경고, 같은 키 다른 내용 = 막음(원본 칸 값 비교, 제약 종류 포함)', () => {
    const unk = dbcatParse(base({ k: ['RQMS,PRJ_M,PRJ_M_PK,P,PRJ_ID,1,,,', 'RQMS,EMP_M,EMP_M_PK,P,EMP_NO,1,,,', 'RQMS,EMP_M,X_CK,Z,EMP_NO,1,,,'] }), ORA);
    expect(warnOf(unk, /모르는 제약/)?.n).toBe(1);
    const conflict = dbcatParse(base({ k: ['RQMS,PRJ_M,PRJ_M_PK,P,PRJ_ID,1,,,', 'RQMS,PRJ_M,PRJ_M_PK,Z,PRJ_ID,1,,,', 'RQMS,EMP_M,EMP_M_PK,P,EMP_NO,1,,,'] }), ORA);
    expect(conflict.blocks).toEqual(['constraints.csv: 같은 제약 · 컬럼에 내용이 다른 행 1쌍 — 2행 ↔ 3행 · 어느 쪽이 맞는지 정할 수 없어 저장하지 않습니다']);
    // ‘p’와 ‘P’는 변환하면 같지만 원본 칸 값이 다르다 — 막음(V1-02)
    const raw = dbcatParse(base({ k: ['RQMS,PRJ_M,PRJ_M_PK,P,PRJ_ID,1,,,', 'RQMS,PRJ_M,PRJ_M_PK,p,PRJ_ID,1,,,', 'RQMS,EMP_M,EMP_M_PK,P,EMP_NO,1,,,'] }), ORA);
    expect(raw.ok).toBe(false);
  });
  it('[BH-db-catalog-016] 똑같은 중복은 하나만(경고) · 스키마 밖 행은 빼고 경고 · 모두 밖이면 막음', () => {
    const d = dbcatParse(base({ t: ['RQMS,PRJ_M,TABLE,프로젝트', 'RQMS,PRJ_M,TABLE,프로젝트', 'RQMS,EMP_M,TABLE,사원', 'HR,X,TABLE,x'] }), ORA);
    expect(d.ok).toBe(true);
    expect(d.data.tables).toHaveLength(2);
    expect(warnOf(d, /똑같은/)).toEqual({ k: '똑같은 행 중복(하나만 저장)', n: 1, sample: 'tables.csv 3행' });
    expect(warnOf(d, /스키마 밖/)?.n).toBe(1);
    const out = dbcatParse(base({ t: ['HR,X,TABLE,x'] }), ORA);
    expect(out.blocks[0]).toBe('tables.csv: 저장할 행이 없습니다 — 모든 행이 원천 스키마(RQMS) 밖입니다. 원천 또는 추출 SQL의 스키마를 확인하세요');
  });
  it('[BH-db-catalog-016] 고아 컬럼 · 제약은 빼고 경고, 고아를 뺀 뒤 컬럼 0 = 막음(R-07)', () => {
    const o = dbcatParse(base({ c: ['RQMS,PRJ_M,1,PRJ_ID,VARCHAR2,10,B,,,N,x', 'RQMS,GONE,1,A,CHAR,1,B,,,Y,'], k: ['RQMS,PRJ_M,PRJ_M_PK,P,PRJ_ID,1,,,', 'RQMS,GONE,G_PK,P,A,1,,,'] }), ORA);
    expect(o.ok).toBe(true);
    expect(o.data.columns).toHaveLength(1);
    expect(warnOf(o, /컬럼\(빼고/)).toEqual({ k: '테이블 목록에 없는 테이블의 컬럼(빼고 저장)', n: 1, sample: 'GONE' });
    expect(warnOf(o, /제약\(빼고/)?.n).toBe(1);
    const zero = dbcatParse(base({ c: ['RQMS,GONE,1,A,CHAR,1,B,,,Y,'] }), ORA);
    expect(zero.blocks).toEqual(['columns.csv: 남은 컬럼이 없습니다 — 모든 컬럼이 테이블 파일에 없는 테이블의 것입니다. 두 파일이 같은 추출에서 나왔는지 확인하세요']);
  });
  it('[BH-db-catalog-016] 제약 파일 데이터 0행 = 경고(저장 가능) · PK 없는 테이블 · 코멘트 없는 테이블 · FK 경고들', () => {
    const p = dbcatParse(base({ t: ['RQMS,PRJ_M,TABLE,', 'RQMS,EMP_M,TABLE,사원'], k: [] }), ORA);
    expect(p.ok).toBe(true);
    expect(warnOf(p, /제약이 하나도/)).toMatchObject({ n: null, sample: 'constraints.csv' });
    expect(warnOf(p, /PK 없는/)).toEqual({ k: 'PK 없는 테이블', n: 2, sample: 'PRJ_M, EMP_M' });
    expect(warnOf(p, /코멘트 없는/)?.sample).toBe('PRJ_M');
    const fk = dbcatParse(base({ k: ['RQMS,PRJ_M,PRJ_M_PK,P,PRJ_ID,1,,,', 'RQMS,EMP_M,EMP_M_PK,P,EMP_NO,1,,,', 'RQMS,EMP_M,F1,R,EMP_NO,1,,,', 'RQMS,EMP_M,F2,R,EMP_NO,1,HR,DEPT,ID', 'RQMS,EMP_M,F3,R,EMP_NO,1,RQMS,NOPE,ID'] }), ORA);
    expect(warnOf(fk, /이름이 빈 FK/)?.sample).toBe('F1');
    expect(warnOf(fk, /다른 스키마/)?.sample).toBe('F2 → HR.DEPT');
    expect(warnOf(fk, /참조 테이블이 테이블 목록/)?.sample).toBe('F3 → NOPE');
  });
  it('[BH-db-catalog-034] 대소문자만 다른 이름은 따로 보관 + 경고, 식별자 앞뒤 공백은 원래대로 보존(V1-03)', () => {
    const p = dbcatParse(base({ t: ['RQMS,Foo,TABLE,a', 'RQMS,foo,TABLE,b', 'RQMS, PAD ,TABLE,c'], c: ['RQMS,Foo,1,A,CHAR,1,B,,,Y,', 'RQMS,foo,1,A,CHAR,1,B,,,Y,'], k: [] }), ORA);
    expect(p.data.tables.map((x) => x.t)).toEqual(['Foo', 'foo', ' PAD ']);
    expect(warnOf(p, /대소문자만/)).toEqual({ k: '대소문자만 다른 이름(따로 저장 — 모델 비교에서는 구분되지 않을 수 있음)', n: 2, sample: 'RQMS.Foo / RQMS.foo, Foo.A / foo.A' });
  });
  it('[BH-db-catalog-016] MySQL 대소문자만 다른 스키마가 섞이면 막고, 원천과 철자만 다르면 경고(V1-06)', () => {
    const my: DbcatSourceInput = { id: 'SRC-MY-OP', dbms: 'MySQL', schemas: ['sales'] };
    const mix = dbcatParse(base({ t: ['Sales,A,TABLE,a', 'sales,B,TABLE,b'], c: ['Sales,A,1,X,CHAR,1,,,,Y,'], k: [] }).map((x) => x), my);
    expect(mix.blocks[0]).toMatch(/^대소문자만 다른 스키마가 함께 들어왔습니다 — Sales · sales/);
    const odd = dbcatParse(base({ t: ['Sales,A,TABLE,a'], c: ['Sales,A,1,X,CHAR,1,,,,Y,'], k: [] }), my);
    expect(odd.ok).toBe(true);
    expect(warnOf(odd, /원천과 대소문자/)?.sample).toBe('Sales ↔ 원천 sales');
  });
  it('[BH-db-catalog-016] `__proto__` 같은 이름도 보통 이름처럼 읽고 저장한다', () => {
    const p = dbcatParse(base({ t: ['RQMS,__proto__,TABLE,x'], c: ['RQMS,__proto__,1,constructor,CHAR,1,B,,,Y,'], k: ['RQMS,__proto__,__proto__,P,constructor,1,,,'] }), ORA);
    expect(p.ok).toBe(true);
    expect(p.data.cons[0]).toMatchObject({ t: '__proto__', k: '__proto__', ty: 'P' });
  });
  it('[BH-db-catalog-012] 엑셀(worker가 시트를 행 배열로) — dbcatParseRows가 CSV와 같은 결과', () => {
    const rows = (lines: string[]) => lines.map((l, i) => ({ n: i + 1, v: l.split(','), q: false }));
    const files: DbcatInputFile[] = base().map((x) => ({ name: x.name.replace('.csv', '.xlsx'), size: x.size, rows: rows(x.text!.trim().split('\r\n')) }));
    const a = dbcatParseRows(files, ORA), b = dbcatParse(base(), ORA);
    expect(a.data).toEqual(b.data);
    expect(a.ok).toBe(true);
  });
});

describe('원천 · 판 · 쓰기 판정', () => {
  it('[BH-db-catalog-029][BH-db-catalog-030] DBMS별 스키마 규칙 · 시스템 스키마 · 대문자 저장(Oracle) · MySQL 대소문자 둘', () => {
    expect(dbcatCheckSchemas('Oracle', [' rqms ', 'RQMS'])).toEqual({ ok: true, schemas: ['RQMS'] });
    expect(dbcatCheckSchemas('Oracle', [])).toEqual({ ok: false, why: '대상 스키마를 하나 이상 입력하세요', field: 'schemas' });
    expect(dbcatCheckSchemas('Oracle', ['1AB'])).toMatchObject({ ok: false, why: expect.stringMatching(/^스키마 이름 규칙\(Oracle\)에 맞지 않습니다 — 1AB/) });
    expect(dbcatCheckSchemas('Tibero', ['syscat'])).toMatchObject({ ok: false, why: '시스템 스키마는 수집 대상이 될 수 없습니다 — SYSCAT' });
    expect(dbcatCheckSchemas('PostgreSQL', ['Sales', 'pg_temp_1'])).toMatchObject({ ok: false, why: '시스템 스키마는 수집 대상이 될 수 없습니다 — pg_temp_1' });
    expect(dbcatCheckSchemas('PostgreSQL', ['Sales'])).toEqual({ ok: true, schemas: ['Sales'] });
    expect(dbcatCheckSchemas('MySQL', ['123'])).toMatchObject({ ok: false });
    expect(dbcatCheckSchemas('MySQL', ['Sales', 'sales'])).toMatchObject({ ok: false, why: '대소문자만 다른 스키마를 함께 넣을 수 없습니다(MySQL)' });
    expect(dbcatIsSysSchema('MySQL', 'MySQL')).toBe(true);
  });
  it('[BH-db-catalog-029][BH-db-catalog-017] 원천 id · 판 id · 지문', () => {
    expect(dbcatSourceId('RQMS', '검증')).toBe('SRC-RQMS-QA');
    expect(dbcatSnapshotId('SRC-RQMS-OP', 3)).toBe('CAT-RQMS-OP-3');
    expect(dbcatFingerprint({ id: 'SRC-A-OP', schemas: ['X', 'Y'] })).toBe('SRC-A-OP|X|Y');
  });
  it('[BH-db-catalog-010][BH-db-catalog-011][BH-db-catalog-038][BH-db-catalog-039][BH-db-catalog-040] 쓰기 판정 — 권한 · 대체 시스템 · 시스템 상태 · 원천 중지 순', () => {
    const sys = { code: 'RQMS', off: false, deleted: false };
    expect(dbcatWriteGate({ action: 'collect', can: true, sys, sourceStatus: '사용' })).toEqual({ ok: true });
    expect(dbcatWriteGate({ action: 'collect', can: false, sys })).toEqual({ ok: false, reason: 'forbidden', why: 'Admin · 이 시스템 담당 DA · 담당 모델러만 수집할 수 있습니다' });
    expect(dbcatWriteGate({ action: 'source', can: false, sys }).reason).toBe('forbidden');
    expect(dbcatWriteGate({ action: 'collect', can: true, sys, redirected: true }).reason).toBe('redirect');
    expect(dbcatWriteGate({ action: 'collect', can: true, sys: null }).reason).toBe('sys_missing');
    expect(dbcatWriteGate({ action: 'collect', can: true, sys: { ...sys, off: true, deleted: true } })).toMatchObject({ reason: 'sys_deleted', why: '삭제한 시스템(30일 보관)입니다 — 수집 · 원천 변경을 할 수 없습니다' });
    expect(dbcatWriteGate({ action: 'source', can: true, sys: { ...sys, off: true } })).toMatchObject({ reason: 'sys_off', why: '사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다' });
    expect(dbcatWriteGate({ action: 'collect', can: true, sys, sourceStatus: '중지' })).toMatchObject({ reason: 'src_stopped' });
    expect(dbcatWriteGate({ action: 'source', can: true, sys, sourceStatus: '중지' })).toEqual({ ok: true });
  });
  it('[BH-db-catalog-001] 원천 고르기 공용 규칙(C2X-12)', () => {
    const s = (id: string, env: '운영' | '검증' | '개발', st: '사용' | '중지', snaps: number) => ({ id, env, st, snaps });
    expect(dbcatPickSource([s('a', '검증', '사용', 1), s('b', '운영', '사용', 1)])?.id).toBe('b');
    expect(dbcatPickSource([s('a', '운영', '사용', 0), s('b', '검증', '사용', 2)])?.id).toBe('b');
    expect(dbcatPickSource([s('a', '운영', '사용', 0), s('b', '검증', '중지', 2)])?.id).toBe('b');
    expect(dbcatPickSource([s('a', '운영', '중지', 0), s('b', '검증', '사용', 0)])?.id).toBe('b');
    expect(dbcatPickSource([s('a', '운영', '중지', 0)])?.id).toBe('a');
    expect(dbcatPickSource([])).toBeNull();
  });
});

describe('판 비교 · 표시', () => {
  const A: DbcatData = {
    tables: [{ s: 'RQMS', t: 'PRJ_M', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' }, { s: 'RQMS', t: 'OLD_T', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' }],
    columns: [
      { s: 'RQMS', t: 'PRJ_M', i: 1, c: 'AMT', dt: 'NUMBER', len: 22, cu: '', p: 12, sc: 0, nl: 'Y', df: '', cm: '' },
      { s: 'RQMS', t: 'PRJ_M', i: 2, c: 'NM', dt: 'VARCHAR2', len: 100, cu: 'B', p: null, sc: null, nl: 'Y', df: '', cm: '' },
      { s: 'RQMS', t: 'PRJ_M', i: 3, c: 'GONE', dt: 'DATE', len: 7, cu: '', p: null, sc: null, nl: 'Y', df: '', cm: '' },
    ],
    cons: [],
  };
  it('[BH-db-catalog-022] 테이블 추가 · 삭제, 컬럼 추가 · 삭제 · 필드별 변경(표시 글이 같으면 필드 값 덧붙임)', () => {
    const B: DbcatData = {
      tables: [A.tables[0]!, { s: 'RQMS', t: 'NEW_T', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' }],
      columns: [{ ...A.columns[0]!, p: 15 }, { ...A.columns[1]!, cu: 'C' }, { s: 'RQMS', t: 'PRJ_M', i: 4, c: 'ADDED', dt: 'CHAR', len: 1, cu: 'B', p: null, sc: null, nl: 'N', df: '', cm: '' }, { ...A.columns[2]!, len: 8 }],
      cons: [],
    };
    const d = dbcatDiff(A, B);
    expect(d).toMatchObject({ tAdd: ['RQMS.NEW_T'], tDel: ['RQMS.OLD_T'], cAdd: ['RQMS.PRJ_M.ADDED'], cDel: [], total: 6 });
    expect(d.cChg).toEqual([
      { key: 'RQMS.PRJ_M.AMT', from: 'NUMBER(12) NULL', to: 'NUMBER(15) NULL', fields: ['정밀도'] },
      { key: 'RQMS.PRJ_M.NM', from: 'VARCHAR2(100 BYTE) NULL', to: 'VARCHAR2(100 CHAR) NULL', fields: ['단위'] },
      { key: 'RQMS.PRJ_M.GONE', from: 'DATE NULL (길이 7)', to: 'DATE NULL (길이 8)', fields: ['길이'] },
    ]);
    expect(dbcatDiffText(d)).toBe('테이블 +1 · 테이블 −1 · 컬럼 +1 · 컬럼 변경 3');
    expect(dbcatDiffText(dbcatDiff(A, A))).toBe('바뀐 것 없음');
    expect(dbcatDiffText(null)).toBe('');
  });
  it('[BH-db-catalog-026] 표시용 타입 글', () => {
    const c = { len: null, cu: '', p: null, sc: null };
    expect(dbcatTypeText({ ...c, dt: 'NUMBER', p: 15, sc: 2 })).toBe('NUMBER(15,2)');
    expect(dbcatTypeText({ ...c, dt: 'NUMBER', sc: 2 })).toBe('NUMBER(*,2)');
    expect(dbcatTypeText({ ...c, dt: 'NUMBER' })).toBe('NUMBER');
    expect(dbcatTypeText({ ...c, dt: 'FLOAT', p: 126 })).toBe('FLOAT(126)');
    expect(dbcatTypeText({ ...c, dt: 'VARCHAR2', len: 20, cu: 'B' })).toBe('VARCHAR2(20 BYTE)');
    expect(dbcatTypeText({ ...c, dt: 'VARCHAR', len: 20, cu: 'C' })).toBe('VARCHAR(20)');
    expect(dbcatTypeText({ ...c, dt: 'DATE', len: 7 })).toBe('DATE');
    expect(dbcatCounts({ tables: [], columns: [], cons: [{ s: 'A', t: 'T', k: 'PK', ty: 'P', c: 'X', pos: 1, rs: '', rt: '', rc: '', dr: '' }, { s: 'A', t: 'T', k: 'PK', ty: 'P', c: 'Y', pos: 2, rs: '', rt: '', rc: '', dr: '' }] })).toEqual({ t: 0, c: 0, k: 1 });
  });
});

describe('추출 SQL 글(BH-db-catalog-009)', () => {
  it('[BH-db-catalog-009] DBMS별 딕셔너리 · 형식 v1 별칭 · 스키마 인용 · 시스템 스키마 제외 · BOM 없음 · 파일 이름', () => {
    const o = dbcatSql({ id: 'SRC-RQMS-OP', dbms: 'Oracle', schemas: ["RQ'MS"] });
    expect(o.charCodeAt(0)).not.toBe(0xfeff);
    expect(o).toContain("o.OWNER IN ('RQ''MS')");
    expect(o).toContain("NOT IN ('SYS', 'SYSTEM'");
    expect(o).toContain("m.OBJECT_TYPE = 'MATERIALIZED VIEW'");
    for (const c of ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_NAME', 'DATA_TYPE', 'CONSTRAINT_NAME', 'R_SCHEMA_NAME', 'R_TABLE_NAME']) expect(o).toContain(c);
    expect(dbcatSql({ id: 'S', dbms: 'Tibero', schemas: ['A'] })).toContain('Tibero는 Oracle 호환 딕셔너리 뷰');
    const pg = dbcatSql({ id: 'S', dbms: 'PostgreSQL', schemas: ['Sales'] });
    expect(pg).toContain('NOT c.relispartition');
    expect(pg).toContain("n.nspname NOT LIKE 'pg\\_%'");
    expect(pg).toContain('CASE WHEN c.reltuples < 0 THEN NULL');
    expect(pg).toContain('# 1024) - 1024');
    const my = dbcatSql({ id: 'S', dbms: 'MySQL', schemas: ['Sales'] });
    expect(my).toContain("LOWER(TABLE_SCHEMA) IN ('sales')");
    expect(my).toContain('NULL AS LAST_ANALYZED');
    expect(dbcatSqlFileName({ id: 'SRC-RQMS-OP', dbms: 'Oracle' })).toBe('neodb-catalog-SRC-RQMS-OP-oracle.sql');
  });
});
