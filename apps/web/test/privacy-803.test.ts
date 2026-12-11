// T-P3-803 개인정보 보호조치(R5 · D-111) 순수 단위 — 속성 직접 지정 쓰기 · 복구 비교 · 거르기 · 화면 모델 검증 · 도메인 보안 값 읽기 · 사전 신청 값 · 결재함 글
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { ApiClient } from '@neodb/api-client';
import { addEntity, attrsOf, liveItems, transactAtomic } from '@neodb/model-doc';
import { domainSecurityLookup } from '@neodb/rules';
import * as ed from '../src/pages/model/edits';
import { createDocView } from '../src/pages/model/docView';
import { gridRows } from '../src/pages/model/grid/gridModel';
import { applyRows, checkpointRows } from '../src/pages/model/recover/compare';
import { modelCheck } from '../src/pages/model-confirm/modelCheckPort';
import { codeBlocks } from '../src/pages/model-confirm/checkView';
import { loadCandidates, loadSecurityRows, readSecurity, usedDomains } from '../src/pages/model/privacy/domainSecurity';
import { chgFields, chgOf, SEC_OPTIONS, joinSec, splitSec, valuesOfRow } from '../src/pages/dictionary/request/change';
import { afterOf } from '../src/pages/dictionary/request/values';
import { domainRow } from '../src/pages/dictionary/request/forms';
import { redoRows } from '../src/pages/dictionary/request/redo';
import { toCheckItem, rulesCheckPort } from '../src/pages/dictionary/request/check';
import { kvRows } from '../src/pages/dictionary/detail';
import { changedFields } from '../src/pages/approvals/apprRules';
import { replaceChg, type BasketRow } from '../src/pages/dictionary/request/basket';
import { detailOf } from './dictServer';

