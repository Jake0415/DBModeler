// [T-P1-18b] 이미지 스캔 판정(scripts/scan-verdict-lib.mjs) 시험 — D-019 · 인프라 03 I-04.
// 기본 모드: 예외 목록 + ‘고칠 수 있는 고위험 0’. 엄격 모드(NEODB_SCAN_STRICT=1): 고위험 0(원래 I-04). 스캔 없음 = ‘미실행’(통과 아님).
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { canonicalRepo, EXCEPTION_MAX_DAYS, declaredTargets, imageKey, imageRepo, judgeScans, makeExceptions, parseExceptions, scanExitCode, normalizeScans, PACKAGE_TYPES, serializeExceptions, strictFromEnv, validateScanInput } from '../scan-verdict-lib.mjs';

const TODAY = '2026-12-06';
/** 판정 — 선언한 대상(expected)은 필수(TP118B-01). 기존 시험은 결과 이름을 그대로 선언한 것으로 둔다 */
const judge = (o: { scans?: Array<{ image: string }> | null; [k: string]: unknown }) => judgeScans({ expected: Array.isArray(o.scans) && o.scans.length ? o.scans.map((x) => x?.image) : null, ...o });
type M = { id: string; pkg: string; sev: string; fix: string; type?: string };
const match = ({ id, pkg, sev, fix, type = 'deb' }: M) => ({
  vulnerability: { id, severity: sev, fix: { state: fix, versions: fix === 'fixed' ? ['9.9'] : [] } },
  artifact: { name: pkg, version: '1.0', type },
});
const grype = (...ms: M[]) => ({ matches: ms.map(match), descriptor: { name: 'grype', version: '0.104.0' } });
const ex = (o: Partial<Record<string, string>> = {}) => ({
  id: 'CVE-2025-0001', package: 'libc6', type: 'deb', image: 'neodb/api', reason: '기반 이미지(Debian) 패키지 · 고칠 판 없음', fixState: 'wont-fix', expires: '2027-03-01', ...o,
});
/** 보고서에 선언 대상과 같은 출처(source.target.userInput = 대상 참조)를 붙인다 — 출처 없는 보고서는 미실행(F-257 ④) */
const sourced = <T extends object>(image: string, doc: T) => ({ ...doc, source: { type: 'image', target: { userInput: image } } });
/** { image, doc(출처 붙음) } — 판정 입력 한 건 */
const at = (image: string, doc: object) => ({ image, doc: sourced(image, doc) });
const api = (...ms: M[]) => at('neodb/api:0.1.0-b20261206', grype(...ms));

describe('[T-P1-18b] 이미지 스캔 판정 — 기본 모드', () => {
  it('[I-04][D-019] 고칠 판이 있는 High가 1건이라도 있으면 실패한다', () => {
    const r = judge({ scans: [api({ id: 'CVE-2025-1111', pkg: 'openssl', sev: 'High', fix: 'fixed' })], exceptions: [], strict: false, today: TODAY });
    expect(r.verdict).toBe('fail');
    expect(r.images[0]).toMatchObject({ image: 'api', highOrCritical: 1, fixable: 1, excepted: 0 });
    expect(r.problems.join('\n')).toMatch(/고칠 판이 있는 고위험 1건/);
  });

  it('[I-04][D-019] 예외 목록 안의 wont-fix 고위험은 통과한다(예외 적용 수로 센다)', () => {
    const r = judge({
      scans: [api({ id: 'CVE-2025-0001', pkg: 'libc6', sev: 'Critical', fix: 'wont-fix' }, { id: 'CVE-2025-0002', pkg: 'zlib1g', sev: 'High', fix: 'not-fixed' }, { id: 'CVE-2025-0003', pkg: 'bash', sev: 'Medium', fix: 'fixed' })],
      exceptions: [ex(), ex({ id: 'CVE-2025-0002', package: 'zlib1g', fixState: 'not-fixed' })], strict: false, today: TODAY,
    });
    expect(r.verdict).toBe('pass');
    expect(r.problems).toEqual([]);
    expect(r.images[0]).toMatchObject({ highOrCritical: 2, fixable: 0, excepted: 2, unexceptedCritical: 0, expired: 0, exceptionFixed: 0 });
  });

  it('[I-04][D-019] 예외 목록 밖 Critical은 고칠 판이 없어도 실패한다 — 예외 밖 High(고칠 판 없음)는 수치로만 남긴다', () => {
    const r = judge({ scans: [api({ id: 'CVE-2025-0009', pkg: 'libc6', sev: 'Critical', fix: 'not-fixed' }, { id: 'CVE-2025-0010', pkg: 'perl', sev: 'High', fix: 'not-fixed' })], exceptions: [], strict: false, today: TODAY });
    expect(r.verdict).toBe('fail');
    expect(r.images[0]).toMatchObject({ unexceptedCritical: 1, unexceptedHigh: 1, excepted: 0 });
    expect(r.problems.join('\n')).toMatch(/예외 목록 밖 Critical 1건.*CVE-2025-0009/);
    const onlyHigh = judge({ scans: [api({ id: 'CVE-2025-0010', pkg: 'perl', sev: 'High', fix: 'not-fixed' })], exceptions: [], strict: false, today: TODAY });
    expect(onlyHigh.verdict).toBe('pass');
  });

  it('[I-04][D-019] 만료된 예외가 목록에 있으면 실패한다(만료일 다음 날부터)', () => {
    const scans = [api({ id: 'CVE-2025-0001', pkg: 'libc6', sev: 'High', fix: 'wont-fix' })];
    const r = judge({ scans, exceptions: [ex({ expires: '2026-12-05' })], strict: false, today: TODAY });
    expect(r.verdict).toBe('fail');
    expect(r.images[0]).toMatchObject({ expired: 1, excepted: 0 });
    expect(r.problems.join('\n')).toMatch(/만료된 예외.*CVE-2025-0001.*2026-12-05/);
    expect(judge({ scans, exceptions: [ex({ expires: TODAY })], strict: false, today: TODAY }).verdict).toBe('pass');
    // 쓰이지 않는 만료 예외도 정리 대상 — 실패
    expect(judge({ scans: [api()], exceptions: [ex({ expires: '2026-01-01' })], strict: false, today: TODAY }).verdict).toBe('fail');
  });

  it('[I-04][D-019] 예외에 있지만 이미 고칠 판이 생긴 항목은 실패한다', () => {
    const r = judge({ scans: [api({ id: 'CVE-2025-0001', pkg: 'libc6', sev: 'High', fix: 'fixed' })], exceptions: [ex()], strict: false, today: TODAY });
    expect(r.verdict).toBe('fail');
    expect(r.images[0]).toMatchObject({ fixable: 1, exceptionFixed: 1, excepted: 0 });
    expect(r.problems.join('\n')).toMatch(/예외에 있지만 고칠 판이 생긴 항목 1건/);
  });

  it('[D-019] 예외 칸이 틀리면(이유 없음 · fixState 밖 값 · 만료 90일 초과 · 날짜 꼴) 실패한다', () => {
    const scans = [api()];
    const bad = [ex({ reason: '' }), ex({ id: 'CVE-1', fixState: 'fixed' }), ex({ id: 'CVE-2', expires: '2027-06-01' }), ex({ id: 'CVE-3', expires: '2027/01/01' })];
    const r = judge({ scans, exceptions: bad, strict: false, today: TODAY });
    expect(r.verdict).toBe('fail');
    expect(r.problems.length).toBe(4);
    expect(r.problems.join('\n')).toMatch(new RegExp(`${EXCEPTION_MAX_DAYS}일`));
  });

  it('[D-019] 예외는 이미지 · 패키지 · id가 모두 맞을 때만 적용된다', () => {
    const scans = [at('neodb/postgres:0.1.0-b20261206', grype({ id: 'CVE-2025-0001', pkg: 'libc6', sev: 'Critical', fix: 'wont-fix' }))];
    const r = judge({ scans, exceptions: [ex({ image: 'neodb/api' })], strict: false, today: TODAY });
    expect(r.verdict).toBe('fail');
    expect(r.images[0]).toMatchObject({ image: 'postgres', unexceptedCritical: 1 });
  });
});

