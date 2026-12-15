// @vitest-environment jsdom
// 설정 › 사용자 계정 패널 — T-P5-005(T-P5-001 · 002 계약을 화면에): 중지 사유(BH-settings-118 · 137) · 계정 삭제(130 · 138 ~ 140) ·
// 역할 변경 요청 띠(121 ~ 123) · 사용 중지 시스템 안내(128) · 결재 공백 경고(129 · 137) · 삭제된 시스템 꼬리표(149).
// 목업 docs/ux/mockups/settings.html 634(상태 · 중지 사유) · 646 ~ 648(담당 시스템 · 사용 중지 안내) · 668(역할 변경 요청) · 672 ~ 678(계정 관리 · 삭제) · 744 ~ 751(삭제 · warnGaps) · 772(거절).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { UserItem as UserItemBase } from '@neodb/api-client';
import { renderApp } from './render';
import { meOf, userItem } from './fixtures';
import { fakeIam, sentOf, type FakeIam } from './iamServer';
import { iamFailure } from '../src/session/iamError';
import type { UserItem } from '../src/pages/settings/userRules';
import type { AdminRequest } from '../src/pages/settings/org/orgApi';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const toastText = () => [...document.querySelectorAll('.toasts .toast .tx')].map((t) => t.textContent ?? '');
const panelTitle = () => $('#pn-acct h2')?.textContent;
const ux = (o: Partial<UserItem> & { id: string }): UserItem => ({ ...userItem(o as Partial<UserItemBase> & { id: string }), ...o });

const USERS = () => [
  ux({ id: 'tadm', name: '시험 Admin', roles: ['admin'], systems: ['전체'] }),
  ux({ id: 'tmod', name: '시험 모델러(외주)', roles: ['modeler'], systems: ['ERP'], kind: 'out', until: '2027-02-01', company: '가나SI', org: '1팀' }),
  ux({ id: 'tstop', name: '시험 중지', roles: ['modeler'], systems: ['ERP'], status: 'stopped', stopWhy: '퇴사 — 2026-12 정리' }),
  ux({ id: 'thr', name: '시험 인사', roles: ['da'], systems: ['HR', 'OLD'] }),
];
const RC = (o: Partial<AdminRequest> & { id: string }): AdminRequest => ({
  no: 'AR-0007',
  kind: 'role_change',
  status: 'wait',
  title: '역할 · 담당 변경 요청 — 시험 모델러(외주): DA 추가',
  requester: 'tmod',
  requesterName: '시험 모델러(외주)',
  target: 'tmod',
  targetName: '시험 모델러(외주)',
  why: '설계 검토를 맡게 됨',
  impact: '',
  before: { want: 'role', role: 'da' } as unknown as AdminRequest['before'],
  after: { want: 'role', role: 'da' } as unknown as AdminRequest['after'],
  createdAt: '2026-12-02T01:00:00.000Z',
  until: '2026-12-09T01:00:00.000Z',
  decidedAt: null,
  decidedBy: null,
  decidedByName: null,
  rejectWhy: null,
  rev: 2,
  canConfirm: true,
  deny: null,
  ...o,
});

function open(path: string, setup?: (f: FakeIam) => void) {
  const f = fakeIam(meOf('tadm'), USERS());
  f.sysOptions = [
    { code: 'ERP', name: '통합ERP', state: 'active', purgeAt: null },
    { code: 'HR', name: '인사', state: 'stopped', purgeAt: null },
    { code: 'OLD', name: '구시스템', state: 'deleted', purgeAt: '2026-12-25T00:00:00.000Z' },
  ];
  setup?.(f);
  const view = renderApp(path, f.responder);
  return { f, view };
}

