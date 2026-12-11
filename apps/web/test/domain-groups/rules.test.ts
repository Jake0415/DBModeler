// 도메인 그룹 · 분류 화면 규칙 — 거르기 · 주소 · 막는 이유 · 변경 행 · 검사(문구는 rules 결과 그대로)
import { describe, expect, it } from 'vitest';
import { domainGroupFormProblems } from '@neodb/rules';
import * as R from '../../src/pages/domain-groups/dgRules';
import type { BasketRow } from '../../src/pages/dictionary/request/basket';
import { cls, codeDomains, grp, sample } from './server';

const names = codeDomains.map((d) => d.name);
const addRow = (o: Partial<BasketRow> = {}): BasketRow => ({ key: 'b1', kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G4', group: '코드' }, ...o });
const view = (b: BasketRow[] = []) => R.viewOf(sample(), b);
const K = (id: string) => sample().items.flatMap((g) => g.classes).find((c) => c.id === id)!;
const none = { q: '', src: '', st: '' } as const;
const all = new Set(['G1', 'G4', 'G7', 'G8']);

describe('목록 · 거르기', () => {
  it('[BH-domain-groups-008] 그룹이 맞으면 분류를 모두, 아니면 분류명 · 형식단어 · 초성 · 여러 단어 · 띄어쓰기 무시로 찾는다', () => {
    const find = (q: string) => R.treeOf(view(), { ...none, q }, all).rows.map((r) => [r.g.name, r.cs.map((c) => c.name)]);
    expect(find('코드')).toEqual([['코드', ['코드', '여부', '구분', '상태']]]);
    expect(find('ㅇㅂ')).toEqual([['코드', ['여부']]]);
    expect(find('일 자')).toEqual([['날짜/시간', ['연월일']]]);
    expect(find('빈그룹 설명')[0]![0]).toBe('빈그룹');
    expect(find('zz')).toEqual([]);
  });
  it('[BH-domain-groups-009] 출처 · 상태 칩 — ‘신청’은 변경이 걸린 분류와 새 분류', () => {
    const f = (o: Partial<R.Cond>, b: BasketRow[] = []) => R.treeOf(view(b), { ...none, ...o }, all).rows.map((r) => [r.g.id, r.cs.map((c) => c.id), r.ps.map((p) => p.name)]);
    expect(f({ src: '공통' })).toEqual([['G1', ['K01'], []]]);
    expect(f({ st: '미사용' })).toEqual([['G4', ['K10'], []], ['G8', [], []]]);
    expect(f({ st: '신청' }, [addRow()])).toEqual([['G4', ['K11'], ['비율']], ['G7', [], ['순번']]]);
  });
  it('검색어나 ‘신청’이면 접은 그룹도 펼쳐 보인다 [BH-domain-groups-007]', () => {
    const op = (o: Partial<R.Cond>) => R.treeOf(view(), { ...none, ...o }, new Set<string>()).rows.every((r) => r.open);
    expect(op({})).toBe(false);
    expect(op({ q: '코드' })).toBe(true);
    expect(op({ st: '신청' })).toBe(true);
  });
  it('[BH-domain-groups-012] 없는 그룹을 가리키는 새 분류는 따로 모은다', () => {
    const t = R.treeOf(view([addRow({ vals: { gid: 'GX', fw: '율' } })]), none, all);
    expect(t.orphan.map((p) => p.name)).toEqual(['비율']);
    expect(R.treeOf(view([addRow({ vals: { gid: 'GX' } })]), { ...none, src: '공통' }, all).orphan).toEqual([]);
  });
  it('[BH-domain-groups-010] 결과 줄 글 — 해당 부분만', () => {
    expect(R.summary(view())).toBe('그룹 4개 · 분류 5개 · 신청 중 · 바구니 분류 1개 · 변경 · 사용 중지 신청 중 · 바구니 1개');
    expect(R.summary(R.viewOf({ items: [], pending: [] }, []))).toBe('그룹 0개 · 분류 0개');
  });
  it('[BH-domain-groups-013] 주소 읽기 · 쓰기 — 모르는 값은 버리고 남의 칸은 둔다', () => {
    expect(R.readUrl('?q=%EC%BD%94&src=%EA%B8%B0%EA%B4%80&st=x&sel=G4')).toEqual({ q: '코', src: '기관', st: '', sel: 'G4' });
    expect(new URLSearchParams(R.writeUrl('?as=x&sel=G1', { q: '', src: '', st: '신청' }, null)).toString()).toBe(new URLSearchParams({ as: 'x', st: '신청' }).toString());
    expect(R.writeUrl('?sel=G1', none, null)).toBe('');
  });
});

describe('막는 이유', () => {
  it('그룹: 내 바구니 분류까지 본다 [BH-domain-groups-020]', () => {
    const v = view([addRow({ vals: { gid: 'G7', fw: '율' } })]);
    expect(R.groupBlocks(v, v.items[2]!).status).toBe('신청 중 · 바구니 분류 2개(비율, 순번)가 이 그룹을 가리킵니다');
    expect(R.groupBlocks(v, v.items[1]!).status).toBe('사용 중인 분류 3개(코드, 여부, 상태)가 있어 사용 중지로 바꿀 수 없습니다 — 분류를 먼저 정리하세요');
  });
  const st = (id: string, bk?: BasketRow, doms: string[] = []) => R.classState(K(id), R.viewOf(sample(), bk ? [bk] : []), doms);
  it('[BH-domain-groups-039] 사용 중지된 분류 · 진행 중', () => {
    expect(st('K10').chg).toBe('사용 중지된 분류입니다 — 변경 · 사용 중지를 담을 수 없습니다');
    expect(st('K11').chg).toBe('REQ-2026-0007에서 이 분류를 신청 중(변경) — 결재가 끝난 뒤 다시 담으세요');
    expect(st('K09')).toMatchObject({ chg: '', unuse: '', nameLock: '' });
    expect(R.classState({ ...K('K11'), request: { doc: null, op: 'retire' } }, view(), []).chg).toBe('다른 신청에서 이 분류를 신청 중(사용 중지) — 결재가 끝난 뒤 다시 담으세요');
  });
  it('[BH-domain-groups-041][BH-domain-groups-044] 도메인이 쓰는 분류', () => {
    const s = st('K08', undefined, names);
    expect(s.unuse).toBe('도메인 5개(코드C1, 코드C2, 코드C3, 코드C4 외)가 이 분류를 써서 사용 중지로 바꿀 수 없습니다');
    expect(s.nameLock).toBe('도메인 5개(코드C1, 코드C2, 코드C3, 코드C4 외)의 이름이 분류명으로 시작해 분류명은 바꿀 수 없습니다(연결 형식단어 · 도메인 그룹 · 설명만)');
    // 상세가 200개까지만 주어도 수는 전체
    expect(R.classState({ ...K('K08'), domainCount: 250 }, view(), names).unuse).toContain('도메인 250개(');
  });
  it('[BH-domain-groups-040][BH-domain-groups-042] 바구니에 담긴 분류', () => {
    const rt = addRow({ op: 'retire', id: 'K09', name: '여부', why: '안 씀' });
    expect(st('K09', rt)).toMatchObject({ chg: '바구니에 사용 중지로 담겨 있습니다 — 바구니에서 빼야 변경을 담을 수 있습니다', unuse: '이미 바구니에 사용 중지로 담겨 있습니다' });
    expect(st('K09', addRow({ op: 'change', id: 'K09', name: '여부', chg: {} }))).toMatchObject({ chg: '', unuse: '바구니에 변경으로 담겨 있습니다 — 바구니에서 빼야 사용 중지를 담을 수 있습니다' });
  });
});

describe('분류 변경', () => {
  const v = view();
  const ctx = (o: Partial<R.FormCtx> = {}): R.FormCtx => ({ view: v, fws: ['코드', '여부', '율', '일자'], basket: [], doms: [], ...o });
  const from = (id: string, o: Partial<R.ClassValues> = {}) => ({ ...R.valuesOf(K(id)), ...o });
  const msgs = (id: string, o: Partial<R.ClassValues>, c = ctx(), inBk = false) => R.changeProblems(K(id), from(id, o), c, inBk).map((p) => `${p.lvl}:${p.msg}`);
  it('[BH-domain-groups-047] 바뀐 칸이 없을 때', () => {
    expect(msgs('K09', {})).toEqual(['block:바뀐 칸이 없습니다']);
    expect(msgs('K09', {}, ctx(), true)).toEqual(['block:바뀐 칸이 없습니다 — 담긴 변경을 빼려면 바구니에서 지우세요']);
  });
  it('[BH-domain-groups-048] 분류명 비움 · 겹침 · 신청 중 겹침', () => {
    expect(msgs('K09', { name: ' ' })).toContain('block:분류명이 비어 있습니다');
    expect(msgs('K09', { name: '코드' })).toContain('block:같은 이름의 분류 ‘코드’가 있습니다');
    expect(msgs('K09', { name: '순번' })).toContain('block:같은 이름의 분류 ‘순번’을 신청 중이거나 바구니에 담았습니다');
    expect(msgs('K09', { name: '비율' }, ctx({ basket: [addRow()] }))).toContain('block:같은 이름의 분류 ‘비율’을 신청 중이거나 바구니에 담았습니다');
  });
  it('[BH-domain-groups-049] 숫자 · 영문 대문자로 끝나는 이름은 주의', () => {
    expect(msgs('K09', { name: '여부A' })).toEqual(['warn:분류명이 숫자나 영문 대문자로 끝나면 축약명과 붙어 도메인명 해석이 어긋날 수 있습니다']);
    expect(R.addProblems({ name: '여부2', fw: '율', groupId: 'G4', desc: '' }, ctx(), null).map((p) => p.lvl)).toEqual(['warn']);
  });
  it('[BH-domain-groups-050] 연결 형식단어를 비우거나 바꿀 때', () => {
    expect(msgs('K09', { fw: '' })).toContain('block:연결 형식단어를 고르세요');
    const m = msgs('K09', { fw: '코드' });
    expect(m).toContain('warn:‘코드’는 이미 분류 ‘코드’에 연결됨 — 형식단어 하나에 분류 하나가 원칙입니다(용어 검사가 첫 분류만 봄)');
    expect(m).toContain('warn:기존 형식단어 ‘여부’는 연결이 풀립니다 — ‘여부’로 끝나는 용어의 도메인 검사가 달라집니다');
  });
  it('[BH-domain-groups-051] 결재 검사와 같은 규칙 — 바구니의 형식단어 Y도 형식단어', () => {
    expect(R.changeProblems(K('K01'), from('K01', { name: 'x' }), ctx(), false).map((p) => p.msg)).toEqual(['공통 분류는 기관에서 바꿀 수 없음']);
    expect(msgs('K08', { name: '코드값' }, ctx({ doms: names }))).toContain('block:도메인이 쓰는 분류는 이름을 바꿀 수 없음(도메인명이 분류명으로 시작)');
    expect(msgs('K09', { fw: '없음말' })).toContain('block:‘없음말’은 형식단어가 아님');
    const word: BasketRow = { key: 'w', kind: 'word', op: 'add', name: '없음말', vals: { fmt: 'Y' } };
    expect(msgs('K09', { fw: '없음말' }, ctx({ basket: [word] })).some((x) => x.startsWith('block'))).toBe(false);
    expect(msgs('K09', { groupId: 'G8' })).toContain('block:사용 중인 도메인 그룹을 고르세요');
  });
  it('바뀐 칸만 행에 담고, 그룹은 이름으로 보이고 id는 따로 싣는다. 다시 열면 담은 값으로', () => {
    const row = R.changeRow(K('K09'), from('K09', { groupId: 'G7', desc: ' 새 설명 ' }), v);
    expect(row).toMatchObject({ kind: 'class', op: 'change', id: 'K09', ver: 1, name: '여부', chg: { 도메인그룹: ['코드', '빈그룹'], 설명: ['', '새 설명'] }, vals: { gid: 'G7' } });
    expect(R.valuesOf(K('K09'), row)).toEqual({ name: '여부', fw: '여부', groupId: 'G7', desc: '새 설명' });
    expect(R.retireRow(K('K09'), ' 안 씀 ')).toMatchObject({ kind: 'class', op: 'retire', id: 'K09', ver: 1, why: '안 씀' });
  });
  it('형식단어 목록 글 [BH-domain-groups-045]', () => {
    const word: BasketRow = { key: 'w', kind: 'word', op: 'add', name: '새말', vals: { fmt: 'Y' } };
    expect(R.fwOptions(ctx({ basket: [word] }), K('K09')).map((o) => o.label)).toEqual(['코드 — 분류 ‘코드’에 연결됨', '여부 — 이 분류(현재)', '율 — 연결 안 됨', '일자 — 분류 ‘연월일’에 연결됨', '새말 — 바구니의 새 단어']);
    expect(R.freeWords(ctx({ basket: [word] }), K('K09'))).toEqual(['율', '새말']);
  });
});

describe('분류 추가', () => {
  const ctx = (o: Partial<R.FormCtx> = {}): R.FormCtx => ({ view: view(), fws: ['코드', '율'], basket: [], doms: [], ...o });
  const dict = { classes: [], groups: [], dict: [{ id: 'W', kind: 'word', name: '율', abbr: 'R', ver: 1, status: 'active', isFormat: true, forbid: ['비률'] }], types: [], open: [{ doc: 'REQ-2026-0020', item: { kind: 'class', op: 'add', name: '둘째' } }] } as unknown as Parameters<typeof R.addProblems>[2];
  const p = (o: Partial<R.ClassValues>, c = ctx()) => R.addProblems({ name: '비율', fw: '율', groupId: 'G4', desc: '', ...o }, c, dict).map((x) => x.msg);
  it('[BH-domain-groups-061] 사전 화면과 같은 항목 검사 + 연결 주의', () => {
    expect(p({})).toEqual([]);
    expect(p({ name: '코드' })).toContain('같은 이름의 분류가 있음');
    expect(p({ name: '둘째' })).toContain('REQ-2026-0020에서 같은 이름을 신청 중');
    expect(p({}, ctx({ basket: [addRow()] }))).toContain('같이 작성 중인 행과 이름이 겹침');
    expect(p({ name: '비률' }).join()).toContain('금칙어 — \'율\'');
    expect(p({ fw: '' })).toContain('연결 형식단어가 비어 있음');
    expect(p({ fw: '없음말' }).join()).toContain('은 형식단어가 아님');
    expect(p({ groupId: 'G8' })).toContain('도메인 그룹을 고르세요');
    expect(p({ fw: '코드' }).join()).toContain('이미 분류 ‘코드’에 연결됨');
    // 신청 중(목록)만 아는 이름도 막는다
    expect(p({ name: '순번' }).join()).toContain('신청 중이거나');
  });
  it('사전 문맥을 못 읽었어도 rules 판정은 한다', () => {
    expect(R.addProblems({ name: '코드', fw: '', groupId: '', desc: '' }, ctx(), null).filter((x) => x.lvl === 'block').length).toBe(3);
  });
});

describe('그룹 저장', () => {
  it('[BH-domain-groups-026][BH-domain-groups-027][BH-domain-groups-028][BH-domain-groups-029] 입력 막힘은 rules 문구 그대로', () => {
    const gs = [grp({ id: 'G1', name: 'Code', description: 'd' }), grp({ id: 'G2', name: '이름', description: 'd' })];
    const f = (name: string, desc: string, self?: string) => R.groupFormProblems({ name, desc }, gs, self);
    expect(f('code', 'd')).toEqual(['같은 이름의 그룹 ‘code’가 있습니다']);
    expect(f('a<b', 'd')).toEqual(['그룹명에 < > 를 쓸 수 없습니다']);
    expect(f('x', 'a'.repeat(501))).toEqual(['설명은 500자 이내 — 지금 501자']);
    expect(f('이름', 'd', 'G2')).toEqual(['바뀐 내용이 없습니다']);
    expect(f('code', 'd')).toEqual(domainGroupFormProblems({ name: 'code', description: 'd' }, gs));
  });
  const fail = (status: number, code: string, detail?: object) => R.groupFailure(status, { code, message: '서버 글', ...(detail ? { detail } : {}) } as never);
  it('실패 해석 — 403 · 409 낡음 · 잠김 · 공통 · 상태 · 404 · 그 밖 [BH-domain-groups-031][BH-domain-groups-032]', () => {
    expect(fail(403, 'FORBIDDEN')).toEqual({ text: '도메인 그룹 직접 관리 권한(DA)이 필요합니다', reload: false, close: false });
    expect(fail(403, 'FORBIDDEN_STALE_PERMISSION').text).toBe('서버 글');
    expect(fail(409, 'CONFLICT_STALE_REVISION', { rev: 3 })).toEqual({ text: R.STALE_TEXT, reload: true, close: false });
    expect(fail(409, 'CONFLICT_STATE', { reason: 'name_locked' })).toMatchObject({ text: '사용 중인 그룹은 이름을 바꿀 수 없습니다', reload: true });
    expect(fail(409, 'CONFLICT_STATE', { reason: 'common' })).toMatchObject({ text: '공통(행안부) 표준은 조회 전용입니다', close: true });
    expect(fail(409, 'CONFLICT_STATE', { reason: 'in_use' })).toEqual({ text: '서버 글', reload: true, close: true });
    expect(fail(409, 'CONFLICT_DUPLICATE', { reason: 'name' })).toEqual({ text: '서버 글', reload: true, close: false });
    expect(fail(404, 'NOT_FOUND')).toEqual({ text: '서버 글', reload: true, close: true });
    expect(fail(400, 'VALIDATION_FORMAT').text).toBe('서버 글');
    expect(fail(0, 'SERVER_INTERNAL').text).toContain('저장하지 않았습니다');
  });
  it('변경 기록 글', () => {
    const l = (act: string, detail = {}) => R.logAct({ act, detail } as never);
    expect(l('edit', { name: ['가', '나'], description: ['a', 'b'] })).toBe('그룹 수정(이름 가 → 나 · 설명)');
    expect(l('edit')).toBe('그룹 수정');
    expect(l('retire')).toBe('그룹 사용 중지');
    expect(R.atText('엉터리')).toBe('엉터리');
    expect(R.atText('2026-12-11T01:02:00.000Z')).toMatch(/^2026-12-1\d \d\d:02/);
  });
  it('분류 도우미 cls는 시험 자료', () => expect(cls({ id: 'a', name: 'b' }).fw).toBe('b'));
});
