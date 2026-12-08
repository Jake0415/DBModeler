import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { canonicalJson, sha256Hex, snapshotHash, submissionOf, type SubmissionSource } from '@neodb/rules';

// T-P2-601 정규화 제출본 · 스냅샷 해시(설계 §13.1 확정 신청 = 고정 → 검증 → 커밋 · 304 지운 항목 제외 · 02-flows 368 snapHash · D-040 ④)
const nodeSha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

const attr = (id: string, name: string, o: Record<string, unknown> = {}) => ({
  id, name, phys: name.toUpperCase(), type: 'V', len: 20, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null, ...o,
});
function sample(): SubmissionSource {
  return {
    schemaVer: 1,
    meta: { systemCode: 'ERP', area: 'a-1', ver: 3 },
    entities: [
      { id: 'e2', name: '부서', phys: 'TB_DEPT', desc: '', ref: null, imp: null, attrs: [attr('a21', 'dept_no', { pk: true, nn: true }), attr('a22', 'dept_nm')] },
      { id: 'e1', name: '사원', phys: 'TB_EMP', desc: '사원 정보', ref: null, imp: 'batch-1', attrs: [attr('a11', 'emp_no', { pk: true, nn: true }), attr('a12', 'dept_no')] },
      { id: 'e9', name: '코드', phys: 'TB_CODE', desc: '다른 영역 원본', ref: { area: 'a-9', id: 'x1' }, imp: null, attrs: [attr('a91', 'cd')] },
    ],
    relations: [
      { id: 'r1', from: 'e2', to: 'e1', kind: 'nonid', name: '소속', card: '1:N', opt: '', onDelete: '', imp: null, fk: [{ child: 'a12', parent: 'a21' }] },
    ],
    views: [{ id: 'v1', name: '기본', imp: null, pos: [{ entity: 'e2', x: 10, y: 20 }, { entity: 'e1', x: 200, y: 20 }] }],
    memos: [{ id: 'm1', text: '메모', view: 'v1', x: 5, y: 5, imp: null }],
  };
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('sha256Hex — 순수 JS(브라우저 · collab · API 같은 값)', () => {
  it('[RP-R01] node:crypto와 같은 값 — 빈 문자열 · ASCII · 한글(UTF-8) · 블록 경계(55 · 56 · 64바이트) · 긴 입력', () => {
    const cases = ['', 'abc', '사원 정보 ✓', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'x'.repeat(10_000), '\u{1F600}'];
    for (const c of cases) expect(sha256Hex(c), JSON.stringify(c.slice(0, 10))).toBe(nodeSha(c));
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('canonicalJson — 키 정렬 · 숫자 · 문자열 고정', () => {
  it('[RP-R01] 키 순서와 상관없이 같은 문자열 · undefined 칸 생략 · -0 → 0 · NFC', () => {
    expect(canonicalJson({ b: 1, a: [2, { d: undefined, c: -0 }] })).toBe('{"a":[2,{"c":0}],"b":1}');
    expect(canonicalJson({ s: 'é' })).toBe(canonicalJson({ s: 'é' }));
    expect(() => canonicalJson({ n: Number.NaN })).toThrow(/유한하지 않음/);
    expect(canonicalJson(null)).toBe('null');
  });
});

describe('submissionOf — 정규화 제출본', () => {
  it('[RP-R01] 메타 · 가져오기 묶음(imp) · 지운 항목(del) 빼고, 참조 사본은 id · ref 표시만 남긴다', () => {
    const s = sample();
    (s.entities[0]!.attrs as Record<string, unknown>[]).push({ ...attr('a29', 'gone'), del: { at: 't', by: 'u', grp: 'g' } });
    s.relations.push({ id: 'r9', from: 'e1', to: 'e2', kind: 'id', name: '', card: '', opt: '', onDelete: '', imp: null, fk: [], del: { at: 't', by: 'u', grp: 'g' } });
    const sub = submissionOf(s);
    expect(Object.keys(sub).sort()).toEqual(['entities', 'memos', 'relations', 'views']);
    expect(sub.entities.map((e) => e.id)).toEqual(['e1', 'e2', 'e9']);
    expect(sub.entities.find((e) => e.id === 'e9')).toEqual({ id: 'e9', ref: { area: 'a-9', id: 'x1' } });
    expect(JSON.stringify(sub)).not.toMatch(/"imp"|"del"|gone|r9/);
    expect(sub.entities.find((e) => e.id === 'e2')!.attrs!.map((a) => a.id)).toEqual(['a21', 'a22']);
  });

  it('[RP-R01] 같은 결과를 다시 넣어도 같다(멱등) · 입력을 바꾸지 않는다', () => {
    const s = sample();
    const before = JSON.stringify(s);
    const once = submissionOf(s);
    expect(submissionOf(once as unknown as SubmissionSource)).toEqual(once);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('[RP-R01] 지운 엔터티를 끝으로 가리키는 관계 · 보기 위치는 뺀다(보정 전 사본 방어)', () => {
    const s = sample();
    (s.entities[1] as Record<string, unknown>).del = { at: 't', by: 'u', grp: 'g' };
    const sub = submissionOf(s);
    expect(sub.entities.map((e) => e.id)).toEqual(['e2', 'e9']);
    expect(sub.relations).toEqual([]);
    expect(sub.views[0]!.pos).toEqual([{ entity: 'e2', x: 10, y: 20 }]);
  });
});

describe('[TP2602m-01] T-P2-602m 선택 칸이 제출본에 남는다', () => {
  it('[TP2602m-01] 참조 사본의 원본 확정본 판(ref.ver)은 값이 있을 때만 남는다 — 없으면 칸 생략(기존 확정본 해시 그대로)', () => {
    const s = sample();
    expect(submissionOf(s).entities.find((e) => e.id === 'e9')).toEqual({ id: 'e9', ref: { area: 'a-9', id: 'x1' } });
    const base = snapshotHash(s);
    const v = clone(s);
    (v.entities[2] as { ref: unknown }).ref = { area: 'a-9', id: 'x1', ver: 4 };
    expect(submissionOf(v).entities.find((e) => e.id === 'e9')).toEqual({ id: 'e9', ref: { area: 'a-9', id: 'x1', ver: 4 } });
    expect(snapshotHash(v)).not.toBe(base);
    // 멱등 — 제출본을 다시 넣어도 ver가 남는다
    expect(submissionOf(submissionOf(v)).entities.find((e) => e.id === 'e9')!.ref).toEqual({ area: 'a-9', id: 'x1', ver: 4 });
    // 판 없음(null · undefined)은 칸 생략 — 기존과 같은 해시
    for (const ver of [undefined, null]) {
      const n = clone(s);
      (n.entities[2] as { ref: unknown }).ref = { area: 'a-9', id: 'x1', ver };
      expect(snapshotHash(n)).toBe(base);
    }
  });

  it('[TP2602m-01] 속성 s · reqDoc · exReason · term, 엔터티 reqDoc · term · ix · uks, 관계 xg · noFk가 submissionOf · canonicalJson를 지나도 남는다', () => {
    const s = sample();
    const e1 = s.entities.find((e) => e.id === 'e1') as unknown as Record<string, unknown> & { attrs: Record<string, unknown>[] };
    Object.assign(e1, { reqDoc: 'REQ-1', term: 't-emp', ix: [{ n: 'TB_EMP_IX90', c: ['a12'] }], uks: [['a11', 'a12']] });
    Object.assign(e1.attrs[0]!, { s: 'ex', exReason: '레거시', term: 't-no' });
    Object.assign(e1.attrs[1]!, { s: 'req', reqDoc: 'REQ-2' });
    Object.assign(s.relations[0]!, { xg: 'x1', noFk: '이력' });
    const back = JSON.parse(canonicalJson(submissionOf(s))) as ReturnType<typeof submissionOf>;
    const be1 = back.entities.find((e) => e.id === 'e1')!;
    expect(be1).toMatchObject({ reqDoc: 'REQ-1', term: 't-emp', ix: [{ n: 'TB_EMP_IX90', c: ['a12'] }], uks: [['a11', 'a12']] });
    expect(be1.attrs).toMatchObject([{ id: 'a11', s: 'ex', exReason: '레거시', term: 't-no' }, { id: 'a12', s: 'req', reqDoc: 'REQ-2' }]);
    expect(back.relations[0]).toMatchObject({ xg: 'x1', noFk: '이력' });
  });
});

describe('snapshotHash — 정규화 제출본 해시', () => {
  it('[RP-R01] 골든 — 고정 사본의 해시는 바뀌지 않는다(바뀌면 확정본 해시가 모두 달라진다)', () => {
    const h = snapshotHash(sample());
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(nodeSha(canonicalJson(submissionOf(sample()))));
    expect(h).toBe('7baf81d351d627c3165f70e65629e820ee6bd1a804e45e49dcdef6cb5dc2df06');
  });

  it('[RP-R01] 엔터티 · 관계 · 보기 · 메모 · FK 짝 · 위치의 순서와 키 순서가 달라도 같은 해시', () => {
    const a = sample();
    const b = clone(a);
    b.entities.reverse();
    b.views[0]!.pos.reverse();
    b.relations[0]!.fk = [...b.relations[0]!.fk].reverse();
    b.entities[0] = Object.fromEntries(Object.entries(b.entities[0]!).reverse()) as typeof b.entities[0];
    expect(snapshotHash(b)).toBe(snapshotHash(a));
  });

  it('[RP-R01] 메타(버전 번호) · imp · 지운 항목 · 참조 사본 내용이 달라도 같은 해시', () => {
    const a = sample();
    const b = clone(a);
    b.meta = { systemCode: 'ERP', area: 'a-1', ver: 4 };
    b.entities[1]!.imp = null;
    b.entities[2]!.name = '코드(원본에서 바뀜)';
    b.entities[2]!.attrs = [];
    b.memos.push({ id: 'm2', text: '지움', view: null, x: 0, y: 0, imp: null, del: { at: 't', by: 'u', grp: 'g' } });
    expect(snapshotHash(b)).toBe(snapshotHash(a));
  });

  it('[RP-R01] 내용이 바뀌면 다른 해시 — 속성 순서(컬럼 순서) · 길이 · 보기 좌표 · 메모 · 참조 연결', () => {
    const base = snapshotHash(sample());
    const muts: Array<(s: SubmissionSource) => void> = [
      (s) => { s.entities[0]!.attrs.reverse(); },
      (s) => { (s.entities[0]!.attrs[1] as Record<string, unknown>).len = 30; },
      (s) => { s.views[0]!.pos[0]!.x = 11; },
      (s) => { s.memos[0]!.text = '메모2'; },
      (s) => { s.entities[2]!.ref = { area: 'a-9', id: 'x2' }; },
      (s) => { s.entities[1]!.desc = ''; },
    ];
    const seen = new Set<string>([base]);
    for (const m of muts) {
      const s = sample();
      m(s);
      const h = snapshotHash(s);
      expect(seen.has(h)).toBe(false);
      seen.add(h);
    }
  });
});

describe('[TP2601-02] 입력 형 — model-doc Snapshot(toSnapshot 결과)을 그대로 받는다', () => {
  it('[RP-R01][TP2601-02] snapshotHash(toSnapshot(doc))가 타입 검사를 통과한다(컴파일러로 확인)', () => {
    const file = fileURLToPath(new URL('./fixtures/snapshot-hash-types.ts', import.meta.url));
    const program = ts.createProgram([file], {
      strict: true, noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
      exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true, skipLibCheck: true, types: [],
    });
    const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
    expect(diags).toEqual([]);
  }, 60_000);
});

describe('[TP2601-08][TP2601-09] 정규화 경계', () => {
  it('[RP-R01][TP2601-08] NFC로 바꾸면 같아지는 키가 한 객체에 둘이면 오류(어느 값을 쓸지 정할 수 없음)', () => {
    expect(() => canonicalJson({ 'e\u0301': 1, '\u00e9': 2 })).toThrow(/NFC/);
    expect(canonicalJson({ '\u00e9': 1 })).toBe(canonicalJson({ 'e\u0301': 1 }));
  });
  it('[RP-R01][TP2601-09] 짝 없는 서로게이트는 U+FFFD로 — node:crypto(UTF-8)와 같은 값', () => {
    for (const c of ['\ud800', 'a\udc00b', '\ud83d', '\ud83d\ude00\ud800']) expect(sha256Hex(c), JSON.stringify(c)).toBe(nodeSha(c));
  });
});
