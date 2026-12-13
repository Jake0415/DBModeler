// @vitest-environment jsdom
// T-P2-G6F02 모델 검증 · 확정 — 표준 판정 연결(서버 판정 투영 → judge) · ‘막음’ 문구 · 코드별 제목 · [예외…] · [입력] · [관계 열기] · 엑셀 ·
// 확정 신청 [확정 신청] aria-disabled · 참조자 · 연결된 용어 신청 · 담당 수 알림 · 결재선 공백 문구 · 머리 #b-review · PK 필수 자동 켜기
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import * as Y from 'yjs';
import type { ModelCheckItem } from '@neodb/domain';
import { addEntity, addRelation, liveItems, transactAtomic } from '@neodb/model-doc';
import { meOf } from './fixtures';
import { renderConfirm } from './modelConfirmHarness';
import { AREA, fakeVersions, modelDoc, sentOf, type FakeVersions } from './modelVersionsServer';
import type { Responder } from './render';
import type { ConfirmEditHost, ModelConfirmHost } from '../src/pages/model-confirm/types';
import { JUDGE_IDLE_MS, judgeBehind, judgeMapOf, judgeStateOf, overlayDoc, type JudgeList, type JudgeRow } from '../src/pages/model-confirm/stdJudgePort';
import { DEFAULT_POLICY, modelCheck } from '../src/pages/model-confirm/modelCheckPort';
import { checkFileName, checkSheet, codeBlocks, remainingStd, reviewHead, rowAct, stdHref, stdOfDoc } from '../src/pages/model-confirm/checkView';
import { colName, crc32, xlsxBytes } from '../src/pages/model-confirm/xlsxLite';
import { AUTO_FIX, fixPkNn, pkNnOff, recordException, saveDesc } from '../src/pages/model-confirm/checkWrites';
import { buttonView, gapText, reqEnded, reqEndedText, reqLinks, submitOkText, submitOutcome, T } from '../src/pages/model-confirm/confirmRules';
import { createUndo } from '../src/pages/model/edits';
import { ReviewStat } from '../src/pages/model-confirm/ReviewStat';
import type { ConfirmCtl } from '../src/pages/model-confirm/useConfirmCtl';
import { lockReasonOf } from '../src/pages/model-confirm/host';

