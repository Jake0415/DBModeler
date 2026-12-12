// @vitest-environment jsdom
// T-P2-G6F09 — 모델 트리 행 · 메뉴(objTreeRows) · 준수율 막대(CompBar) · 안내 띠 묶음(BannerBox) · 예시 화면(demoOf) 단위 시험.
// 기대 근거: 목업 app.js drawTree 3030 ~ 3100 · menuOf 3300 ~ 3345 · model.html updateComp 459 ~ 466 · 2186 · 2638 ~ 2653 · 274 · 315 · 2817.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { fromSnapshot, liveItems, toDdlExtra, type EntitySnap } from '@neodb/model-doc';
import { complianceJudgeOf, complianceOf, defaultCompliancePolicy, mergeDdlExtra } from '@neodb/rules';
import { sampleSnapshot } from './modelFixtures';
import { FK_PK_WHY, UNPLACE_ALL, UNPLACE_OUT, ariaOf, judgedByName, judgedKey, judgedWaiting, menuOf, stdOf, treeRows, withJudged, type Judged, type Row } from '../src/shell/objTreeRows';
import type { TreeData } from '../src/shell/treeCmdBus';
import { CompBar, NA_TITLE, attrBad, compOf, firstBad, hasBadAttr, jumpBad } from '../src/pages/model/CompBar';
import { BannerBox, bannerName, bannerToggle } from '../src/pages/model/BannerBox';
import { DEMO_RO, demoOf } from '../src/pages/model/ModelHead';
import { pristineOf } from '../src/pages/model/imports/ImportUndo';

afterEach(cleanup);

const items = () => liveItems(fromSnapshot(sampleSnapshot()));
const withStd = (): EntitySnap[] =>
  items().entities.map((e) =>
    e.id === 'e-cust' ? { ...e, attrs: e.attrs.map((a) => (a.id === 'a-cno' ? { ...a, s: 'ok' as const } : a.id === 'a-cnm' ? { ...a, s: 'ok' as const, dom: '명V100' } : a)) } : e,
  );
const data = (o: Partial<TreeData> = {}): TreeData => {
  const it = items();
  return {
    area: 'a1',
    areaName: '인사관리',
    entities: it.entities,
    rels: it.relations.map((r) => ({ from: r.from, to: r.to, id: r.id, name: r.name, kind: r.kind, miss: null, fkAttrs: r.fk.map((f) => f.child) })),
    views: [{ id: 'all', name: '전체', count: 3 }, { id: 'v1', name: '주문 보기', count: 1 }],
    viewId: 'v1',
    inView: new Set(['e-ord']),
    selected: null,
    editWhy: null,
    user: 'u1',
    system: 'ERP',
    ...o,
  };
};
type RelRow = Extract<Row, { rel: unknown }>;
const keys = (rows: Row[]) => rows.map((r) => r.key);
const ids = (d: TreeData, r: Row) => menuOf(d, r).map((x) => x.id);
const byKey = (rows: Row[], k: string) => rows.find((r) => r.key === k)!;