describe('[T-P1-18b] 이미지 스캔 판정 — 엄격 모드 · 미실행', () => {
  it('[I-04][D-019] 엄격 모드(NEODB_SCAN_STRICT=1)는 예외를 무시하고 고위험 1건이라도 있으면 실패한다', () => {
    const scans = [api({ id: 'CVE-2025-0001', pkg: 'libc6', sev: 'High', fix: 'wont-fix' })];
    const def = judge({ scans, exceptions: [ex()], strict: false, today: TODAY });
    expect(def.verdict).toBe('pass');
    const strict = judge({ scans, exceptions: [ex()], strict: true, today: TODAY });
    expect(strict).toMatchObject({ verdict: 'fail', mode: 'strict' });
    expect(strict.images[0]).toMatchObject({ highOrCritical: 1, fixable: 0, excepted: 0 });
    expect(judge({ scans: [api({ id: 'X', pkg: 'y', sev: 'Critical', fix: 'fixed' })], exceptions: [], strict: true, today: TODAY }).images[0]).toMatchObject({ fixable: 1, unexceptedCritical: 0 });
    expect(strict.problems.join('\n')).toMatch(/엄격 모드.*고위험 1건/);
    expect(judge({ scans: [api({ id: 'X', pkg: 'y', sev: 'Medium', fix: 'fixed' })], exceptions: [], strict: true, today: TODAY }).verdict).toBe('pass');
    expect(strictFromEnv({ NEODB_SCAN_STRICT: '1' })).toBe(true);
    expect(strictFromEnv({ NEODB_SCAN_STRICT: '0' })).toBe(false);
    expect(strictFromEnv({})).toBe(false);
  });

  it('[I-04][D-019] 스캔 결과가 없으면 ‘미실행’ — 통과가 아니며 종료 코드 2', () => {
    for (const scans of [null, undefined, []]) {
      const r = judge({ scans, exceptions: [ex()], strict: false, today: TODAY, reason: '취약점 DB를 받지 못함' });
      expect(r.verdict).toBe('not-run');
      expect(r.reason).toBe('취약점 DB를 받지 못함');
    }
    expect(scanExitCode('pass')).toBe(0);
    expect(scanExitCode('fail')).toBe(1);
    expect(scanExitCode('not-run')).toBe(2);
    expect(scanExitCode('???')).toBe(2);
  });
});

