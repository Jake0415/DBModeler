// T-P3-012 호환 — 새 칸(pm · 보기 숨김/순서 · 생성 순번 · 분류 · 서명 · 메모 작성자)이 없는 옛 문서는
// 읽기 · toSnapshot · canonicalize(= 제출 사본 해시)가 보강 전과 같아야 한다.
// 고정값은 보강 전(main 76431c8c) 코드로 만든 옛 문서 갱신(test/fixtures/old-doc-p3-012.json)과 그 해시.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttr, canonicalize, checkStructure, fromSnapshot, liveItems, toSnapshot, validateUpdate } from '../src/index.js';
import { oldShapeDoc } from './old-shape.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const fixture = JSON.parse(readFileSync(new URL('./fixtures/old-doc-p3-012.json', import.meta.url), 'utf8')) as { update: string; hash: string; order: { entities: string[]; views: string[] } };
const oldDoc = (): Y.Doc => { const d = new Y.Doc(); Y.applyUpdate(d, Buffer.from(fixture.update, 'base64')); return d; };

describe('T-P3-012 호환 — 옛 문서(새 칸 없음)', () => {
  it('보강 전 코드로 만든 옛 문서 갱신을 읽으면 해시가 보강 전과 같다', () => {
    const d = oldDoc();
    expect(sha(canonicalize(toSnapshot(d)))).toBe(fixture.hash);
    expect(checkStructure(d)).toEqual([]);
  });
  it('지금 코드로 같은 옛 모양을 만들어도(새 칸을 쓰지 않는 함수만) 해시가 같다', () => {
    expect(sha(canonicalize(toSnapshot(oldShapeDoc())))).toBe(fixture.hash);
  });
  it('[F-821] [F-694] 생성 순번 · 보기 순서 칸이 없는 옛 엔터티 · 보기는 지금처럼 id 순', () => {
    const l = liveItems(oldDoc());
    expect(l.entities.map((e) => e.id)).toEqual(fixture.order.entities);
    expect(l.views.map((v) => v.id)).toEqual(fixture.order.views);
    expect(fixture.order.entities).toEqual(['e-a', 'e-z']);
  });
  it('옛 스냅샷 왕복(fromSnapshot → toSnapshot)이 같은 해시이고 새 칸을 만들지 않는다', () => {
    const s = toSnapshot(oldDoc());
    const d2 = fromSnapshot(s);
    expect(sha(canonicalize(toSnapshot(d2)))).toBe(fixture.hash);
    let seq = 0, ord = 0;
    d2.getMap('entities').forEach((e) => { if ((e as Y.Map<unknown>).has('seq')) seq++; });
    d2.getMap('views').forEach((v) => { if ((v as Y.Map<unknown>).has('ord')) ord++; });
    expect([seq, ord]).toEqual([0, 0]);
    expect(d2.getMap('meta').has('pm')).toBe(false);
  });
  it('옛 문서에 대한 갱신 검증은 그대로 통과한다(새 칸 검사가 옛 문서를 막지 않음)', () => {
    const d = oldDoc();
    const peer = new Y.Doc();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(d));
    const sv = Y.encodeStateVector(peer);
    addAttr(peer, 'e-z', { id: 'a-new', name: '비고', phys: 'RMK' });
    expect(validateUpdate(d, Y.encodeStateAsUpdate(peer, sv)).ok).toBe(true);
  });
});
