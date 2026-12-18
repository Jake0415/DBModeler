import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { termSigHash } from '@neodb/rules';
import { PACKAGE_ROOT } from '../src/cli/shared.js';
import type { DictSearchItem } from '../src/generated/index.js';

/**
 * T-P6-302b · D-188 4항 — 사전 검색 응답 DictSearchItem.sig(선택 칸, model-doc TermSig 모양). 채우는 구현은 T-P6-302c.
 * 계약 조각(contract/fragments/dict)과 내보낸 OpenAPI(apps/api/openapi/openapi.json — api:export) 둘 다 본다.
 */
type Schema = { type?: string | string[]; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: unknown; items?: Schema; description?: string };
type Doc = { components: { schemas: Record<string, Schema> } };
const read = (p: string) => JSON.parse(readFileSync(resolve(PACKAGE_ROOT, p), 'utf8')) as Doc;
const DOCS: Array<[string, Doc]> = [
  ['조각 dict', read('contract/fragments/dict.openapi.json')],
  ['내보낸 openapi', read('../../apps/api/openapi/openapi.json')],
];
const SIG = termSigHash({ term: { id: 'T-1', ver: 2 }, words: [{ id: 'W-1', ver: 1 }], dom: { id: 'D-1', ver: 1 }, cls: { id: 'C-1', ver: 1 }, grp: { id: 'G-1' } });

// 형 확인(tsc): termSigHash 결과를 생성된 DictSearchItem.sig에 그대로 넣을 수 있고, 반대로 sig 칸을 model-doc TermSig로 쓸 수 있다
const asItemSig: NonNullable<DictSearchItem['sig']> = SIG;
const backToSig: typeof SIG = asItemSig;

describe.each(DOCS)('DictSearchItem.sig — %s', (_, doc) => {
  const item = doc.components.schemas.DictSearchItem!;
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  const sigOk = ajv.compile(item.properties!.sig ?? { not: {} });

  it('선택 칸(required에 없음) · term · h 필수 · 다른 칸 없음', () => {
    const sig = item.properties?.sig;
    expect(sig).toBeDefined();
    expect(item.required).not.toContain('sig');
    expect(sig!.required).toEqual(['term', 'h']);
    expect(sig!.additionalProperties).toBe(false);
    expect(Object.keys(sig!.properties ?? {}).sort()).toEqual(['cls', 'dom', 'grp', 'h', 'term', 'words']);
    expect(sig!.description).toMatch(/T-P6-302c/);
  });

  it('termSigHash 결과는 통과 · 칸이 빠지거나 더해지면 실패', () => {
    expect(sigOk(SIG)).toBe(true);
    expect(sigOk(backToSig)).toBe(true);
    expect(sigOk({ term: 'T-1' })).toBe(false);
    expect(sigOk({ term: 'T-1', h: '' })).toBe(false);
    expect(sigOk({ ...SIG, rev: 1 })).toBe(false);
  });
});