afterEach(() => cleanup());
beforeAll(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  HTMLAnchorElement.prototype.click = vi.fn();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const toastText = () => [...document.querySelectorAll('#toasts [role]')].map((t) => t.textContent ?? '').join(' | ');
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

/** 시험 문서 — 고객(표준이 아닌 속성 · 물리명 없는 속성 · PK 필수 꺼짐) · 가맹점(엔터티 용어 신청 중) · 배송(정의 없음) + FK 없는 관계 */
function docOf(): Y.Doc {
  const d = new Y.Doc();
  transactAtomic(d, (w) => {
    addEntity(w, {
      id: 'e1', name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보',
      attrs: [
        { id: 'a1', name: '고객가나다라', phys: 'CUST_GNDR', type: 'V', len: 10, desc: '표준이 아닌 시험 속성' },
        { id: 'a2', name: '고객명', phys: '', type: 'V', len: 100, desc: '고객의 이름 시험 설명', s: 'unreg' },
        { id: 'a3', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: false, desc: '고객을 구별하는 번호' },
      ],
    });
    addEntity(w, { id: 'e2', name: '가맹점', phys: '', desc: '가맹점 정보 시험 설명', reqDoc: 'AP-REQ-1', attrs: [{ id: 'b1', name: '가맹번호', phys: 'MRC_NO', type: 'V', len: 10, pk: true, nn: true, desc: '가맹점을 구별하는 번호' }] });
    addEntity(w, { id: 'e3', name: '배송', phys: 'SHIP', desc: '', attrs: [{ id: 'c1', name: '배송번호', phys: 'SHIP_NO', type: 'V', len: 10, pk: true, nn: true, desc: '배송을 구별하는 번호' }] });
    addRelation(w, { id: 'r1', from: 'e1', to: 'e3', kind: 'nonid', name: '배송하다', card: '0n', opt: 'may', fk: [] });
  });
  return d;
}
const ROWS: JudgeRow[] = [
  { itemId: 'a1', kind: 'attr', entityId: 'e1', st: 'unreg', code: 'W-UNREG', cand: '가나다라', s: 'unreg', gone: false, xt: null },
  { itemId: 'a2', kind: 'attr', entityId: 'e1', st: 'unreg', code: 'W-CAND', cand: '명', s: 'unreg', gone: false, xt: '표준 외 타입' },
  { itemId: 'a3', kind: 'attr', entityId: 'e1', st: 'ok', code: 'OK', cand: null, s: 'ok', gone: false, xt: null },
  { itemId: 'e2', kind: 'entity', entityId: 'e2', st: 'comb', code: 'E-NAME', cand: null, s: 'comb', gone: false, xt: null },
];
const list = (o: Partial<JudgeList['head']> = {}, rows = ROWS): JudgeList => ({ head: { state: 'fresh', basis: { srcSeq: 200 }, stale: false, ...o }, items: rows, nextCursor: null });

describe('표준 판정 입력 — 서버 판정 투영 → StdJudgeMap(G6F02 · 조정자 판정)', () => {
  it('[BH-model-326][BH-model-496] 투영 행 → byEnt · entities, W-UNREG 단어는 cand로 넘기지 않음 · 승인 대기 단어 · xt는 넘김', () => {
    const m = judgeMapOf(ROWS);
    expect(m.byEnt!['e1']!['a1']).toEqual({ s: 'unreg' });
    expect(m.byEnt!['e1']!['a2']).toEqual({ s: 'unreg', cand: '명', xt: '표준 외 타입' });
    expect(m.entities['e2']).toEqual({ req: false });
    expect(judgeMapOf([{ ...ROWS[0]!, gone: true }]).attrs['a1']).toEqual({ s: 'unreg', gone: true });
  });
  it('[BH-model-327][BH-model-338] 문서 표시 즉시 반영 — s = ex + 사유 → 예외 · 사유 없으면 투영 그대로 · na · 엔터티 reqDoc → 신청 중 / req + reqDoc는 덮지 않고 투영 판정 그대로(TPG6F02-01)', () => {
    const d = docOf();
    const items = liveItems(d);
    const m = overlayDoc(judgeMapOf(ROWS), items);
    expect(m.entities['e2']).toEqual({ req: true });
    expect(m.byEnt!['e1']!['a1']).toEqual({ s: 'unreg' });
    transactAtomic(d, (w) => {
      const at = (w.getMap('entities').get('e1') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>;
      at.get('a1')!.set('s', 'ex');
      at.get('a1')!.set('exReason', '외부 연계');
      at.get('a2')!.set('s', 'na');
      at.get('a3')!.set('s', 'req');
      at.get('a3')!.set('reqDoc', 'AP-1');
    });
    const m2 = overlayDoc(judgeMapOf(ROWS), liveItems(d));
    expect(m2.byEnt!['e1']).toEqual({ a1: { s: 'ex' }, a2: { s: 'na' }, a3: { s: 'ok' } });
    expect(m2.attrs['a1']).toEqual({ s: 'ex' });
  });
  it('투영이 따라오지 못했나 — 만드는 중 · 세대 대기 · 원본 순번 < 저장 순번이면 다시 읽음', () => {
    expect(judgeBehind(null, 5)).toBe(false);
    expect(judgeBehind(list({ state: 'building' }), 5)).toBe(true);
    expect(judgeBehind(list({ stale: true }), 5)).toBe(true);
    expect(judgeBehind(list({ basis: { srcSeq: 3 } }), 5)).toBe(true);
    expect(judgeBehind(list({ basis: { srcSeq: 9 } }), 5)).toBe(false);
  });
  it('[F-1280] 판정 상태가 ‘기다림(pending)’이면 언제나 다시 읽는다 — 원본 순번이 비어 있는 fresh 투영도(다시 읽지 않으면 [확정 신청 계속]이 계속 흐림)', () => {
    for (const l of [list({ basis: null }), list({ basis: { srcSeq: null } }), list({ basis: { srcSeq: 3 } }), list({ state: 'stale' })]) {
      expect(judgeStateOf(l, 5)).toBe('pending');
      expect(judgeBehind(l, 5)).toBe(true);
    }
    expect(judgeStateOf(list({ basis: { srcSeq: 9 } }), 5)).toBe('ready');
    expect(judgeBehind(list({ basis: { srcSeq: 9 } }), 5)).toBe(false);
  });
  it('[BH-model-330][BH-model-338][BH-model-453] judge가 들어가면 표준 항목(attrStd · entPhys ‘엔터티 용어 신청 중’), 없으면 표준 항목 없음', () => {
    const items = liveItems(docOf());
    const judge = overlayDoc(judgeMapOf(ROWS), items);
    const r = modelCheck({ areaId: AREA, ver: 4, items, judge })!;
    expect(r.filter((x) => x.grp === 'std').map((x) => [x.code, x.en, x.a, x.msg])).toEqual([
      ['attrStd', '고객', '고객가나다라', '미등록 단어'],
      ['attrStd', '고객', '고객명', '단어 ‘명’ 승인 대기'],
      ['xtype', '고객', '고객명', expect.stringContaining('표준 외 타입')],
      ['entPhys', '가맹점', null, '엔터티 용어 신청 중'],
    ]);
    expect(modelCheck({ areaId: AREA, ver: 4, items })!.some((x) => x.grp === 'std')).toBe(false);
    expect(DEFAULT_POLICY.modelInput!.minLen).toBe(5);
  });
});

describe('문서에만 있는 항목 — 엑셀 불일치 · FK 후보(목업 modelCheck 2040 · 2056줄)', () => {
  const docX = (): Y.Doc => {
    const d = new Y.Doc();
    transactAtomic(d, (w) => {
      addEntity(w, { id: 'p', name: '고객', phys: 'CUST', desc: '고객 정보를 관리한다', attrs: [{ id: 'p1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호' }] });
      addEntity(w, { id: 'o', name: '주문', phys: 'ORD', desc: '주문 정보를 관리한다', xDiff: { n: ['주문서'], d: ['주문 정보 테이블'] }, attrs: [{ id: 'o1', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 12, pk: true, nn: true, desc: '주문을 구별하는 번호' }] });
      addEntity(w, {
        id: 'w', name: '창고', phys: 'WH', desc: '창고 정보를 관리한다',
        attrs: [
          { id: 'w1', name: '창고번호', phys: 'WH_NO', type: 'V', len: 10, pk: true, nn: true, desc: '창고를 구별하는 번호' },
          { id: 'w2', name: '관리고객번호', phys: 'CUST_NO', type: 'V', len: 10, desc: '관리하는 고객의 번호', fkCand: { table: 'CUST', column: 'CUST_NO' } },
        ],
      });
    });
    return d;
  };
  it('[BH-model-490] 엔터티 xDiff — 이름 · 설명 묶음 경고 ‘엔터티명 <다른 이름> · 설명 <n>가지 — 엑셀 행마다 달랐음’', () => {
    const L = modelCheck({ areaId: AREA, ver: 4, items: liveItems(docX()) })!;
    expect(L.filter((x) => x.code === 'xDiff')).toEqual([{ grp: 'name', code: 'xDiff', lvl: 'warn', e: 'o', en: '주문', ai: null, a: null, msg: '엔터티명 주문서 · 설명 1가지 — 엑셀 행마다 달랐음' }]);
  });
  it('[BH-model-451] 관계 없는 FK 후보 컬럼 — 구조 묶음 경고 ‘참조 <표>.<컬럼> — 관계가 없어 FK가 아님’ · 그 컬럼이 관계의 FK가 되면 사라짐', () => {
    const d = docX();
    const L = modelCheck({ areaId: AREA, ver: 4, items: liveItems(d) })!;
    expect(L.filter((x) => x.code === 'fkCand')).toEqual([{ grp: 'struct', code: 'fkCand', lvl: 'warn', e: 'w', en: '창고', ai: 'w2', a: '관리고객번호', msg: '참조 CUST.CUST_NO — 관계가 없어 FK가 아님' }]);
    transactAtomic(d, (w) => addRelation(w, { id: 'r', from: 'p', to: 'w', kind: 'nonid', name: '관리하다', card: '0n', opt: 'may', fk: [{ child: 'w2', parent: 'p1' }] }));
    expect(modelCheck({ areaId: AREA, ver: 4, items: liveItems(d) })!.some((x) => x.code === 'fkCand')).toBe(false);
  });
});

describe('검증 패널 그리기 판정(checkView — 목업 drawCheck)', () => {
  const items = (): ModelCheckItem[] => modelCheck({ areaId: AREA, ver: 4, items: liveItems(docOf()), judge: overlayDoc(judgeMapOf(ROWS), liveItems(docOf())) })!;
  it('[BH-model-451][BH-model-465] 코드 블록 — 막음 코드 먼저 · 고정 순서 · 등급 거르기 · 50행까지', () => {
    const b = codeBlocks(items(), 'struct', 'all');
    expect(b.map((x) => [x.code, x.lvl])).toEqual([
      ['pkNn', 'block'],
      ['fkMiss', 'block'],
      ['phys', 'warn'],
      ['noRel', 'warn'],
    ]);
    expect(b[0]!.name).toBe('PK 필수 꺼짐');
    expect(codeBlocks(items(), 'struct', 'warn').map((x) => x.code)).toEqual(['phys', 'noRel']);
    const many: ModelCheckItem[] = Array.from({ length: 60 }, (_, i) => ({ grp: 'struct', code: 'zzz', lvl: 'warn', e: `e${i}`, en: `E${i}`, a: null, ai: null, msg: 'm' }));
    const z = codeBlocks(many, 'struct', 'all')[0]!;
    expect([z.name, z.total, z.rows.length]).toEqual(['zzz', 60, 50]);
  });
  it('[BH-model-336][BH-model-344][BH-model-345][BH-model-453][BH-model-465] 행 동작 — [고치기](+[예외…]) · [입력] · [맞추기](+미등록 [예외…]) · [관계 열기] · 조회 전용은 [입력] · [예외…] 없음', () => {
    const L = items();
    const by = (code: string, a?: string) => L.find((x) => x.code === code && (a === undefined || x.a === a))!;
    const sOf = stdOfDoc(liveItems(docOf()));
    const o = { areaId: AREA, ro: false, sOf };
    expect(rowAct(by('attrStd', '고객가나다라'), o)).toEqual({ fix: { label: '고치기', href: `/standardize?area=${AREA}&f=todo&e=e1&a=a1` }, ex: true, input: false, rel: null });
    expect(rowAct(by('entPhys'), o)).toMatchObject({ fix: { label: '고치기', href: `/standardize?area=${AREA}&f=todo&e=e2` }, ex: false });
    expect(rowAct(by('phys', '고객명'), o)).toEqual({ fix: { label: '맞추기', href: `/standardize?area=${AREA}&f=todo&e=e1&a=a2` }, ex: true, input: false, rel: null });
    expect(rowAct(by('entDef'), o)).toMatchObject({ input: true, fix: null });
    expect(rowAct(by('fkMiss'), o)).toMatchObject({ rel: 'r1' });
    expect(rowAct(by('noRel'), o)).toEqual({ fix: null, ex: false, input: false, rel: null });
    expect(rowAct({ ...by('noRel'), e: null }, o).fix).toBeNull();
    const ro = { ...o, ro: true };
    expect(rowAct(by('attrStd', '고객가나다라'), ro).ex).toBe(false);
    expect(rowAct(by('entDef'), ro).input).toBe(false);
    expect(stdHref(AREA)).toBe(`/standardize?area=${AREA}&f=todo`);
  });
  it('[BH-model-525] 머리 — 신청 전 풀 것 = 막음 + 물리 반영 대기 · 경고는 동기화 경고 제외 / 예외 뒤 남은 미준수 / 엑셀 이름 · 표', () => {
    const L: ModelCheckItem[] = [
      { grp: 'struct', code: 'noPk', lvl: 'block', e: 'e', en: 'E', a: null, ai: null, msg: 'm' },
      { grp: 'sync', code: 'syncPend', lvl: 'warn', e: 'e', en: 'E', a: 'A', ai: 'a', msg: 'm' },
      { grp: 'name', code: 'nameDup', lvl: 'warn', e: 'e', en: 'E', a: 'A', ai: 'a', msg: 'm' },
    ];
    expect(reviewHead(L)).toEqual({ todo: 2, sync: 1, warn: 1 });
    expect(remainingStd(items(), 'e1', 'a1')).toBe(3);
    expect(checkFileName('통합ERP', '인사 · 급여 관리', 3)).toBe('통합ERP_인사_급여_관리_모델검증_v3.xlsx');
    expect(checkSheet(L)[0]).toEqual(['묶음', '등급', '검사 항목', '대상', '내용']);
    expect(checkSheet(L)[2]).toEqual(['논리 · 물리 동기화', '경고', '물리에 반영 대기', 'E.A', 'm']);
  });
});

describe('xlsx 쓰기(xlsxLite)', () => {
  it('[BH-model-333] ZIP 머리 · CRC32 · 열 이름 · 셀 글자 이스케이프', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect([colName(0), colName(25), colName(26), colName(27)]).toEqual(['A', 'Z', 'AA', 'AB']);
    const b = xlsxBytes('모델 검증', [['a<b', 'x&y\u0001']]);
    expect([...b.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const txt = new TextDecoder().decode(b);
    expect(txt).toContain('a&lt;b');
    expect(txt).toContain('x&amp;y</t>');
    expect(txt).toContain('xl/worksheets/sheet1.xml');
  });
});

describe('문서 쓰기(checkWrites)', () => {
  it('[BH-model-327][BH-model-328] 예외 기록 — 이름으로 다시 찾아 s = ex · 사유 · 후보 지움 / 못 찾으면 null · 되돌리기 대상(LOCAL)', () => {
    const d = docOf();
    const um = createUndo(d);
    expect(recordException(d, 'e1', '고객가나다라', '  외부 연계  ')).toBe('a1');
    const a = liveItems(d).entities[0]!.attrs.find((x) => x.id === 'a1')!;
    expect([a.s, a.exReason]).toEqual(['ex', '외부 연계']);
    expect(um.undoStack.length).toBe(1);
    expect(recordException(d, 'e1', '없는이름', '사유')).toBeNull();
    expect(recordException(d, 'e9', '고객가나다라', '사유')).toBeNull();
  });
  it('[BH-model-449][BH-model-453] 정의 · 설명 저장 / [BH-model-466] PK 필수 자동 켜기는 되돌리기에 들어가지 않음', () => {
    const d = docOf();
    const um = createUndo(d);
    expect(saveDesc(d, 'e3', null, '배송 정보를 관리한다')).toBe(true);
    expect(saveDesc(d, 'e1', 'a1', '새 설명 문장입니다')).toBe(true);
    expect(liveItems(d).entities.find((x) => x.id === 'e3')!.desc).toBe('배송 정보를 관리한다');
    const before = um.undoStack.length;
    const off = pkNnOff(liveItems(d));
    expect(off).toEqual([{ e: 'e1', a: 'a3' }]);
    expect(fixPkNn(d, [...off, { e: 'e1', a: 'a1' }, { e: 'e9', a: 'x' }])).toBe(1);
    expect(pkNnOff(liveItems(d))).toEqual([]);
    expect(um.undoStack.length).toBe(before);
    expect(AUTO_FIX.tab).toBe('auto-fix');
    expect(pkNnOff(null)).toEqual([]);
  });
});

describe('확정 신청 판정 — 문구(confirmRules)', () => {
  it('[BH-model-357] 알림 ‘1단계 담당 n명에게’ · 모르면 ‘담당에게’', () => {
    expect(submitOkText('AP-1', 2)).toBe('확정 신청 AP-1 — 1단계 담당 2명에게 알렸습니다. 결재가 끝날 때까지 이 업무 영역은 조회 전용입니다');
    expect(submitOkText('AP-1', null)).toContain('1단계 담당에게 알렸습니다');
  });
  it('[BH-model-363] 결재선 공백 — 서버 CONFLICT_STATE detail.gaps → ‘<시스템> 모델을 처리할 <단계> 담당자가 없습니다 …’', () => {
    expect(gapText('통합ERP', ['da'])).toBe('통합ERP 모델을 처리할 DA 승인 담당자가 없습니다 — 신청하면 결재가 멈춥니다. Admin에게 담당 지정을 요청하세요');
    const r = submitOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구', detail: { gaps: ['da'] } } as never }, { systemName: '통합ERP' });
    expect(r).toMatchObject({ kind: 'toast', text: gapText('통합ERP', ['da']) });
    const r2 = submitOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구' } as never });
    expect(r2).toMatchObject({ kind: 'toast', text: '서버 문구', refetch: true });
  });
  it('[BH-model-351][BH-model-361] 연결된 용어 신청 — s = req + reqDoc 속성 · 반려 · 회수만 끝남(모르는 문서는 세지 않음)', () => {
    const L = reqLinks({ entities: [{ id: 'e1', name: '고객', attrs: [{ id: 'a1', name: '고객지비', s: 'req', reqDoc: 'AP-9' }, { id: 'a2', name: '고객명', s: 'ok' }] }, { id: 'e9', name: '참조', ref: {}, attrs: [{ id: 'x', name: 'x', s: 'req', reqDoc: 'AP-8' }] }] });
    expect(L).toEqual([{ key: '고객.고객지비', docId: 'AP-9', e: 'e1', a: 'a1', name: '고객지비' }]);
    const it9 = [{ kind: 'term', name: '고객지비', status: 'pending' }];
    expect(reqEnded(L, () => ({ step: 'withdrawn', items: it9 }))).toEqual(['고객.고객지비(AP-9 회수됨)']);
    expect(reqEnded(L, () => ({ step: 'rejected', items: it9 }))).toEqual(['고객.고객지비(AP-9 반려됨)']);
    expect(reqEnded(L, () => ({ step: 'withdrawn' }))).toEqual([]);
    expect(reqEnded(L, () => ({ step: 'da', items: it9 }))).toEqual([]);
    expect(reqEnded(L, () => null)).toEqual([]);
    expect(reqEndedText(['고객.고객지비'])).toBe('용어 신청이 반려·회수된 속성 1건이 있습니다(고객.고객지비) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요');
    expect(reqLinks(null)).toEqual([]);
  });
  it('[BH-model-057][R-17][F-858] 신청 역할 없음 — 머리 버튼 숨김(D-092 덧붙임 5)', () => {
    const v = buttonView({
      access: { state: 'hidden' }, demo: false, entityCount: 1, flowbandPrimary: false, reviewMine: null, block: 0,
      save: { serverSeq: 1, unsaved: null, localCopies: 0, syncPending: 0, offline: false },
      cur: { ver: 4, state: 'edit', rev: 1 } as never, view: { kind: 'work' },
    });
    expect(v).toEqual({ kind: 'hidden' });
  });
});

/* ---------- 부품 — 꽂는 자리 fixture ---------- */
function judgeServer(f: { rows?: JudgeRow[]; cc?: boolean; docs?: Record<string, string>; fail?: boolean } = {}): Responder {
  return async (url) => {
    const u = new URL(url, 'http://x');
    if (u.pathname === `/api/v1/areas/${AREA}/versions/4/std-align`) return f.fail ? { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } } : { status: 200, body: list({}, f.rows ?? ROWS) };
    if (u.pathname === `/api/v1/areas/${AREA}/cc-candidates`)
      return { status: 200, body: { items: [{ id: 'town', name: '시험 기관 담당자', roles: ['owner'] }, { id: 'tda', name: '시험 DA', roles: ['da'] }, { id: 'tmod', name: '시험 모델러', roles: ['modeler'] }], defaultIds: ['town'] } };
    const m = /^\/api\/v1\/approvals\/([^/]+)$/.exec(u.pathname);
    if (m && f.docs?.[m[1]!]) return { status: 200, body: modelDoc({ id: m[1]!, step: f.docs[m[1]!] as never, items: [{ kind: 'term', name: '고객지비', status: 'pending' }] as never }) };
    return { status: 404, body: { code: 'NOT_FOUND', message: 'x' } };
  };
}
const editOf = (d: Y.Doc, o: Partial<ConfirmEditHost> = {}): ConfirmEditHost => ({ doc: d, guard: () => true, writable: () => true, edited: vi.fn(), ...o });
async function openCheck(f: FakeVersions, host: Partial<ModelConfirmHost>) {
  renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host });
  await settle();
  fireEvent.click(screen.getByText('모델 검증 열기'));
  await waitFor(() => expect($('#pn-check')).not.toBeNull());
}

