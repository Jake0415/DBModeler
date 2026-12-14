// 설정 › 사용자 · 역할(SC-42) 화면 규칙 — 목업 settings.html 517줄 stBadge · 574 ~ 581줄 목록 · 584줄 fmtPhone · 586 ~ 607줄 problems ·
// 665 ~ 713줄 저장(바뀐 칸만 보냄). 순수 함수라 화면 없이 시험한다.
import { describe, expect, it } from 'vitest';
import { ROLE_NAME } from '@neodb/domain';
import { PERMS } from '@neodb/rules';
import { userItem as user } from './fixtures';
import {
  ALL_NOTE,
  createBody,
  daysLeft,
  emptyForm,
  filterUsers,
  fmtPhone,
  formOf,
  formProblems,
  SETTINGS_NEED,
  SETTINGS_WHAT,
  localDay,
  patchOf,
  editPatch,
  permLines,
  statusBadges,
  systemOptions,
  sysNames,
} from '../src/pages/settings/userRules';

const TODAY = '2026-12-03';

describe('[BH-settings-081] 상태 배지 stBadge — 목업 517줄', () => {
  it('[BH-settings-081] 기한 만료 > (30일 안 D-n) + 사용 중지 · 잠김 · 사용', () => {
    expect(statusBadges(user({ id: 'a', until: '2026-12-02' }), TODAY)).toEqual([{ cls: 'b-danger', text: '기한 만료' }]);
    expect(statusBadges(user({ id: 'b', until: '2026-12-10' }), TODAY)).toEqual([
      { cls: 'b-warning', text: 'D-7', title: '사용 기한 2026-12-10' },
      { cls: 'b-success', text: '사용' },
    ]);
    expect(statusBadges(user({ id: 'c', until: '2027-01-02' }), TODAY)).toEqual([{ cls: 'b-warning', text: 'D-30', title: '사용 기한 2027-01-02' }, { cls: 'b-success', text: '사용' }]);
    expect(statusBadges(user({ id: 'd', until: '2027-01-03' }), TODAY)).toEqual([{ cls: 'b-success', text: '사용' }]);
    expect(statusBadges(user({ id: 'e', status: 'stopped', until: '2026-12-10' }), TODAY)).toEqual([{ cls: '', text: '사용 중지' }]);
    expect(statusBadges(user({ id: 'f', status: 'locked' }), TODAY)).toEqual([{ cls: 'b-warning', text: '잠김' }]);
    expect(statusBadges(user({ id: 'g', until: TODAY }), TODAY)).toEqual([{ cls: 'b-warning', text: 'D-0', title: `사용 기한 ${TODAY}` }, { cls: 'b-success', text: '사용' }]);
  });

  it('daysLeft는 날짜 차이(기한 없으면 null)', () => {
    expect(daysLeft(null, TODAY)).toBeNull();
    expect(daysLeft('2026-12-10', TODAY)).toBe(7);
    expect(daysLeft('2026-12-01', TODAY)).toBe(-2);
  });
});

describe('목록 거르기 — 목업 574 ~ 579줄', () => {
  const list = [
    user({ id: 'kim', name: '김모델', company: '가나SI', org: '1팀', mail: 'kim@ga.na' }),
    user({ id: 'park', name: '박설계', status: 'stopped' }),
    user({ id: 'lee', name: '이현업', status: 'locked', until: '2026-12-08' }),
    user({ id: 'choi', name: '최감리', until: '2026-12-20' }),
  ];
  const ids = (q: string, st: string) => filterUsers(list, q, st, TODAY).map((u) => u.id);

  it('[BH-settings-082] 찾기는 이름 · ID · 회사 · 부서 · 이메일(대소문자 무시, 여러 낱말은 모두)', () => {
    expect(ids('김모', '')).toEqual(['kim']);
    expect(ids('PARK', '')).toEqual(['park']);
    expect(ids('가나si', '')).toEqual(['kim']);
    expect(ids('1팀', '')).toEqual(['kim']);
    expect(ids('ga.na', '')).toEqual(['kim']);
    expect(ids('김모델 1팀', '')).toEqual(['kim']);
    expect(ids('김모델 2팀', '')).toEqual([]);
    expect(ids('  ', '')).toEqual(['kim', 'park', 'lee', 'choi']);
  });

  it('[BH-settings-083] 상태 칩 — 사용 · 중지 · 잠김 · 7일 안 만료(기한 7일 이하)', () => {
    expect(ids('', 'active')).toEqual(['kim', 'choi']);
    expect(ids('', 'stopped')).toEqual(['park']);
    expect(ids('', 'locked')).toEqual(['lee']);
    expect(ids('', 'soon')).toEqual(['lee']);
    expect(ids('이', 'locked')).toEqual(['lee']);
  });
});