describe('트리 행(objTreeRows) — 목업 drawTree', () => {
  it('[BH-model-387][BH-model-400] 논리 = 보기 · 엔터티 · 관계 묶음(행 ‘부모 → 자식’) · 표준 용어 · 도메인', () => {
    const rows = treeRows(data(), new Set());
    expect(keys(rows)).toEqual(['vgrp', 'v:all', 'v:v1', 'egrp', 'e:e-cust', 'e:e-ord', 'e:e-prod', 'rgrp', 'r:r-co', 'sgrp', 'tgrp', 'dgrp']);
    const r = byKey(rows, 'r:r-co') as RelRow;
    expect([r.label, r.meta]).toEqual(['고객 → 주문', '주문하다']);
    expect(ariaOf(byKey(rows, 'rgrp'))).toBe('관계 1');
    // 펼친 엔터티의 속성
    expect(keys(treeRows(data(), new Set(['e-cust'])))).toContain('a:a-cnm');
  });
  it('[BH-model-387][BH-model-410] 물리 = 관계 (FK) · 제약조건(PK · FK · UK 수) — M:N은 FK 행 없음', () => {
    const rows = treeRows(
      data({
        mode: 'P',
        rels: [
          { from: 'e-cust', to: 'e-ord', id: 'r-co', name: '주문하다', kind: 'nonid', miss: null },
          { from: 'e-cust', to: 'e-prod', id: 'r-mn', name: '', kind: 'mn', miss: null },
          { from: 'e-prod', to: 'e-ord', id: 'r-x', name: '', kind: 'nonid', miss: 'PK 없음' },
        ],
        cons: [{ kind: 'PK', name: 'CUST_PK', ent: 'e-cust' }, { kind: 'FK', name: 'ORD_CUST_FK1', ent: 'e-ord' }],
      }),
      new Set(),
    );
    expect(ariaOf(byKey(rows, 'egrp'))).toBe('테이블 3');
    expect(keys(rows).filter((k) => k.startsWith('pr:'))).toEqual(['pr:r-co', 'pr:r-x']);
    const pr = byKey(rows, 'pr:r-co') as RelRow;
    expect([pr.label, pr.meta]).toEqual(['CUST → ORD', '반영']);
    expect((byKey(rows, 'pr:r-x') as RelRow).meta).toBe('누락');
    expect((byKey(rows, 'cgrp') as { label: string }).label).toBe('제약조건 · PK 1 · FK 1 · UK 0');
    expect(keys(rows)).toContain('c:FK:e-ord:ORD_CUST_FK1');
  });
  it('[BH-_shell-095] 제약 · 인덱스 행 열쇠는 순번이 아니다 — 앞 행이 지워져도 다음 행이 그 열쇠를 이어받지 않는다(열린 메뉴의 대상이 바뀌지 않게)', () => {
    const cons = [
      { kind: 'PK' as const, name: 'CUST_PK', ent: 'e-cust' }, { kind: 'PK' as const, name: 'ORD_PK', ent: 'e-ord' },
      { kind: 'IX' as const, name: 'IX_1', ent: 'e-cust' }, { kind: 'IX' as const, name: 'IX_2', ent: 'e-ord' },
      { kind: 'FK' as const, name: 'FK 제외', ent: 'e-ord' }, { kind: 'FK' as const, name: 'FK 제외', ent: 'e-ord' },
    ];
    const at = (c: typeof cons) => new Map(treeRows(data({ mode: 'P', cons: c }), new Set()).flatMap((r) => (r.kind === 'cons' || r.kind === 'ix' ? [[r.key, `${r.label}@${r.ent}`] as const] : [])));
    const all = at(cons), after = at(cons.slice(1).filter((c) => c.name !== 'IX_1'));
    expect(all.size).toBe(6);
    expect(after.size).toBe(4);
    for (const [k, v] of after) expect(all.get(k)).toBe(v);
  });
  it('[BH-model-512] 지운 항목 묶음 — 있으면 ‘지운 항목 n’(접근 이름) · 없거나 역할 없음(null)이면 없음', () => {
    const t = [{ grp: 'g1', label: '엔터티 삭제 · 상품', count: '엔터티 1', at: '2026-12-09T01:00:00Z' }];
    const rows = treeRows(data({ trash: t }), new Set());
    expect(ariaOf(byKey(rows, 'xgrp'))).toBe('지운 항목 1');
    expect(ariaOf(byKey(rows, 'x:g1'))).toBe('엔터티 삭제 · 상품, 엔터티 1');
    expect(keys(treeRows(data({ trash: null }), new Set()))).not.toContain('xgrp');
    expect(keys(treeRows(data({ trash: [] }), new Set()))).not.toContain('xgrp');
  });
  it('[BH-model-389][BH-model-390] 용어 = 표준(s ok) · 물리명 있는 속성(이름순) · 쓰는 엔터티, 도메인 = 그 용어의 도메인', () => {
    const s = stdOf(data({ entities: withStd() }));
    expect(s.terms.map((t) => [t.name, t.abbr, t.dom, t.ents])).toEqual([
      ['고객명', 'CUST_NM', '명V100', ['e-cust']],
      ['고객번호', 'CUST_NO', '번호V10', ['e-cust', 'e-ord']],
    ]);
    expect(s.doms).toEqual([
      { name: '명V100', ents: ['e-cust'] },
      { name: '번호V10', ents: ['e-cust', 'e-ord'] },
    ]);
    const rows = treeRows(data({ entities: withStd() }), new Set());
    expect(ariaOf(byKey(rows, 't:고객번호'))).toBe('용어 고객번호, CUST_NO');
    expect(ariaOf(byKey(rows, 'd:번호V10'))).toBe('도메인 번호V10, 엔터티 2');
    expect((byKey(rows, 'sgrp') as { count: string }).count).toBe('용어 2 · 도메인 2');
    // 표준 판정이 없는 속성은 용어가 아니다
    expect(stdOf(data()).terms).toEqual([]);
  });
  it('[BH-model-389][BH-model-390] 문서 표시가 없는 속성은 서버 판정(std-align 행 — 엔터티 · 속성)으로 — 가져온 모델도 용어 묶음이 찬다', () => {
    const judged = new Map([
      [judgedKey('e-cust', 'a-cno'), 'ok'],
      [judgedKey('e-ord', 'a-cno'), 'comb'], // 같은 속성 id라도 엔터티가 다르면 그 행만
      [judgedKey('e-cust', 'a-nope'), 'ok'],
    ]);
    const ents = withJudged(items().entities, judged);
    const cust = ents.find((e) => e.id === 'e-cust')!;
    expect(cust.attrs.find((a) => a.id === 'a-cno')!.s).toBe('ok');
    expect(stdOf(data({ entities: ents })).terms.map((t) => t.name)).toEqual(['고객번호']);
    // 판정이 없으면 그대로(같은 배열) · 알 수 없는 값은 입히지 않음
    expect(withJudged(items().entities, null).map((e) => e.attrs.map((a) => a.s))).toEqual(items().entities.map((e) => e.attrs.map((a) => a.s)));
    expect(withJudged(items().entities, new Map([[judgedKey('e-cust', 'a-cno'), 'zzz']]))[0]!.attrs.every((a) => a.s !== ('zzz' as never))).toBe(true);
    // 판정 목록을 짓는 중이면 이름 판정 — 문서 표시가 없는 자기 영역 속성에만 열쇠를 단다
    const byName = judgedByName(withStd(), new Map([['고객번호', 'ok'], ['주문번호', 'comb']]));
    expect(byName.has(judgedKey('e-cust', 'a-cno')), '문서 표시(ok)가 있는 속성은 그대로').toBe(false);
    expect([...byName.values()].every((s) => s === 'ok' || s === 'comb')).toBe(true);
    expect(stdOf(data({ entities: withJudged(items().entities, judgedByName(items().entities, new Map([['고객번호', 'ok']]))) })).terms.map((t) => t.name)).toEqual(['고객번호']);
    // 판정에 사전 도메인 이름이 있으면 도메인이 빈 속성에 입혀 ‘도메인’ 묶음이 찬다(가져온 모델 — 문서 dom 없음)
    const noDom = items().entities.map((e) => ({ ...e, attrs: e.attrs.map((a) => ({ ...a, dom: null })) }));
    const wd = withJudged(noDom, new Map<string, Judged>([[judgedKey('e-cust', 'a-cno'), { s: 'ok', dom: '번호V10' }]]));
    expect(stdOf(data({ entities: wd })).doms).toEqual([{ name: '번호V10', ents: ['e-cust', 'e-ord'] }]);
    // 문서의 옛 도메인보다 사전 값이 우선(F-815)
    expect(withJudged(withStd(), new Map<string, Judged>([[judgedKey('e-cust', 'a-cnm'), { s: 'ok', dom: '다른도메인' }]]))[0]!.attrs.find((a) => a.id === 'a-cnm')!.dom).toBe('다른도메인');
    // 서버 판정이 문서 표시보다 우선(표 보기와 같은 기준 — AttrGrid)
    const over = withJudged(withStd(), new Map([[judgedKey('e-cust', 'a-cnm'), 'unreg']]));
    expect(stdOf(data({ entities: over })).terms.map((t) => t.name)).toEqual(['고객번호']);
  });
  it('[BH-model-389][BH-model-390] 이름을 바꾼 뒤 옛 판정(용어 · 도메인)은 새 이름에 붙지 않는다(TPG6F36-01)', () => {
    const noDom = items().entities.map((e) => ({ ...e, attrs: e.attrs.map((a) => ({ ...a, s: undefined, dom: null })) }));
    const renamed = noDom.map((e) => (e.id === 'e-cust' ? { ...e, attrs: e.attrs.map((a) => (a.id === 'a-cno' ? { ...a, name: '고객식별값' } : a)) } : e));
    const cnoOf = (ents: EntitySnap[]) => ents.find((e) => e.id === 'e-cust')!.attrs.find((a) => a.id === 'a-cno')!;
    // 이름 판정 · sig 없는 서버 행 — 판정한 이름이 지금 이름과 다르면 입히지 않는다
    const old = new Map<string, Judged>([[judgedKey('e-cust', 'a-cno'), { s: 'ok', dom: '번호V10', name: '고객번호' }]]);
    expect(cnoOf(withJudged(noDom, old)).s, '같은 이름이면 입힘').toBe('ok');
    expect(cnoOf(withJudged(renamed, old)).s, '바꾼 이름에 옛 판정 없음').toBeUndefined();
    expect(cnoOf(withJudged(renamed, old)).dom, '바꾼 이름에 옛 도메인 없음').toBeNull();
    expect(stdOf(data({ entities: withJudged(renamed, old) })).terms.map((t) => t.name)).not.toContain('고객식별값');
    // 서버 행 지문(sig) — 지문을 알면 이름보다 지문으로(지금 문서 지문과 같을 때만)
    const bySig = new Map<string, Judged>([[judgedKey('e-cust', 'a-cno'), { s: 'ok', dom: '번호V10', name: '고객식별값', sig: 'S1' }]]);
    expect(cnoOf(withJudged(renamed, bySig, new Map([['a-cno', 'S1']]))).s).toBe('ok');
    expect(cnoOf(withJudged(renamed, bySig, new Map([['a-cno', 'S2']]))).s, '지문이 다르면 입히지 않음').toBeUndefined();
  });
  it('[BH-model-389] 판정을 기다리는 속성 수 — 판정 없음 · 입력이 다른 속성만 센다(트리 재조회 여부, TPG6F36-01)', () => {
    const ents = items().entities;
    const own = ents.filter((e) => !e.ref).flatMap((e) => e.attrs.map((a) => ({ e, a })));
    const fresh = new Map<string, Judged>(own.map(({ e, a }) => [judgedKey(e.id, a.id), { s: 'ok', name: a.name }]));
    expect(judgedWaiting(ents, fresh)).toBe(0);
    const stale = new Map(fresh);
    stale.set(judgedKey(own[0]!.e.id, own[0]!.a.id), { s: 'ok', name: '옛 이름' });
    expect(judgedWaiting(ents, stale), '입력이 다른 행 1').toBe(1);
    stale.delete(judgedKey(own[1]!.e.id, own[1]!.a.id));
    expect(judgedWaiting(ents, stale), '+ 판정 없는 행 1').toBe(2);
    expect(judgedWaiting(ents, null)).toBe(own.length);
  });
});