describe('모델 검증 패널 — 표준 판정 · 코드별 제목 · 행 동작(G6F02)', () => {
  it('[BH-model-330][BH-model-326][BH-model-345][BH-model-348][BH-model-338] 투영 판정 → 표준 묶음 행 · 코드 표 · [예외…] 창(사유 비면 비활성 · 취소 · Esc) · ‘표준 맞추기에서 한꺼번에’', async () => {
    const d = docOf();
    const f = fakeVersions(meOf('tmod'), {}, judgeServer());
    await openCheck(f, { items: liveItems(d), edit: editOf(d) });
    await waitFor(() => expect($('details[data-g="std"] table[aria-label="표준이 아닌 속성"]')).not.toBeNull());
    const std = $('details[data-g="std"]')!;
    expect(std.querySelector('summary')!.textContent).toMatch(/표준 막음 3\s*경고 1/);
    expect([...std.querySelectorAll('.mc-c')].map((x) => x.textContent)).toEqual(['막음테이블명 미정 1', '막음표준이 아닌 속성 2', '경고표준 외 타입 1']);
    expect(std.textContent).toContain('엔터티 용어 신청 중');
    expect(screen.getByRole('link', { name: '표준 맞추기에서 한꺼번에' }).getAttribute('href')).toBe(`/standardize?area=${AREA}&f=todo`);
    const row = [...std.querySelectorAll('tr')].find((r) => r.textContent?.includes('고객.고객가나다라'))!;
    fireEvent.click(row.querySelector('button.ghost')!);
    const dlg = screen.getByRole('dialog', { name: '표준 예외로 유지' });
    expect(screen.getByRole('button', { name: '예외 기록' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(row.querySelector('button.ghost')!);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(dlg.textContent).toContain('고객가나다라');
    expect($('#ck-basis')!.textContent).toContain('정의 · 설명 기준: 비어 있음 = 막음 · 이름과 같음 · 5자 미만 = 경고');
    expect(screen.getByRole('link', { name: '정책 › 모델 입력 규칙' }).getAttribute('href')).toBe('/rules#model-input');
  });
  it('[BH-model-327][BH-model-328] [예외 기록] — 문서에 s = ex · 사유 + 실행 취소 토스트(남은 미준수) / 그사이 이름이 바뀌면 쓰지 않고 위험 토스트', async () => {
    const d = docOf();
    const edit = editOf(d);
    const f = fakeVersions(meOf('tmod'), {}, judgeServer());
    await openCheck(f, { items: liveItems(d), edit });
    await waitFor(() => expect($('details[data-g="std"] table[aria-label="표준이 아닌 속성"]')).not.toBeNull());
    const exBtn = () => [...document.querySelectorAll('details[data-g="std"] tr')].find((r) => r.textContent?.includes('고객.고객가나다라'))!.querySelector<HTMLButtonElement>('button.ghost')!;
    fireEvent.click(exBtn());
    fireEvent.change($('#ex-why')!, { target: { value: '외부 기관 연계 컬럼' } });
    fireEvent.click(screen.getByRole('button', { name: '예외 기록' }));
    expect(liveItems(d).entities[0]!.attrs[0]).toMatchObject({ s: 'ex', exReason: '외부 기관 연계 컬럼' });
    expect(edit.edited).toHaveBeenCalledWith('‘고객.고객가나다라’을 예외로 기록했습니다 — 남은 미준수 3건 · 확정 결재에서 DA가 검토합니다');
    // 이름 바뀜
    fireEvent.click([...document.querySelectorAll('details[data-g="std"] tr')].find((r) => r.textContent?.includes('고객.고객명'))!.querySelector<HTMLButtonElement>('button.ghost') ?? exBtn());
    const dlg = screen.queryByRole('dialog');
    if (!dlg) return;
    fireEvent.change($('#ex-why')!, { target: { value: '사유' } });
    transactAtomic(d, (w) => (((w.getMap('entities').get('e1') as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get('a2')!.set('name', '고객명바뀜')));
    fireEvent.click(screen.getByRole('button', { name: '예외 기록' }));
    await waitFor(() => expect(toastText()).toContain('예외로 둘 속성을 찾지 못했습니다(고객명) — 이름이 바뀌었거나 삭제됐습니다'));
  });
  it('[BH-model-449][BH-model-453] [입력] — 입력 칸 · 안내 · 빈 값 토스트 · Enter 저장 + 실행 취소 토스트 · Esc 닫힘 / 조회 전용(edit 없음)은 [입력] · [예외…] 없음', async () => {
    const d = docOf();
    const edit = editOf(d);
    const f = fakeVersions(meOf('tmod'), {}, judgeServer());
    await openCheck(f, { items: liveItems(d), edit });
    fireEvent.click(screen.getByRole('button', { name: '입력' }));
    const box = $<HTMLInputElement>('#mc-def')!;
    expect($('#pn-check')!.textContent).toContain('Enter 저장 · Esc 취소 · 5자 이상, 이름과 다르게 — 테이블 정의서와 주석(COMMENT)에 들어갑니다');
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(toastText()).toContain('정의를 입력하세요'));
    fireEvent.change(box, { target: { value: '배송 정보를 관리한다' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(edit.edited).toHaveBeenCalledWith('‘배송’ 정의를 저장했습니다');
    expect(liveItems(d).entities.find((x) => x.id === 'e3')!.desc).toBe('배송 정보를 관리한다');
    fireEvent.click(screen.getAllByRole('button', { name: '입력' })[0] ?? document.body);
    if ($('#mc-def')) {
      fireEvent.keyDown($('#mc-def')!, { key: 'Escape' });
      expect($('#mc-def')).toBeNull();
    }
    cleanup();
    await openCheck(fakeVersions(meOf('tmod'), {}, judgeServer()), { items: liveItems(docOf()), edit: null });
    await waitFor(() => expect($('details[data-g="std"] table[aria-label="표준이 아닌 속성"]')).not.toBeNull());
    expect(screen.queryByRole('button', { name: '입력' })).toBeNull();
    expect(screen.queryByRole('button', { name: '예외…' })).toBeNull();
    expect(screen.getAllByRole('link', { name: '고치기' }).length).toBeGreaterThan(0);
  });
  it('[BH-model-465][BH-model-333][BH-model-336] [관계 열기] → onOpenRelation · [엑셀로 내려받기] 토스트 · [맞추기] 링크 · 투영 실패면 ‘표준 판정 준비 중’', async () => {
    const d = docOf();
    const onOpenRelation = vi.fn();
    const f = fakeVersions(meOf('tmod'), {}, judgeServer({ fail: true }));
    await openCheck(f, { items: liveItems(d), edit: editOf(d), onOpenRelation });
    await settle();
    expect($('details[data-g="std"]')!.textContent).toContain('표준 판정 준비 중 — 확정 신청 때 서버가 다시 검사합니다');
    expect($('details[data-g="struct"] table[aria-label="관계의 FK 누락"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '관계 열기' }));
    expect(onOpenRelation).toHaveBeenCalledWith('r1');
    // 465: 검증 패널은 접히고 그 자리에 관계 패널(목업 1474줄 — sel = null · selRel = r · showRP)
    expect($('#pn-check')).toBeNull();
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    expect(screen.getByRole('link', { name: '맞추기' }).getAttribute('href')).toBe(`/standardize?area=${AREA}&f=todo&e=e1&a=a2`);
    fireEvent.click(screen.getByRole('button', { name: '엑셀로 내려받기' }));
    await waitFor(() => expect(toastText()).toContain('모델 검증 결과를 엑셀로 내려받았습니다 — 통합ERP_인사관리_모델검증_v4.xlsx'));
    expect(URL.createObjectURL).toHaveBeenCalled();
  });
  it('[BH-model-466] 편집할 수 있는 작업본이면 PK 필수를 자동으로 켬 — 쓸 수 없으면(writable false) 켜지 않음', async () => {
    const d = docOf();
    const f = fakeVersions(meOf('tmod'), {}, judgeServer());
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: liveItems(d), edit: editOf(d, { writable: () => false }) } });
    await settle();
    expect(pkNnOff(liveItems(d))).toHaveLength(1);
    cleanup();
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: liveItems(d), edit: editOf(d) } });
    await waitFor(() => expect(pkNnOff(liveItems(d))).toEqual([]));
  });
});

describe('확정 신청 패널 — 참조자 · 연결된 용어 신청 · 흐린 버튼 · 알림(G6F02)', () => {
  const clean = () => {
    const d = new Y.Doc();
    transactAtomic(d, (w) =>
      addEntity(w, { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보', attrs: [{ id: 'a1', name: '고객지비', phys: 'CUST_ZB', type: 'V', len: 10, pk: true, nn: true, desc: '신청 중 용어 속성', s: 'req', reqDoc: 'AP-REQ-9' }] }),
    );
    return d;
  };
  async function openConfirm(f: FakeVersions, host: Partial<ModelConfirmHost>) {
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host });
    await settle();
    fireEvent.click(screen.getByText('확정 신청 패널 열기'));
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
  }
  it.each([
    [404, 'NOT_FOUND'],
    [403, 'FORBIDDEN'],
  ] as const)('[F-688][TP3017-01][BH-model-351] 연결된 용어 신청이 열람 범위 밖(상세 %i)이면 번호 · 링크 · 속성 행 · 건수를 보이지 않는다(존재 노출 금지)', async (status, code) => {
    const d = clean();
    const calls: string[] = [];
    const base = judgeServer({ docs: {} });
    const f = fakeVersions(meOf('tmod'), { versions: [{ ver: 4, state: 'edit', rev: 4, baseVer: 3, snapshot: null, docId: null, freeze: null } as never] }, async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      if (p.startsWith('/api/v1/approvals/')) {
        calls.push(p);
        return { status, body: { code, message: 'x' } };
      }
      return base(url, init);
    });
    await openConfirm(f, { items: liveItems(d) });
    await waitFor(() => expect(calls).toContain('/api/v1/approvals/AP-REQ-9'));
    await settle();
    // 상세 조회에 성공한 신청만 건수 · 행에 든다 — 0건 · ‘없음’(속성 행도 없음)
    expect($('#cf-reqn')!.textContent).toBe('0');
    expect($('#cf-req table')).toBeNull();
    expect($('#cf-req')!.textContent).toBe('없음');
    expect($('#cf-req')!.textContent).not.toContain('AP-REQ-9');
    expect(screen.queryByRole('link', { name: 'AP-REQ-9' })).toBeNull();
    expect($('#cf-req a[href*="AP-REQ-9"]')).toBeNull();
  });
  it.each([
    ['조회 중', 'pending', '조회 중'],
    ['5xx 실패', 500, '확인하지 못했습니다'],
  ] as const)('[TP3017-R1-01][BH-model-351] 연결된 용어 신청 상세가 %s이면 ‘0 · 없음’이 아니라 신청 정보 없이 상태만 보인다', async (_n, mode, text) => {
    const d = clean();
    const calls: string[] = [];
    const base = judgeServer({ docs: {} });
    const f = fakeVersions(meOf('tmod'), { versions: [{ ver: 4, state: 'edit', rev: 4, baseVer: 3, snapshot: null, docId: null, freeze: null } as never] }, async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      if (p.startsWith('/api/v1/approvals/')) {
        calls.push(p);
        if (mode === 'pending') return new Promise<never>(() => {});
        return { status: mode, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      }
      return base(url, init);
    });
    await openConfirm(f, { items: liveItems(d) });
    await waitFor(() => expect(calls).toContain('/api/v1/approvals/AP-REQ-9'));
    await settle();
    await waitFor(() => expect($('#cf-req')!.textContent).toContain(text));
    // ‘없음’ · 0건으로 보이지 않는다 — 신청 번호 · 링크 · 속성 행도 없다
    expect($('#cf-reqn')!.textContent).not.toBe('0');
    expect($('#cf-req')!.textContent).not.toBe('없음');
    expect($('#cf-req table')).toBeNull();
    expect($('#cf-req')!.textContent).not.toContain('AP-REQ-9');
    expect($('#cf-req a[href*="AP-REQ-9"]')).toBeNull();
  });
  it('[TP3017-R2-01][BH-model-351] 상세 조회에 성공한 뒤 패널을 다시 열어 재조회가 5xx면 이전 신청의 건수 · 링크 · 행을 남기지 않고 상태만 보인다', async () => {
    const d = clean();
    const calls: string[] = [];
    let fail = false;
    const base = judgeServer({ docs: { 'AP-REQ-9': 'da' } });
    const f = fakeVersions(meOf('tmod'), { versions: [{ ver: 4, state: 'edit', rev: 4, baseVer: 3, snapshot: null, docId: null, freeze: null } as never] }, async (url, init) => {
      const p = new URL(url, 'http://x').pathname;
      if (p.startsWith('/api/v1/approvals/')) {
        calls.push(p);
        if (fail) return { status: 500, body: { code: 'SERVER_INTERNAL', message: 'x' } };
      }
      return base(url, init);
    });
    await openConfirm(f, { items: liveItems(d) });
    // 처음 열기: 성공 — 1건 · 신청 링크 · 속성 행
    await waitFor(() => expect($('#cf-reqn')!.textContent).toBe('1'));
    expect($('#cf-req table')).not.toBeNull();
    expect($('#cf-req a[href*="AP-REQ-9"]')).not.toBeNull();
    // 닫고 다시 열기 — 재조회가 500
    fireEvent.click($('#pn-confirm button.close[aria-label="닫기"]')!);
    await waitFor(() => expect($('#pn-confirm')).toBeNull());
    fail = true;
    const before = calls.length;
    fireEvent.click(screen.getByText('확정 신청 패널 열기'));
    await waitFor(() => expect($('#pn-confirm')).not.toBeNull());
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    await settle();
    await waitFor(() => expect($('#cf-req')!.textContent).toContain('확인하지 못했습니다'));
    // 이전 성공 결과가 남지 않는다 — 건수 ‘—’ · 신청 번호 · 링크 · 속성 행 없음
    expect($('#cf-reqn')!.textContent).toBe('—');
    expect($('#cf-req table')).toBeNull();
    expect($('#cf-req')!.textContent).not.toContain('AP-REQ-9');
    expect($('#cf-req a[href*="AP-REQ-9"]')).toBeNull();
    expect(screen.queryByRole('link', { name: 'AP-REQ-9' })).toBeNull();
  });
  it('[BH-model-353][BH-model-354][BH-model-355][BH-model-357] 참조자 기본 칩 · [+ 참조자] 고르기 · 칩 빼기 · 신청 본문 cc · 알림 ‘1단계 담당 n명에게’', async () => {
    const d = clean();
    const f = fakeVersions(meOf('tmod'), { versions: [{ ver: 4, state: 'edit', rev: 4, baseVer: 3, snapshot: null, docId: null, freeze: null } as never] }, judgeServer({ docs: { 'AP-REQ-9': 'da' }, rows: [{ itemId: 'a1', kind: 'attr', entityId: 'e1', st: 'req', code: 'T-WAIT', cand: null, s: 'req', gone: false, xt: null }] }));
    await openConfirm(f, { items: liveItems(d) });
    await waitFor(() => expect(document.querySelectorAll('#cf-ccl [data-cc]')).toHaveLength(1));
    expect($('#cf-ccl')!.textContent).toContain('시험 기관 담당자');
    fireEvent.click($('#cf-cc-add')!);
    expect($<HTMLSelectElement>('#cf-cc')!.hidden).toBe(false);
    expect([...$<HTMLSelectElement>('#cf-cc')!.options].map((o) => o.value)).toEqual(['', 'tda']);
    fireEvent.change($('#cf-cc')!, { target: { value: 'tda' } });
    expect(document.querySelectorAll('#cf-ccl [data-cc]')).toHaveLength(2);
    expect($<HTMLSelectElement>('#cf-cc')!.hidden).toBe(true);
    fireEvent.click($('#cf-ccl [data-cc="town"]')!);
    expect([...document.querySelectorAll<HTMLElement>('#cf-ccl [data-cc]')].map((x) => x.dataset.cc)).toEqual(['tda']);
    // 351: 연결된 용어 신청 표
    await waitFor(() => expect($('#cf-req')!.textContent).toContain('DA 승인'));
    expect($('#cf-reqn')!.textContent).toBe('1');
    expect(screen.getByRole('link', { name: 'AP-REQ-9' }).getAttribute('href')).toBe('/approvals?doc=AP-REQ-9');
    expect($('#cf-req')!.textContent).toContain('반려·회수된 신청이 있으면 확정할 수 없습니다');
    f.docs.push({ doc: modelDoc({ id: 'AP-2026-0031', stepApprovers: 2 }), visible: true });
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await waitFor(() => expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)).toHaveLength(1));
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)[0]!.body).toMatchObject({ cc: ['tda'] });
  });
  it('[BH-model-361] 신청 직전 연결된 용어 신청이 회수됨 — 신청하지 않고 토스트', async () => {
    const d = clean();
    const f = fakeVersions(meOf('tmod'), {}, judgeServer({ docs: { 'AP-REQ-9': 'withdrawn' }, rows: [{ itemId: 'a1', kind: 'attr', entityId: 'e1', st: 'req', code: 'T-WAIT', cand: null, s: 'req', gone: false, xt: null }] }));
    await openConfirm(f, { items: liveItems(d) });
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    await act(async () => {
      fireEvent.click($('#cf-go')!);
    });
    await waitFor(() => expect(toastText()).toContain('용어 신청이 반려·회수된 속성 1건이 있습니다(고객.고객지비(AP-REQ-9 회수됨)) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요'));
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)).toHaveLength(0);
  });
  it('[BH-model-362][D-070] 권한이 빠짐(역할 회수 잠금) — [확정 신청] 흐리게(aria-disabled) · 사유가 있으면 눌림 · 누르면 ‘확정 신청 권한이 없습니다 …’ · 요청 없음', async () => {
    const f = fakeVersions(meOf('tmod'), {}, judgeServer());
    await openConfirm(f, { lock: '편집 권한이 바뀌었습니다 — 새로고침한 뒤 확인하세요', lockKey: 'revoked:4' });
    const go = $<HTMLButtonElement>('#cf-go')!;
    expect(go.disabled).toBe(true);
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    expect(go.disabled).toBe(false);
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.className).toContain('disabled');
    expect(go.getAttribute('aria-describedby')).toBe('cf-go-why');
    await act(async () => {
      fireEvent.click(go);
    });
    await waitFor(() => expect(toastText()).toContain(T.noPerm));
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)).toHaveLength(0);
  });
  it('[BH-model-362][F-1239] TP4305-02 — 사용 기한 만료 잠금(expired)은 권한 회수가 아니라 기한 연장 안내 — 흐리게 · 누르면 그 안내 토스트 · 요청 없음', async () => {
    const f = fakeVersions(meOf('tmod'), {}, judgeServer());
    const why = lockReasonOf({ reason: 'expired', ver: 4 }, 4)!;
    expect(why).toContain('기한 연장');
    await openConfirm(f, { lock: why, lockKey: 'expired:4' });
    const go = $<HTMLButtonElement>('#cf-go')!;
    fireEvent.change($('#cf-why')!, { target: { value: '사유' } });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(go.getAttribute('title')).toBe(why);
    expect($('#cf-go-why')!.textContent).toBe(why);
    await act(async () => {
      fireEvent.click(go);
    });
    await waitFor(() => expect(toastText()).toContain(why));
    expect(toastText()).not.toContain(T.noPerm);
    expect(sentOf(f, 'POST', `/api/v1/areas/${AREA}/versions/4/submit`)).toHaveLength(0);
  });
});