const A = (id: string, name: string, o: Record<string, unknown> = {}) => ({ id, name, phys: name, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
const SEC = { kind: 'unique', enc: 'two', basis: null, why: '주민번호를 담음' } as const;
function doc(): Y.Doc {
  const d = new Y.Doc();
  transactAtomic(d, (w) => addEntity(w, { id: 'e', name: '고객', phys: 'CUST', attrs: [A('a1', '고객번호', { pk: true, nn: true }), A('a2', '주민번호', { dom: '주민C13' }), A('a3', '비고', { dom: '내용V100' })] }));
  return d;
}
const raw = (d: Y.Doc, id: string) => (attrsOf(d, 'e')!.get(id) as Y.Map<unknown>).toJSON() as Record<string, unknown>;
const LOOK = domainSecurityLookup([{ id: 'D-1', name: '주민C13', personal: true, encrypted: false, privacyKind: 'unique' }]);

describe('속성 직접 지정(sec) 쓰기', () => {
  it('[BH-model-296][LG-R10] 쓰고 지우면 칸 자체가 없다(null을 남기지 않음) · 같은 값은 갱신 없음 · 되돌리기 한 단위', () => {
    const d = doc();
    const um = ed.createUndo(d);
    expect(ed.setAttr(d, 'e', 'a2', { sec: { ...SEC } })).toBe(true);
    expect(liveItems(d).entities[0]!.attrs[1]!.sec).toEqual(SEC);
    expect(ed.setAttr(d, 'e', 'a2', { sec: { ...SEC } })).toBe(false);
    expect(ed.setAttr(d, 'e', 'a2', { sec: null })).toBe(true);
    expect('sec' in raw(d, 'a2')).toBe(false);
    expect(um.undoStack).toHaveLength(2);
    um.undo();
    expect(raw(d, 'a2').sec).toEqual(SEC);
    expect(ed.setAttrs(d, [{ eid: 'e', aid: 'a2', patch: { sec: null } }])).toBe(1);
    expect('sec' in raw(d, 'a2')).toBe(false);
    expect(() => ed.setAttr(d, 'e', 'a2', { sec: { ...SEC, why: 'x'.repeat(501) } })).toThrow(/직접 지정/);
  });
  it('[BH-model-295] 화면 읽기(docView)가 sec · codeId를 model-doc liveItems와 같게 읽는다', () => {
    const d = doc();
    const v = createDocView(d);
    ed.setAttr(d, 'e', 'a2', { sec: { ...SEC }, codeId: 'C-1' });
    expect(v.get().entities).toEqual(liveItems(d).entities);
    expect(v.get().entities[0]!.attrs[1]).toMatchObject({ sec: SEC, codeId: 'C-1' });
    v.destroy();
  });
});

describe('복구 · 시점 비교', () => {
  it('[BH-model-520] 시점으로 되돌리면 직접 지정 · 코드 그룹도 그 시점 값으로 — 있던 것은 되살고 없던 것은 칸이 빠진다', () => {
    const now = doc(), was = doc();
    ed.setAttr(was, 'e', 'a2', { sec: { ...SEC }, codeId: 'C-1' });
    ed.setAttr(now, 'e', 'a3', { sec: { ...SEC }, codeId: 'C-9' });
    const rows = checkpointRows(liveItems(now), liveItems(was));
    applyRows(now, rows, rows.map((r) => r.key), { by: 'u' });
    expect(raw(now, 'a2')).toMatchObject({ sec: SEC, codeId: 'C-1' });
    expect('sec' in raw(now, 'a3') || 'codeId' in raw(now, 'a3')).toBe(false);
  });
});

describe('표 보기 거르기', () => {
  it('[BH-model-372] [보안] = 도메인 상속 · 직접 지정 속성만, 도메인 값을 아직 모르면 직접 지정만', () => {
    const d = doc();
    ed.setAttr(d, 'e', 'a3', { sec: { kind: 'general', enc: null, basis: null, why: '사유' } });
    const names = (look?: typeof LOOK) => gridRows(liveItems(d), { filter: 'sec', find: '', layout: 'L', ...(look ? { look } : {}) }).map((r) => r.a.name);
    expect(names(LOOK)).toEqual(['주민번호', '비고']);
    expect(names()).toEqual(['비고']);
  });
});

describe('화면 모델 검증(modelCheckPort)', () => {
  const codes = (d: Y.Doc, privacy: typeof LOOK | null) => modelCheck({ areaId: 'a', ver: 1, items: liveItems(d), privacy })!.filter((x) => x.code.startsWith('priv'));
  it('[BH-model-451] 도메인 보안 값을 넘기면 privEnc(경고) · privDirect(막음), 없으면 없음', () => {
    const d = doc();
    expect(codes(d, null)).toEqual([]);
    expect(codes(d, LOOK).map((x) => [x.code, x.lvl, x.a])).toEqual([['privEnc', 'warn', '주민번호']]);
    ed.setAttr(d, 'e', 'a3', { sec: { kind: 'general', enc: null, basis: null, why: '' } });
    expect(codes(d, LOOK).map((x) => [x.code, x.lvl, x.a])).toContainEqual(['privDirect', 'block', '비고']);
    // 검증 패널 코드 제목은 우리말
    expect(codeBlocks(codes(d, LOOK), 'std', 'all').map((b) => b.name)).toEqual(['개인정보 직접 지정 확인', '개인정보 암호화 없음']);
  });
});

describe('도메인 보안 값 읽기', () => {
  type Det = { scope: string; targetSystem: string | null; domain: { security: Record<string, unknown> } };
  const sec = (o: Record<string, unknown> = {}) => ({ personal: true, encrypted: true, encryptMethod: '양방향(ARIA)', protectLevel: null, privacyKind: 'unique', privacyBasis: '개인정보 보호법', ...o });
  const DETAIL: Record<string, Det> = {
    'D-1': { scope: 'common', targetSystem: null, domain: { security: sec() } },
    'D-2': { scope: 'system', targetSystem: 'HR', domain: { security: sec() } },
    'D-3': { scope: 'common', targetSystem: null, domain: { security: sec({ personal: false, encrypted: false, privacyKind: 'none' }) } },
  };
  function fake(o: { ctx?: number; fail?: string[] } = {}) {
    const calls: string[] = [];
    const api = {
      call: async (op: string, init: { query?: Record<string, unknown>; path?: { id: string } }) => {
        calls.push(op + (init.path ? `:${init.path.id}` : init.query?.system ? `:${String(init.query.system)}` : ''));
        if (op === 'dictionaryGetCheckContext') return o.ctx ? { ok: false, status: o.ctx } : { ok: true, data: { dict: [{ id: 'D-1', kind: 'domain', name: '주민C13', privacyKind: 'unique', enc: 'two' }, { id: 'D-9', kind: 'domain', name: '평범C1' }, { id: 'W-1', kind: 'word', name: '주민' }] } };
        if (op === 'dictionarySearchItems') return { ok: true, data: { nextCursor: init.query?.cursor ? null : 'n', items: init.query?.cursor ? [{ id: 'D-3', kind: 'domain', name: '평범' }] : [{ id: 'D-1', kind: 'domain', name: '주민C13' }, { id: 'D-2', kind: 'domain', name: '인사전용' }] } };
        const id = init.path!.id;
        return o.fail?.includes(id) ? { ok: false, status: 500 } : { ok: true, data: DETAIL[id] };
      },
    } as unknown as ApiClient;
    return { api, calls };
  }
  it('[LG-R10] 사전 신청 권한이 있으면 검사 문맥(system)에서 보안 값이 있는 도메인만 · 쓰는 도메인의 상세로 암호화 방법 · 근거까지', async () => {
    const { api, calls } = fake();
    const c = await loadCandidates(api, 'ERP', true);
    expect(c.map((x) => x.id)).toEqual(['D-1']);
    const rows = await loadSecurityRows(api, 'ERP', usedDomains(c, new Set(['주민C13'])));
    expect(calls).toEqual(['dictionaryGetCheckContext:ERP', 'dictionaryGetItem:D-1']);
    expect(domainSecurityLookup(rows)('주민C13')).toEqual({ id: 'D-1', name: '주민C13', kind: 'unique', enc: 'two', method: '양방향(ARIA)', basis: '개인정보 보호법' });
    expect(usedDomains(c, new Set(['다른것']))).toEqual([]);
  });
  it('[LG-R10] 권한이 없으면(조회 전용) 검사 문맥을 부르지 않고 도메인 목록 전부 → 상세, 남의 시스템 전용 · 지정 없는 도메인은 뺀다(R-28)', async () => {
    const { api, calls } = fake();
    const c = await loadCandidates(api, 'ERP', false);
    expect(c.map((x) => x.id)).toEqual(['D-1', 'D-2', 'D-3']);
    const rows = await loadSecurityRows(api, 'ERP', usedDomains(c, new Set(['주민C13', 'D-2', '평범'])));
    expect(rows.map((r) => r.id)).toEqual(['D-1']);
    expect(calls).not.toContain('dictionaryGetCheckContext:ERP');
  });
  it('[TP3803-R1-01] 상세가 404면 후보부터 새로 읽고, 그래도 없으면 없는 도메인(보안 값 없음) — 오류가 아니다', async () => {
    const detail = { id: 'D-7', kind: 'domain', name: '주민C13', scope: 'common', targetSystem: null, domain: { security: sec() } };
    const run = async (fresh: Array<{ id: string; name: string }>, found: string[]) => {
      const calls: string[] = [];
      const api = {
        call: async (op: string, init: { path?: { id: string } }) => {
          calls.push(init.path?.id ?? 'ctx');
          if (op === 'dictionaryGetCheckContext') return { ok: true, data: { dict: fresh.map((x) => ({ ...x, kind: 'domain', privacyKind: 'unique', enc: 'two' })) } };
          return found.includes(init.path!.id) ? { ok: true, data: detail } : { ok: false, status: 404 };
        },
      } as unknown as ApiClient;
      const got: unknown[] = [];
      const rows = await readSecurity(api, { system: 'ERP', canCtx: true, doms: new Set(['주민C13']) }, [{ id: 'D-1', name: '주민C13' }], (c) => got.push(c));
      return { rows: rows.map((r) => r.id), calls, got };
    };
    // 지워짐
    expect(await run([], [])).toEqual({ rows: [], calls: ['D-1', 'ctx'], got: [[]] });
    // 지우고 같은 이름으로 다시 만듦
    expect((await run([{ id: 'D-7', name: '주민C13' }], ['D-7'])).rows).toEqual(['D-7']);
    // 목록에는 남았는데 상세가 계속 404 — 영영 막지 않는다
    expect(await run([{ id: 'D-1', name: '주민C13' }], [])).toMatchObject({ rows: [], calls: ['D-1', 'ctx', 'D-1'] });
  });
  it('[TP3803-05] 상세를 못 읽으면 오류 — 암호화 방법 · 법정 근거가 빠진 문맥 값으로 대신하지 않는다', async () => {
    const a = fake({ fail: ['D-1'] });
    await expect(loadSecurityRows(a.api, 'ERP', await loadCandidates(a.api, 'ERP', true))).rejects.toThrow();
    await expect(loadSecurityRows(a.api, 'ERP', await loadCandidates(a.api, 'ERP', false))).rejects.toThrow();
    const b = fake({ ctx: 500 });
    await expect(loadCandidates(b.api, 'ERP', true)).rejects.toThrow();
  });
});

describe('사전 도메인 신청 값', () => {
  const add = (vals: Record<string, string>): BasketRow => ({ key: 'k', kind: 'domain', op: 'add', name: '주민C13', vals });
  it('[BH-dictionary-158] 구분 · 암호화 고르기 글 ↔ 값 — 옛 글 ‘개인정보’는 일반 개인정보', () => {
    expect(joinSec('none', 'none')).toBe('없음');
    expect(joinSec('unique', 'two')).toBe('고유식별정보 · 암호화(양방향)');
    expect(joinSec('none', 'one')).toBe('암호화(단방향)');
    for (const t of SEC_OPTIONS) expect(joinSec(splitSec(t).kind, splitSec(t).enc)).toBe(t);
    expect(SEC_OPTIONS).toHaveLength(12);
    expect(splitSec('개인정보 · 암호화(단방향)')).toEqual({ kind: 'general', enc: 'one' });
  });
  it('[BH-dictionary-158] 신청 값에 새 칸(privacyKind · privacyBasis)과 옛 칸을 함께', () => {
    expect(afterOf(add({ sec: '고유식별정보 · 암호화(양방향)', basis: ' 개인정보 보호법 제24조 ' }))).toMatchObject({ privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '개인정보 보호법 제24조' });
    const chg = (c: BasketRow['chg']): BasketRow => ({ key: 'k', kind: 'domain', op: 'change', id: 'D-1', ver: 1, name: '주민C13', chg: c! });
    expect(afterOf(chg({ '보안 속성': ['없음', '민감정보'], '법정 근거': ['', '법'] }))).toEqual({ privacyKind: 'sensitive', personal: true, privacyBasis: '법' });
    expect(afterOf(chg({ '법정 근거': ['법', ''] }))).toEqual({ privacyBasis: null });
  });
  it('[TP3803-02] 구분 · 암호화 가운데 실제로 바뀐 것만 보낸다(방법 ‘양방향(ARIA)’을 덮지 않는다)', () => {
    const sec = (a: string, b: string) => afterOf({ key: 'k', kind: 'domain', op: 'change', id: 'D-1', ver: 1, name: '주민C13', chg: { '보안 속성': [a, b] } });
    expect(sec('일반 개인정보 · 암호화(양방향)', '고유식별정보 · 암호화(양방향)')).toEqual({ privacyKind: 'unique', personal: true });
    expect(sec('고유식별정보', '고유식별정보 · 암호화(단방향)')).toEqual({ encrypted: true, encryptMethod: '단방향' });
    expect(sec('고유식별정보 · 암호화(양방향)', '고유식별정보')).toEqual({ encrypted: false, encryptMethod: null });
    expect(sec('없음', '민감정보 · 암호화(양방향)')).toEqual({ privacyKind: 'sensitive', personal: true, encrypted: true, encryptMethod: '양방향' });
    expect(sec('고유식별정보', '없음')).toEqual({ privacyKind: 'none', personal: false });
    // 구분만 바꿔도 화면 미리 검사는 폼의 최종 값으로 — 이미 암호화된 도메인에 ‘암호화 없음’ 경고가 붙지 않는다
    expect(toCheckItem({ key: 'k', kind: 'domain', op: 'change', id: 'D-1', ver: 1, name: '주민C13', chg: { '보안 속성': ['일반 개인정보 · 암호화(양방향)', '고유식별정보 · 암호화(양방향)'] } })).toMatchObject({ privacyKind: 'unique', encrypted: true });
  });
  it('[TP3803-03] 반려 문서 다시 신청 — 원래 신청에 있던 키만, 폼을 다시 열면 지금 값 위에 그 변경만 얹는다', () => {
    const it0 = { key: 'x', seq: 1, kind: 'domain', name: '주민C13', state: 'ok', op: 'change', itemId: 'D-1', itemVer: 1 };
    const kindOnly = { privacyKind: 'unique', personal: true };
    const [k] = redoRows([{ ...it0, before: { privacyKind: 'general', personal: true }, after: kindOnly }] as never);
    expect(afterOf(k!)).toEqual(kindOnly);
    const encOnly = { encrypted: true, encryptMethod: '단방향' };
    const [e] = redoRows([{ ...it0, before: { encrypted: false, encryptMethod: null }, after: encOnly }] as never);
    expect(afterOf(e!)).toEqual(encOnly);
    const [n] = redoRows([{ ...it0, before: null, after: kindOnly }] as never);
    expect(afterOf(n!), '이전 값을 모르는 문서').toEqual(kindOnly);
    const d = detailOf('domain');
    d.domain!.security = { personal: true, protectLevel: null, encrypted: true, encryptMethod: '양방향(ARIA)', privacyKind: 'general', privacyBasis: null };
    const v = valuesOfRow(k!, d);
    expect(v['보안 속성']).toBe('고유식별정보 · 암호화(양방향)');
    expect(afterOf({ ...k!, chg: chgOf(chgFields(d), v) })).toEqual(kindOnly);
  });
  it('[TP3803-R1-03] 암호화 방법만 바꾼 문서도 다시 신청하면 원래 칸 · 원래 값 그대로 — 다른 칸을 고쳐도 남고, 그 쪽을 직접 고치면 고친 값', () => {
    const it0 = { key: 'x', seq: 1, kind: 'domain', name: '주민C13', state: 'ok', op: 'change', itemId: 'D-1', itemVer: 1 };
    const b = { encrypted: true, encryptMethod: '양방향(ARIA)' };
    for (const after of [{ encrypted: true, encryptMethod: '양방향' }, { encryptMethod: '양방향' }, { encrypted: true, encryptMethod: '양방향(AES-256/CBC)' }, { privacyKind: 'unique', personal: true, protectLevel: '고유식별정보', encrypted: true, encryptMethod: '양방향(SEED)' }]) {
      const [r] = redoRows([{ ...it0, before: { ...b, privacyKind: 'unique', personal: true }, after }] as never);
      expect(afterOf(r!), JSON.stringify(after)).toEqual(after);
    }
    const [m] = redoRows([{ ...it0, before: b, after: { encrypted: true, encryptMethod: '양방향' } }] as never);
    expect(m!.chg!['보안 속성']).toEqual(['암호화(양방향(ARIA))', '암호화(양방향)']);
    const d = detailOf('domain');
    d.domain!.security = { personal: true, protectLevel: null, ...b, privacyKind: 'general', privacyBasis: null };
    const form = (v: Record<string, string>) => replaceChg(m!, { ...m!, chg: chgOf(chgFields(d), { ...valuesOfRow(m, d), ...v }) });
    expect(valuesOfRow(m, d)['보안 속성']).toBe('일반 개인정보 · 암호화(양방향)');
    expect(afterOf(form({ 설명: '새 설명' }))).toEqual({ description: '새 설명', encrypted: true, encryptMethod: '양방향' });
    expect(afterOf(form({ '보안 속성': '고유식별정보 · 암호화(양방향)' }))).toEqual({ privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향' });
    expect(afterOf(form({ '보안 속성': '일반 개인정보 · 암호화(단방향)' }))).toEqual({ encrypted: true, encryptMethod: '단방향' });
    // 신규도 방법을 지킨다
    const [n] = redoRows([{ ...it0, op: 'add', after: { privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향(ARIA)' } }] as never);
    expect(n!.vals).toMatchObject({ sec: '고유식별정보 · 암호화(양방향)' });
    expect(afterOf(n!)).toMatchObject({ privacyKind: 'unique', encrypted: true, encryptMethod: '양방향(ARIA)' });
    // 저장했다 읽어도(바구니 · 초안은 JSON) 남는다
    expect(afterOf(JSON.parse(JSON.stringify(m)) as BasketRow)).toEqual({ encrypted: true, encryptMethod: '양방향' });
  });
  it('[TP3803-04] 구분이 ‘없음’이면 법정 근거를 신청에 싣지 않는다', () => {
    const f = { group: '코드', cls: '코드', type: 'C', len: '3', scale: '', allow: '', desc: '', basis: '법 제24조' };
    expect((domainRow({ ...f, sec: '없음' }) as { row: BasketRow }).row.vals).not.toHaveProperty('basis');
    expect((domainRow({ ...f, sec: '암호화(양방향)' }) as { row: BasketRow }).row.vals).not.toHaveProperty('basis');
    expect((domainRow({ ...f, sec: '민감정보' }) as { row: BasketRow }).row.vals).toMatchObject({ basis: '법 제24조' });
    const d = detailOf('domain');
    d.domain!.security = { personal: false, protectLevel: null, encrypted: false, encryptMethod: null, privacyKind: 'none', privacyBasis: null };
    expect(chgOf(chgFields(d), { '법정 근거': '법' })).toEqual({});
    expect(Object.keys(chgOf(chgFields(d), { '법정 근거': '법', '보안 속성': '민감정보' }))).toEqual(['보안 속성', '법정 근거']);
  });
  it('[BH-dictionary-158] 법정 근거 500자(코드 포인트)까지', () => {
    const f = { group: '코드', cls: '코드', type: 'C', len: '3', scale: '', allow: '', sec: '없음', desc: '' };
    expect(domainRow({ ...f, sec: '민감정보', basis: '😀'.repeat(500) })).toMatchObject({ row: { vals: { basis: '😀'.repeat(500) } } });
    expect(domainRow({ ...f, sec: '민감정보', basis: '가'.repeat(501) })).toEqual({ error: '법정 근거는 500자까지입니다', field: 'dm-basis' });
  });
  it('[BH-dictionary-158] 미리 검사 입력에 구분 · 암호화 — 고유식별인데 암호화가 없으면 security 칸 경고', () => {
    const r = add({ dataType: 'C', sec: '고유식별정보' });
    expect(toCheckItem(r)).toMatchObject({ privacyKind: 'unique', encrypted: false });
    const ps = rulesCheckPort({ dict: [], types: [{ ab: 'C', n: '고정', arg: 'n', active: true, scope: '공통' }], classes: [{ name: '주민', group: 'g', fw: '', active: true }] } as never).check(r, []);
    expect(ps.filter((p) => p.f === 'security')).toEqual([expect.objectContaining({ lvl: 'warn', msg: '고유식별정보인데 암호화가 없음' })]);
  });
  it('변경 폼 — 지금 값 · 법정 근거 칸, 상세 — 보안 속성 · 법정 근거 줄', () => {
    const d = detailOf('domain');
    d.domain!.security = { personal: true, protectLevel: null, encrypted: true, encryptMethod: '양방향(ARIA)', privacyKind: 'sensitive', privacyBasis: '법 제23조' };
    const f = Object.fromEntries(chgFields(d).map((x) => [x.l, x.cur]));
    expect(f).toMatchObject({ '보안 속성': '민감정보 · 암호화(양방향)', '법정 근거': '법 제23조' });
    const kv = Object.fromEntries(kvRows(d).map((r) => [r.k, r.v]));
    expect(kv).toMatchObject({ '보안 속성': '민감정보 · 양방향(ARIA)', '법정 근거': '법 제23조' });
  });
  it('[BH-dictionary-175] 반려 문서를 다시 담아도 구분 · 법정 근거가 남는다', () => {
    const it0 = { key: 'x', seq: 1, kind: 'domain', name: '주민C13', state: 'ok' };
    const [a] = redoRows([{ ...it0, op: 'add', after: { privacyKind: 'unique', personal: true, encrypted: false, privacyBasis: '법' } }] as never);
    expect(a!.vals).toMatchObject({ sec: '고유식별정보', basis: '법' });
    const [c] = redoRows([{ ...it0, op: 'change', itemId: 'D-1', itemVer: 1, before: { personal: true, encrypted: false, privacyKind: 'general', privacyBasis: null }, after: { privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '단방향', privacyBasis: '법' } }] as never);
    expect(c!.chg).toMatchObject({ '보안 속성': ['일반 개인정보', '고유식별정보 · 암호화(단방향)'], '법정 근거': ['', '법'] });
  });
});

describe('결재함 — 도메인 변경 내용 글', () => {
  const diff = (before: object, after: object) => changedFields({ op: 'change', kind: 'domain', before, after } as never);
  it('[F-820] 새 신청 = 보안 속성 한 칸(구분) + 법정 근거, 옛 신청(새 칸 없음)의 글은 그대로', () => {
    expect(diff({ personal: true, encrypted: false, encryptMethod: null, privacyKind: 'general', privacyBasis: null }, { privacyKind: 'unique', personal: true, encrypted: true, encryptMethod: '양방향', privacyBasis: '법' })).toEqual([
      { label: '보안 속성', before: '일반 개인정보', after: '고유식별정보 · 암호화(양방향)' },
      { label: '법정 근거', before: '', after: '법' },
    ]);
    expect(diff({ personal: false }, { personal: true, encrypted: true, encryptMethod: '단방향' })).toEqual([{ label: '보안 속성', before: '없음', after: '개인정보 · 암호화(단방향)' }]);
    // [TP3803-03] 한쪽만 바꾼 신청 — 신청하지 않은 쪽을 ‘없음’으로 말하지 않는다
    expect(diff({ privacyKind: 'general', personal: true }, { privacyKind: 'unique', personal: true })).toEqual([{ label: '보안 속성', before: '일반 개인정보', after: '고유식별정보' }]);
    expect(diff({ personal: true, encrypted: true, encryptMethod: '양방향', privacyKind: 'general' }, { privacyKind: 'unique', personal: true })).toEqual([{ label: '보안 속성', before: '일반 개인정보', after: '고유식별정보' }]);
    expect(diff({ encrypted: false, encryptMethod: null }, { encrypted: true, encryptMethod: '단방향' })).toEqual([{ label: '보안 속성', before: '암호화 없음', after: '암호화(단방향)' }]);
    // [TP3803-R1-03] 방법만 바꾼 신청도 결재 화면에 보인다
    expect(diff({ encrypted: true, encryptMethod: '양방향(ARIA)' }, { encrypted: true, encryptMethod: '양방향' })).toEqual([{ label: '보안 속성', before: '암호화(양방향(ARIA))', after: '암호화(양방향)' }]);
    // 신청 전 항목에 구분 칸이 없던 때 — 옛 칸으로 읽는다
    expect(diff({ personal: false, encrypted: false }, { privacyKind: 'general', personal: true, encrypted: false })[0]).toEqual({ label: '보안 속성', before: '없음', after: '일반 개인정보' });
  });
});
