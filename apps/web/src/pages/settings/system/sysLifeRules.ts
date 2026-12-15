/**
 * 시스템 정리 · 삭제(30일 보관) · 코드 예약 문구와 판정(T-P4-105b · F-1428) — 목업 settings.html 277 ~ 400줄 · 306 ~ 316줄 글자 그대로.
 * 화면 컴포넌트(SystemTab · SystemDialogs · SysLife)가 쓰는 순수 함수만 — 단위 시험 apps/web/test/settings-sys-life.test.ts.
 */
import type { SystemAdmin } from '@neodb/api-client';
import { kstDate } from '@neodb/domain';
import { exclKey } from './sysColsW2';

export const HOLD = 30;
const DAY = 864e5;

/** 정리 상태 — del 삭제됨 · off 사용 중지 · busy 사용 중인 영역 있음 · arch 사용 중지 · 삭제한 영역만 · empty 영역 없음(목업 343줄) */
export type TidyState = 'del' | 'off' | 'busy' | 'arch' | 'empty';
export const tidyState = (a: SystemAdmin): TidyState =>
  a.state === 'deleted' ? 'del' : a.state === 'off' ? 'off' : a.areas.live.length ? 'busy' : a.areas.total ? 'arch' : 'empty';

/** 예정일까지 남은 날(오늘 KST 기준, 지났으면 0) */
export const leftDays = (purgeAt: string, now = new Date()): number => Math.max(0, Math.round((Date.parse(purgeAt) - Date.parse(kstDate(now))) / DAY));
export const leftTxt = (purgeAt: string, now = new Date()): string => (leftDays(purgeAt, now) ? `${leftDays(purgeAt, now)}일 뒤 영구 삭제` : '오늘 영구 삭제');
/** 지금 삭제하면 예정일(오늘 KST + 30일) */
export const purgeDay = (now = new Date()): string => kstDate(new Date(now.getTime() + HOLD * DAY));

/** 고르기 상자 꼬리표(목업 283줄) */
export const sysTag = (a: SystemAdmin, now = new Date()): string =>
  a.state === 'deleted' && a.purgeAt ? ` (삭제됨 · ${leftTxt(a.purgeAt, now)})` : a.state === 'off' ? ' (사용 중지)' : '';

/** 고르기 상자 옆 설명(목업 296줄) */
export const sysDesc = (a: SystemAdmin, now = new Date()): string =>
  a.state === 'deleted' && a.purgeAt
    ? `삭제한 시스템 — ${a.purgeAt}(${leftTxt(a.purgeAt, now)}) · [시스템 정보]에서 되살리거나 영구 삭제합니다`
    : a.state === 'off'
      ? `사용 중지한 시스템${a.system.description ? ' · ' + a.system.description : ''}`
      : a.system.description;

/** 시스템 정보 창 아래 ‘시스템 정리’ — 버튼 글 · 설명 · 흐리게(목업 344 ~ 352줄) */
export function tidyView(a: SystemAdmin, now = new Date()): { st: TidyState; label: string; text: string; blocked: boolean; danger: boolean } {
  const st = tidyState(a);
  const label = { del: '영구 삭제', off: '다시 사용', busy: '사용 중지', arch: '사용 중지', empty: '삭제(30일 보관)' }[st];
  const live = a.areas.live;
  const at = a.deletedAt ? a.deletedAt.replace('T', ' ').slice(0, 16) : '';
  const text = {
    del: `삭제한 시스템입니다(${a.deletedByName ?? ''} · ${at}). ${a.purgeAt}(${a.purgeAt && leftDays(a.purgeAt, now) ? leftDays(a.purgeAt, now) + '일 뒤' : '오늘'})에 자동으로 영구 삭제됩니다. 되살리면 상단 시스템 목록에 다시 나타납니다.`,
    off: '사용 중지한 시스템입니다. 다시 쓰면 상단 시스템 목록에 나타납니다.',
    busy: `업무 영역 ${live.length}개(${live.join(', ')})가 있어 정리할 수 없습니다 — 먼저 옮기거나 사용 중지 · 삭제하세요.`,
    arch: '사용 중지 · 삭제한 업무 영역만 남아 있어 시스템을 사용 중지할 수 있습니다. 이력은 그대로 남습니다.',
    empty: `업무 영역이 없어 삭제할 수 있습니다. 삭제한 시스템은 ${HOLD}일 동안 보관한 뒤 자동으로 영구 삭제되고, 그동안은 여기서 되살릴 수 있습니다.`,
  }[st];
  return { st, label, text, blocked: st === 'busy', danger: st !== 'off' };
}

