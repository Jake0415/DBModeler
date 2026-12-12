/**
 * 새 용어 폼의 이름 분석 상태 — 상태 모델 하나(G6F5-04 · 05 · R1-04 · R1-05 · R2-02 · R3-02).
 * - 이름이 바뀌는 모든 경로(입력 · 되돌림 · 바구니 [고치기] · 다른 이름 불러오기 · 담은 뒤 비우기)는 start 하나를 거친다:
 *   요청 회차를 올리고 분석 완료 · 서버 분해 · 1음절 확인값을 비운다. 같은 이름으로 돌아와도 새 회차다(옛 응답을 다시 쓰지 않는다).
 * - 분석 완료(입력이 0.5초 멈춤) · 서버 분해 응답 · 의심 분해 확인은 보낼 때의 회차를 싣고 오고, 지금 회차와 같을 때만 반영한다.
 * - 사전 문맥이 없으면(서버 분해) 지금 회차의 응답이 와야 담을 수 있고, 그 응답이 1음절 의심이면 그 응답을 받은 뒤 확인해야 담을 수 있다.
 */
import { susHoldOf, type Analysis } from './check';

export interface TermAn {
  /** 분석할 이름(앞뒤 공백 뺌) */
  readonly name: string;
  /** 요청 회차 — start마다 하나 늘어난다 */
  readonly req: number;
  /** 입력이 멈춰 분석이 끝남 */
  readonly done: boolean;
  /** 이 회차의 서버 분해 응답 — undefined = 아직 안 옴, null = 받았지만 분해 없음(실패 포함) */
  readonly srv: Analysis | null | undefined;
  /** 이 회차에(받은 분해에 대해) 1음절 의심 분해를 눌러 확인함 */
  readonly ok: boolean;
}

export type TermAnEvent =
  | { readonly t: 'start'; readonly name: string }
  | { readonly t: 'done'; readonly req: number }
  | { readonly t: 'srv'; readonly req: number; readonly a: Analysis | null }
  | { readonly t: 'confirm'; readonly req: number };

export const TERM_AN0: TermAn = { name: '', req: 0, done: true, srv: undefined, ok: false };

export function termAnStep(s: TermAn, e: TermAnEvent): TermAn {
  if (e.t === 'start') {
    const name = e.name.trim();
    return { name, req: s.req + 1, done: !name, srv: undefined, ok: false };
  }
  // 앞 회차의 완료 · 응답 · 확인은 버린다(늦게 온 옛 응답으로 담기 대기를 풀지 않는다)
  if (e.req !== s.req) return s;
  if (e.t === 'done') return s.done ? s : { ...s, done: true };
  // 확인은 받은 분해에 대해서만 — 새 응답이 오면 다시 확인한다
  if (e.t === 'srv') return { ...s, srv: e.a, ok: false };
  return s.ok ? s : { ...s, ok: true };
}

export interface TermAnView {
  /** 폼 이름(앞뒤 공백 뺌) */
  readonly name: string;
  /** 분석 중(입력이 멈추지 않았거나, 폼 이름이 아직 분석에 들어가지 않음) */
  readonly busy: boolean;
  /** 사전 문맥 없이 지금 회차의 서버 분해를 기다리는 중 — 의심 여부를 모르니 담지 않는다 */
  readonly srvWait: boolean;
  /** 보일 분석 결과(문맥 있으면 사전 분석 · 없으면 서버가 준 1음절 의심 분해만) */
  readonly analysis: Analysis | null;
  /** 1음절 의심 분해를 아직 확인하지 않음 */
  readonly hold: boolean;
}

/** 폼 이름 · 문맥 준비 여부로 본 지금 분석 판정 — 폼 이름이 분석 이름과 다르면(아직 start 전) 분석 중으로 본다 */
export function termAnView(s: TermAn, formName: string, ready: boolean, local: (name: string) => Analysis | null): TermAnView {
  const name = formName.trim();
  const busy = !!name && (s.name !== name || !s.done);
  const srvWait = !ready && !!name && (busy || s.srv === undefined);
  const analysis = !name || busy ? null : ready ? local(name) : s.srv?.ok && s.srv.sus ? s.srv : null;
  return { name, busy, srvWait, analysis, hold: susHoldOf(analysis, name, s.ok ? s.name : '') };
}

/** 담기를 막는 이유 — wait(분석 · 서버 분해를 기다림 · 문맥이 있는데 분해할 수 없음) · sus(의심 분해 미확인) · null(담을 수 있음) */
export function termAddBlock(v: TermAnView, ready: boolean): 'wait' | 'sus' | null {
  if ((v.name && ready && (v.busy || !v.analysis?.ok)) || v.srvWait) return 'wait';
  return v.hold ? 'sus' : null;
}