describe('머리 #b-review(ReviewStat — BH-model-525)', () => {
  const ctlOf = (items: ModelCheckItem[] | null, o: Partial<ConfirmCtl> = {}): ConfirmCtl => ({ items, view: { kind: 'work' }, lock: null, open: vi.fn(), ...o }) as unknown as ConfirmCtl;
  const L: ModelCheckItem[] = [
    { grp: 'struct', code: 'noPk', lvl: 'block', e: 'e', en: 'E', a: null, ai: null, msg: 'm' },
    { grp: 'sync', code: 'syncPend', lvl: 'warn', e: 'e', en: 'E', a: 'A', ai: 'a', msg: 'm' },
    { grp: 'name', code: 'nameDup', lvl: 'warn', e: 'e', en: 'E', a: 'A', ai: 'a', msg: 'm' },
  ];
  it('[BH-model-525] 편집 중 ‘신청 전 풀 것 2 · 경고 1’ · 누르면 검증 패널 / 잠긴 사본은 ‘막음 1 · 경고 2’ / 항목 없으면 그리지 않음', () => {
    const c = ctlOf(L);
    render(createElement(ReviewStat, { ctl: c }));
    const a = $('#b-review')!;
    expect(a.textContent).toBe('모델 검증 신청 전 풀 것 2 · 경고 1');
    expect(a.getAttribute('aria-label')).toBe('모델 검증 열기 — 신청 전 풀 것 2건(막는 항목 1 · 물리 반영 대기 1) · 경고 1건 · 편집과 저장은 막지 않습니다');
    fireEvent.click(a);
    expect(c.open).toHaveBeenCalledWith('check');
    cleanup();
    render(createElement(ReviewStat, { ctl: ctlOf(L, { view: { kind: 'review' } as never }) }));
    expect($('#b-review')!.textContent).toBe('모델 검증 막음 1 · 경고 2');
    cleanup();
    render(createElement(ReviewStat, { ctl: ctlOf(null) }));
    expect($('#b-review')).toBeNull();
  });
});

