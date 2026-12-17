// T-P6-302 · F-1195 — 쓰기 검증 세 경우.
// 01 이미 틀린 sec · codeId가 든 속성에 **다른** 틀린 값을 쓰면 거절(새로 쓰는 값은 항상 검사 — 같은 값 그대로는 옛 손상).
// 02 500자를 넘는 옛 사유가 든 시점으로 되돌리기는 통과(되돌리기는 그 시점에 있던 값과 같은 값만 옛 값으로 허용 — restoreValues).
// 03 빈 지정({ kind: null, enc: null })이라도 나머지 모양이 틀리면 칸을 지우지 않고 던진다(형식 검사가 먼저).
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { AttrSecurity } from '@neodb/domain';
import {
  addEntity, attrsOf, batchRequestKey, buildImport, checkStructure, checkpointApply, checkpointRestoreValues, createDoc, fromSnapshot, importStdKey, isImportStdMap, newIssuesSince, parseBatchRequest,
  setAttr, structureBaseline, toSnapshot, validateUpdate,
  type AttrInput, type YMap,
} from '../src/index.js';
import { clone } from './fixtures.js';

const META = { systemCode: 'HR', area: 'a-hr', ver: 1 };
const SEC: AttrSecurity = { kind: 'unique', enc: 'two', basis: '개인정보 보호법 24조', why: '주민번호를 담음' };

function base(extra: Partial<AttrInput> = {}): Y.Doc {
  const doc = createDoc(META);
  addEntity(doc, { id: 'e1', name: '사원', phys: 'EMP', attrs: [{ id: 'a0', name: '사번', phys: 'EMP_NO', type: 'V', len: 10, pk: true, nn: true }, { id: 'a1', name: '주민번호', phys: 'RRN', ...extra }] });
  return doc;
}
const raw = (doc: Y.Doc, e = 'e1', a = 'a1'): YMap => attrsOf(doc, e)!.get(a)!;
const put = (k: string, v: unknown) => (d: Y.Doc) => { raw(d).set(k, v); };
function tryWrite(doc: Y.Doc, fn: (c: Y.Doc) => void) {
  const c = clone(doc), sv = Y.encodeStateVector(c);
  c.transact(() => fn(c));
  return validateUpdate(doc, Y.encodeStateAsUpdate(c, sv));
}
const bad = (k: 'sec' | 'codeId') => [{ code: 'format', path: `entities.e1.attrs.a1.${k}`, message: expect.any(String) as unknown as string }];

describe('F-1195-01 이미 틀린 값 위에 다른 틀린 값', () => {
  it('[F-1195] sec — 틀린 값이 든 칸에 다른 틀린 값을 쓰면 거절, 같은 값 그대로 · 고치기 · 지우기는 통과', () => {
    const doc = base();
    put('sec', '개인정보')(doc);
    expect(tryWrite(doc, put('sec', { ...SEC, kind: 'secret' })).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', { ...SEC, why: '가'.repeat(501) })).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', '개인정보')).ok).toBe(true); // 값이 그대로(다시 씀) — 옛 손상
    expect(tryWrite(doc, put('sec', SEC)).ok).toBe(true);
    expect(tryWrite(doc, (d) => raw(d).delete('sec')).ok).toBe(true);
    expect(tryWrite(doc, (d) => raw(d).set('name', '새 이름')).ok).toBe(true);
  });

  it('[F-1195] codeId — 빈 글이 든 칸에 수 · 공백을 쓰면 거절', () => {
    const doc = base();
    put('codeId', '')(doc);
    expect(tryWrite(doc, put('codeId', 3)).issues).toEqual(bad('codeId'));
    expect(tryWrite(doc, put('codeId', '  ')).issues).toEqual(bad('codeId'));
    expect(tryWrite(doc, put('codeId', 'c-ok')).ok).toBe(true);
  });

  it('[F-1195] Y.Map 값 안쪽만 바꿔도 새 값이다(거절)', () => {
    const doc = base();
    const m = new Y.Map<unknown>();
    raw(doc).set('sec', m); m.set('kind', 'unique');
    expect(tryWrite(doc, (d) => { (raw(d).get('sec') as YMap).set('kind', 'secret'); }).issues).toEqual(bad('sec'));
  });
});