/** 확인 창(WC-11 — 목업 375 ~ 381줄). purge는 확인 칸까지 두 번 확인 */
export type LifeKind = 'off' | 'del' | 'purge';
export const lifeKindOf = (st: TidyState): LifeKind | null => (st === 'del' ? 'purge' : st === 'arch' ? 'off' : st === 'empty' ? 'del' : null);
export function lifeConfirm(kind: LifeKind, a: SystemAdmin, now = new Date()): { title: string; body: string; ok: string; danger: boolean } {
  const { name, code } = a.system;
  if (kind === 'off') {
    return {
      title: `‘${name}’ 시스템 사용 중지`, ok: '사용 중지', danger: false,
      body: `상단 시스템 목록에서 빠지고, 이 시스템에 새 업무 영역을 만들 수 없게 됩니다. 사용 중지 · 삭제한 업무 영역 ${a.areas.total}개와 이력 · 결재 기록은 그대로 남고, 언제든 [시스템 정보]에서 다시 쓸 수 있습니다. 감사 로그에 남습니다.`,
    };
  }
  if (kind === 'del') {
    return {
      title: `‘${name}’ 시스템 삭제(30일 보관)`, ok: '삭제(30일 보관)', danger: true,
      body: `${name}에는 업무 영역이 없습니다. 삭제하면 상단 시스템 목록에서 빠지고 ${HOLD}일 동안 보관됩니다. 그동안은 설정 › 시스템 › [시스템 정보]에서 [되살리기]로 그대로 되돌릴 수 있고, ${purgeDay(now)}에 자동으로 영구 삭제됩니다. 코드 ${code}는 다시 쓸 수 없습니다. 감사 로그에 남습니다.`,
    };
  }
  const left = a.purgeAt && leftDays(a.purgeAt, now) ? `${leftDays(a.purgeAt, now)}일 뒤` : '오늘';
  return {
    title: `‘${name}’ 시스템 영구 삭제`, ok: '영구 삭제', danger: true,
    body: `지금 영구 삭제하면 되돌릴 수 없습니다. ${name}(${code}) 시스템 정보가 지워집니다. 기다리면 ${a.purgeAt ?? ''}(${left})에 자동으로 영구 삭제됩니다. 감사 로그에는 남습니다.`,
  };
}
export const PURGE_CHECK = '되돌릴 수 없다는 것을 확인했습니다';
export const PURGE_CHECK_ERR = '되돌릴 수 없다는 것을 확인해 주세요';

/** 성공 알림(목업 367 · 371 · 392 · 395 · 399줄) */
export const LIFE_DONE = {
  off: (name: string) => `‘${name}’을(를) 사용 중지했습니다 — 상단 시스템 목록에서 빠집니다`,
  resume: (name: string) => `‘${name}’을(를) 다시 씁니다`,
  del: (name: string, pd: string) => `‘${name}’ 시스템을 삭제했습니다 — ${pd}까지 [시스템 정보]에서 되살릴 수 있습니다 · 감사 로그에 기록`,
  revive: (name: string) => `‘${name}’ 시스템을 되살렸습니다 — 상단 시스템 목록에 다시 나타납니다 · 감사 로그에 기록`,
  purge: (name: string) => `‘${name}’ 시스템을 영구 삭제했습니다 · 감사 로그에 기록`,
  release: (code: string) => `코드 ${code}의 예약을 풀었습니다 — 이제 [시스템 등록]에서 쓸 수 있습니다 · 감사 로그에 기록`,
  auto: (names: readonly string[]) => `보관 기간(${HOLD}일)이 지난 삭제 시스템 ${names.length}개를 자동으로 영구 삭제했습니다 — ${names.join(', ')} · 감사 로그에 기록`,
};

/** 예약 풀기 확인 창(목업 312줄) */
export const releaseConfirm = (code: string) => ({
  title: `코드 ${code} 예약 풀기`,
  body: `영구 삭제한 시스템의 코드 ${code}을(를) 다시 쓸 수 있게 합니다. 같은 코드로 새 시스템을 등록하면 옛 시스템과는 다른 시스템입니다 — 옛 담당 배정은 넘어가지 않습니다(남아 있으면 풀지 않음). 감사 로그에 남습니다.`,
  ok: '예약 풀기',
});

/** 영구 삭제해 예약된 코드로 등록(BH-settings-153 — 목업 329줄) */
export const CODE_RESERVED = '영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 먼저 풉니다';

/** 시스템 컬럼 두 체크의 바뀐 수(저장 바 n건에 더함) */
export const colChanges = (base: { hideInLogical: boolean; codeTableRegOnly: boolean; excl?: readonly string[] } | undefined, cur: { hideInLogical: boolean; codeTableRegOnly: boolean; excl?: string } | null): number =>
  !base || !cur
    ? 0
    : Number(base.hideInLogical !== cur.hideInLogical) + Number(base.codeTableRegOnly !== cur.codeTableRegOnly) + Number(cur.excl !== undefined && exclKey(base.excl) !== cur.excl);