describe('[F-688 ②] 표준 판정(std-align) 다시 읽기 — 패널 닫힘 · 취소', () => {
  const VERS = { versions: [{ ver: 4, state: 'edit', rev: 4, baseVer: 3, snapshot: null, docId: null, freeze: null } as never] };
  /** 판정 조회 수(머리 limit=1 읽기는 이 하네스에 없음) */
  const counted = () => {
    const n = { j: 0 };
    const js = judgeServer();
    const r: Responder = async (u, i) => {
      if (new URL(u, 'http://x').pathname.endsWith('/std-align')) n.j += 1;
      return js(u, i);
    };
    return { n, r };
  };
  it('[F-688][BH-model-453] 패널이 닫혀 있으면 저장 순번이 올라도 곧바로 다시 읽지 않고 · 패널을 열면 지금 순번으로 바로 읽는다', async () => {
    const d = new Y.Doc();
    const c = counted();
    const f = fakeVersions(meOf('tmod'), VERS, c.r);
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: liveItems(d) } });
    await settle();
    await waitFor(() => expect(c.n.j).toBe(1));
    for (let i = 0; i < 3; i++) fireEvent.click($('#bump-seq')!);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 200));
    });
    expect(c.n.j).toBe(1);
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect(c.n.j).toBe(2));
  });
  it('[F-688] 패널이 닫힌 채 저장이 멎으면(JUDGE_IDLE_MS) 한 번 다시 읽는다', async () => {
    const d = new Y.Doc();
    const c = counted();
    const f = fakeVersions(meOf('tmod'), VERS, c.r);
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: liveItems(d) } });
    await settle();
    await waitFor(() => expect(c.n.j).toBe(1));
    fireEvent.click($('#bump-seq')!);
    fireEvent.click($('#bump-seq')!);
    await waitFor(() => expect(c.n.j).toBe(2), { timeout: JUDGE_IDLE_MS + 2000 });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(c.n.j).toBe(2);
  }, 15_000);
  it('[F-688] 판정을 읽는 중 저장 순번이 올라 새로 읽으면 앞 요청은 취소 신호로 끊는다', async () => {
    const d = new Y.Doc();
    const js = judgeServer();
    const sigs: Array<AbortSignal | null | undefined> = [];
    let hold: Promise<void> | null = null;
    const r: Responder = async (u, i) => {
      if (new URL(u, 'http://x').pathname.endsWith('/std-align')) {
        sigs.push(i?.signal);
        if (hold) await hold;
      }
      return js(u, i);
    };
    const f = fakeVersions(meOf('tmod'), VERS, r);
    renderConfirm(meOf('tmod', '2026-12-08'), f.responder, { host: { items: liveItems(d) } });
    await settle();
    await waitFor(() => expect(sigs).toHaveLength(1));
    fireEvent.click(screen.getByText('모델 검증 열기'));
    await waitFor(() => expect($('#pn-check')).not.toBeNull());
    hold = new Promise<void>(() => {});
    fireEvent.click($('#bump-seq')!);
    await waitFor(() => expect(sigs).toHaveLength(2));
    expect(sigs[1]!.aborted).toBe(false);
    fireEvent.click($('#bump-seq')!);
    await waitFor(() => expect(sigs).toHaveLength(3));
    await waitFor(() => expect(sigs[1]!.aborted).toBe(true));
  });
});
