import { describe, expect, it } from 'vitest';
import type { MoveAreaState } from '@neodb/domain';
import { addEntity, addRelation, createDoc } from '@neodb/model-doc';
import { moveImpact, refFollowsNow, type MoveDocItems } from '../../src/model-cross-area/move-impact.js';
import { docItemsOf, moveDenyError, parseMoveBody } from '../../src/model-cross-area/cross-area.service.js';

const SRC = '11111111-1111-4111-8111-111111111111', TGT = '22222222-2222-4222-8222-222222222222';
const st = (areaId: string, name: string, o: Partial<MoveAreaState> = {}): MoveAreaState => ({ areaId, name, systemCode: 'ERP', canEdit: true, archived: false, lock: 'edit', workDone: false, ...o });
const ent = (id: string, name: string, attrs: string[] = [], ref: MoveDocItems['entities'][number]['ref'] = null) => ({ id, name, phys: id.toUpperCase(), attrs: attrs.map((a) => ({ id: a, name: a })), ref });

/** 원본: 사원(E) — 부서(D) 부모, 사원 자기 참조(상사), 이력(H)이 사원의 자식 */
const src: MoveDocItems = {
  entities: [ent('E', '사원', ['e1', 'e_d', 'e_mgr']), ent('D', '부서', ['d1']), ent('H', '사원이력', ['h1', 'h_e'])],
  relations: [
    { id: 'r1', from: 'D', to: 'E', fk: [{ child: 'e_d', parent: 'd1' }] },
    { id: 'r2', from: 'E', to: 'E', fk: [{ child: 'e_mgr', parent: 'e1' }] },
    { id: 'r3', from: 'E', to: 'H', fk: [{ child: 'h_e', parent: 'e1' }] },
    { id: 'r4', from: 'D', to: 'H', fk: [] },
  ],
};

describe('엔터티 옮기기 — 영향 목록(moveImpact)', () => {
  it('속성 수 · 자기 참조 · 끊기는 관계 · 일반 속성으로 남는 FK 속성(자식 쪽) · 대상 참조 사본 · 따라감 / 다음 버전', () => {
    const tgt: MoveDocItems = { entities: [ent('X', '사원(참조)', [], { area: SRC, id: 'E' })], relations: [] };
    const refDoc = (id: string): MoveDocItems => ({ entities: [ent(`r_${id}`, '사원', [], { area: SRC, id: 'E' })], relations: [] });
    const r = moveImpact({
      srcAreaId: SRC, src, entityId: 'E', toAreaId: TGT, tgt,
      others: [
        { state: st('a3', '회계'), items: refDoc('a3') },
        { state: st('a4', '급여', { lock: 'review' }), items: refDoc('a4') },
        { state: st('a5', '근태', { workDone: true }), items: refDoc('a5') },
        { state: st('a6', '교육'), items: { entities: [ent('Z', '무관')], relations: [] } },
        { state: st('a7', '복리', { lock: 'confirmed' }), items: refDoc('a7') },
        { state: st('a8', '없음'), items: null },
        { state: st(TGT, '대상'), items: refDoc('t') },
      ],
    });
    expect(r).toEqual({
      to: TGT, attrs: 3, selfRelations: 1,
      cutRelations: [{ relId: 'r1', from: { id: 'D', name: '부서' }, to: { id: 'E', name: '사원' } }, { relId: 'r3', from: { id: 'E', name: '사원' }, to: { id: 'H', name: '사원이력' } }],
      fkToPlain: [{ entityId: 'E', entityName: '사원', attrId: 'e_d', attrName: 'e_d' }, { entityId: 'H', entityName: '사원이력', attrId: 'h_e', attrName: 'h_e' }],
      targetRef: { entityId: 'X' },
      refsFollow: [{ areaId: 'a3', name: '회계' }],
      refsLater: [{ areaId: 'a5', name: '근태' }, { areaId: 'a4', name: '급여' }, { areaId: 'a7', name: '복리' }],
    });
  });

  it('관계 없음 · 대상 문서 없음 — 빈 목록, 대상 참조 사본 없음. 원본에 없는 엔터티는 던진다', () => {
    const lone: MoveDocItems = { entities: [ent('L', '단독', ['l1'])], relations: [] };
    expect(moveImpact({ srcAreaId: SRC, src: lone, entityId: 'L', toAreaId: TGT, tgt: null, others: [] }))
      .toEqual({ to: TGT, attrs: 1, selfRelations: 0, cutRelations: [], fkToPlain: [], targetRef: null, refsFollow: [], refsLater: [] });
    expect(() => moveImpact({ srcAreaId: SRC, src: lone, entityId: 'nope', toAreaId: TGT, tgt: null, others: [] })).toThrow(/엔터티가 없습니다/);
  });

  it('따라감 판정 — 작업 중이고 작업 완료 · 사용 중지가 아닐 때만', () => {
    expect(refFollowsNow(st('a', 'a'))).toBe(true);
    expect(refFollowsNow(st('a', 'a', { archived: true }))).toBe(false);
    expect(refFollowsNow(st('a', 'a', { lock: 'review' }))).toBe(false);
    expect(refFollowsNow(st('a', 'a', { workDone: true }))).toBe(false);
  });

  it('문서 → 계산 입력(docItemsOf) — 살아 있는 엔터티 · 관계 · 참조 표시', () => {
    const doc = createDoc({ systemCode: 'ERP', area: SRC, ver: 1 });
    const p = addEntity(doc, { name: '부서', phys: 'DEPT', attrs: [{ name: '부서코드', phys: 'DEPT_CD', type: 'VARCHAR2', len: 5, pk: true, nn: true }] });
    const c = addEntity(doc, { name: '사원', phys: 'EMP', attrs: [{ name: '사번', phys: 'EMP_NO', type: 'VARCHAR2', len: 5, pk: true, nn: true }] });
    addRelation(doc, { from: p, to: c, kind: 'nonid' });
    const it2 = docItemsOf(doc);
    expect(it2.entities.map((e) => [e.name, e.attrs.length, e.ref]).sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'ko'))).toEqual([['부서', 1, null], ['사원', 1, null]]);
    expect(it2.relations).toEqual([{ id: expect.any(String), from: p, to: c, fk: [] }]);
  });
});

