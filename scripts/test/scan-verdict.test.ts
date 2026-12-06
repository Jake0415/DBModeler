// [T-P1-18b] 이미지 스캔 판정(scripts/scan-verdict-lib.mjs) 시험 — D-019 · 인프라 03 I-04.
// 기본 모드: 예외 목록 + ‘고칠 수 있는 고위험 0’. 엄격 모드(NEODB_SCAN_STRICT=1): 고위험 0(원래 I-04). 스캔 없음 = ‘미실행’(통과 아님).
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { EXCEPTION_MAX_DAYS, declaredTargets, imageKey, imageRepo, judgeScans, makeExceptions, parseExceptions, scanExitCode, serializeExceptions, strictFromEnv, validateScanInput } from '../scan-verdict-lib.mjs';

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
const api = (...ms: M[]) => ({ image: 'neodb/api:0.1.0-b20261206', doc: grype(...ms) });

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
    const scans = [{ image: 'neodb/postgres:0.1.0-b20261206', doc: grype({ id: 'CVE-2025-0001', pkg: 'libc6', sev: 'Critical', fix: 'wont-fix' }) }];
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
    const r = makeExceptions(scans, { today: TODAY });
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
    const p = { image: 'neodb/postgres:0.1.0-b20261206', doc: grype() };
    const expected = [a.image, p.image];
    expect(judgeScans({ scans: [a, p], expected, exceptions: [], strict: false, today: TODAY }).verdict).toBe('pass');
    const missing = judgeScans({ scans: [a], expected, exceptions: [], strict: false, today: TODAY });
    expect(missing.verdict).toBe('not-run');
    expect(missing.reason).toMatch(/결과가 없는 대상.*neodb\/postgres/);
    const dup = judgeScans({ scans: [a, a, p], expected, exceptions: [], strict: true, today: TODAY });
    expect(dup.verdict).toBe('not-run');
    expect(dup.reason).toMatch(/결과가 2개.*neodb\/api/);
    const extra = judgeScans({ scans: [a, p, { image: 'neodb/web:t', doc: grype() }], expected, exceptions: [], strict: false, today: TODAY });
    expect(extra.verdict).toBe('not-run');
    expect(extra.reason).toMatch(/선언하지 않은 대상.*neodb\/web/);
  });

  it('[I-04][D-019][TP118B-02] 예외는 저장소 전체 이름 · 패키지 종류까지 맞아야 적용된다 — 이름만 같은 다른 저장소 · npm에는 적용되지 않는다', () => {
    const crit = { id: 'CVE-2025-0001', pkg: 'libc6', sev: 'Critical', fix: 'wont-fix' };
    const own = judge({ scans: [api(crit)], exceptions: [ex()], strict: false, today: TODAY });
    expect(own.verdict).toBe('pass');
    expect(own.images[0]).toMatchObject({ excepted: 1 });
    for (const image of ['evil/api:0.1.0', 'registry.local/neodb/api:0.1.0', 'neodb/api-old:1']) {
      const r = judge({ scans: [{ image, doc: grype(crit) }], exceptions: [ex()], strict: false, today: TODAY });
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
  const docs: Record<string, unknown> = { 'a.json': good, 'b.json': good };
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
      const doc = { matches: [good.matches[0], m] };
      const r = validateScanInput({ manifest: manifest(), readDoc: (p: string) => (p === 'b.json' ? doc : good) });
      expect(r.ok, JSON.stringify(m)).toBe(false);
      expect(r.reason).toMatch(/스캔 결과\(neodb\/postgres:t\): matches\[1\]/);
      const scans = [{ image: A, doc: good }, { image: B, doc }];
      for (const strict of [false, true]) {
        const j = judgeScans({ scans, expected: [A, B], exceptions: [], strict, today: TODAY });
        expect(j.verdict, JSON.stringify(m)).toBe('not-run');
      }
      expect(() => makeExceptions(scans, { today: TODAY })).toThrow(/미실행/);
    }
    for (const doc of [null, 'x', [], { matches: 'x' }]) expect(validateScanInput({ manifest: manifest(), readDoc: (p: string) => (p === 'b.json' ? doc : good) }).ok).toBe(false);
  });

  it('[I-04][D-019][TP118B-01][TP118B-06] judgeScans · makeExceptions는 선언한 대상(expected) 없이 · 결과 0개로 판정 · 생성하지 않는다', () => {
    const scans = [{ image: A, doc: good }];
    for (const expected of [null, undefined, [], [''], [A, A]]) {
      expect(judgeScans({ scans, expected, exceptions: [], strict: false, today: TODAY }).verdict, JSON.stringify(expected)).toBe('not-run');
    }
    expect(judgeScans({ scans, expected: [A], exceptions: [], strict: true, today: TODAY }).verdict).toBe('fail');
    for (const s of [[], null, undefined]) expect(() => makeExceptions(s, { today: TODAY })).toThrow(/미실행/);
  });
});
