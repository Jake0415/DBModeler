// T-P5-407 F-1685 — 엔터티 용어 활성 판정 하나(entityTermActive)를 준수율 · 표준 판정(stdJudge entityTerms)과 dict-links active가 함께 쓴다.
import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import { entityTermActive, stdJudge, type ModelCheckModel, type StdAlignTerm } from '../src/index.js';
import { E } from './fixtures/ddl/model.js';

const policy = defaultCheckPolicy();
const et = (id: string, ver: number, status: StdAlignTerm['status']): StdAlignTerm => ({ id, kind: 'entity-term', name: `용어${id}`, abbr: `${id.toUpperCase()}_M`, domainId: null, ver, status });

describe('엔터티 용어 활성(entityTermActive)', () => {
  const terms = [et('ok', 1, 'active'), et('stop', 1, 'retired'), et('new', 0, 'active'), et('arc', 2, 'archived')];

  it('[BH-model-537] 공표된 판(ver > 0)이고 사용 중일 때만 활성', () => {
    expect(terms.map((t) => [t.id, entityTermActive(t)])).toEqual([['ok', true], ['stop', false], ['new', false], ['arc', false]]);
  });

  it('[BH-model-537] stdJudge는 활성 용어만 연결로 센다 — 연결 용어의 물리명과 테이블명이 같아도 비활성이면 미지정(entity_term_unset)', () => {
    const model: ModelCheckModel = {
      entities: terms.map((t) => E(`e-${t.id}`, `엔터티${t.id}`, t.abbr, [])),
      relations: [],
      extra: { entities: Object.fromEntries(terms.map((t) => [`e-${t.id}`, { term: t.id }])) },
    };
    const rows = stdJudge(model, { entries: [] }, { policy, entityTerms: terms });
    const unset = new Set(rows.filter((r) => r.reason === 'entity_term_unset').map((r) => r.e));
    for (const t of terms) expect(unset.has(`e-${t.id}`), t.id).toBe(!entityTermActive(t));
  });
});