describe('트리 메뉴(menuOf) — 목업 3300 ~ 3345', () => {
  it('[BH-model-406] 보기에서 빼기 — 전체 보기 · 이 보기에 없음은 흐리게 + 이유, 보기에 있으면 켜짐', () => {
    const rows = treeRows(data(), new Set());
    const un = (d: TreeData, k: string) => menuOf(d, byKey(rows, k)).find((x) => x.id === 'unplace')!.why;
    expect(un(data({ viewId: 'all' }), 'e:e-ord')).toBe(UNPLACE_ALL);
    expect(un(data(), 'e:e-cust')).toBe(UNPLACE_OUT);
    expect(un(data(), 'e:e-ord')).toBeNull();
  });
  it('[BH-model-404] 속성 — 위로 · 아래로(같은 무리 끝이면 이유) · PK 지정(FK면 이유) · 삭제', () => {
    const rows = treeRows(data(), new Set(['e-cust', 'e-ord']));
    const m = (k: string) => Object.fromEntries(menuOf(data(), byKey(rows, k)).map((x) => [x.id, x.why ?? null]));
    expect(m('a:a-cnm')).toEqual({ select: null, fit: null, rename: null, up: '이미 일반 속성 중 맨 위입니다', down: null, pk: null, dict: null, delete: null });
    expect(m('a:a-amt').down).toBe('이미 일반 속성 중 맨 아래입니다');
    expect(m('a:a-cno').up).toBe('이미 식별자 중 맨 위입니다');
    expect(m('a:a-ocno').pk).toBe(FK_PK_WHY);
    expect(menuOf(data(), byKey(rows, 'a:a-cno')).find((x) => x.id === 'pk')!.label).toBe('식별자(PK)에서 빼기');
  });
  it('[BH-model-400][BH-model-411][BH-model-416] 관계 묶음 ‘새 관계’ · 관계 행(식별 전환 · 관계선 숨기기 · FK 없을 때만 FK 만들기 · 삭제)', () => {
    const rows = treeRows(data(), new Set());
    expect(ids(data(), byKey(rows, 'rgrp'))).toEqual(['newrel', 'expand', 'collapse']);
    const rel = byKey(rows, 'r:r-co');
    expect(ids(data(), rel)).toEqual(['select', 'fit', 'ident', 'hideline', 'delrel']);
    expect(menuOf(data(), rel).find((x) => x.id === 'hideline')!.why).toBeNull();
    expect(menuOf(data(), rel).find((x) => x.id === 'ident')!.label).toBe('식별로 전환');
    const miss = { ...(rel as RelRow), rel: { ...(rel as RelRow).rel, miss: '없음', kind: 'id' } };
    expect(ids(data(), miss)).toContain('mkfk');
    expect(menuOf(data(), miss).find((x) => x.id === 'ident')!.label).toBe('비식별로 전환');
  });
  it('[R-17][BH-model-386] 편집 역할 없음(hidden) = 편집 항목 숨김 · 지금 못 함 = 흐리게 + 그 이유', () => {
    const rows = treeRows(data(), new Set());
    expect(ids(data({ editWhy: 'hidden' }), byKey(rows, 'e:e-ord'))).toEqual(['select', 'fit', 'std', 'ddl', 'used', 'grid']);
    expect(ids(data({ editWhy: 'hidden' }), byKey(rows, 'rgrp'))).toEqual(['expand', 'collapse']);
    const dim = menuOf(data({ editWhy: '결재 중' }), byKey(rows, 'e:e-ord'));
    expect(dim.filter((x) => x.edit).every((x) => x.why === '결재 중')).toBe(true);
  });
  it('[BH-model-389][BH-model-390][BH-model-514] 용어 · 도메인(사전에서 보기 · 사용 엔터티 강조) · 지운 항목 · 보기 · 묶음', () => {
    const d = data({ entities: withStd(), trash: [{ grp: 'g1', label: 'x', count: '엔터티 1', at: '' }] });
    const rows = treeRows(d, new Set());
    expect(ids(d, byKey(rows, 't:고객명'))).toEqual(['dict', 'hl', 'std', 'dreq']);
    expect(ids(d, byKey(rows, 'd:명V100'))).toEqual(['dict', 'hl']);
    expect(ids(d, byKey(rows, 'x:g1'))).toEqual(['trashopen', 'trestore', 'tpurge']);
    const fold = ['expand', 'collapse'];
    expect(ids(d, byKey(rows, 'xgrp'))).toEqual(['trashopen', ...fold]);
    expect(ids(d, byKey(rows, 'vgrp'))).toEqual(['vnew', ...fold]);
    expect(ids(d, byKey(rows, 'egrp'))).toEqual(['newent', 'grid', ...fold]);
    expect(ids(d, byKey(rows, 'sgrp'))).toEqual(['dictopen', 'cand', ...fold]);
    expect(menuOf(d, byKey(rows, 'v:all')).find((x) => x.id === 'delete')!.why).toBe('전체 보기는 지울 수 없습니다');
    expect(menuOf(d, byKey(rows, 'v:v1'))[0]!.label).toBe('열기 · 보는 중');
    const p = data({ mode: 'P', cons: [{ kind: 'PK', name: 'CUST_PK', ent: 'e-cust' }], rels: [{ from: 'e-cust', to: 'e-ord', id: 'r-co', kind: 'nonid', miss: 'x' }] });
    const pr = treeRows(p, new Set());
    // 목업 3396 — 끝에 목업 표시 항목 ‘이름 규칙 다시 적용’(rule — BH-_shell-102)
    expect(ids(p, byKey(pr, 'pr:r-co'))).toEqual(['select', 'ddl', 'mkfk', 'rule']);
    expect(ids(p, byKey(pr, 'c:PK:e-cust:CUST_PK'))).toEqual(['select', 'ddl']);
    expect(ids(p, byKey(pr, 'egrp'))[0]).toBe('newent');
    expect(menuOf(p, byKey(pr, 'egrp'))[0]!.label).toBe('새 테이블');
  });
});