describe('[BH-settings-089] 전화번호 자동 하이픈 — 목업 584줄', () => {
  it('[BH-settings-089] 숫자만 남기고 02 지역번호를 구분해 - 를 넣는다(최대 11자리)', () => {
    expect(fmtPhone('01012345678')).toBe('010-1234-5678');
    expect(fmtPhone('010-123')).toBe('010-123');
    expect(fmtPhone('0101234')).toBe('010-1234');
    expect(fmtPhone('021234567')).toBe('02-123-4567');
    expect(fmtPhone('0212345678')).toBe('02-1234-5678');
    expect(fmtPhone('010abc1234567899')).toBe('010-1234-5678');
    expect(fmtPhone('01')).toBe('01');
  });
});

describe('양식 검증 problems — 목업 586 ~ 607줄', () => {
  const others = [user({ id: 'kim01', mail: 'kim@kda.or.kr' })];
  const okNew = { ...emptyForm(), org: '데이터팀', name: '새사람', phone: '010-1111-2222', mail: 'new@kda.or.kr', id: 'newbie', roles: ['modeler' as const], systems: ['ERP'] };
  const check = (f: Partial<typeof okNew>, isNew = true) => formProblems({ ...okNew, ...f }, { isNew, users: others, editingId: isNew ? null : 'kim01', allAck: false });

  it('[BH-settings-090] 필수 칸을 비우면 ‘(이름)을/를 입력하세요’ — 칸 순서대로', () => {
    expect(check({ company: '', org: ' ', name: '', phone: '', mail: '' })).toEqual({
      company: '회사명을 입력하세요',
      org: '부서명을 입력하세요',
      name: '이름을 입력하세요',
      phone: '전화번호를 입력하세요',
      mail: '이메일을 입력하세요',
    });
    expect(check({})).toEqual({});
  });

  it('[BH-settings-091] 전화번호 형식', () => {
    expect(check({ phone: '010-12-3' }).phone).toBe('전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)');
    expect(check({ phone: '02-123-4567' }).phone).toBeUndefined();
  });

  it('[BH-settings-092] 이메일 형식(.. 포함)', () => {
    expect(check({ mail: 'a@b' }).mail).toBe('이메일 형식이 맞지 않습니다');
    expect(check({ mail: 'a..b@kda.or.kr' }).mail).toBe('이메일 형식이 맞지 않습니다');
  });

  it('[BH-settings-093] 다른 계정과 같은 이메일(대소문자 무시) — 자기 계정은 빼고', () => {
    expect(check({ mail: 'KIM@kda.or.kr' }).mail).toBe('이미 등록된 이메일입니다');
    expect(check({ mail: 'kim@kda.or.kr' }, false).mail).toBeUndefined();
  });

  it('[BH-settings-094] [BH-settings-095] [BH-settings-096] ID 비움 · 형식 · 이미 쓰는 ID(등록만)', () => {
    expect(check({ id: '' }).id).toBe('ID를 입력하세요');
    expect(check({ id: '1abc' }).id).toBe('영문 소문자로 시작 · 소문자 · 숫자 · . _ - · 4~20자');
    expect(check({ id: 'abc' }).id).toBe('영문 소문자로 시작 · 소문자 · 숫자 · . _ - · 4~20자');
    expect(check({ id: 'kim01' }).id).toBe('이미 쓰는 ID입니다');
    expect(check({ id: 'Kim' }).id).toBe('영문 소문자로 시작 · 소문자 · 숫자 · . _ - · 4~20자');
    expect(check({ id: '' }, false).id).toBeUndefined();
  });

  it('[BH-settings-098] 역할도 조회만도 고르지 않음', () => {
    expect(check({ roles: [], viewOnly: false }).roles).toBe('역할을 하나 이상 고르거나 [조회만]을 고르세요');
    expect(check({ roles: [], viewOnly: true }).roles).toBeUndefined();
  });

  it('[BH-settings-099] 담당 시스템을 하나도 고르지 않음', () => {
    expect(check({ systems: [] }).systems).toBe('담당 시스템을 하나 이상 고르세요');
  });

  it('[BH-settings-100] 외주 · 감리 소속인데 사용 기한 비움', () => {
    expect(check({ kind: 'out', until: '' }).until).toBe('외주 · 감리 계정은 사용 기한이 필요합니다');
    expect(check({ kind: 'aud', until: '2027-01-01' }).until).toBeUndefined();
  });

  it('[BH-settings-101] 조회 범위 예외를 켰는데 사유 비움', () => {
    expect(check({ scx: true, scwhy: ' ' }).scwhy).toBe('조회 범위 예외의 사유를 적으세요');
  });

  it('외주 · 감리에게 담당 ‘전체’ — 한 번 알리고(다시 저장하면 그대로)', () => {
    expect(check({ kind: 'out', until: '2027-01-01', systems: ['전체'] }).systems).toBe(ALL_NOTE);
    const again = formProblems({ ...okNew, kind: 'out', until: '2027-01-01', systems: ['전체'] }, { isNew: true, users: others, editingId: null, allAck: true });
    expect(again.systems).toBeUndefined();
  });
});