describe('계정 패널 — 중지 사유(BH-settings-118 · 137)', () => {
  it('[BH-settings-118] 중지 계정의 상태에 사유 — ‘사용 중지’ 배지 뒤 사유 글', async () => {
    open('/settings?user=tstop');
    await waitFor(() => expect(panelTitle()).toBe('시험 중지'));
    const dd = [...document.querySelectorAll('#pn-acct dl.kv dt')].find((d) => d.textContent === '상태')!.nextElementSibling!;
    expect(dd.textContent).toContain('사용 중지');
    expect(dd.querySelector('#ua-stopwhy')?.textContent).toBe('퇴사 — 2026-12 정리');
  });

  it('[BH-settings-137] 사유 입력 후 사용 중지 → 사유를 보내고 · 토스트 · 상태에 사유 · 결재 공백이 있으면 오류 알림', async () => {
    const { f } = open('/settings?user=tmod', (x) => {
      x.gaps = [{ code: 'ERP', name: '통합ERP', steps: ['da', 'final'] }];
    });
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.click(screen.getByRole('button', { name: '사용 중지' }));
    await waitFor(() => expect($('#ua-why')).not.toBeNull());
    fireEvent.change($('#ua-why')!, { target: { value: '전출' } });
    fireEvent.click($('#ua-yes')!);
    await waitFor(() => expect(toastText()).toContain('시험 모델러(외주) 계정을 사용 중지했습니다 · 감사 로그에 기록'));
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/stop')[0]!.body).toEqual({ why: '전출' });
    await waitFor(() => expect($('#ua-stopwhy')?.textContent).toBe('전출'));
    await waitFor(() => expect(toastText()).toContain('결재 담당자가 없는 시스템이 생겼습니다 — 통합ERP: DA 승인 · 최종 승인. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요'));
  });

  it('[BH-settings-129] 저장 뒤 결재 공백이 없으면 경고하지 않는다 · 있으면 오류 알림', async () => {
    const { f } = open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    fireEvent.change($('#uf-phone')!, { target: { value: '010-2222-3333' } });
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(toastText()).toContain('시험 모델러(외주) 정보를 저장했습니다 · 감사 로그에 기록'));
    await waitFor(() => expect(sentOf(f, 'GET', '/api/v1/approval-gaps')).toHaveLength(1));
    expect(toastText().some((t) => t.startsWith('결재 담당자가 없는 시스템'))).toBe(false);
    f.gaps = [{ code: 'ERP', name: '통합ERP', steps: ['biz'] }];
    fireEvent.change($('#uf-phone')!, { target: { value: '010-2222-4444' } });
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect(toastText()).toContain('결재 담당자가 없는 시스템이 생겼습니다 — 통합ERP: 업무 검토. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요'));
  });
});

