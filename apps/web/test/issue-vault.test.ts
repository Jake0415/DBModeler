// 발급 보관소(issueVault)의 수명 · 선택 결정 함수(decideSelection) — 수정 4(재리뷰 3 TP109-16 · 17).
// 수명 = 설정 페이지 마운트 + 같은 세션: 언마운트(dispose) · 세션 종료 표지(exitState) 뒤에는 값을 지우고, 그 뒤 도착한 응답은 받지 않는다(accept 안 부름).
import { describe, expect, it, vi } from 'vitest';
import { IssueVault } from '../src/pages/settings/issueVault';
import { decideSelection } from '../src/pages/settings/userRules';
import { exitState } from '../src/session/sessionExit';
import { userItem } from './fixtures';

const later = <T,>() => {
  let resolve!: (v: T) => void;
  const p = new Promise<T>((r) => (resolve = r));
  return { p, resolve };
};
const OK = (id: string) => ({ ok: true as const, user: userItem({ id, name: id }), temp: 'Tmp#9xQ2vL7p' });
type R = ReturnType<typeof OK>;
const take = (r: R) => ({ user: r.user, tempPassword: r.temp });

describe('[TP109-16] 발급 보관소 수명', () => {
  it('[TP109-16] 응답 대기 중 폐기(언마운트)되면 늦게 온 성공 응답을 받지 않는다 — 값 · 창 없음, accept(목록 캐시 처리) 안 부름, 요청은 취소 신호', async () => {
    const v = new IssueVault();
    v.attach();
    const d = later<R>();
    let signal: AbortSignal | undefined;
    const accept = vi.fn(take);
    const p = v.issue('tmod', 'reset', (s) => ((signal = s), d.p), accept);
    expect(v.snapshot().pending).toEqual({ forId: 'tmod', kind: 'reset' });
    v.dispose();
    expect(signal?.aborted).toBe(true);
    expect(v.snapshot()).toEqual({ pending: null, shown: null });
    d.resolve(OK('tmod'));
    expect(await p).toBeUndefined();
    expect(accept).not.toHaveBeenCalled();
    expect(v.value()).toBeNull();
    expect(v.snapshot()).toEqual({ pending: null, shown: null });
  });

  it('[TP109-16] 응답 대기 중 세션 종료 표지(로그아웃 · 401 처리)가 서면 늦게 온 성공 응답을 받지 않는다', async () => {
    const v = new IssueVault();
    v.attach();
    const d = later<R>();
    const accept = vi.fn(take);
    const p = v.issue('tmod', 'reset', () => d.p, accept);
    exitState(null);
    d.resolve(OK('tmod'));
    expect(await p).toBeUndefined();
    expect(accept).not.toHaveBeenCalled();
    expect(v.value()).toBeNull();
    expect(v.snapshot().shown).toBeNull();
  });

  it('[TP109-16] 창이 보이는 중 폐기 · 세션 종료 표지 → 값을 지운다', async () => {
    const v = new IssueVault();
    v.attach();
    await v.issue('tmod', 'reset', async () => OK('tmod'), take);
    expect(v.value()).toBe('Tmp#9xQ2vL7p');
    exitState(null);
    expect(v.value()).toBeNull();
    const w = new IssueVault();
    w.attach();
    await w.issue('tmod', 'reset', async () => OK('tmod'), take);
    w.dispose();
    expect(w.value()).toBeNull();
    expect(w.snapshot().shown).toBeNull();
  });

  it('[TP109-16] 폐기된 보관소는 새 발급을 보내지 않고, 다시 붙으면(같은 페이지 다시 마운트) 새 세대로 받는다', async () => {
    const v = new IssueVault();
    v.attach();
    v.dispose();
    const run = vi.fn(async () => OK('tmod'));
    expect(await v.issue('tmod', 'reset', run, take)).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    v.attach();
    await v.issue('tmod', 'reset', run, take);
    expect(run).toHaveBeenCalledTimes(1);
    expect(v.value()).toBe('Tmp#9xQ2vL7p');
  });

  it('[TP109-16] 실패 응답 · 던짐은 값 없이 대기만 푼다', async () => {
    const v = new IssueVault();
    v.attach();
    expect(await v.issue('tmod', 'reset', async () => ({ ok: false as const }), () => null)).toEqual({ ok: false });
    expect(v.snapshot()).toEqual({ pending: null, shown: null });
    expect(await v.issue('tmod', 'reset', () => Promise.reject(new Error('x')), () => null)).toBeUndefined();
    expect(v.snapshot().pending).toBeNull();
    expect(String(v)).toBe('[IssueVault]');
    expect(JSON.stringify({ v })).toBe('{"v":"[IssueVault]"}');
  });
});

describe('[TP109-17] 선택 결정 — 보이지 않은 발급 결과가 목록 자동 선택보다 우선', () => {
  const list = ['tadm', 'tlock', 'tstop'].map((id) => userItem({ id }));
  const base = { list, pick: 'tmod', mode: 'view' as const, meId: 'tadm', pending: false, unseenFor: null, openFor: null, listChanged: false };

  it('[TP109-17] 발급 결과가 아직 안 보였으면 대상이 빠진 새 목록이 같이 와도 그 대상을 고른다(등록 양식이면 보기로)', () => {
    expect(decideSelection({ ...base, unseenFor: 'tmod', listChanged: true })).toEqual({ pick: 'tmod', mode: 'view' });
    expect(decideSelection({ ...base, pick: 'tlock', mode: 'new', unseenFor: 'tnew', listChanged: true })).toEqual({ pick: 'tnew', mode: 'view' });
  });

  it('[TP109-17] 발급 대기 중에는 대상이 빠진 목록이 와도 대상 고정', () => {
    expect(decideSelection({ ...base, pending: true, listChanged: true })).toEqual({ pick: 'tmod', mode: 'view' });
  });

  it('[TP109-17] 발급 실패 · 창 닫힘 뒤(대기 · 결과 없음)에는 새 목록이 오지 않아도 최신 목록으로 다시 고른다(나 아닌 첫 계정)', () => {
    expect(decideSelection(base)).toEqual({ pick: 'tlock', mode: 'view' });
  });

  it('[TP109-17] 창이 보인 뒤에는 같은 목록이면 그대로, 대상이 빠진 새 목록이 오면 다시 고른다(창은 화면이 닫는다)', () => {
    expect(decideSelection({ ...base, openFor: 'tmod' })).toEqual({ pick: 'tmod', mode: 'view' });
    expect(decideSelection({ ...base, openFor: 'tmod', listChanged: true })).toEqual({ pick: 'tlock', mode: 'view' });
  });

  it('[TP109-17] 목록에 있는 선택은 그대로(TP109-08 고정), 목록이 아직 없으면 그대로, 나뿐이면 나', () => {
    expect(decideSelection({ ...base, pick: 'tstop', listChanged: true })).toEqual({ pick: 'tstop', mode: 'view' });
    expect(decideSelection({ ...base, list: undefined })).toEqual({ pick: 'tmod', mode: 'view' });
    expect(decideSelection({ ...base, list: [userItem({ id: 'tadm' })], pick: null })).toEqual({ pick: 'tadm', mode: 'view' });
    expect(decideSelection({ ...base, list: [], pick: null })).toEqual({ pick: null, mode: 'view' });
  });
});