describe('저장 요청 — 등록 본문 · 바뀐 칸만 보내는 수정', () => {
  const prev = user({ id: 'lee', roles: ['modeler'], systems: ['ERP'], until: null, mail: 'lee@kda.or.kr' });

  it('[BH-settings-113] 등록 본문 — 이메일 소문자 · 앞뒤 공백 제거 · 조회만이면 roles []', () => {
    const f = { ...emptyForm(), company: ' 한국데이터진흥원 ', org: '팀', name: '새', phone: '010-1111-2222', mail: 'New@KDA.or.kr', id: 'NewOne', roles: [], viewOnly: true, systems: ['전체'] };
    expect(createBody(f)).toEqual({
      id: 'newone',
      company: '한국데이터진흥원',
      org: '팀',
      name: '새',
      phone: '010-1111-2222',
      mail: 'new@kda.or.kr',
      kind: 'in',
      roles: [],
      viewOnly: true,
      systems: ['전체'],
      until: null,
      viewScope: null,
      viewWhy: null,
    });
    expect(createBody({ ...f, kind: 'out', until: '2027-01-31', scx: true, scwhy: '사업 요청' })).toMatchObject({ kind: 'out', until: '2027-01-31', viewScope: 'org', viewWhy: '사업 요청' });
    expect(createBody({ ...f, scx: true, scwhy: 'x' })).toMatchObject({ viewScope: 'sys' });
  });

  it('[BH-settings-126] 바뀐 칸만 — 아무것도 안 바뀌면 빈 요청', () => {
    expect(patchOf(prev, formOf(prev), false)).toEqual({});
    expect(patchOf(prev, { ...formOf(prev), name: '이현업2', phone: '010-9999-8888' }, false)).toEqual({ name: '이현업2', phone: '010-9999-8888' });
    expect(patchOf(prev, { ...formOf(prev), mail: 'LEE@kda.or.kr' }, false)).toEqual({});
  });

  it('[BH-settings-126] 역할 · 담당 시스템은 순서와 상관없이 비교, 조회만으로 바꾸면 roles [] + viewOnly', () => {
    const p2 = user({ id: 'p2', roles: ['modeler', 'da'], systems: ['ERP', 'RQMS'] });
    expect(patchOf(p2, { ...formOf(p2), roles: ['da', 'modeler'], systems: ['RQMS', 'ERP'] }, false)).toEqual({});
    expect(patchOf(p2, { ...formOf(p2), roles: [], viewOnly: true }, false)).toEqual({ roles: [], viewOnly: true });
    expect(patchOf(p2, { ...formOf(p2), systems: ['ERP'] }, false)).toEqual({ systems: ['ERP'] });
  });

  it('소속 · 기한 · 조회 범위 — 바뀌었을 때만', () => {
    expect(patchOf(prev, { ...formOf(prev), kind: 'out', until: '2027-01-31' }, false)).toEqual({ kind: 'out', until: '2027-01-31' });
    expect(patchOf(prev, { ...formOf(prev), scx: true, scwhy: '특수' }, false)).toEqual({ viewScope: 'sys', viewWhy: '특수' });
    const ex = user({ id: 'ex', viewScope: 'sys', viewWhy: '특수' });
    expect(patchOf(ex, { ...formOf(ex), scx: false }, false)).toEqual({ viewScope: null, viewWhy: null });
  });

  it('[TP109-01] editPatch — 편집 시작 때 양식과 비교해 사용자가 바꾼 칸만, 그사이 서버가 바꾼 다른 칸은 싣지 않음', () => {
    const base = formOf(prev);
    const latest = { ...prev, phone: '010-0000-1111', roles: [...prev.roles, 'da' as const] };
    expect(editPatch(base, { ...base, name: '새이름' }, latest, false)).toEqual({ patch: { name: '새이름' }, conflict: false });
    expect(editPatch(base, base, latest, false)).toEqual({ patch: {}, conflict: false });
    const p2 = user({ id: 'p2', roles: ['modeler'], systems: ['ERP'] });
    const b2 = formOf(p2);
    expect(editPatch(b2, { ...b2, roles: [], viewOnly: true }, p2, false)).toEqual({ patch: { roles: [], viewOnly: true }, conflict: false });
    expect(editPatch(b2, { ...b2, scx: true, scwhy: '특수' }, p2, false).patch).toEqual({ viewScope: 'sys', viewWhy: '특수' });
  });

  it('[TP109-01] editPatch — 같은 칸을 그사이 서버도 다른 값으로 바꿨으면 conflict(보내지 않음), 같은 값이면 보낼 것 없음', () => {
    const base = formOf(prev);
    expect(editPatch(base, { ...base, name: '내 이름' }, { ...prev, name: '남 이름' }, false)).toEqual({ patch: {}, conflict: true });
    expect(editPatch(base, { ...base, name: '같은 이름' }, { ...prev, name: '같은 이름' }, false)).toEqual({ patch: {}, conflict: false });
    expect(editPatch(base, { ...base, systems: ['S1'] }, { ...prev, systems: ['S2'] }, false).conflict).toBe(true);
  });

  it('[TP109-07][SC-42] editPatch — 소속 ↔ 조회 범위 · 예외 · 사유는 한 묶음: 한 칸만 바뀌어도 그사이 서버가 묶음의 다른 칸을 바꿨으면 conflict', () => {
    const inn = user({ id: 'in1', kind: 'in', roles: ['modeler'], systems: ['ERP'] });
    const b = formOf(inn);
    // 내가 예외(담당 시스템만 · 사유)를 켠 사이 서버에서 소속이 외주로 → 보내면 서버가 외주 기본값으로 해석해 예외 · 사유를 지운다
    expect(editPatch(b, { ...b, scx: true, scwhy: '특수' }, { ...inn, kind: 'out', until: '2027-02-01' }, false)).toEqual({ patch: {}, conflict: true });
    // 반대로 내가 소속을 바꾼 사이 서버에서 예외가 켜짐
    expect(editPatch(b, { ...b, kind: 'out', until: '2027-02-01' }, { ...inn, viewScope: 'sys', viewWhy: '남이 켬' }, false)).toEqual({ patch: {}, conflict: true });
    // 내가 사유만 고친 사이 서버에서 소속이 바뀜
    const ex = user({ id: 'ex1', kind: 'in', viewScope: 'sys', viewWhy: '처음' });
    const be = formOf(ex);
    expect(editPatch(be, { ...be, scwhy: '고친 사유' }, { ...ex, kind: 'aud', until: '2027-02-01', viewScope: 'org', viewWhy: '처음' }, false).conflict).toBe(true);
    // 묶음 밖 칸(이름)만 서버가 바꿨으면 묶음에서 바뀐 칸을 보낸다
    expect(editPatch(b, { ...b, scx: true, scwhy: '특수' }, { ...inn, name: '남 이름' }, false)).toEqual({ patch: { viewScope: 'sys', viewWhy: '특수' }, conflict: false });
  });

  it('[BH-settings-119] 자기 계정은 이름 · 회사 · 부서 · 연락처만 보낸다(역할 · 소속 칸을 바꿔도 무시)', () => {
    expect(patchOf(prev, { ...formOf(prev), roles: ['admin'], kind: 'out', until: '2027-01-01', systems: ['전체'], org: '새팀' }, true)).toEqual({ org: '새팀' });
  });

  it('formOf — 저장된 값을 양식으로(역할이 없으면 조회만)', () => {
    expect(formOf(user({ id: 'v', roles: [], until: '2027-02-01', viewScope: 'org', viewWhy: 'w' }))).toMatchObject({ roles: [], viewOnly: true, until: '2027-02-01', scx: true, scwhy: 'w', id: 'v' });
  });
});