describe('준수율 막대(CompBar) — 목업 updateComp 459 ~ 466', () => {
  it('[BH-model-064][SC-31] (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성) 내림 · 미준수 · 예외 · 비대상', () => {
    const it0 = items();
    // 엔터티는 엔터티 용어에 연결돼야 준수(MD-54 · D-089) — 여기서는 모두 연결해 속성 식을 본다
    // 표시는 유효해야 인정(TPG6F29-R1-03 — ok = 연결 용어 id · ex = 사유 · req = 신청 문서)
    const mk = [{ s: 'ok', term: 't1' }, { s: 'ex', exReason: '외부 연계' }, { s: 'na' }] as const;
    const ents = it0.entities.map((e) => ({ ...e, term: `et-${e.id}`, attrs: e.attrs.map((a, i) => ({ ...a, ...mk[i] })) }));
    // 엔터티 3(물리명 · 용어 연결 = 준수) + 속성 5 중 비대상 0 … 고객: ok · ex · na / 주문: ok · ex
    const c = compOf({ ...it0, entities: ents }, 'Oracle');
    expect(c).toEqual({ rate: 100, bad: 0, ex: 2, na: 1, req: 0 });
    const c2 = compOf({ ...it0, entities: [{ ...it0.entities[0]!, phys: '', attrs: [{ ...it0.entities[0]!.attrs[0]!, s: 'req', reqDoc: 'REQ-1' },{ ...it0.entities[0]!.attrs[1]! }] }] }, 'Oracle');
    expect(c2).toEqual({ rate: 33, bad: 2, ex: 0, na: 0, req: 1 });
    expect(compOf({ ...it0, entities: [] }, 'Oracle').rate).toBeNull();
    // 참조 엔터티는 세지 않는다
    expect(compOf({ ...it0, entities: [{ ...it0.entities[0]!, ref: { area: 'x', id: 'y' } as never }] }, 'Oracle').rate).toBeNull();
    expect(attrBad({ ...it0.entities[0]!.attrs[0]!, s: 'comb' })).toBe(true);
  });
  it('[ST-R08][MD-54] 준수율은 산출물 준수검사와 같은 rules complianceOf — 엔터티 용어 없는 엔터티 1 + 속성 3(표준 1) → 25% · 미준수 3(F-780)', () => {
    const it0 = items();
    const A = (id: string, name: string, phys: string, s?: 'ok') => ({ ...it0.entities[0]!.attrs[0]!, id, name, phys, pk: false, ...(s ? { s, term: 't1' } : { s: undefined, term: undefined }) });
    const ent: EntitySnap = { ...it0.entities[0]!, id: 'e', name: '고객', phys: 'G16R_CUST_M', term: undefined, reqDoc: undefined, ex: undefined, attrs: [A('k1', '고객번호', 'CUST_NO', 'ok'), A('k2', '고객명', 'CUST_NM'), A('k3', '등록일자', 'REG_YMD')] };
    const one = { ...it0, entities: [ent], relations: [] };
    expect(compOf(one, 'Oracle')).toEqual({ rate: 25, bad: 3, ex: 0, na: 0, req: 0 });
    // 같은 모델 · 같은 정책(defaultCompliancePolicy) · 같은 판정 변환(toDdlExtra)으로 rules를 직접 부른 값과 같다
    const r = complianceOf({ entities: one.entities, relations: [], extra: toDdlExtra(one) } as never, complianceJudgeOf(toDdlExtra(one) as never), defaultCompliancePolicy('Oracle'));
    expect(compOf(one, 'Oracle')).toMatchObject({ rate: r.rate, bad: r.bad });
    // 엔터티 용어를 연결하면 50%(엔터티 준수)
    expect(compOf({ ...one, entities: [{ ...ent, term: 'et1' }] }, 'Oracle')).toMatchObject({ rate: 50, bad: 2 });
  });
  it('[ST-R08][MD-54] 사본 화면 — 본문 extra(snapshotExtraOf)를 산출물 judgedModel과 같은 우선순위로 병합: 문서 표시가 이기고 본문에만 있는 값은 남는다(TPG6F29-02 · 05)', () => {
    const it0 = items();
    const A = (id: string, name: string, phys: string, s?: 'ok') => ({ ...it0.entities[0]!.attrs[0]!, id, name, phys, pk: false, s, term: s ? 't1' : undefined });
    const ent: EntitySnap = { ...it0.entities[0]!, id: 'e', name: '고객', phys: 'G16R_CUST_M', term: undefined, reqDoc: undefined, ex: undefined, attrs: [A('k1', '고객번호', 'CUST_NO', 'ok'), A('k2', '고객명', 'CUST_NM')] };
    const one = { ...it0, entities: [ent], relations: [] };
    // 본문 extra에만 엔터티 term · 속성 s:'ok'(k2) — 산출물은 이것을 읽어 100%
    const base = { entities: { e: { term: 'et1' } }, attrs: { k2: { s: 'ok', term: 't2' } } };
    expect(compOf(one, 'Oracle')).toMatchObject({ rate: 33, bad: 2 });
    expect(compOf(one, 'Oracle', base)).toMatchObject({ rate: 100, bad: 0 });
    // 같은 id에 상충하는 값 — 문서 표시(k1 ok)가 본문(k1 unreg)을 이긴다, 본문에만 있는 k2 ok는 남는다
    const clash = { entities: { e: { term: 'et1' } }, attrs: { k1: { s: 'unreg' }, k2: { s: 'ok', term: 't2' } } };
    expect(compOf(one, 'Oracle', clash)).toMatchObject({ rate: 100, bad: 0 });
    // 산출물(API judgedModel = mergeDdlExtra(본문, toDdlExtra(문서)))과 같은 값
    const extra = mergeDdlExtra(clash as never, toDdlExtra(one) as never);
    const r = complianceOf({ entities: one.entities, relations: [], extra } as never, complianceJudgeOf(extra), defaultCompliancePolicy('Oracle'));
    expect(compOf(one, 'Oracle', clash)).toMatchObject({ rate: r.rate, bad: r.bad, na: r.na });
  });
  it('[MD-55] 자동 비대상(등록일시 REG_DT · 수정일시 MDFCN_DT — 표시 없음)은 분모에서 빠진다 — 결재 기록 · 산출물과 같은 0% · 미준수 1(TPG6F29-03)', () => {
    const it0 = items();
    const A = (id: string, name: string, phys: string) => ({ ...it0.entities[0]!.attrs[0]!, id, name, phys, s: undefined, term: undefined });
    const ent: EntitySnap = { ...it0.entities[0]!, id: 'e1', name: '사원정보', phys: 'TB_EMP', term: undefined, reqDoc: undefined, ex: undefined, attrs: [A('a1', '등록일시', 'REG_DT'), A('a2', '수정일시', 'MDFCN_DT')] };
    expect(compOf({ ...it0, entities: [ent], relations: [] }, 'Oracle')).toEqual({ rate: 0, bad: 1, ex: 0, na: 2, req: 0 });
    // 연결 용어 id 없는 ok 표시는 무효(stdJudge와 같은 기준) — 표시 없음과 같이 분모 제외, 산출물 · 결재 기록과 같은 값(TPG6F29-R1-03)
    const bare = { ...it0, entities: [{ ...ent, attrs: [{ ...ent.attrs[0]!, s: 'ok' as const }, ent.attrs[1]!] }], relations: [] };
    expect(compOf(bare, 'Oracle')).toEqual({ rate: 0, bad: 1, ex: 0, na: 2, req: 0 });
    const extra = toDdlExtra(bare);
    const r = complianceOf({ entities: bare.entities, relations: [], extra } as never, complianceJudgeOf(extra as never), defaultCompliancePolicy('Oracle'));
    expect(compOf(bare, 'Oracle')).toMatchObject({ rate: r.rate, bad: r.bad, na: r.na });
  });
  it('[BH-model-065] ‘미준수’ 이동은 집계와 같은 속성 판정 — 앞 엔터티의 비대상 REG_DT(표시 없음)는 건너뛰고 실제 미준수 속성이 있는 뒤 엔터티로(TPG6F29-R1-06)', () => {
    const it0 = items();
    const A = (id: string, name: string, phys: string, s?: 'ok') => ({ ...it0.entities[0]!.attrs[0]!, id, name, phys, pk: false, s, term: s ? 't1' : undefined });
    const front: EntitySnap = { ...it0.entities[0]!, id: 'e1', name: '사원정보', phys: 'TB_EMP', term: 'et1', attrs: [A('a1', '등록일시', 'REG_DT'), A('a2', '사원번호', 'EMP_NO', 'ok')] };
    const back: EntitySnap = { ...it0.entities[0]!, id: 'e2', name: '부서', phys: 'TB_DEPT', term: 'et2', attrs: [A('b1', '부서명', 'DEPT_NM')] };
    const two = { ...it0, entities: [front, back], relations: [] };
    expect(compOf(two, 'Oracle')).toMatchObject({ bad: 1, na: 1 });
    expect(firstBad(two, 'Oracle')?.id).toBe('e2');
    // 사본 본문 extra로 b1이 준수가 되면 미준수 속성이 있는 엔터티는 없다(집계와 같은 병합)
    expect(firstBad(two, 'Oracle', { attrs: { b1: { s: 'ok', term: 't9' } } })).toBeUndefined();
  });
  it('[F-787][BH-model-065] 엔터티만 미준수(MD-54 — 엔터티 용어 연결 없음)여도 ‘미준수 n’ 이동 대상 — 집계 bad와 같은 판정', () => {
    const it0 = items();
    const A = (id: string, name: string, phys: string) => ({ ...it0.entities[0]!.attrs[0]!, id, name, phys, pk: false, s: 'ok' as const, term: 't1' });
    const good: EntitySnap = { ...it0.entities[0]!, id: 'e1', name: '사원정보', phys: 'TB_EMP', term: 'et1', reqDoc: undefined, ex: undefined, attrs: [A('a1', '사원번호', 'EMP_NO')] };
    // 속성은 모두 준수 · 엔터티만 용어 연결 없음
    const entOnly: EntitySnap = { ...good, id: 'e2', name: '부서', phys: 'TB_DEPT', term: undefined, attrs: [A('b1', '부서번호', 'DEPT_NO')] };
    const two = { ...it0, entities: [good, entOnly], relations: [] };
    expect(compOf(two, 'Oracle').bad).toBe(1);
    expect(firstBad(two, 'Oracle')?.id).toBe('e2');
    // 물리명 없는 엔터티도
    expect(firstBad({ ...it0, entities: [good, { ...good, id: 'e3', name: '직급', phys: '', attrs: [A('c1', '직급코드', 'GRD_CD')] }] }, 'Oracle')?.id).toBe('e3');
    // 모두 준수면 없음
    expect(firstBad({ ...it0, entities: [good] }, 'Oracle')).toBeUndefined();
    // 토스트 갈래 — 엔터티만 미준수면 속성 미준수 없음(‘미준수 항목이 있는’), 속성 미준수면 있음(목업 jump-bad 문구)
    expect(hasBadAttr(entOnly, two, 'Oracle')).toBe(false);
    const attrBadEnt = { ...good, id: 'e4', name: '직위', attrs: [{ ...A('d1', '직위명', 'POS_NM'), s: undefined, term: undefined }] };
    expect(hasBadAttr(attrBadEnt, { ...it0, entities: [attrBadEnt] }, 'Oracle')).toBe(true);
  });
  it('[TP3017-02][BH-model-065] 이동 순서 — 첫 미준수 속성 엔터티가 먼저, 엔터티 자체 미준수는 속성 대상이 없을 때만(목업 jump-bad 2186)', () => {
    const it0 = items();
    const A = (id: string, name: string, phys: string, ok = true) => ({ ...it0.entities[0]!.attrs[0]!, id, name, phys, pk: false, s: ok ? ('ok' as const) : undefined, term: ok ? 't1' : undefined });
    const good: EntitySnap = { ...it0.entities[0]!, id: 'e1', name: '사원정보', phys: 'TB_EMP', term: 'et1', reqDoc: undefined, ex: undefined, attrs: [A('a1', '사원번호', 'EMP_NO')] };
    const entOnly: EntitySnap = { ...good, id: 'e2', name: '부서', term: undefined, attrs: [A('b1', '부서번호', 'DEPT_NO')] };
    const attrBadEnt: EntitySnap = { ...good, id: 'e3', name: '직위', attrs: [A('c1', '직위명', 'POS_NM', false)] };
    // 엔터티 자체 미준수가 앞에 있어도 속성 미준수 엔터티가 대상
    expect(firstBad({ ...it0, entities: [good, entOnly, attrBadEnt] }, 'Oracle')?.id).toBe('e3');
    // 속성 대상이 없으면 엔터티 자체 미준수가 대체 대상
    expect(firstBad({ ...it0, entities: [good, entOnly] }, 'Oracle')?.id).toBe('e2');
  });
  it('[TP3017-02][BH-model-065] 대상이 지금 보기 밖이면 전체 보기로 바꾼 뒤 가운데에(목업 focusEnt 1651)', () => {
    vi.useFakeTimers();
    try {
      const it0 = items();
      const A = (id: string, ok: boolean) => ({ ...it0.entities[0]!.attrs[0]!, id, name: '직위명', phys: 'POS_NM', pk: false, s: ok ? ('ok' as const) : undefined, term: ok ? 't1' : undefined });
      const good: EntitySnap = { ...it0.entities[0]!, id: 'e1', name: '사원정보', phys: 'TB_EMP', term: 'et1', reqDoc: undefined, ex: undefined, attrs: [A('a1', true)] };
      const bad: EntitySnap = { ...good, id: 'e3', name: '직위', attrs: [A('c1', false)] };
      const two = { ...it0, entities: [good, bad] };
      const order: string[] = [];
      const deps = (shown: boolean) => ({
        items: two,
        dbms: 'Oracle' as const,
        inView: (id: string) => (order.push(`in:${id}`), shown),
        showAll: () => order.push('all'),
        select: (id: string) => order.push(`sel:${id}`),
        center: (id: string) => order.push(`center:${id}`),
        toast: (t: string) => order.push(`toast:${t}`),
      });
      jumpBad(deps(false));
      vi.runAllTimers();
      expect(order).toEqual(['in:e3', 'all', 'sel:e3', 'toast:미준수 속성이 있는 ‘직위’으로 이동했습니다', 'center:e3']);
      order.length = 0;
      // 보기 안이면 보기를 바꾸지 않는다
      jumpBad(deps(true));
      vi.runAllTimers();
      expect(order).not.toContain('all');
      expect(order).toContain('center:e3');
      order.length = 0;
      jumpBad({ ...deps(true), items: { ...it0, entities: [good] } });
      expect(order).toEqual(['toast:미준수 항목이 없습니다']);
    } finally {
      vi.useRealTimers();
    }
  });
  it('[BH-model-065][BH-model-066] ‘미준수’ 누르면 첫 미준수 엔터티로 · 예외 · 비대상은 표준 맞추기 거르기 · 빈 영역 ‘미산정’', () => {
    const it0 = items();
    expect(firstBad(it0)?.id).toBe('e-cust');
    const onJump = vi.fn();
    render(createElement(MemoryRouter, null, createElement(CompBar, { comp: { rate: 40, bad: 3, ex: 1, na: 2, req: 0 }, areaId: 'a 1', onJump })));
    expect(screen.getByText('40%')).toBeTruthy();
    fireEvent.click(screen.getByText(/^미준수/));
    expect(onJump).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/^예외/).closest('a')!.getAttribute('href')).toBe('/standardize?f=ex&area=a%201');
    expect(screen.getByText(/^비대상/).closest('a')!.getAttribute('href')).toBe('/standardize?f=na&area=a%201');
    cleanup();
    render(createElement(MemoryRouter, null, createElement(CompBar, { comp: { rate: null, bad: 0, ex: 0, na: 0, req: 0 }, areaId: 'a1', onJump })));
    expect(screen.getByText('미산정').getAttribute('title')).toBe(NA_TITLE);
  });
});

