import { describe, expect, it } from 'vitest';
import { DOMAIN_GROUP_LIMITS, checkDomainGroupBody, checkDomainGroupStatusBody } from '@neodb/domain';
import { classProblems, domainGroupBlocks, domainGroupFormProblems, type ClassCtx, type DomainGroupUse } from '@neodb/rules';

/** T-P3-301 도메인 그룹 · 분류 판정 — 문구는 목업 domain-groups.html(groupBlock · gProblems · classState · cfProblems) */
const use = (o: Partial<DomainGroupUse> = {}): DomainGroupUse => ({ src: 'org', status: 'active', classes: [], domains: 0, pending: [], ...o });

describe('그룹을 고칠 수 있는가', () => {
  it('공통 그룹은 조회 전용', () => {
    expect(domainGroupBlocks(use({ src: 'common' }))).toEqual({ edit: '공통(행안부) 표준은 조회 전용입니다', status: '공통(행안부) 표준은 조회 전용입니다', name: null });
  });
  it('사용 중인 분류가 있으면 사용 중지할 수 없다', () => {
    const b = domainGroupBlocks(use({ classes: [{ name: '번호', status: 'active' }, { name: '옛것', status: 'retired' }] }));
    expect(b.status).toBe('사용 중인 분류 1개(번호)가 있어 사용 중지로 바꿀 수 없습니다 — 분류를 먼저 정리하세요');
    expect(b.edit).toBeNull();
  });
  it('신청 중 · 바구니 분류가 가리키면 사용 중지할 수 없다', () => {
    expect(domainGroupBlocks(use({ pending: ['새분류', '둘째'] })).status).toBe('신청 중 · 바구니 분류 2개(새분류, 둘째)가 이 그룹을 가리킵니다');
  });
  it('분류 · 도메인이 묶이면 이름은 잠긴다', () => {
    expect(domainGroupBlocks(use({ classes: [{ name: '옛것', status: 'retired' }], domains: 3 })).name).toBe(
      '분류 1개 · 도메인 3개가 이 그룹 이름으로 묶여 있어 이름은 바꿀 수 없습니다(도메인의 도메인 그룹 값이 이름으로 저장됨) — 설명만 고칠 수 있습니다',
    );
    expect(domainGroupBlocks(use())).toEqual({ edit: null, status: null, name: null });
  });
  it('사용 중지 그룹은 분류가 남아 있어도 다시 사용할 수 있다', () => {
    expect(domainGroupBlocks(use({ status: 'retired', classes: [{ name: 'x', status: 'active' }] })).status).toBeNull();
  });
});

describe('그룹 입력', () => {
  const gs = [{ id: 'G1', name: 'Number', description: '번호' }];
  it('같은 이름은 대소문자를 무시하고 막는다 — 자기 자신은 빼고', () => {
    expect(domainGroupFormProblems({ name: ' number ', description: 'x' }, gs)).toEqual(['같은 이름의 그룹 ‘number’가 있습니다']);
    expect(domainGroupFormProblems({ name: 'number', description: 'x' }, gs, 'G1')).toEqual([]);
  });
  it('이름에 < >는 쓸 수 없고 설명은 500자까지', () => {
    expect(domainGroupFormProblems({ name: 'a<b', description: 'x' }, gs)).toEqual(['그룹명에 < > 를 쓸 수 없습니다']);
    expect(domainGroupFormProblems({ name: 'a', description: 'x'.repeat(500) }, gs)).toEqual([]);
    expect(domainGroupFormProblems({ name: 'a', description: 'x'.repeat(501) }, gs)).toEqual(['설명은 500자 이내 — 지금 501자']);
  });
  it('그대로면 막는다', () => expect(domainGroupFormProblems({ name: 'Number', description: ' 번호 ' }, gs, 'G1')).toEqual(['바뀐 내용이 없습니다']));
  it('본문 파서 — 그룹명 · 설명 · 사유 필수, 앞뒤 공백은 뺀다, 모르는 칸은 거절', () => {
    expect(checkDomainGroupBody({ name: ' 번호 ', description: ' 식별 ', why: ' 정비 ' })).toEqual({ ok: true, value: { name: '번호', description: '식별', why: '정비' } });
    const L = DOMAIN_GROUP_LIMITS;
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ name: '' }, 'name'], [{ description: ' ' }, 'description'], [{ why: '' }, 'why'], [{ name: 'x'.repeat(L.name + 1) }, 'name'], [{ name: 'a<b' }, 'name'],
      [{ description: 'x'.repeat(L.description + 1) }, 'description'], [{ zz: 1 }, 'zz'], [{ why: 'x'.repeat(L.why + 1) }, 'why'],
    ];
    for (const [o, f] of cases) expect(checkDomainGroupBody({ name: 'a', description: 'b', why: 'c', ...o })).toEqual({ ok: false, field: f });
    expect(checkDomainGroupBody(null)).toEqual({ ok: false, field: 'body' });
    expect(checkDomainGroupStatusBody({ status: 'retired', why: ' 정리 ' })).toEqual({ ok: true, value: { status: 'retired', why: '정리' } });
    expect(checkDomainGroupStatusBody({ status: 'off', why: 'x' })).toEqual({ ok: false, field: 'status' });
    expect(checkDomainGroupStatusBody({ status: 'active', why: '' })).toEqual({ ok: false, field: 'why' });
  });
});