describe('담당 시스템 선택지 · 할 수 있는 일', () => {
  it('‘전체’ + 받은 사용자들의 시스템 코드 합집합(조정자 판정 ③ — 시스템 목록 API는 F-198)', () => {
    expect(systemOptions([user({ id: 'a', systems: ['RQMS', 'ERP'] }), user({ id: 'b', systems: ['전체'] }), user({ id: 'c', systems: ['HR'] })])).toEqual(['전체', 'ERP', 'HR', 'RQMS']);
  });

  it('[BH-settings-118] 할 수 있는 일 — 저장된 역할 · 담당 기준, 담당 범위 일에는 시스템 꼬리', () => {
    const lines = permLines(user({ id: 'm', roles: ['modeler'], systems: ['ERP'] }), TODAY);
    expect(lines).toContain('모델 편집 · 표준 맞추기 · DDL 가져오기 — ERP');
    expect(lines.some((l) => l.startsWith('사용자 · 역할 · 인증 관리'))).toBe(false);
    expect(permLines(user({ id: 'ad', roles: ['admin'], systems: ['전체'] }), TODAY)).toContain('사용자 · 역할 · 인증 관리');
    expect(permLines(user({ id: 'v', roles: [], systems: [] }), TODAY)).toEqual(['보기만 (모델 · 사전 · DDL · 산출물)']);
    const all = permLines(user({ id: 'a', roles: ['modeler'], systems: ['전체'] }), TODAY);
    expect(all).toContain('모델 편집 · 표준 맞추기 · DDL 가져오기 — 모든 시스템');
  });

  it('[BH-settings-120] 담당 시스템은 이름으로(목업 app.js 247 sysNames = sysNameOf) — 목록에 없는 코드는 코드 그대로', () => {
    const names: Record<string, string> = { ERP: '통합ERP', RQMS: '요구사항관리' };
    const nameOf = (c: string) => names[c] ?? c;
    const lines = permLines(user({ id: 'd', roles: ['da'], systems: ['ERP', 'OLD'] }), TODAY, nameOf);
    expect(lines).toContain('1단계(DA) 승인 · 반려 — 사전 신청은 기관 전체 · 모델 확정은 통합ERP, OLD');
    expect(lines).toContain('시스템별 데이터 타입 매핑 수정 — 통합ERP, OLD');
    expect(sysNames(['RQMS', 'ERP'], nameOf)).toBe('요구사항관리, 통합ERP');
    expect(sysNames(['RQMS'])).toBe('RQMS');
  });
});

describe('날짜 표시 — 서버 시각(ISO)을 이 브라우저의 날짜로', () => {
  it('[BH-settings-118] 비밀번호 변경일 · 등록일은 UTC 날짜가 아니라 지역 날짜(자정 근처에서 하루 어긋나지 않게)', () => {
    const iso = '2026-12-03T23:30:00.000Z';
    const d = new Date(iso);
    const want = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(localDay(iso)).toBe(want);
    expect(localDay(null)).toBe('—');
  });
});

describe('설정 진입 가드 글 — F-190', () => {
  it('[BH-settings-001] need ‘Admin’은 PERMS settings 역할을 ROLE_NAME으로 바꾼 것과 같다', () => {
    const perm = PERMS.find((p) => p.id === 'settings')!;
    expect(perm.roles.map((r) => (r === '*' ? r : ROLE_NAME[r])).join(' · ')).toBe(SETTINGS_NEED);
    expect(SETTINGS_WHAT).toBe('설정');
  });
});