describe('안내 띠 묶음(BannerBox) — 목업 2638 ~ 2653', () => {
  const ban = (id: string, t: string) => ({ id, el: createElement('div', { className: 'banner', id: `ban-${id}` }, createElement('div', { className: 'grow' }, t)) });
  it('[BH-model-121] 2건 이상 — 접힘(맨 위 한 줄 · 툴팁 전체 글) · [외 n건 · 이름](안내 n건 모두 펼치기) · 펼치면 [접기]', () => {
    expect(bannerToggle(['view', 'gate', 'big'], false, false)).toEqual({
      text: '외 2건 · 게이트 A · 영역 크기',
      label: '안내 3건 모두 펼치기 — 접힌 안내: 게이트 A, 영역 크기',
      title: '접힌 안내: 게이트 A · 영역 크기',
    });
    expect(bannerToggle(['a', 'b', 'c', 'd'], false, false)!.text).toBe('외 3건 · 안내 · 안내 …');
    expect(bannerToggle(['view'], true, false)).toEqual({ text: '접기', label: '안내 접기', title: '' });
    expect(bannerToggle([], false, false)).toBeNull();
    expect(bannerName('zz')).toBe('안내');
    const setOpen = vi.fn();
    const { rerender } = render(createElement(BannerBox, { banners: [ban('view', '조회 전용 긴 글'), ban('big', '영역 큼')], open: false, setOpen }));
    expect(document.querySelector('#cv-banner')!.className).toBe('cv-banner min');
    expect(document.querySelector('#ban-big')!.classList.contains('fold')).toBe(true);
    expect(document.querySelector('#ban-view .grow')!.getAttribute('title')).toBe('조회 전용 긴 글');
    fireEvent.click(screen.getByRole('button', { name: /^안내 2건 모두 펼치기/ }));
    expect(setOpen).toHaveBeenCalledWith(true);
    rerender(createElement(BannerBox, { banners: [ban('view', '조회 전용 긴 글'), ban('big', '영역 큼')], open: true, setOpen }));
    expect(document.querySelector('#ban-big')!.classList.contains('fold')).toBe(false);
    expect(document.querySelector('#ban-view .grow')!.hasAttribute('title')).toBe(false);
    expect(screen.getByRole('button', { name: '안내 접기' }).textContent).toBe('접기');
  });
  it('[BH-model-121][TPG6F09-05] DOM = 목업 구조 — 띠는 #cv-banner 바로 아래(.cv-banner.min > .banner > .grow) · 접힌 띠만 .fold · 단추 칸은 끝', () => {
    const { rerender } = render(createElement(BannerBox, { banners: [ban('view', '첫 안내 아주 긴 글'), ban('gate', '게이트'), ban('big', '영역 큼')], open: false, setOpen: () => undefined }));
    const box = document.querySelector('#cv-banner')!;
    // 목업 arrange(): box.insertBefore(b, ctl) — 띠가 상자의 직계 자식, 그 뒤에 .ban-ctl
    expect([...box.children].map((c) => c.id || c.className)).toEqual(['ban-view', 'ban-gate', 'ban-big', 'ban-ctl']);
    // 접힌 첫 띠의 글에 한 줄 규칙(model.css 111)이 걸리는 선택자
    expect(box.querySelector('.cv-banner.min > .banner > .grow')).toBe(document.querySelector('#ban-view .grow'));
    expect([...box.querySelectorAll(':scope > .banner.fold')].map((b) => b.id)).toEqual(['ban-gate', 'ban-big']);
    rerender(createElement(BannerBox, { banners: [ban('view', '첫 안내 아주 긴 글'), ban('gate', '게이트'), ban('big', '영역 큼')], open: true, setOpen: () => undefined }));
    expect(box.querySelectorAll(':scope > .banner.fold')).toHaveLength(0);
    expect(box.querySelector('.cv-banner.min > .banner > .grow')).toBeNull();
    expect(box.querySelectorAll(':scope > .banner > .grow')).toHaveLength(3);
  });
  it('[BH-model-122] 1건 — 잘리지 않으면 단추 없음 · 잘리면 [자세히](안내 자세히 보기) · 띠 없으면 아무것도 그리지 않음', () => {
    expect(bannerToggle(['view'], false, false)).toBeNull();
    expect(bannerToggle(['view'], false, true)).toEqual({ text: '자세히', label: '안내 자세히 보기', title: '' });
    render(createElement(BannerBox, { banners: [ban('view', '한 줄')], open: false, setOpen: () => undefined }));
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    const { container } = render(createElement(BannerBox, { banners: [], open: false, setOpen: () => undefined }));
    expect(container.innerHTML).toBe('');
  });
});

