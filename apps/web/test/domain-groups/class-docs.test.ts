// 결재 문서 · 변경 내역 · 다시 신청의 분류(class) 항목 — 이름 · 바뀐 칸 · 사유(T-P3-303 잇기)
import { describe, expect, it } from 'vitest';
import { checkApprovalClassItem } from '@neodb/domain';
import type { ApprovalItem, DictChange } from '@neodb/api-client';
import { changedFields } from '../../src/pages/approvals/apprRules';
import { fromListChange, toRow } from '../../src/pages/dict-history/historyRules';
import { redoRows } from '../../src/pages/dictionary/request/redo';
import { requestBody, submitFailure } from '../../src/pages/dictionary/request/submit';
import type { BasketRow } from '../../src/pages/dictionary/request/basket';

const base = { abbr: '', dep: [], status: 'pending', rejectWhy: null, itemId: null, itemVer: null };
const items = [
  { ...base, key: 'a', seq: 1, kind: 'class', op: 'add', name: '비율', after: { name: '비율', fw: '율', groupId: 'G4', description: '비' }, before: null },
  { ...base, key: 'b', seq: 2, kind: 'class', op: 'change', itemId: 'K09', itemVer: 2, name: '여부', before: { name: '여부', ver: 2, status: 'active', fw: '여부', groupId: 'G4', description: '' }, after: { name: '유무', fw: '유무', groupId: 'G2', description: '있고 없음' } },
  { ...base, key: 'c', seq: 3, kind: 'class', op: 'retire', itemId: 'K10', itemVer: 1, name: '구분', before: null, after: null, why: '안 씀' },
] as unknown as ApprovalItem[];
const names = (id: string) => ({ G4: '코드', G2: '번호' })[id] ?? id;

describe('다시 신청 — 분류 항목', () => {
  it('추가의 네 칸 · 변경의 바뀐 칸 · 사용 중지 사유를 되살려 처음과 같은 신청 본문이 된다', () => {
    const rows = redoRows(items, '반려 의견', 'REQ-1');
    expect(rows[0]).toMatchObject({ kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G4', desc: '비' }, back: '반려 의견' });
    expect(rows[1]).toMatchObject({ kind: 'class', op: 'change', id: 'K09', ver: 2, chg: { 분류명: ['여부', '유무'], '연결 형식단어': ['여부', '유무'], 도메인그룹: ['G4', 'G2'], 설명: ['', '있고 없음'] }, vals: { gid: 'G2' } });
    expect(rows[2]).toMatchObject({ kind: 'class', op: 'retire', id: 'K10', ver: 1, why: '안 씀' });
    const sent = requestBody(rows, '다시', '', 'bk').items as unknown[];
    expect(sent).toEqual([
      { kind: 'class', op: 'add', name: '비율', after: items[0]!.after },
      { kind: 'class', op: 'change', id: 'K09', ver: 2, name: '여부', after: items[1]!.after },
      { kind: 'class', op: 'retire', id: 'K10', ver: 1, name: '구분', why: '안 씀' },
    ]);
    for (const x of sent) expect(checkApprovalClassItem(x).ok).toBe(true);
  });
  it('바꾸지 않은 칸은 되살리지 않는다', () => {
    const [r] = redoRows([{ ...items[1]!, before: { name: '여부', description: '' }, after: { description: '새' } } as ApprovalItem]);
    expect(r!.chg).toEqual({ 설명: ['', '새'] });
    expect(r!.vals).toBeUndefined();
  });
});

describe('결재 문서 — 분류 항목의 바뀐 칸', () => {
  it('칸 이름은 한글, 그룹은 이름으로(모르는 그룹은 id)', () => {
    expect(changedFields(items[1]!, names)).toEqual([
      { label: '분류명', before: '여부', after: '유무' },
      { label: '연결 형식단어', before: '여부', after: '유무' },
      { label: '도메인그룹', before: '코드', after: '번호' },
      { label: '설명', before: '', after: '있고 없음' },
    ]);
    expect(changedFields(items[1]!).find((f) => f.label === '도메인그룹')).toMatchObject({ before: 'G4', after: 'G2' });
  });
});

describe('변경 내역 — 분류 줄', () => {
  const c = {
    act: 'change', at: '2026-12-01T05:20:00.000Z', by: 'tda', byName: '디에이', docId: 'REQ-1', item: '여부', itemId: 'K09', kind: 'class', origin: 'approved', pub: null, req: 'tmod', reqName: '모델러', ver: 3,
    fields: [{ field: 'groupId', label: '도메인 그룹', before: 'G4', after: 'G2' }],
  } as unknown as DictChange;
  it('종류 이름 · 그룹 이름을 보이고, 공표 대상이 아니라 차수는 비운다', () => {
    expect(toRow(fromListChange(c), names)).toMatchObject({ kind: '도메인분류', pub: '—', fields: [{ label: '도메인 그룹', before: '코드', after: '번호' }] });
    expect(toRow(fromListChange({ ...c, kind: 'word' } as DictChange)).pub).toBe('미공표');
  });
});

describe('신청 실패 — 분류 항목은 요청 순번으로 온다', () => {
  // 보낸 순서: 단어 w(0) · 분류 c1(1) · 분류 변경 c2(2)
  const rows: BasketRow[] = [
    { key: 'c2', kind: 'class', op: 'change', id: 'K09', ver: 2, name: '여부', chg: { 설명: ['', 'x'] } },
    { key: 'c1', kind: 'class', op: 'add', name: '비율', vals: { fw: '율', gid: 'G4', desc: '비' } },
    { key: 'w', kind: 'word', op: 'add', name: '율', abbr: 'RT' },
  ];
  const err = (code: string, detail: unknown) => ({ code, message: '신청하지 않았습니다. 항목이 틀렸습니다. 고치세요', detail }) as never;
  it('409 겹침 · 옛 버전을 그 줄에 표시한다', () => {
    const dup = submitFailure(409, err('CONFLICT_DUPLICATE', { items: ['w', 1] }), rows);
    expect(Object.keys(dup.marks).sort()).toEqual(['c1', 'w']);
    expect(dup.text).toContain('비율');
    expect(submitFailure(409, err('CONFLICT_STALE_REVISION', { items: [2] }), rows).marks).toEqual({ c2: '사전이 바뀌었습니다 — 다시 불러오기' });
  });
  it('400 — 항목마다 서버가 준 이유를 표시한다', () => {
    const f = submitFailure(400, err('VALIDATION_FORMAT', { items: [{ index: 1, problems: [{ f: 'name', msg: '이미 있는 분류', lvl: 'block' }] }, { key: 'w', problems: [{ f: 'abbr', msg: '약어가 겹침', lvl: 'block' }] }] }), rows);
    expect(f.marks).toEqual({ c1: '이미 있는 분류', w: '약어가 겹침' });
  });
  it('없는 순번은 무시한다', () => {
    expect(submitFailure(409, err('CONFLICT_STALE_REVISION', { items: [9] }), rows).marks).toEqual({});
  });
});
