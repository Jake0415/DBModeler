/**
 * 모델을 열 때 용어 신청 결과 알림(BH-model-016 · D-094 덧붙임 1 · T-P3-018). 목업 model.html 2770 ~ 2778줄.
 * 목업은 열 때 속성 표시를 고쳐 저장하지만, 구현은 결과를 서버 판정(std-align — 승인 T-DONE은 표준, 반려 · 회수 T-ENDED는 조합 가능)이
 * 이미 반영한다(D-070 · rules stdJudge linked). 화면은 판정 목록을 한 번 읽어 처음 본 결과만 같은 문구로 알린다.
 * 알린 결과는 사용자 · 영역 · 버전별로 이 브라우저에 기억한다(다시 열 때 같은 알림 반복 금지 — 목업은 저장으로 표시가 사라져 한 번만 뜸).
 * 엔터티 용어 신청 반려 때 미승인 물리명 지우기는 모델 문서를 고치는 일이라 서버 몫(보고 · followups).
 */
import { useEffect } from 'react';
import type { ApiClient } from '@neodb/api-client';
import type { ToastType } from '../../shell/Toast';
import { listStdAll } from '../standardize/port';

type SettleRow = { itemId: string; kind: string; code: string };

const FIN = 'T-DONE';
const BACK = 'T-ENDED';
const keyOf = (x: SettleRow) => `${x.kind}:${x.itemId}:${x.code}`;

/** 알릴 문구 · 종류와 새로 기억할 결과 목록(지금 끝난 결과만 — 반영해 사라진 결과는 빠진다). 알릴 것이 없으면 text '' */
export function settleNotice(rows: readonly SettleRow[], seen: readonly string[]): { text: string; type: ToastType; seen: string[] } {
  const ended = rows.filter((x) => x.code === FIN || x.code === BACK);
  const old = new Set(seen);
  const fresh = ended.filter((x) => !old.has(keyOf(x)));
  const fin = fresh.filter((x) => x.code === FIN).length;
  const back = fresh.length - fin;
  const text = [fin ? `용어 신청 승인 — 속성 ${fin}건이 표준이 됐습니다` : '', back ? `용어 신청 반려·회수 — 속성 ${back}건을 다시 맞춰야 합니다` : ''].filter(Boolean).join(' · ');
  return { text, type: back ? 'info' : 'success', seen: ended.map(keyOf) };
}

const storeKey = (me: string) => `neodb-std-settle-${me}`;
function readSeen(me: string): Record<string, string[]> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(storeKey(me)) ?? '{}');
    return v && typeof v === 'object' ? (v as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}
function writeSeen(me: string, slot: string, keys: string[]): void {
  const m = readSeen(me);
  if (keys.length) m[slot] = keys;
  else delete m[slot];
  try {
    localStorage.setItem(storeKey(me), JSON.stringify(m));
  } catch {
    /* 기억하지 못하면 다음에 다시 알릴 뿐 */
  }
}

/** on = 이 버전을 편집할 수 있음(작업 중 버전 · model.edit · 조회 전용 아님 — 목업 !locked && !DEMO) */
export function useStdSettleToast(p: { api: ApiClient; areaId: string; ver: number; on: boolean; me: string; toast: (text: string, type: ToastType) => void }): void {
  const { api, areaId, ver, on, me, toast } = p;
  useEffect(() => {
    if (!on) return;
    const ac = new AbortController();
    void listStdAll(api, areaId, ver, {}, ac.signal).then((r) => {
      if (ac.signal.aborted || !r.ok) return;
      // 판정을 짓는 중 · 실패면 목록이 비거나 옛것 — 알리지 않고 기억도 바꾸지 않는다
      if (r.data.head.state === 'building' || r.data.head.state === 'failed') return;
      const slot = `${areaId}:v${ver}`;
      const n = settleNotice(r.data.items, readSeen(me)[slot] ?? []);
      writeSeen(me, slot, n.seen);
      if (n.text) toast(n.text, n.type);
    });
    return () => ac.abort();
    // toast는 셸이 주는 함수 — 바뀌어도 다시 읽지 않는다(열 때 한 번)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, areaId, ver, on, me]);
}
