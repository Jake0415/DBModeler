/**
 * 모델 화면 준수율 막대(T-P2-G6F09 — 목업 model.html 48 ~ 55 · updateComp 459 ~ 466 · jump-bad 2186, BH-model-027 · 064 ~ 066 · SC-31 · MD-55).
 * - 준수율 = (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성) 내림 % — 계산은 rules complianceOf(compOf 아래, 산출물 준수검사와 같은 함수 · 정책).
 *   엔터티는 물리명 · 엔터티 용어 연결(MD-54)이 있어야 준수, 속성은 표준 상태(s)로. 참조 엔터티는 세지 않는다. 빈 영역은 ‘미산정’(0%가 아님 — F-016).
 * - ‘미준수 n’ = 미준수 속성이 있는 첫 엔터티로 이동, ‘예외 n’ · ‘비대상 n’ = 표준 맞추기(f=ex | na).
 */
import { Link } from 'react-router';
import type { Dbms } from '@neodb/domain';
import { toDdlExtra, type AttrSnap, type EntitySnap, type LiveItems } from '@neodb/model-doc';
import { complianceAttrOf, complianceJudgeOf, complianceOf, defaultCompliancePolicy, mergeDdlExtra, type DdlExtra, type DdlModel } from '@neodb/rules';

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

/**
 * 준수율 = rules complianceOf 한 곳(F-780 · D-074 · D-089) — 산출물 준수검사(API outputs judgedModel)와 같은 입력:
 * 판정 = 문서 표시를 toDdlExtra로 옮긴 extra(속성 s · 엔터티 term · reqDoc · ex), 정책 = defaultCompliancePolicy(시스템 DBMS).
 * base = 사본 본문 extra(model-doc snapshotExtraOf — 확정본 · 제출본 사본을 열었을 때) — 산출물 judgedModel과 같은 우선순위(rules mergeDdlExtra:
 * 문서 표시가 이기고 본문에만 있는 값은 남는다)로 병합한다(TPG6F29-02).
 */
const judgedExtra = (items: Pick<LiveItems, 'entities'>, base?: object) =>
  mergeDdlExtra(base as DdlExtra | undefined, toDdlExtra({ entities: items.entities, relations: [] }) as DdlExtra) as DdlModel['extra'];

export function compOf(items: Pick<LiveItems, 'entities' | 'relations'>, dbms: Dbms, base?: object): Comp {
  const extra = judgedExtra(items, base);
  const r = complianceOf({ entities: items.entities as unknown as DdlModel['entities'], relations: [], extra }, complianceJudgeOf(extra), defaultCompliancePolicy(dbms));
  return { rate: r.rate, bad: r.bad, ex: r.ex, na: r.na, req: r.req };
}

/**
 * ‘미준수 n’이 옮겨 갈 엔터티 — 미준수 속성이 있는 첫 엔터티(모델 순서). 속성 판정은 집계(compOf)와 같은 rules complianceAttrOf ·
 * 같은 입력(병합 extra · 정책) — 비대상으로 빠진 속성(표시 없는 REG_DT 등)은 미준수가 아니다(TPG6F29-R1-06). 엔터티만 미준수인 경우는 F-787.
 */
export function firstBad(items: Pick<LiveItems, 'entities'>, dbms: Dbms = 'Oracle', base?: object): EntitySnap | undefined {
  const extra = judgedExtra(items, base);
  const judge = complianceJudgeOf(extra);
  const pol = defaultCompliancePolicy(dbms);
  // 엔터티 하나씩 집계와 같은 complianceOf로 — 엔터티 자체 미준수(물리명 · 엔터티 용어 연결 MD-54)도 대상(F-787)
  return items.entities.find((e) => !e.ref && complianceOf({ entities: [e] as unknown as DdlModel['entities'], relations: [], extra }, judge, pol).bad > 0);
}

/** 이동한 엔터티의 미준수가 속성에 있나(토스트 문구 — 없으면 엔터티 자체 미준수, F-787) */
export function hasBadAttr(e: EntitySnap, items: Pick<LiveItems, 'entities'>, dbms: Dbms = 'Oracle', base?: object): boolean {
  const extra = judgedExtra(items, base);
  const judge = complianceJudgeOf(extra);
  const pol = defaultCompliancePolicy(dbms);
  return e.attrs.some((a) => ['bad', 'rule', 'gone'].includes(complianceAttrOf(a as unknown as DdlModel['entities'][number]['attrs'][number], judge, pol)));
}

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
