/**
 * 모델 화면 준수율 막대(T-P2-G6F09 — 목업 model.html 48 ~ 55 · updateComp 459 ~ 466 · jump-bad 2186, BH-model-027 · 064 ~ 066 · SC-31 · MD-55).
 * - 준수율 = (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성) 내림 % — 계산은 rules complianceOf(compOf 아래, 산출물 준수검사와 같은 함수 · 정책).
 *   엔터티는 물리명 · 엔터티 용어 연결(MD-54)이 있어야 준수, 속성은 표준 상태(s)로. 참조 엔터티는 세지 않는다. 빈 영역은 ‘미산정’(0%가 아님 — F-016).
 * - ‘미준수 n’ = 미준수 속성이 있는 첫 엔터티로 이동, ‘예외 n’ · ‘비대상 n’ = 표준 맞추기(f=ex | na).
 */
import { Link } from 'react-router';
import type { CheckPolicy, Dbms } from '@neodb/domain';
import { toDdlExtra, type AttrSnap, type EntitySnap, type LiveItems } from '@neodb/model-doc';
import { complianceAttrOf, complianceJudgeByEnt, complianceJudgeOf, complianceOf, defaultCompliancePolicy, mergeDdlExtra, type CompliancePolicy, type DdlExtra, type DdlModel } from '@neodb/rules';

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
 * 판정 = 문서 표시를 toDdlExtra로 옮긴 extra(속성 s · 엔터티 term · reqDoc · ex), 정책 = 저장된 검수 기준 + 시스템 DBMS(읽기 전이면 기본값).
 * base = 사본 본문 extra(model-doc snapshotExtraOf — 확정본 · 제출본 사본을 열었을 때) — 산출물 judgedModel과 같은 우선순위(rules mergeDdlExtra:
 * 문서 표시가 이기고 본문에만 있는 값은 남는다)로 병합한다(TPG6F29-02).
 */
const judgedExtra = (items: Pick<LiveItems, 'entities'>, base?: object) =>
  mergeDdlExtra(base as DdlExtra | undefined, toDdlExtra({ entities: items.entities, relations: [] }) as DdlExtra) as DdlModel['extra'];

/** 검수 기준 → 준수율 정책 — 산출물 준수검사(apps/api outputs compliancePolicy)와 같은 변환 */
const policyFor = (dbms: Dbms, p?: CheckPolicy | null): CompliancePolicy =>
  p ? { ver: p.ver, dbms, fields: p.fields, naming: p.naming as unknown as Record<string, unknown>, model: p.model as unknown as CompliancePolicy['model'] } : defaultCompliancePolicy(dbms);

export function compOf(items: Pick<LiveItems, 'entities' | 'relations'>, dbms: Dbms, base?: object, gone?: ReadonlySet<string>, policy?: CheckPolicy | null): Comp {
  const extra = judgedExtra(items, base);
  const model = { entities: items.entities as unknown as DdlModel['entities'], relations: [], extra };
  // gone = 사전에서 삭제된 용어(BH-model-536 — 작업 버전만): 그 이름의 표준 속성은 연결 끊김 = 미준수
  const byEnt = gone?.size ? { byEnt: complianceJudgeByEnt(model, gone) } : undefined;
  const r = complianceOf(model, complianceJudgeOf(extra), policyFor(dbms, policy), undefined, byEnt);
  return { rate: r.rate, bad: r.bad, ex: r.ex, na: r.na, req: r.req };
}

/**
 * ‘미준수 n’이 옮겨 갈 엔터티 — 미준수 속성이 있는 첫 엔터티(모델 순서). 속성 판정은 집계(compOf)와 같은 rules complianceAttrOf ·
 * 같은 입력(병합 extra · 정책) — 비대상으로 빠진 속성(표시 없는 REG_DT 등)은 미준수가 아니다(TPG6F29-R1-06). 엔터티만 미준수인 경우는 F-787.
 */
export function firstBad(items: Pick<LiveItems, 'entities'>, dbms: Dbms = 'Oracle', base?: object, policy?: CheckPolicy | null): EntitySnap | undefined {
  const extra = judgedExtra(items, base);
  const judge = complianceJudgeOf(extra);
  const pol = policyFor(dbms, policy);
  const own = items.entities.filter((e) => !e.ref);
  // 첫 미준수 속성 엔터티가 먼저(목업 jump-bad 2186 · BH-model-065) — 엔터티 자체 미준수(물리명 · 엔터티 용어 연결 MD-54)는
  // 속성 대상이 없을 때의 대체 대상(F-787 · TP3017-02). 판정은 집계와 같은 complianceOf · complianceAttrOf.
  const byAttr = own.find((e) => e.attrs.some((a) => BAD_ATTR.has(complianceAttrOf(a as unknown as DdlModel['entities'][number]['attrs'][number], judge, pol))));
  return byAttr ?? own.find((e) => complianceOf({ entities: [e] as unknown as DdlModel['entities'], relations: [], extra }, judge, pol).bad > 0);
}

const BAD_ATTR = new Set(['bad', 'rule', 'gone']);

export interface JumpDeps {
  items: Pick<LiveItems, 'entities'>;
  dbms: Dbms;
  base?: object;
  /** 저장된 검수 기준 — 집계(compOf)와 같은 값 */
  policy?: CheckPolicy | null;
  /** 대상이 지금 보기에 있나 */
  inView(id: string): boolean;
  /** 전체 보기로 */
  showAll(): void;
  select(id: string): void;
  center(id: string): void;
  toast(text: string, type: 'info'): void;
}

/** ‘미준수 n’ 이동 — 대상이 지금 보기 밖이면 전체 보기로 바꾼 뒤 선택 · 가운데(목업 focusEnt 1651 · jump-bad 2186, TP3017-02) */
export function jumpBad(x: JumpDeps): void {
  const t = firstBad(x.items, x.dbms, x.base, x.policy);
  if (!t) return x.toast('미준수 항목이 없습니다', 'info');
  if (!x.inView(t.id)) x.showAll();
  x.select(t.id);
  setTimeout(() => x.center(t.id), 0);
  // 속성 미준수 = 목업 jump-bad 문구 · 엔터티만 미준수(F-787) = ‘미준수 항목이 있는’
  x.toast(`미준수 ${hasBadAttr(t, x.items, x.dbms, x.base, x.policy) ? '속성' : '항목'}이 있는 ‘${t.name}’으로 이동했습니다`, 'info');
}

/** 이동한 엔터티의 미준수가 속성에 있나(토스트 문구 — 없으면 엔터티 자체 미준수, F-787) */
export function hasBadAttr(e: EntitySnap, items: Pick<LiveItems, 'entities'>, dbms: Dbms = 'Oracle', base?: object, policy?: CheckPolicy | null): boolean {
  const extra = judgedExtra(items, base);
  const judge = complianceJudgeOf(extra);
  const pol = policyFor(dbms, policy);
  return e.attrs.some((a) => BAD_ATTR.has(complianceAttrOf(a as unknown as DdlModel['entities'][number]['attrs'][number], judge, pol)));
}

export const NA_TITLE = '엔터티 · 속성이 없어 준수율을 계산하지 않았습니다';

export function CompBar({ comp, areaId, cand, onJump }: { comp: Comp; areaId: string; /** 이 영역의 대기 후보 수(못 읽었으면 null) */ cand?: number | null; onJump(): void }) {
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
      <Link className="stat" to="/candidates">
        <span className="dot-i" style={{ background: 'var(--violet)', opacity: 0.5 }} />
        후보 대기 <b id="c-cand">{cand ?? '—'}</b>
      </Link>
    </>
  );
}