describe('TP6302-01 타입을 구분하는 값 지문 · 지문 실패도 정형 검증 오류', () => {
  it('[F-1195] NaN ↔ null 바꿔 쓰기 = 새 손상(JSON 문자열로는 같은 값) · 같은 값 그대로는 옛 손상', () => {
    const doc = base();
    put('sec', [NaN])(doc);
    expect(tryWrite(doc, put('sec', [null])).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', [NaN])).ok).toBe(true);
    const d2 = base();
    put('sec', { kind: null })(d2);
    expect(tryWrite(d2, put('sec', { kind: NaN })).issues).toEqual(bad('sec'));
    expect(tryWrite(d2, put('sec', { kind: Infinity })).issues).toEqual(bad('sec'));
    expect(tryWrite(d2, put('sec', { kind: null })).ok).toBe(true);
  });

  it('[F-1195] bigint — 예외 없이 형식 오류, 다른 bigint · 같은 수의 number · 글 = 새 손상, 같은 bigint = 옛 손상', () => {
    const doc = base();
    expect(tryWrite(doc, put('sec', 10n)).issues).toEqual(bad('sec'));
    put('sec', 10n)(doc);
    expect(tryWrite(doc, put('sec', 11n)).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', 10)).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', '10')).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', 10n)).ok).toBe(true);
    expect(tryWrite(doc, put('sec', SEC)).ok).toBe(true);
    expect(() => checkpointRestoreValues(toSnapshot(doc).entities)).not.toThrow();
  });

  it('[F-1195] 이진(Uint8Array) — 바이트가 다르면 새 손상', () => {
    const doc = base();
    put('sec', new Uint8Array([1, 2]))(doc);
    expect(tryWrite(doc, put('sec', new Uint8Array([1, 3]))).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', [1, 2])).issues).toEqual(bad('sec'));
    expect(tryWrite(doc, put('sec', new Uint8Array([1, 2]))).ok).toBe(true);
  });

  it('[F-1195] 지문을 만들 수 없는 값(순환 · 함수 · 일반 객체 아님) — 검증이 던지지 않고 정형 형식 오류, 언제나 새 손상', () => {
    const doc = base();
    const cyc: Record<string, unknown> = { kind: 'unique' };
    cyc.self = cyc;
    raw(doc).set('sec', cyc);
    raw(doc).set('codeId', { f: () => 1 }); // Y.Map.set은 함수 · Date를 직접 받지 않는다 — 일반 객체 안에 넣는다
    attrsOf(doc, 'e1')!.get('a0')!.set('sec', { at: new Date(0) });
    const want = ['entities.e1.attrs.a0.sec', 'entities.e1.attrs.a1.codeId', 'entities.e1.attrs.a1.sec'];
    let issues: ReturnType<typeof checkStructure> = [];
    expect(() => { issues = checkStructure(doc); }).not.toThrow();
    expect(issues.map((i) => [i.code, i.path, i.message.includes('값을 읽을 수 없습니다')]).sort()).toEqual(want.map((p) => ['format', p, true]));
    // 기준선에 있던 같은 자리라도 지문을 비교할 수 없으므로 새 손상(거절 — 안전한 쪽)
    const b = structureBaseline(doc);
    expect(newIssuesSince(b, doc).map((i) => i.path).sort()).toEqual(want);
    expect(() => checkpointRestoreValues([{ id: 'e1', sec: cyc, attrs: [{ id: 'a1', codeId: 5n }] } as never])).not.toThrow();
  });
});

describe('F-1195-02 500자를 넘는 옛 사유가 든 시점으로 되돌리기', () => {
  const o = { grp: 'g', by: 'u', at: '2026-12-18T00:00:00.000Z' };
  const LONG: AttrSecurity = { ...SEC, why: '가'.repeat(600) };
  /** 옛 문서(500자 상한 전) — 스냅샷에서 만들면 긴 사유도 버리지 않는다 */
  function oldDoc(): Y.Doc {
    const s = toSnapshot(base());
    s.entities.find((e) => e.id === 'e1')!.attrs.find((a) => a.id === 'a1')!.sec = LONG;
    return fromSnapshot(s);
  }
  function restore(doc: Y.Doc, cp: ReturnType<typeof toSnapshot>, withOld: boolean) {
    const copy = clone(doc);
    const b = structureBaseline(copy);
    checkpointApply(copy, cp, ['A:e1:a1'], o);
    return newIssuesSince(b, copy, withOld ? { restoreValues: checkpointRestoreValues(cp.entities) } : {});
  }

  it('[F-1195] 시점 값(600자 사유)으로 되돌리기 — 시점 값 근거를 넘기면 통과, 넘기지 않으면 새로 쓰는 값으로 검사(거절)', () => {
    const doc = oldDoc();
    const cp = toSnapshot(doc);
    expect((cp.entities[0]!.attrs.find((a) => a.id === 'a1')!.sec as AttrSecurity).why.length).toBe(600);
    setAttr(doc, 'e1', 'a1', { sec: SEC });
    expect(restore(doc, cp, true)).toEqual([]);
    expect(restore(doc, cp, false).map((i) => i.path)).toEqual(['entities.e1.attrs.a1.sec']);
  });

  it('[F-1195] 시점 근거가 있어도 그 시점과 다른 틀린 값은 거절(근거는 같은 경로 · 같은 값만)', () => {
    const doc = oldDoc();
    const cp = toSnapshot(doc);
    setAttr(doc, 'e1', 'a1', { sec: SEC });
    const copy = clone(doc);
    const b = structureBaseline(copy);
    raw(copy).set('sec', { ...SEC, why: '나'.repeat(600) });
    raw(copy, 'e1', 'a0').set('sec', LONG); // 다른 속성에 시점 값을 옮겨 쓰기도 거절
    const got = newIssuesSince(b, copy, { restoreValues: checkpointRestoreValues(cp.entities) }).map((i) => i.path).sort();
    expect(got).toEqual(['entities.e1.attrs.a0.sec', 'entities.e1.attrs.a1.sec']);
  });
});

describe('F-1729 가져오기 본문 std — 판정 값은 ok · comb · unreg만', () => {
  const B = '00000000-0000-4000-8000-0000000000b1';
  const req = (std: unknown) => ({
    kind: 'import_excel', requestKey: batchRequestKey('import_excel', B, 1), baseSeq: 0, expect: { importBatchId: B, importBatchRev: 1, planSeq: 0 },
    actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
    audit: { act: '엑셀 가져오기', kind: 'work', target: 't', why: 'w', sysCode: 'HR' },
    payload: { batchId: B, fileHash: 'h', fileName: 'f.xlsx', draft: { tables: [] }, plan: { tables: [], relations: [] }, otherEntities: {}, reviveEntities: {}, ...(std === undefined ? {} : { std }) },
  });
  const K = importStdKey('사번', 'EMP_NO');

  it.each([['ok', { s: 'ok', term: 't-1' }], ['ok(용어 없음)', { s: 'ok' }], ['comb', { s: 'comb' }], ['unreg', { s: 'unreg' }]])('[F-1729] 받음 — %s', (_n, m) => {
    expect(parseBatchRequest(req({ [K]: m }))).not.toBeNull();
    expect(isImportStdMap({ [K]: m })).toBe(true);
  });
  it('[F-1729] std가 없으면 그대로 받음', () => { expect(parseBatchRequest(req(undefined))).not.toBeNull(); });

  it.each([['ex', 'ex'], ['req', 'req'], ['na', 'na'], ['모르는 값', 'x']])('[F-1729] 형식 거절 — %s', (_n, s) => {
    expect(parseBatchRequest(req({ [K]: { s } }))).toBeNull();
    expect(isImportStdMap({ [K]: { s } })).toBe(false);
    expect(() => buildImport(createDoc(META), { batchId: B, draft: { tables: [] }, plan: { tables: [], relations: [] }, std: { [K]: { s } as never } } as never)).toThrow(/모르는 표준 판정/);
  });
});

describe('F-1195-03 빈 지정 처리보다 형식 검사가 먼저', () => {
  it.each([
    ['모르는 칸', { kind: null, enc: null, basis: null, why: '', by: 'u' }],
    ['근거 글 형식', { kind: null, enc: null, basis: 3, why: '' }],
    ['사유 빠짐', { kind: null, enc: null, basis: null }],
    ['사유 글 형식', { kind: null, enc: null, basis: null, why: null }],
    ['긴 사유', { kind: null, enc: null, basis: null, why: '가'.repeat(501) }],
  ])('[F-1195] sec 빈 지정 + %s — 던지고 문서는 그대로(칸을 지우지 않음)', (_n, v) => {
    const doc = base({ sec: SEC });
    expect(() => setAttr(doc, 'e1', 'a1', { sec: v as unknown as AttrSecurity })).toThrow();
    expect(raw(doc).get('sec')).toEqual(SEC);
  });

  it('[F-1195] 모양이 맞는 빈 지정은 그대로 칸 지움', () => {
    const doc = base({ sec: SEC });
    setAttr(doc, 'e1', 'a1', { sec: { kind: null, enc: null, basis: null, why: '' } as unknown as AttrSecurity });
    expect(raw(doc).has('sec')).toBe(false);
  });
});