describe('엔터티 옮기기 — 본문 · 거절 오류', () => {
  it('본문 — to(uuid) · baseSeq(정수 ≥ 0) 필수, 모르는 칸 400', () => {
    expect(parseMoveBody({ to: TGT.toUpperCase(), baseSeq: 0 })).toEqual({ to: TGT, baseSeq: 0 });
    const code = (b: unknown) => { try { parseMoveBody(b); return 'ok'; } catch (e) { const r = (e as { getResponse(): { code: string; field?: string } }).getResponse(); return `${r.code}:${r.field ?? ''}`; } };
    expect(code(null)).toBe('VALIDATION_MALFORMED:');
    expect(code({ to: TGT, baseSeq: 1, x: 1 })).toBe('VALIDATION_MALFORMED:x');
    expect(code({ baseSeq: 1 })).toBe('VALIDATION_REQUIRED_INPUT:to');
    expect(code({ to: 'abc', baseSeq: 1 })).toBe('VALIDATION_FORMAT:to');
    expect(code({ to: TGT })).toBe('VALIDATION_REQUIRED_INPUT:baseSeq');
    expect(code({ to: TGT, baseSeq: -1 })).toBe('VALIDATION_FORMAT:baseSeq');
    expect(code({ to: TGT, baseSeq: 1.5 })).toBe('VALIDATION_FORMAT:baseSeq');
  });

  it('거절 이유 → 계약 오류 코드 · 상태 · detail(reason · side · areaId · msg)', () => {
    const cases = [
      ['not_found', 404, 'NOT_FOUND'], ['same_area', 400, 'VALIDATION_FORMAT'], ['other_system', 400, 'VALIDATION_FORMAT'], ['no_edit', 403, 'FORBIDDEN'],
      ['review', 409, 'LOCK_HELD'], ['confirmed', 409, 'CONFLICT_STATE'], ['work_done', 409, 'CONFLICT_STATE'], ['archived', 409, 'CONFLICT_STATE'],
      ['ref_entity', 409, 'CONFLICT_STATE'], ['source_unsaved', 409, 'CONFLICT_STALE_REVISION'],
    ] as const;
    for (const [reason, status, code] of cases) {
      const e = moveDenyError(reason, 'target', TGT, '이유');
      expect(e.getStatus(), reason).toBe(status);
      expect(e.getResponse(), reason).toMatchObject({ code, detail: { reason, side: 'target', areaId: TGT, msg: '이유' } });
    }
  });
});