describe('분류 신청', () => {
  const ctx = (o: Partial<ClassCtx> = {}): ClassCtx => ({
    classes: [
      { id: 'C1', src: 'org', name: '번호', fw: '번호', group: 'G1', status: 'active' },
      { id: 'C2', src: 'common', name: '금액', fw: '금액', group: 'G1', status: 'active' },
      { id: 'C3', src: 'org', name: '폐기', fw: '폐기', group: 'G1', status: 'retired' },
    ],
    groups: [{ id: 'G1', active: true }, { id: 'G2', active: false }],
    formatWords: ['번호', '금액', '일자'],
    pending: ['신청중'],
    domainsOf: () => [],
    ...o,
  });
  const msgs = (x: Parameters<typeof classProblems>[0], c = ctx()) => classProblems(x, c).map((p) => `${p.lvl}:${p.msg}`);
  it('추가 — 이름 · 형식단어 · 그룹', () => {
    expect(msgs({ op: 'add', name: '일자', fw: '일자', group: 'G1' })).toEqual([]);
    expect(msgs({ op: 'add', name: '', fw: '', group: '' })).toEqual(['block:분류명을 입력하세요']);
    expect(msgs({ op: 'add', name: '새것', fw: '', group: 'G2' })).toEqual(['block:연결 형식단어가 비어 있음', 'block:도메인 그룹을 고르세요']);
    expect(msgs({ op: 'add', name: '번호', fw: '없는말', group: 'G1' })).toEqual(['block:같은 이름의 분류가 있음', 'block:‘없는말’은 형식단어가 아님']);
    expect(msgs({ op: 'add', name: '신청중', fw: '일자', group: 'G1' })).toEqual(['block:같은 이름의 분류 ‘신청중’을 신청 중이거나 바구니에 담았습니다']);
    expect(msgs({ op: 'add', name: '폐기', fw: '일자', group: 'G1' })).toEqual([]);
    expect(msgs({ op: 'add', name: '새것A', fw: '금액', group: 'G1' })).toEqual([
      'warn:‘금액’은 이미 분류 ‘금액’에 연결됨 — 형식단어 하나에 분류 하나가 원칙입니다(용어 검사가 첫 분류만 봄)',
      'warn:분류명이 숫자나 영문 대문자로 끝나면 축약명과 붙어 도메인명 해석이 어긋날 수 있습니다',
    ]);
  });
  it('변경 — 바뀐 칸 · 이름', () => {
    expect(msgs({ op: 'change', id: 'C1' })).toEqual(['block:바뀐 칸이 없습니다']);
    expect(msgs({ op: 'change', id: 'C1', name: '번호', fw: '번호' })).toEqual(['block:바뀐 칸이 없습니다']);
    expect(msgs({ op: 'change', id: 'C1', name: '' })).toEqual(['block:분류명이 비어 있습니다']);
    expect(msgs({ op: 'change', id: 'C1', name: '금액' })).toEqual(['block:같은 이름의 분류 ‘금액’이 있습니다']);
    expect(msgs({ op: 'change', id: 'C1', desc: '설명' })).toEqual([]);
  });
  it('변경 — 형식단어 연결', () => {
    const off = 'warn:기존 형식단어 ‘번호’는 연결이 풀립니다 — ‘번호’로 끝나는 용어의 도메인 검사가 달라집니다';
    expect(msgs({ op: 'change', id: 'C1', fw: '' })).toEqual(['block:연결 형식단어를 고르세요', off]);
    expect(msgs({ op: 'change', id: 'C1', fw: '금액' })[1]).toBe(off);
    expect(msgs({ op: 'change', id: 'C1', fw: '없는말' })).toEqual(['block:‘없는말’은 형식단어가 아님', off]);
  });
  it('변경 — 공통 · 도메인이 쓰는 이름 · 그룹 · 사용 중지', () => {
    expect(msgs({ op: 'change', id: 'C2', desc: 'x' })).toEqual(['block:공통 분류는 기관에서 바꿀 수 없음']);
    expect(msgs({ op: 'change', id: 'C1', name: '새이름' }, ctx({ domainsOf: () => ['번호V20'] }))).toEqual(['block:도메인이 쓰는 분류는 이름을 바꿀 수 없음(도메인명이 분류명으로 시작)']);
    expect(msgs({ op: 'change', id: 'C1', group: 'G2' })).toEqual(['block:사용 중인 도메인 그룹을 고르세요']);
    expect(msgs({ op: 'change', id: 'C3', desc: 'x' })).toEqual(['block:사용 중지된 분류입니다 — 변경 · 사용 중지를 담을 수 없습니다']);
    expect(msgs({ op: 'change', id: '없음', desc: 'x' })).toEqual(['block:분류가 사전에 없음']);
  });
  it('사용 중지 — 도메인이 쓰면 막는다', () => {
    expect(msgs({ op: 'retire', id: 'C1', why: '정리' })).toEqual([]);
    expect(msgs({ op: 'retire', id: 'C1', why: ' ' })).toEqual(['block:사용 중지 사유를 입력해야 담을 수 있습니다']);
    const five = ctx({ domainsOf: () => ['번호V1', '번호V2', '번호V3', '번호V4', '번호V5'] });
    expect(msgs({ op: 'retire', id: 'C1', why: '정리' }, five)).toEqual(['block:도메인 5개(번호V1, 번호V2, 번호V3, 번호V4 외)가 이 분류를 써서 사용 중지로 바꿀 수 없습니다']);
    expect(msgs({ op: 'retire', id: 'C2', why: '정리' })).toEqual(['block:공통 분류는 기관에서 바꿀 수 없음']);
  });
});