describe('계정 관리 — 삭제(BH-settings-130 · 138 ~ 140)', () => {
  it('[BH-settings-130] 이력이 없으면 ‘이력이 없는 계정만…’ 안내 · [삭제] 버튼', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect($('#ua-delhint')?.textContent).toBe('이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.'));
    expect($('#ua-del')?.textContent).toBe('삭제');
    expect($('#ua-del')?.className).toContain('danger');
  });

  it('[BH-settings-130][BH-settings-138] 이력이 있으면 안내 · [삭제] → ‘이력이 있어 삭제할 수 없습니다(…) — 사용 중지하세요’ 오류(보내지 않음)', async () => {
    const { f } = open('/settings?user=tmod', (x) => {
      x.deleteChecks.tmod = { deletable: false, reason: 'has_history', history: { docs: 2, batches: 0, audits: 5, cands: 1 } };
    });
    await waitFor(() => expect($('#ua-delhint')?.textContent).toBe('이력이 있어 삭제할 수 없습니다(결재 문서 2 · 감사 기록 5 · 후보 1) — 퇴사·전출은 사용 중지하세요. 이력과 결재 기록은 그대로 남습니다.'));
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect(toastText()).toContain('이력이 있어 삭제할 수 없습니다(결재 문서 2 · 감사 기록 5 · 후보 1) — 사용 중지하세요'));
    expect($('#ua-delask')).toBeNull();
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/delete')).toHaveLength(0);
  });

  it('[BH-settings-139] 마지막 Admin(서버 판정 reason last_admin) → ‘마지막 Admin은 삭제할 수 없습니다’', async () => {
    const { f } = open('/settings?user=tmod', (x) => {
      x.deleteChecks.tmod = { deletable: false, reason: 'last_admin' };
    });
    await waitFor(() => expect($('#ua-delhint')).not.toBeNull());
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect(toastText()).toContain('마지막 Admin은 삭제할 수 없습니다'));
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/delete')).toHaveLength(0);
  });

  it('[BH-settings-139] SSO만 모드의 마지막 비상 로그인 Admin(다른 사용 중 Admin이 있는데 서버가 last_admin) → 비상 로그인 안내 · 보내지 않음', async () => {
    const { f } = open('/settings?user=tbg', (x) => {
      x.users.push(ux({ id: 'tbg', name: '시험 비상 Admin', roles: ['admin'], systems: ['전체'] }));
      x.deleteChecks.tbg = { deletable: false, reason: 'last_admin' };
    });
    await waitFor(() => expect($('#ua-delhint')).not.toBeNull());
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect(toastText()).toContain('SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있어야 합니다'));
    expect(toastText()).not.toContain('마지막 Admin은 삭제할 수 없습니다');
    expect($('#ua-delask')).toBeNull();
    expect(sentOf(f, 'POST', '/api/v1/users/tbg/delete')).toHaveLength(0);
  });

  it('[BH-settings-140] 확인 띠 → [취소]는 띠만 닫음 · [삭제] 확정 → confirmId · 토스트 · 목록에서 빠짐', async () => {
    const { f } = open('/settings?user=tmod', (x) => {
      x.gaps = [{ code: 'ERP', name: '통합ERP', steps: ['da'] }];
    });
    await waitFor(() => expect($('#ua-delhint')).not.toBeNull());
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect($('#ua-delask')?.textContent).toContain('시험 모델러(외주)(tmod) 계정 삭제 — 되돌릴 수 없습니다. 이 ID는 다시 쓸 수 없게 예약됩니다.'));
    fireEvent.click($('#ua-delno')!);
    expect($('#ua-delask')).toBeNull();
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/delete')).toHaveLength(0);
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect($('#ua-delyes')).not.toBeNull());
    fireEvent.click($('#ua-delyes')!);
    await waitFor(() => expect(toastText()).toContain('시험 모델러(외주)(tmod) 계정을 삭제했습니다 · 감사 로그에 기록'));
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/delete')[0]!.body).toEqual({ confirmId: 'tmod' });
    await waitFor(() => expect(document.querySelector('#u-rows tr[data-u="tmod"]')).toBeNull());
    await waitFor(() => expect(toastText()).toContain('결재 담당자가 없는 시스템이 생겼습니다 — 통합ERP: DA 승인. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요'));
  });

  it('[BH-settings-138][BH-settings-139] 확정 뒤 서버 409(그사이 이력 · 마지막 Admin) → 서버 판정 문구', async () => {
    open('/settings?user=tmod', (x) => {
      x.queue.delete = [
        { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'has_history', history: { docs: 0, batches: 1, audits: 0, cands: 0 } } } },
        { status: 409, body: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'last_admin' } } },
      ];
    });
    await waitFor(() => expect($('#ua-delhint')).not.toBeNull());
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect($('#ua-delyes')).not.toBeNull());
    fireEvent.click($('#ua-delyes')!);
    await waitFor(() => expect(toastText()).toContain('이력이 있어 삭제할 수 없습니다(엑셀 묶음 1) — 사용 중지하세요'));
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect($('#ua-delyes')).not.toBeNull());
    fireEvent.click($('#ua-delyes')!);
    await waitFor(() => expect(toastText()).toContain('마지막 Admin은 삭제할 수 없습니다'));
  });

  it('[BH-settings-139] 확정 뒤 서버 409 last_admin이 비상 로그인 안내면 → 그 서버 문구(그사이 SSO만으로 바뀜)', async () => {
    const BG = 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있어야 합니다';
    const { f } = open('/settings?user=tmod', (x) => {
      x.queue.delete = [{ status: 409, body: { code: 'CONFLICT_STATE', message: BG, detail: { reason: 'last_admin' } } }];
    });
    await waitFor(() => expect($('#ua-delhint')).not.toBeNull());
    fireEvent.click($('#ua-del')!);
    await waitFor(() => expect($('#ua-delyes')).not.toBeNull());
    fireEvent.click($('#ua-delyes')!);
    await waitFor(() => expect(toastText()).toContain(BG));
    expect(toastText()).not.toContain('마지막 Admin은 삭제할 수 없습니다');
    expect(sentOf(f, 'POST', '/api/v1/users/tmod/delete')).toHaveLength(1);
  });

  it('iamFailure — 삭제 409 last_admin: 비상 로그인 안내는 서버 문구, 그 밖의 문구는 domain ‘마지막 Admin’', () => {
    const BG = 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있어야 합니다';
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: BG, detail: { reason: 'last_admin' } } }, 'delete')).toEqual({ kind: 'text', text: BG });
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '<b>x</b>', detail: { reason: 'last_admin' } } }, 'delete')).toEqual({ kind: 'text', text: '마지막 Admin은 삭제할 수 없습니다' });
    // 중지 · 역할 저장은 비상 로그인 문구가 와도 domain 문구 그대로(서버가 그 갈래에 비상 로그인 문구를 싣지 않는다)
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: BG, detail: { reason: 'last_admin' } } }, 'stop')).toEqual({ kind: 'text', text: '마지막 Admin은 중지할 수 없습니다' });
  });

  it('iamFailure — 삭제 409 has_history는 detail.history가 없으면 서버 문구', () => {
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구', detail: { reason: 'has_history' } } }, 'delete')).toEqual({ kind: 'text', text: '서버 문구' });
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'last_admin' } } }, 'stop')).toEqual({ kind: 'text', text: '마지막 Admin은 중지할 수 없습니다' });
    // 이력 칸이 모자라면(수가 아닌 칸) domain 문구를 만들지 않고 서버 문구
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: '서버 문구', detail: { reason: 'has_history', history: { docs: 1 } } } }, 'delete')).toEqual({ kind: 'text', text: '서버 문구' });
    // 본인 삭제(403 FORBIDDEN_SELF_ROLE_CHANGE) · 모르는 409 · 담당자 확인 문구(높은 역할 넓히기)
    expect(iamFailure({ status: 403, error: { code: 'FORBIDDEN_SELF_ROLE_CHANGE', message: 'x' } }, 'delete').kind).toBe('text');
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'other' } } }, 'delete')).toEqual({ kind: 'text', text: expect.stringContaining('삭제') });
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'other' } } }, 'reject')).toEqual({ kind: 'text', text: expect.stringContaining('거절') });
    expect(iamFailure({ status: 409, error: { code: 'CONFLICT_STATE', message: 'x', detail: { reason: 'needs_owner_confirm', roles: ['da'], systems: ['ERP'], areas: ['a1'] } } }, 'save')).toEqual({
      kind: 'text',
      text: 'DA · 담당 시스템 넓히기 · 할당 업무 영역 넓히기 — 기관 담당자 확인 필요(확인 흐름이 생기기 전이라 저장하지 않았습니다)',
    });
    expect(iamFailure({ status: 500, error: { code: 'SERVER_INTERNAL', message: 'a. b. c' } }, 'delete')).toEqual({ kind: 'text', text: expect.stringMatching(/^계정을 삭제하지 않았습니다\. /) });
  });
});