describe('[T-P1-18b] 예외 파일 읽기 · 쓰기 · 만들기', () => {
  it('[D-019] 예외 파일(YAML)을 쓰고 다시 읽으면 같은 항목이다 — 주석 · 빈 목록 · 따옴표를 다룬다', () => {
    const list = [ex(), ex({ id: 'GHSA-abcd-efgh-ijkl', package: 'pkg: 콜론 "따옴표"', image: 'neodb/postgres', fixState: 'not-fixed' })];
    const text = serializeExceptions(list, { header: '시험 머리말' });
    expect(text).toMatch(/^# 시험 머리말/);
    expect(parseExceptions(text)).toEqual(list);
    expect(parseExceptions('# 비어 있음\nversion: 1\nexceptions: []\n')).toEqual([]);
    expect(parseExceptions('')).toEqual([]);
    expect(() => parseExceptions('exceptions:\n  - id: a\n    bogus line\n')).toThrow(/줄 3/);
    expect(() => parseExceptions('exceptions:\n    nope: 1\n')).toThrow(/줄 2/);
  });

  it('[D-019] 스캔 결과에서 고칠 판 없는 기반 이미지 고위험만 예외 후보로 만든다(중복 없음 · 만료 90일)', () => {
    const scans = [
      api({ id: 'CVE-1', pkg: 'libc6', sev: 'High', fix: 'wont-fix' }, { id: 'CVE-1', pkg: 'libc6', sev: 'High', fix: 'wont-fix' }, { id: 'CVE-2', pkg: 'zlib1g', sev: 'Critical', fix: 'unknown' },
        { id: 'CVE-3', pkg: 'openssl', sev: 'High', fix: 'fixed' }, { id: 'CVE-4', pkg: 'bash', sev: 'Medium', fix: 'wont-fix' }, { id: 'GHSA-x', pkg: 'lodash', sev: 'High', fix: 'not-fixed', type: 'npm' }),
    ];
    const r = makeExceptions(scans, { today: TODAY, expected: [scans[0]!.image] });
    expect(r.exceptions).toEqual([
      { id: 'CVE-1', package: 'libc6', type: 'deb', image: 'neodb/api', reason: '기반 이미지(Debian) 패키지 · 고칠 판 없음', fixState: 'wont-fix', expires: '2027-03-06' },
      { id: 'CVE-2', package: 'zlib1g', type: 'deb', image: 'neodb/api', reason: '기반 이미지(Debian) 패키지 · 고칠 판 없음', fixState: 'not-fixed', expires: '2027-03-06' },
    ]);
    expect(r.skipped).toEqual([{ image: 'neodb/api', id: 'GHSA-x', package: 'lodash', type: 'npm', why: '기반 이미지(deb) 패키지가 아님 — 손으로 판단' }]);
    // 만든 목록으로 판정하면 기본 모드는 고칠 판 있는 CVE-3만 남아 실패, 그것을 빼면 통과
    expect(judge({ scans, exceptions: r.exceptions, strict: false, today: TODAY }).images[0]).toMatchObject({ fixable: 1, excepted: 3 });
    expect(imageKey('neodb/postgres:0.1.0-b1')).toBe('postgres');
    expect(imageKey('registry.local/neodb/api@sha256:abc')).toBe('api');
  });
});

describe('[T-P1-18b] 수정 2 — 리뷰 높음(TP118B-01 · 02)', () => {
  it('[I-04][D-019][TP118B-01] matches 배열이 없는 보고서는 0건이 아니라 미실행이다', () => {
    for (const doc of [{}, { matches: null }, { matches: {} }, null]) {
      const r = judge({ scans: [api({ id: 'X', pkg: 'y', sev: 'Low', fix: 'fixed' }), { image: 'neodb/postgres:t', doc }], exceptions: [], strict: false, today: TODAY });
      expect(r.verdict).toBe('not-run');
      expect(r.reason).toMatch(/neodb\/postgres:t.*matches/);
    }
    expect(judge({ scans: [{ image: 'neodb/api:t', doc: {} }], exceptions: [], strict: true, today: TODAY }).verdict).toBe('not-run');
  });

  it('[I-04][D-019][TP118B-01] 선언한 대상마다 결과가 정확히 하나 있어야 판정한다 — 빠지거나 겹치면 미실행', () => {
    const a = api();
    const p = at('neodb/postgres:0.1.0-b20261206', grype());
    const expected = [a.image, p.image];
    expect(judgeScans({ scans: [a, p], expected, exceptions: [], strict: false, today: TODAY }).verdict).toBe('pass');
    const missing = judgeScans({ scans: [a], expected, exceptions: [], strict: false, today: TODAY });
    expect(missing.verdict).toBe('not-run');
    expect(missing.reason).toMatch(/결과가 없는 대상.*neodb\/postgres/);
    const dup = judgeScans({ scans: [a, a, p], expected, exceptions: [], strict: true, today: TODAY });
    expect(dup.verdict).toBe('not-run');
    expect(dup.reason).toMatch(/결과가 2개.*neodb\/api/);
    const extra = judgeScans({ scans: [a, p, at('neodb/web:t', grype())], expected, exceptions: [], strict: false, today: TODAY });
    expect(extra.verdict).toBe('not-run');
    expect(extra.reason).toMatch(/선언하지 않은 대상.*neodb\/web/);
  });

  it('[I-04][D-019][TP118B-02] 예외는 저장소 전체 이름 · 패키지 종류까지 맞아야 적용된다 — 이름만 같은 다른 저장소 · npm에는 적용되지 않는다', () => {
    const crit = { id: 'CVE-2025-0001', pkg: 'libc6', sev: 'Critical', fix: 'wont-fix' };
    const own = judge({ scans: [api(crit)], exceptions: [ex()], strict: false, today: TODAY });
    expect(own.verdict).toBe('pass');
    expect(own.images[0]).toMatchObject({ excepted: 1 });
    for (const image of ['evil/api:0.1.0', 'registry.local/neodb/api:0.1.0', 'neodb/api-old:1']) {
      const r = judge({ scans: [at(image, grype(crit))], exceptions: [ex()], strict: false, today: TODAY });
      expect(r.verdict, image).toBe('fail');
      expect(r.images[0]).toMatchObject({ excepted: 0, unexceptedCritical: 1 });
    }
    const npm = judge({ scans: [api({ ...crit, type: 'npm' })], exceptions: [ex()], strict: false, today: TODAY });
    expect(npm.verdict).toBe('fail');
    expect(npm.images[0]).toMatchObject({ excepted: 0, unexceptedCritical: 1 });
    // 예외에 종류(type)가 없으면 틀린 칸
    const noType = judge({ scans: [api()], exceptions: [{ ...ex(), type: '' }], strict: false, today: TODAY });
    expect(noType.verdict).toBe('fail');
    expect(noType.problems.join('\n')).toMatch(/type 칸이 비어/);
    expect(imageRepo('neodb/api:0.1.0-b1')).toBe('neodb/api');
    expect(imageRepo('registry.local:5000/neodb/api@sha256:abc')).toBe('registry.local:5000/neodb/api');
    expect(imageRepo('registry.local:5000/neodb/api:1.0@sha256:abc')).toBe('registry.local:5000/neodb/api');
    expect(imageRepo('neodb/api')).toBe('neodb/api');
  });
});

describe('[T-P1-18b] 수정 3 — 스캔 입력 검증(validateScanInput) 한 곳', () => {
  const A = 'neodb/api:t';
  const B = 'neodb/postgres:t';
  const good = grype({ id: 'CVE-1', pkg: 'libc6', sev: 'High', fix: 'wont-fix' });
  const docs: Record<string, unknown> = { 'a.json': sourced(A, good), 'b.json': sourced(B, good) };
  const readDoc = (p: string) => { if (!(p in docs)) throw new Error(`스캔 결과 파일이 없습니다: ${p}`); return docs[p]; };
  const manifest = (o: Record<string, unknown> = {}) => ({ refs: [A, B], scan: { status: 'done', results: [{ image: A, path: 'a.json' }, { image: B, path: 'b.json' }] }, ...o });

  it('[I-04][D-019][TP118B-01] 통과한 입력만 { ok, expected, scans }를 돌려준다 — 대상 목록은 비어 있지 않아야 한다', () => {
    const r = validateScanInput({ manifest: manifest(), readDoc });
    expect(r).toMatchObject({ ok: true, expected: [A, B] });
    expect(r.scans.map((s: { image: string }) => s.image)).toEqual([A, B]);
    expect(declaredTargets({ images: [{ ref: A }], sbom: [{ image: B }] })).toEqual({ format: 'images[].ref', targets: [A] });
    expect(declaredTargets({ sbom: [{ image: B }] })).toEqual({ format: 'sbom[].image', targets: [B] });
    for (const m of [null, [], 'x', {}, { refs: [] }, { refs: 'x' }, { refs: [A, A] }, { refs: [A, ''] }, { refs: [A, 1] }, { images: [] }, { images: [{}] }, { images: {} }, { sbom: [] }, { sbom: [null] }]) {
      expect(declaredTargets(m).problem, JSON.stringify(m)).toBeTruthy();
    }
  });

  it('[I-04][D-019][TP118B-01] 대상 ↔ 결과 파일 일대일이 아니면 미실행 사유를 돌려준다', () => {
    const rs = (results: unknown) => validateScanInput({ manifest: manifest({ scan: { status: 'done', results } }), readDoc });
    expect(rs([{ image: A, path: 'a.json' }, { image: B, path: 'a.json' }]).reason).toMatch(/같은 결과 파일.*neodb\/api:t.*neodb\/postgres:t/);
    expect(validateScanInput({ manifest: manifest({ scan: { status: 'done', results: [{ image: A, path: 'a.json' }, { image: B, path: './a.json' }] } }), readDoc, fileKey: (p: string) => p.replace(/^\.\//, '') }).reason).toMatch(/같은 결과 파일/);
    expect(rs([{ image: A, path: 'a.json' }]).reason).toMatch(/결과가 없는 대상: neodb\/postgres:t/);
    expect(rs([{ image: A, path: 'a.json' }, { image: A, path: 'b.json' }, { image: B, path: 'c.json' }]).reason).toMatch(/2개 이상/);
    expect(rs([{ image: A, path: 'a.json' }, { image: B, path: 'b.json' }, { image: 'neodb/web:t', path: 'c.json' }]).reason).toMatch(/선언하지 않은 대상/);
    for (const bad of [[], {}, null, [null], [{ image: A }], [{ path: 'a.json' }], [{ image: '', path: 'a.json' }]]) expect(rs(bad).ok, JSON.stringify(bad)).toBe(false);
    expect(validateScanInput({ manifest: manifest({ scan: { status: 'not-run', reason: 'DB 없음' } }), readDoc }).reason).toMatch(/DB 없음/);
    expect(validateScanInput({ manifest: manifest({ scan: undefined }), readDoc }).ok).toBe(false);
    expect(validateScanInput({ manifest: manifest({ scan: { status: 'done', results: [{ image: A, path: 'a.json' }, { image: B, path: 'zz.json' }] } }), readDoc }).reason).toMatch(/^스캔 입력 실패: 스캔 결과 파일이 없습니다/);
  });

  it('[I-04][D-019][TP118B-03] matches 원소 구조가 틀리면 미실행 — judgeScans · makeExceptions도 예외(throw) 없이 막는다', () => {
    const v = { id: 'CVE-1', severity: 'High', fix: { state: 'fixed' } };
    const a = { name: 'libc6', version: '1', type: 'deb' };
    const bads = [null, 1, 'x', [], {}, { artifact: a }, { vulnerability: null, artifact: a }, { vulnerability: { severity: 'High' }, artifact: a }, { vulnerability: { id: 'CVE-1' }, artifact: a },
      { vulnerability: { id: '', severity: 'High' }, artifact: a }, { vulnerability: v }, { vulnerability: v, artifact: { type: 'deb' } }, { vulnerability: v, artifact: { name: 'libc6' } },
      { vulnerability: { ...v, fix: 'fixed' }, artifact: a }, { vulnerability: { ...v, fix: { state: 3 } }, artifact: a }];
    for (const m of bads) {
      const doc = sourced(B, { matches: [good.matches[0], m] });
      const r = validateScanInput({ manifest: manifest(), readDoc: (p: string) => (p === 'b.json' ? doc : docs['a.json']) });
      expect(r.ok, JSON.stringify(m)).toBe(false);
      expect(r.reason).toMatch(/스캔 결과\(neodb\/postgres:t\): matches\[1\]/);
      const scans = [at(A, good), { image: B, doc }];
      for (const strict of [false, true]) {
        const j = judgeScans({ scans, expected: [A, B], exceptions: [], strict, today: TODAY });
        expect(j.verdict, JSON.stringify(m)).toBe('not-run');
      }
      expect(() => makeExceptions(scans, { today: TODAY, expected: [A, B] })).toThrow(/미실행/);
    }
    for (const doc of [null, 'x', [], { matches: 'x' }]) expect(validateScanInput({ manifest: manifest(), readDoc: (p: string) => (p === 'b.json' ? doc : docs['a.json']) }).ok).toBe(false);
  });

  it('[I-04][D-019][TP118B-01][TP118B-06] judgeScans · makeExceptions는 선언한 대상(expected) 없이 · 결과 0개로 판정 · 생성하지 않는다', () => {
    const scans = [at(A, good)];
    for (const expected of [null, undefined, [], [''], [A, A]]) {
      expect(judgeScans({ scans, expected, exceptions: [], strict: false, today: TODAY }).verdict, JSON.stringify(expected)).toBe('not-run');
    }
    expect(judgeScans({ scans, expected: [A], exceptions: [], strict: true, today: TODAY }).verdict).toBe('fail');
    for (const s of [[], null, undefined]) expect(() => makeExceptions(s, { today: TODAY })).toThrow(/미실행/);
  });
});

describe('[T-P1-18b] 수정 4 — 스키마(허용 목록) 검증 · 정규화 객체만 판정(D-023)', () => {
  const A = 'neodb/api:t';
  const B = 'neodb/postgres:t';
  const v = { id: 'CVE-1', severity: 'High', fix: { state: 'not-fixed', versions: [] as string[] } };
  const a = { name: 'libc6', version: '1.0', type: 'deb' };
  const one = (m: unknown) => ({ matches: [m] });
  const manifest = { refs: [A, B], scan: { status: 'done', results: [{ image: A, path: 'a.json' }, { image: B, path: 'b.json' }] } };
  const viaInput = (bDoc: object) => validateScanInput({ manifest, readDoc: (p: string) => (p === 'b.json' ? sourced(B, bDoc) : sourced(A, grype({ id: 'CVE-9', pkg: 'zlib1g', sev: 'Low', fix: 'not-fixed' }))) });
  /** 같은 잘못된 원소를 입력 검증 · 두 모드 판정 · 예외 생성 모두에 넣는다 — 전부 미실행(throw 없음 · 예외 생성은 미실행 throw) */
  const expectRejected = (m: unknown, label: string) => {
    const r = viaInput(one(m));
    expect(r.ok, label).toBe(false);
    expect(r.reason, label).toMatch(/스캔 결과\(neodb\/postgres:t\)/);
    const scans = [at(A, grype()), at(B, one(m))];
    for (const strict of [false, true]) expect(judgeScans({ scans, expected: [A, B], exceptions: [ex({ image: 'neodb/postgres' })], strict, today: TODAY }).verdict, `${label} strict=${strict}`).toBe('not-run');
    expect(() => makeExceptions(scans, { today: TODAY, expected: [A, B] }), label).toThrow(/미실행/);
  };

  it('[I-04][D-019][D-023][TP118B-08] severity는 Grype 등급(Unknown · Negligible · Low · Medium · High · Critical)만 — 대소문자 · 정의 밖 값은 미실행', () => {
    for (const severity of ['high', 'HIGH', 'critical', 'Severe', 'Moderate', '', ' High', 3, null]) expectRejected({ vulnerability: { ...v, severity }, artifact: a }, `severity=${JSON.stringify(severity)}`);
    for (const severity of ['Unknown', 'Negligible', 'Low', 'Medium', 'High', 'Critical']) expect(viaInput(one({ vulnerability: { ...v, severity }, artifact: a })).ok, severity).toBe(true);
  });

  it('[I-04][D-019][D-023][TP118B-08] fix.state는 fixed · not-fixed · wont-fix · unknown만, fix.versions는 문자열 목록 — 밖이면 미실행(고칠 수 없는 것으로 세지 않음)', () => {
    for (const state of ['Fixed', 'FIXED', 'fixed ', 'patched', 'not fixed', '', 1, null]) expectRejected({ vulnerability: { ...v, fix: { state, versions: [] } }, artifact: a }, `state=${JSON.stringify(state)}`);
    for (const fix of [undefined, null, 'fixed', [], { versions: [] }]) expectRejected({ vulnerability: { ...v, fix }, artifact: a }, `fix=${JSON.stringify(fix)}`);
    for (const versions of [undefined, null, '1.0', [1], [null], {}]) expectRejected({ vulnerability: { ...v, fix: { state: 'fixed', versions } }, artifact: a }, `versions=${JSON.stringify(versions)}`);
    for (const state of ['fixed', 'not-fixed', 'wont-fix', 'unknown']) expect(viaInput(one({ vulnerability: { ...v, fix: { state, versions: state === 'fixed' ? ['9.9'] : [] } }, artifact: a })).ok, state).toBe(true);
  });

  it('[I-04][D-019][D-023][TP118B-03] 메시지에 쓰는 칸(artifact.version · id · name · type)도 자료형 검사 — 문자열로 못 바꾸는 값은 판정 전에 미실행', () => {
    for (const version of [{ toString: 1 }, 3, null, undefined, [], {}]) expectRejected({ vulnerability: { ...v, severity: 'Critical' }, artifact: { ...a, version } }, `version=${JSON.stringify(version)}`);
    for (const id of [{ toString: 1 }, 1, ['CVE-1']]) expectRejected({ vulnerability: { ...v, id }, artifact: a }, `id=${JSON.stringify(id)}`);
    for (const name of [{ toString: 1 }, 1]) expectRejected({ vulnerability: v, artifact: { ...a, name } }, `name=${JSON.stringify(name)}`);
    for (const type of [{ toString: 1 }, 'DEB', 'deb pkg', '']) expectRejected({ vulnerability: v, artifact: { ...a, type } }, `type=${JSON.stringify(type)}`);
    expect(viaInput(one({ vulnerability: v, artifact: { ...a, version: '' } })).ok).toBe(true);
  });

  it('[I-04][D-019][D-023][TP118B-03] scan.reason · scan.status가 문자열이 아니면(문자열로 못 바꾸는 값 포함) throw 없이 미실행', () => {
    const readDoc = () => grype();
    for (const scan of [{ status: 'not-run', reason: { toString: 1 } }, { status: 'not-run', reason: 3 }, { status: { toString: 1 } }, { status: 'done', reason: { toString: 1 }, results: manifest.scan.results }, 'done', null]) {
      let r: { ok: boolean; reason?: string } = { ok: true };
      expect(() => { r = validateScanInput({ manifest: { ...manifest, scan }, readDoc }); }, JSON.stringify(scan)).not.toThrow();
      expect(r.ok, JSON.stringify(scan)).toBe(false);
      expect(typeof r.reason).toBe('string');
    }
    expect(validateScanInput({ manifest: { ...manifest, scan: { status: 'not-run', reason: 'DB 없음' } }, readDoc }).reason).toMatch(/DB 없음/);
  });

  it('[I-04][D-019][D-023] 판정은 검증된 정규화 객체만 읽는다 — normalizeScans가 쓰는 칸만 남긴 사본을 돌려준다', () => {
    const doc = { matches: [{ vulnerability: { ...v, severity: 'Critical', extra: { x: 1 } }, artifact: { ...a, extra: 1 }, matchDetails: [{ x: 1 }] }], descriptor: {} };
    const r = normalizeScans([at(A, doc)], [A]);
    expect(r).toEqual({ ok: true, scans: [{ image: A, matches: [{ id: 'CVE-1', severity: 'Critical', fixState: 'not-fixed', fixVersions: [], name: 'libc6', version: '1.0', type: 'deb' }] }] });
    expect(normalizeScans([{ image: A, doc }], null).ok).toBe(false);
  });
});

describe('[T-P1-18b] 수정 4 — 보고서 출처(source)와 선언 대상 대조(TP118B-09)', () => {
  const A = 'neodb/api:0.1.0-t';
  const src = (target: unknown, type: unknown = 'image') => ({ ...grype({ id: 'CVE-1', pkg: 'libc6', sev: 'Low', fix: 'not-fixed' }), source: { type, target } });
  const judgeOne = (doc: unknown) => judgeScans({ scans: [{ image: A, doc }], expected: [A], exceptions: [], strict: false, today: TODAY });

  it('[I-04][D-019][D-023][TP118B-09] syft SBOM 출처(userInput = 저장소 · manifestDigest = 태그)가 선언 대상과 같으면 판정한다', () => {
    expect(judgeOne(src({ userInput: 'neodb/api', manifestDigest: '0.1.0-t', imageID: 'x' })).verdict).toBe('pass');
    expect(judgeOne(src({ userInput: A })).verdict).toBe('pass');
    expect(judgeOne(grype()).verdict).toBe('not-run'); // 출처가 없으면 대조할 수 없어 미실행(F-257 ④ — T-P6-603)
  });

  it('[I-04][D-019][D-023][TP118B-09] 출처가 다른 이미지 · 다른 태그 · 꼴이 틀리면 미실행 — 두 모드 · 예외 생성 모두', () => {
    const bad: Array<[unknown, RegExp]> = [
      [src({ userInput: 'neodb/postgres', manifestDigest: '0.1.0-t' }), /userInput\(neodb\/postgres\).*다름/],
      [src({ userInput: 'neodb/api', manifestDigest: '0.1.0-old' }), /태그\(0\.1\.0-t\)와 다름/],
      [src({ userInput: 'other/api:0.1.0-t' }), /다름/],
      [src('neodb/web:0.1.0-t', 'file'), /source\.type이 image가 아님/],
      [src('neodb/api:0.1.0-t', 'file'), /source\.type이 image가 아님/],
      [src({ imageID: 'x' }), /userInput이 없음/],
      [src({ userInput: { toString: 1 } }), /userInput이 없음/],
      [src({ userInput: 'neodb/api', manifestDigest: 3 }), /manifestDigest/],
      [src(3), /source.target이 객체가 아님/],
      [src({ userInput: 'neodb/api' }, 3), /source\.type/],
      [{ ...grype(), source: 'neodb/api' }, /source가 객체가 아님/],
    ];
    for (const [doc, re] of bad) {
      for (const strict of [false, true]) {
        const r = judgeScans({ scans: [{ image: A, doc }], expected: [A], exceptions: [], strict, today: TODAY });
        expect(r.verdict, JSON.stringify(doc).slice(-120)).toBe('not-run');
        expect(r.reason).toMatch(re);
      }
      expect(() => makeExceptions([{ image: A, doc }], { today: TODAY, expected: [A] })).toThrow(/미실행/);
    }
  });
});

describe('[T-P1-18b] 수정 5 — 출처 대조 완전하게(TP118B-09) · 패키지 종류 허용 목록(TP118B-11)', () => {
  const H = (c: string) => `sha256:${c.repeat(64)}`;
  const TAGGED = 'neodb/api:0.1.0-t';
  const DIGESTED = `neodb/api@${H('a')}`;
  const doc = (target: unknown) => ({ ...grype({ id: 'CVE-1', pkg: 'libc6', sev: 'Low', fix: 'not-fixed' }), source: { type: 'image', target } });
  const verdict = (image: string, target: unknown) => {
    const r = judgeScans({ scans: [{ image, doc: doc(target) }], expected: [image], exceptions: [], strict: false, today: TODAY });
    return { v: r.verdict, reason: r.reason ?? '' };
  };

  it('[I-04][D-019][D-023][TP118B-09] 태그 대상은 저장소 + 태그, 다이제스트 대상은 다이제스트가 같아야 판정한다', () => {
    expect(verdict(TAGGED, { userInput: 'neodb/api', manifestDigest: '0.1.0-t', tags: [], repoDigests: [] }).v).toBe('pass'); // syft SBOM(실데이터 꼴)
    expect(verdict(TAGGED, { userInput: TAGGED }).v).toBe('pass');
    expect(verdict(TAGGED, { userInput: 'neodb/api', tags: [TAGGED, 'neodb/api:latest'] }).v).toBe('pass');
    expect(verdict(DIGESTED, { userInput: 'neodb/api', manifestDigest: H('a') }).v).toBe('pass');
    expect(verdict(DIGESTED, { userInput: 'neodb/api', repoDigests: [DIGESTED] }).v).toBe('pass');
    expect(verdict(`neodb/api:0.1.0-t@${H('a')}`, { userInput: 'neodb/api', manifestDigest: H('a'), tags: [TAGGED] }).v).toBe('pass');
  });

  it('[I-04][D-019][D-023][TP118B-09] 같은 저장소의 다른 태그 · 다른 다이제스트 · 칸끼리 충돌 · 대조 칸 없음 · 불완전한 참조는 미실행', () => {
    const bad: Array<[string, unknown, RegExp]> = [
      [TAGGED, { userInput: 'neodb/api', manifestDigest: '0.1.0-u' }, /태그/],
      [TAGGED, { userInput: 'neodb/api:0.1.0-u' }, /태그/],
      [TAGGED, { userInput: TAGGED, manifestDigest: '0.1.0-u' }, /충돌|태그/], // userInput이 맞아도 나머지 칸을 본다
      [TAGGED, { userInput: TAGGED, tags: ['neodb/api:0.1.0-u'] }, /태그/],
      [TAGGED, { userInput: TAGGED, repoDigests: [`neodb/web@${H('a')}`] }, /저장소/],
      [TAGGED, { userInput: TAGGED, tags: ['neodb/web:0.1.0-t'] }, /저장소/],
      [TAGGED, { userInput: 'neodb/api' }, /대조할 태그가 없음/],
      [TAGGED, { userInput: 'neodb/api', manifestDigest: H('a') }, /대조할 태그가 없음/],
      [TAGGED, { userInput: 'neodb/api:', manifestDigest: '0.1.0-t' }, /불완전|꼴/],
      [TAGGED, { userInput: 'neodb/api', manifestDigest: '0.1.0-t', tags: 'x' }, /tags/],
      [TAGGED, { userInput: 'neodb/api', manifestDigest: '0.1.0-t', repoDigests: [3] }, /repoDigests/],
      [TAGGED, { userInput: 'neodb/api', manifestDigest: '0.1.0-t', repoDigests: ['neodb/api@sha256:short'] }, /불완전|꼴/],
      [DIGESTED, { userInput: 'neodb/api', manifestDigest: H('b') }, /다이제스트/],
      [DIGESTED, { userInput: 'neodb/api', repoDigests: [`neodb/api@${H('b')}`] }, /다이제스트/],
      [DIGESTED, { userInput: `neodb/api@${H('a')}`, manifestDigest: H('b') }, /충돌|다이제스트/],
      [DIGESTED, { userInput: 'neodb/api', manifestDigest: '0.1.0-t' }, /대조할 다이제스트가 없음/],
      [DIGESTED, { userInput: 'neodb/api' }, /대조할 다이제스트가 없음/],
      [`neodb/api:0.1.0-t@${H('a')}`, { userInput: 'neodb/api', manifestDigest: H('a'), tags: ['neodb/api:0.1.0-u'] }, /태그/],
    ];
    for (const [image, target, re] of bad) {
      const r = verdict(image, target);
      expect(r.v, `${image} ${JSON.stringify(target)}`).toBe('not-run');
      expect(r.reason, `${image} ${JSON.stringify(target)}`).toMatch(re);
    }
  });

  it('[I-04][D-019][D-023][TP118B-09] 선언 대상은 태그나 다이제스트가 있는 완전한 참조여야 한다', () => {
    for (const refs of [['neodb/api'], ['neodb/api:'], ['neodb/api@sha256:abc'], ['neodb/api:0.1 bad']]) expect(declaredTargets({ refs }).problem, JSON.stringify(refs)).toMatch(/불완전|꼴/);
    expect(declaredTargets({ refs: [TAGGED, DIGESTED, 'reg.local:5000/neodb/api:1'] }).targets).toHaveLength(3);
  });

  it('[I-04][D-019][D-023][TP118B-11] artifact.type은 syft v1.57.2(grype 0.122.1) 패키지 종류 허용 목록 — 대소문자 정확히', () => {
    const withType = (type: string) => sourced(TAGGED, { matches: [{ vulnerability: { id: 'CVE-1', severity: 'High', fix: { state: 'not-fixed', versions: [] } }, artifact: { name: 'x', version: '1', type } }] });
    for (const type of ['deb', 'R-package', 'UnknownPackage', 'java-archive', 'go-module', 'msrc-kb', 'apple-app-bundle', 'model']) {
      expect(judgeScans({ scans: [{ image: TAGGED, doc: withType(type) }], expected: [TAGGED], exceptions: [], strict: true, today: TODAY }).verdict, type).toBe('fail');
    }
    for (const type of ['r-package', 'Deb', 'unknownpackage', 'unknown', 'debian', 'java', 'pkg-x']) {
      expect(judgeScans({ scans: [{ image: TAGGED, doc: withType(type) }], expected: [TAGGED], exceptions: [], strict: true, today: TODAY }).verdict, type).toBe('not-run');
    }
    expect(PACKAGE_TYPES).toHaveLength(45);
  });
});

describe('[T-P6-603] 스캔 판정 엄격 모드 정리(F-253 · F-254 · F-257)', () => {
  const H = (c: string) => `sha256:${c.repeat(64)}`;
  const TAGGED = 'neodb/api:0.1.0-t';
  const DIGESTED = `neodb/api@${H('a')}`;
  const low = () => grype({ id: 'CVE-1', pkg: 'libc6', sev: 'Low', fix: 'not-fixed' });
  const withTarget = (target: unknown) => ({ ...low(), source: { type: 'image', target } });
  const one = (image: string, doc: unknown, strict = false) => judgeScans({ scans: [{ image, doc }], expected: [image], exceptions: [], strict, today: TODAY });

  it('[D-019][F-253] 없는 날짜(2027-02-29 · 2026-04-31 · 2026-13-01 · 00일)는 만료일 꼴 오류 — 다음 달로 보정해 통과시키지 않는다', () => {
    for (const expires of ['2027-02-29', '2026-04-31', '2026-13-01', '2026-12-00', '2026-02-30']) {
      const r = judge({ scans: [api()], exceptions: [ex({ expires })], strict: false, today: TODAY });
      expect(r.verdict, expires).toBe('fail');
      expect(r.problems.join('\n'), expires).toMatch(/expires는 YYYY-MM-DD 꼴/);
    }
    // 있는 날짜는 그대로 — 2027-02-28(오늘 + 84일)
    expect(judge({ scans: [api()], exceptions: [ex({ expires: '2027-02-28' })], strict: false, today: TODAY }).verdict).toBe('pass');
    // 윤년 2월 29일은 있는 날짜 — 꼴 오류가 아니라 90일 초과로만 걸린다
    const leap = judge({ scans: [api()], exceptions: [ex({ expires: '2028-02-29' })], strict: false, today: TODAY });
    expect(leap.problems.join('\n')).not.toMatch(/YYYY-MM-DD/);
    expect(leap.problems.join('\n')).toMatch(/90일을 넘습니다/);
  });

  it('[D-019][F-254] makeExceptions는 직접 호출에도 선언 대상(expected)이 필수 — 생략하면 받은 결과로 대상을 만들지 않고 미실행 오류', () => {
    const scans = [api({ id: 'CVE-1', pkg: 'libc6', sev: 'High', fix: 'wont-fix' })];
    const image = scans[0]!.image;
    for (const opts of [{ today: TODAY }, { today: TODAY, expected: null }, { today: TODAY, expected: [] }]) {
      expect(() => makeExceptions(scans, opts), JSON.stringify(opts)).toThrow(/미실행.*expected/);
    }
    expect(() => makeExceptions(scans)).toThrow(/미실행/);
    // 결과가 빠진 대상(누락)을 잡는다
    expect(() => makeExceptions(scans, { today: TODAY, expected: [image, 'neodb/web:0.1.0-t'] })).toThrow(/결과가 없는 대상: neodb\/web/);
    expect(makeExceptions(scans, { today: TODAY, expected: [image] }).exceptions).toHaveLength(1);
  });

  it('[I-04][F-257 ①] 한 보고서 안 출처 칸끼리(manifestDigest ↔ repoDigests · userInput ↔ tags) 어긋나면 미실행 — 대상과 직접 대조하지 않는 칸도 본다', () => {
    const bad: Array<[string, unknown, RegExp]> = [
      // 태그 대상: 다이제스트 칸끼리 어긋남
      [TAGGED, { userInput: TAGGED, manifestDigest: H('a'), repoDigests: [`neodb/api@${H('b')}`] }, /manifestDigest.*repoDigests/],
      [TAGGED, { userInput: `${TAGGED}@${H('a')}`, repoDigests: [`neodb/api@${H('b')}`] }, /userInput.*repoDigests/],
      // 다이제스트 대상: 태그 칸끼리 어긋남
      [DIGESTED, { userInput: 'neodb/api:0.1.0-t', repoDigests: [DIGESTED], tags: ['neodb/api:0.1.0-u'] }, /userInput.*tags/],
      [DIGESTED, { userInput: 'neodb/api', manifestDigest: '0.1.0-t', repoDigests: [DIGESTED], tags: ['neodb/api:0.1.0-u'] }, /manifestDigest.*tags/],
    ];
    for (const [image, target, re] of bad) {
      for (const strict of [false, true]) {
        const r = one(image, withTarget(target), strict);
        expect(r.verdict, `${image} ${JSON.stringify(target)}`).toBe('not-run');
        expect(r.reason, `${image} ${JSON.stringify(target)}`).toMatch(re);
      }
      expect(() => makeExceptions([{ image, doc: withTarget(target) }], { today: TODAY, expected: [image] })).toThrow(/미실행/);
    }
    // 칸끼리 맞으면 판정
    expect(one(TAGGED, withTarget({ userInput: TAGGED, manifestDigest: H('a'), repoDigests: [`neodb/api@${H('a')}`], tags: [TAGGED, 'neodb/api:latest'] })).verdict).toBe('pass');
    expect(one(DIGESTED, withTarget({ userInput: 'neodb/api:0.1.0-t', repoDigests: [DIGESTED], tags: [TAGGED] })).verdict).toBe('pass');
  });

  it('[I-04][F-257 ②] docker.io/library 저장소 이름을 정규화한다 — 같은 저장소의 다른 표기는 거짓 거부하지 않고, 다른 저장소는 그대로 거부', () => {
    const same: Array<[string, unknown]> = [
      ['postgres:16.4', { userInput: 'docker.io/library/postgres:16.4' }],
      ['postgres:16.4', { userInput: 'index.docker.io/library/postgres', manifestDigest: '16.4' }],
      ['docker.io/library/postgres:16.4', { userInput: 'postgres', manifestDigest: '16.4', tags: ['library/postgres:16.4'] }],
      ['library/postgres:16.4', { userInput: 'postgres:16.4', repoDigests: [`docker.io/library/postgres@${H('c')}`] }],
      ['neodb/api:0.1.0-t', { userInput: 'docker.io/neodb/api:0.1.0-t' }],
      [`postgres@${H('d')}`, { userInput: 'docker.io/library/postgres', repoDigests: [`postgres@${H('d')}`] }],
    ];
    for (const [image, target] of same) expect(one(image, withTarget(target)).verdict, `${image} ${JSON.stringify(target)}`).toBe('pass');
    const other: Array<[string, unknown]> = [
      ['postgres:16.4', { userInput: 'docker.io/other/postgres:16.4' }],
      ['postgres:16.4', { userInput: 'reg.local/postgres:16.4' }],
      ['postgres:16.4', { userInput: 'reg.local:5000/library/postgres:16.4' }],
      ['localhost/postgres:16.4', { userInput: 'postgres:16.4' }],
      ['neodb/api:0.1.0-t', { userInput: 'docker.io/library/api:0.1.0-t' }],
      // TP6603-01: 명시된 registry-1.docker.io는 다른 레지스트리 이름 — docker.io로 바꾸지 않는다(distribution/reference normalize.go)
      ['postgres:16.4', { userInput: 'registry-1.docker.io/postgres:16.4' }],
      ['postgres:16.4', { userInput: 'registry-1.docker.io/library/postgres:16.4' }],
      ['docker.io/library/postgres:16.4', { userInput: 'postgres', manifestDigest: '16.4', tags: ['registry-1.docker.io/library/postgres:16.4'] }],
      ['registry-1.docker.io/postgres:16.4', { userInput: 'postgres:16.4' }],
      [`postgres@${H('d')}`, { userInput: 'postgres', repoDigests: [`registry-1.docker.io/library/postgres@${H('d')}`] }],
    ];
    for (const [image, target] of other) {
      for (const strict of [false, true]) {
        const r = one(image, withTarget(target), strict);
        expect(r.verdict, `${image} ${JSON.stringify(target)} strict=${strict}`).toBe('not-run');
        expect(r.reason).toMatch(/저장소/);
      }
    }
    // 저장소 경로 보존 — 명시된 registry-1.docker.io의 한 칸 이름에 library/를 붙이지 않는다
    expect(canonicalRepo('registry-1.docker.io/postgres')).toBe('registry-1.docker.io/postgres');
    expect(canonicalRepo('registry-1.docker.io/library/postgres')).toBe('registry-1.docker.io/library/postgres');
    expect(canonicalRepo('index.docker.io/postgres')).toBe('docker.io/library/postgres');
    expect(canonicalRepo('postgres')).toBe('docker.io/library/postgres');
    expect(canonicalRepo('docker.io/neodb/api')).toBe('docker.io/neodb/api');
  });

  it('[I-04][F-257 ③] 판정 함수 · 예외 생성을 직접 불러도 선언 대상(expected)은 태그나 다이제스트가 있는 완전한 참조여야 한다', () => {
    for (const image of ['neodb/api', 'neodb/api:', 'neodb/api@sha256:abc', 'Neodb/API:1']) {
      for (const strict of [false, true]) {
        const r = judgeScans({ scans: [{ image, doc: withTarget({ userInput: image }) }], expected: [image], exceptions: [], strict, today: TODAY });
        expect(r.verdict, `${image} strict=${strict}`).toBe('not-run');
        expect(r.reason, image).toMatch(/불완전|꼴/);
      }
      expect(() => makeExceptions([{ image, doc: withTarget({ userInput: image }) }], { today: TODAY, expected: [image] }), image).toThrow(/미실행/);
      expect(normalizeScans([{ image, doc: withTarget({ userInput: image }) }], [image]).ok, image).toBe(false);
    }
  });

  it('[I-04][F-257 ④] 출처(source)가 없는 보고서는 미실행 — 통과가 아니다(두 모드 · 예외 생성 · 입력 검증)', () => {
    for (const doc of [low(), { ...low(), source: null }, { ...low(), source: undefined }]) {
      for (const strict of [false, true]) {
        const r = one(TAGGED, doc, strict);
        expect(r.verdict, `strict=${strict}`).toBe('not-run');
        expect(r.reason).toMatch(/source가 없음/);
      }
      expect(() => makeExceptions([{ image: TAGGED, doc }], { today: TODAY, expected: [TAGGED] })).toThrow(/미실행.*source가 없음/);
    }
    const manifest = { refs: [TAGGED], scan: { status: 'done', results: [{ image: TAGGED, path: 'a.json' }] } };
    expect(validateScanInput({ manifest, readDoc: () => low() }).reason).toMatch(/source가 없음/);
    expect(validateScanInput({ manifest, readDoc: () => sourced(TAGGED, low()) }).ok).toBe(true);
  });
});
