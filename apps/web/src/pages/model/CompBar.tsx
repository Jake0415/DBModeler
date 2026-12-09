/**
 * 모델 화면 준수율 막대(T-P2-G6F09 — 목업 model.html 48 ~ 55 · updateComp 459 ~ 466 · jump-bad 2186, BH-model-027 · 064 ~ 066 · SC-31 · MD-55).
 * - 준수율 = (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성) 내림 %. 엔터티는 물리명이 없으면 미준수, 속성은 표준 상태(s)로 —
 *   상태가 없거나 미등록 · 조합이면 미준수. 참조 엔터티는 세지 않는다. 빈 영역은 ‘미산정’(0%가 아님 — F-016).
 * - ‘미준수 n’ = 미준수 속성이 있는 첫 엔터티로 이동, ‘예외 n’ · ‘비대상 n’ = 표준 맞추기(f=ex | na).
 * 정책 규칙(막는 규칙)과 연결 끊김(사전에서 지운 용어)은 판정 연결(model-confirm) 몫이라 여기서는 표준 상태만 본다.
 */
import { Link } from 'react-router';
import type { AttrSnap, EntitySnap, LiveItems } from '@neodb/model-doc';

export interface Comp {
  /** null = 미산정(엔터티 · 속성 없음) */
  rate: number | null;
  bad: number;
  ex: number;
  na: number;
  req: number;
}

/** 미준수 속성 — 상태 없음 · 미등록 · 조합(목업 bad 308줄 · updateComp else 갈래) */
export const attrBad = (a: AttrSnap): boolean => !a.s || a.s === 'unreg' || a.s === 'comb';

export function compOf(items: LiveItems): Comp {
  let tot = 0,
    ok = 0,
    bad = 0,
    ex = 0,
    na = 0,
    req = 0;
  for (const e of items.entities) {
    if (e.ref) continue;
    tot++;
    if (e.phys) ok++;
    else bad++;
    for (const a of e.attrs) {
      if (a.s === 'na') {
        na++;
        continue;
      }
      tot++;
      if (a.s === 'ok' || a.s === 'ex' || a.s === 'req') ok++;
      else bad++;
      if (a.s === 'ex') ex++;
      if (a.s === 'req') req++;
    }
  }
  return { rate: tot ? Math.floor((ok / tot) * 100) : null, bad, ex, na, req };
}

/** ‘미준수 n’이 옮겨 갈 엔터티 — 미준수 속성이 있는 첫 엔터티(모델 순서) */
export const firstBad = (items: LiveItems): EntitySnap | undefined => items.entities.find((e) => !e.ref && e.attrs.some(attrBad));

export const NA_TITLE = '엔터티 · 속성이 없어 준수율을 계산하지 않았습니다';

export function CompBar({ comp, areaId, onJump }: { comp: Comp; areaId: string; onJump(): void }) {
  const a = encodeURIComponent(areaId);
  return (
    <>
      <span className="caption muted">준수율</span>
      <span className="rate" id="rate">
        {comp.rate == null ? (
          <span className="badge b-warning" title={NA_TITLE}>
            미산정
          </span>
        ) : (
          `${comp.rate}%`
        )}
      </span>
      <a
        className="stat"
        href="#"
        id="jump-bad"
        onClick={(ev) => {
          ev.preventDefault();
          onJump();
        }}
      >
        <span className="dot-i s-unreg" />
        미준수 <b id="c-bad">{comp.bad}</b>
      </a>
      <Link className="stat" to={`/standardize?f=ex&area=${a}`}>
        <span className="dot-i s-ex" />
        예외 <b id="c-ex">{comp.ex}</b>
      </Link>
      <Link className="stat" to={`/standardize?f=na&area=${a}`}>
        <span className="dot-i s-na" />
        비대상 <b id="c-na">{comp.na}</b>
      </Link>
    </>
  );
}