describe('계정 패널 — 역할 변경 요청 띠(BH-settings-121 ~ 123)', () => {
  it('[BH-settings-121] 그 사람의 대기 중 role_change 요청 → 띠 ‘역할 변경 요청 — (역할) · 일시 · 사유’ + [거절]', async () => {
    open('/settings?user=tmod', (x) => {
      x.requests = [RC({ id: 'r1' }), RC({ id: 'r2', target: 'thr', requester: 'thr' })];
    });
    await waitFor(() => expect($('#rq-ban')).not.toBeNull());
    expect($('#rq-ban')!.textContent).toMatch(/^역할 변경 요청 — DA 추가 · 2026-12-02 \d\d:00설계 검토를 맡게 됨거절$/);
    expect(document.querySelectorAll('#rq-ban')).toHaveLength(1);
  });

  it('[BH-settings-121] 담당 시스템 요청은 시스템 이름으로', async () => {
    open('/settings?user=tmod', (x) => {
      x.requests = [RC({ id: 'r1', after: { want: 'system', system: 'ERP' } as unknown as AdminRequest['after'] })];
    });
    await waitFor(() => expect($('#rq-ban')?.textContent).toContain('역할 변경 요청 — 담당 시스템 추가 — 통합ERP · '));
  });

  it('[BH-settings-122] [거절] → 사유 없이 거절(If-Match) · 띠 사라짐 · ‘(이름)의 요청을 거절했습니다 — 알림을 보냈습니다’', async () => {
    const { f } = open('/settings?user=tmod', (x) => {
      x.requests = [RC({ id: 'r1' })];
    });
    await waitFor(() => expect($('#rq-deny')).not.toBeNull());
    fireEvent.click($('#rq-deny')!);
    await waitFor(() => expect(toastText()).toContain('시험 모델러(외주)의 요청을 거절했습니다 — 알림을 보냈습니다'));
    const sent = f.sent.filter((s) => s.method === 'POST' && s.url.includes('/admin-requests/r1/reject'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ why: '' });
    await waitFor(() => expect($('#rq-ban')).toBeNull());
  });

  it('[BH-settings-122] Admin이 아니면(403) ‘Admin 권한이 없어 처리할 수 없습니다’', async () => {
    open('/settings?user=tmod', (x) => {
      x.requests = [RC({ id: 'r1' })];
      x.queue.reject = [{ status: 403, body: { code: 'FORBIDDEN', message: 'x' } }];
    });
    await waitFor(() => expect($('#rq-deny')).not.toBeNull());
    fireEvent.click($('#rq-deny')!);
    await waitFor(() => expect(toastText()).toContain('Admin 권한이 없어 처리할 수 없습니다'));
  });

  it('[BH-settings-123] 저장 응답 roleRequestDone → 요청 목록을 다시 읽어 띠가 닫힌다', async () => {
    const { f } = open('/settings?user=tmod', (x) => {
      x.requests = [RC({ id: 'r1' })];
    });
    await waitFor(() => expect($('#rq-ban')).not.toBeNull());
    const reads = () => sentOf(f, 'GET', '/api/v1/admin-requests').length;
    const before = reads();
    f.queue.patch = [{ status: 200, body: { changed: true, roleRequestDone: 'r1', user: { ...f.users[1], phone: '010-2222-3333' } } }];
    f.requests = [];
    fireEvent.change($('#uf-phone')!, { target: { value: '010-2222-3333' } });
    fireEvent.click($('#uf-save')!);
    await waitFor(() => expect($('#rq-ban')).toBeNull());
    expect(reads()).toBeGreaterThan(before);
  });
});

