import { describe, expect, it } from 'vitest';
import type { JudgeRefInput } from '@neodb/db';
import type { TermSig } from '@neodb/model-doc';
import type { ModelCheckModel } from '@neodb/rules';
import { linkSigRefs } from '../../src/judge/sig-refs.js';
import type { ProjectedRows } from '../../src/judge/rows.js';

// T-P6-302c 수정 1 [TP6302c-01] — 연결 용어의 구성 단어 · 도메인(지금 서명 ∪ 저장 서명)을 투영 행 항목의 역참조로 남긴다.
const sig = (term: string, words: unknown, dom?: unknown): TermSig => ({ term, words, dom, h: 'h' } as unknown as TermSig);
const rows = (attrs: Array<[string, string]>, entities: string[]): ProjectedRows =>
  ({ attrs: attrs.map(([itemId, entId]) => ({ itemId, entId })), entities: entities.map((itemId) => ({ itemId })) } as unknown as ProjectedRows);
const model = (extra: ModelCheckModel['extra']): ModelCheckModel => ({ entities: [], relations: [], extra } as unknown as ModelCheckModel);
const keys = (rs: JudgeRefInput[]) => rs.map((r) => `${r.itemId}|${r.entId}|${r.refKind}|${r.refKey}`);

describe('[TP6302c-01] linkSigRefs', () => {
  it('지금 서명 ∪ 저장 서명의 단어 · 도메인 — 중복 · have 제외, 속성은 entId = 엔터티, 엔터티는 자기 id', () => {
    const m = model({
      attrs: { a1: { term: 'T1', sig: sig('T1', ['W-OLD', 'W1'], 'D-OLD') } },
      entities: { e1: { term: 'ET1', sig: sig('ET1', ['W9']) } },
    });
    const now = new Map([['T1', sig('T1', ['W1', 'W2'], 'D1')]]);
    const have: JudgeRefInput[] = [{ itemId: 'a1', refKind: 'word', refKey: 'id:W2', entId: 'e1' }];
    expect(keys(linkSigRefs(rows([['a1', 'e1']], ['e1']), m, now, have))).toEqual([
      'e1|e1|word|id:W9',
      'a1|e1|word|id:W1', 'a1|e1|word|id:W-OLD', 'a1|e1|domain|id:D1', 'a1|e1|domain|id:D-OLD',
    ]);
  });

  it('투영 행이 없는 항목 · 연결 용어 없음 · 서명 없음 · 형식 틀린 서명은 남기지 않는다', () => {
    const m = model({
      attrs: { gone: { term: 'T1' }, a2: { s: 'ok' } as never, a3: { term: 'T3', sig: sig('T3', 'W1', 7) }, a4: { term: 'T4' } },
    });
    const now = new Map([['T1', sig('T1', ['W1'], 'D1')], ['T3', sig('T3', [1, '', 'W3'], '')]]);
    expect(keys(linkSigRefs(rows([['a2', 'e1'], ['a3', 'e1'], ['a4', 'e1']], []), m, now, []))).toEqual(['a3|e1|word|id:W3']);
    expect(linkSigRefs(rows([['a3', 'e1']], ['e9']), model(undefined), undefined, [])).toEqual([]);
  });
});
