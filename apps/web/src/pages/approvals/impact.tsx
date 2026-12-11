/**
 * 사전 문서 ‘영향’ 탭(목업 approvals.html 480 ~ 510줄 impactOf · impact, BH-approvals-053 · 058 · 087 · 088).
 * 사용처 · 기대는 항목 · 주의는 서버가 읽을 때 계산해 준다(ApprovalDetail.impact — 호출자가 볼 수 있는 영역의 컬럼만 센다). 화면은 받은 값을 그대로 그린다.
 * 항목 거르기(칩 · 검색)는 항목 탭만 거른다 — 영향 탭 행은 거르지 않는다(목업 402줄).
 */
import { Link } from 'react-router';
import type { ApprovalDetail, ApprovalImpactItem, ApprovalItem } from '@neodb/api-client';
import { BASKET_KIND_NAME } from '../dictionary/request/basket';
import { Icon } from '../../shell/icons';

export const OP_NAME: Readonly<Record<ApprovalItem['op'], string>> = { add: '추가', change: '변경', retire: '사용 중지', delete: '삭제' };
export const OP_CLS: Readonly<Record<ApprovalItem['op'], string>> = { add: 'b-success', change: 'b-info', retire: 'b-warning', delete: 'b-danger' };

/** 합계 줄 — 모델 컬럼 합 · 기대는 항목 합 · 주의가 있는 행 수(목업 503줄) */
export function impactTotals(L: readonly ApprovalImpactItem[]): { use: number; deps: number; warn: number } {
  return { use: L.reduce((n, x) => n + x.use, 0), deps: L.reduce((n, x) => n + x.deps.length, 0), warn: L.filter((x) => x.warn.length).length };
}
/** 이름 목록 — 6개까지, 넘으면 ‘외 n건’(목업 504줄) */
export const moreNames = (a: readonly string[]): string => (a.length > 6 ? `${a.slice(0, 6).join(', ')} 외 ${a.length - 6}건` : a.join(', '));

/** 영향 탭을 보이는가 — 항목이 있는 사전 문서이고 서버가 영향 칸을 줄 때(목업 726줄) */
export const hasImpact = (d: Pick<ApprovalDetail, 'type' | 'items' | 'impact'>): boolean => d.type === 'dict' && d.items.length > 0 && Array.isArray(d.impact);

const DEP_LABEL: Partial<Record<ApprovalItem['kind'], string>> = { word: '이 단어를 쓰는 용어', domain: '이 도메인을 쓰는 용어' };

export function ImpactTab({ d }: { d: ApprovalDetail }) {
  const by = new Map(d.items.map((it, i) => [it.key, [it, i] as const]));
  const L = (d.impact ?? []).filter((x) => by.has(x.key));
  if (!L.length) return <div className="caption muted">영향을 볼 항목이 없습니다.</div>;
  const t = impactTotals(L);
  return (
    <div data-pane="impact">
      <div className="mline">
        <span>
          <b>{t.use}</b>모델 컬럼
        </span>
        <span>
          <b>{t.deps}</b>기대는 항목
        </span>
        <span>
          <b className={t.warn ? 'u-warning' : ''}>{t.warn}</b>주의
        </span>
      </div>
      <div className="caption muted u-mb-8">지금 사전과 작업 중인 모델 기준입니다. 새로 추가하는 항목은 아직 쓰는 곳이 없습니다.</div>
      <div className="itl" role="list" aria-label="항목별 영향">
        {L.map((x) => {
          const [it, i] = by.get(x.key)!;
          const dep = DEP_LABEL[it.kind];
          return (
            <div className="it-row" role="listitem" key={x.key}>
              <div className="it-l1">
                <span className="no mono">{i + 1}</span>
                <span className={`badge ${OP_CLS[it.op]}`}>
                  {BASKET_KIND_NAME[it.kind] ?? '항목'} {OP_NAME[it.op]}
                </span>
                <span className="it-nm">{it.name}</span>
              </div>
              <div className="it-l2">
                {x.isNew ? (
                  <div>신규 — 사용하는 모델 컬럼 0곳</div>
                ) : (
                  <div>
                    사용하는 모델 컬럼 <b className="imp-n">{x.use}</b>곳{x.use ? <> <Link to="/standardize">표준 맞추기에서 보기</Link></> : null}
                  </div>
                )}
                {dep && (
                  <div>
                    {dep} <b className="imp-n">{x.deps.length}</b>건{x.deps.length ? ` — ${moreNames(x.deps)}` : ''}
                  </div>
                )}
                {x.warn.map((w) => (
                  <div className="u-warning" key={w}>
                    <Icon name="warn" size={12} /> {w}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