describe('담당 시스템 — 사용 중지 안내 · 삭제 꼬리표(BH-settings-128 · 149)', () => {
  it('[BH-settings-128] 사용 중지한 시스템을 담당 → ‘사용 중지한 시스템: (이름) — 담당은 그대로 남습니다’', async () => {
    open('/settings?user=thr');
    await waitFor(() => expect($('#uf-stoppedsys')?.textContent).toBe('사용 중지한 시스템: 인사 — 담당은 그대로 남습니다'));
  });

  it('[BH-settings-128] 사용 중지 시스템이 없으면 안내 없음', async () => {
    open('/settings?user=tmod');
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    await waitFor(() => expect(document.querySelector('#pn-acct label input[data-sys="ERP"]')?.parentElement?.textContent?.trim()).toBe('통합ERP'));
    expect($('#uf-stoppedsys')).toBeNull();
  });

  it('[BH-settings-149] 삭제(30일 보관)된 시스템 선택지 → 이름 뒤 ‘(삭제됨 · n일 뒤 영구 삭제)’ · 사용 중지는 ‘(사용 중지)’', async () => {
    open('/settings?user=thr');
    await waitFor(() => expect(document.querySelector('#pn-acct input[data-sys="OLD"]')?.parentElement?.textContent?.trim()).toMatch(/^구시스템 \(삭제됨 · \d+일 뒤 영구 삭제\)$/));
    expect(document.querySelector('#pn-acct input[data-sys="HR"]')?.parentElement?.textContent?.trim()).toBe('인사 (사용 중지)');
    // 삭제된 시스템은 담당하지 않아도 선택지에 나온다(목업 SYSOPT = 사용 중지 아닌 시스템 전부)
    fireEvent.click(document.querySelector('#u-rows tr[data-u="tmod"]')!);
    await waitFor(() => expect(panelTitle()).toBe('시험 모델러(외주)'));
    expect(document.querySelector('#pn-acct input[data-sys="OLD"]')).not.toBeNull();
    expect(document.querySelector('#pn-acct input[data-sys="HR"]')).toBeNull();
  });
});