describe('가져오기 취소 — ‘가져온 그대로 · 지움’ 목록(pristineOf · 서버 undoRemoveSet과 같은 기준)', () => {
  const at = (id: string, imp: string | null = 'b1') => ({ id, imp });
  const ent = (id: string, name: string, attrs: Array<{ id: string; imp: string | null }>) => ({ id, name, attrs });
  const E = (itemId: string, entityId?: string) => ({ itemId, name: itemId, by: 'u', byName: 'u', at: '2026-12-09T00:00:00Z', removed: false, ...(entityId ? { entityId } : {}) });
  const imported = [ent('e1', '고객', [at('a11'), at('a12')]), ent('e2', '주문', [at('a21')]), ent('e3', '상품', [at('a31'), at('ax', null)]), ent('e4', '배송', [at('a41')])];
  it('[BH-model-518][TPG6F09-03] 속성만 고친 엔터티 → 지움 목록에 없음(entityId 있음 · 없음 둘 다) · 엔터티를 고침 · 가져오기 밖 속성이 붙음도 남김', () => {
    // 옛 응답(entityId 없음) — 속성 id로 엔터티를 찾는다
    expect(pristineOf(imported, [E('a12')], 'b1').map((x) => x.id)).toEqual(['e2', 'e4']);
    // G6F20 계약(entityId) — 그 값으로 묶는다
    expect(pristineOf(imported, [E('a21', 'e2')], 'b1').map((x) => x.id)).toEqual(['e1', 'e4']);
    // 엔터티 자체를 고침
    expect(pristineOf(imported, [E('e4', 'e4')], 'b1').map((x) => x.id)).toEqual(['e1', 'e2']);
    // 아무것도 안 고침 — e3은 가져오기 밖에서 더한 속성(ax)이 있어 서버가 남긴다(TP2403b-05)
    expect(pristineOf(imported, [], 'b1').map((x) => x.id)).toEqual(['e1', 'e2', 'e4']);
  });
});

describe('예시 화면(demoOf) — 목업 274 · 315', () => {
  it('[BH-model-434][MS-model-4] ?state=resolved | applied 만 예시 · 편집 시도 문구', () => {
    expect(demoOf('?state=resolved')).toBe('resolved');
    expect(demoOf('?area=a1&state=applied')).toBe('applied');
    expect(demoOf('?state=review')).toBeNull();
    expect(demoOf('')).toBeNull();
    expect(DEMO_RO).toBe('예시 화면은 조회 전용입니다 — 저장·확정 신청이 되지 않습니다. 실제 작업은 메뉴의 업무 영역에서 하세요');
  });
});
