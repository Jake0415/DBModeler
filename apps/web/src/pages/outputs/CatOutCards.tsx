/**
 * 산출물 ‘DB 카탈로그 산출물 — 시스템 단위 · 수집한 판 기준’ 묶음(BH-outputs-033 · 05-c2 §7, 목업 outputs.html 50 ~ 56 · 106 ~ 108줄).
 * 카드 2종(‘모델-DB 일치 검증 결과’ · ‘DB 표준 준수 진단’) — 글은 서버(dbcatListOutputs summary) 그대로, 내려받기는 DB 카탈로그 화면에서.
 * 볼 권한(dbcat.view)이 없으면 부르는 쪽이 묶음을 그리지 않는다.
 */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { DbcatOutputCard } from '@neodb/api-client';
import { useApi } from '../../context';
import { CAT_DENIED, CatFetchError, catHref, isCatDenied } from '../system/catLinks';

/** 서버 403(볼 권한 회수 · 조회 범위 밖) — 카드 설명 자리에 권한 안내, 링크는 흐리게(TP5207-01) */
export const CAT_OUT_DENIED = 'DB 카탈로그를 볼 권한이 없어 산출물을 볼 수 없습니다';

/** 카드 자리(목업 순서 · 형식 배지 · 링크 글). 서버가 아직 답하지 않았으면 목업의 기본 설명 */
const CARDS: Array<{ k: 'catm' | 'catc'; kind: DbcatOutputCard['kind']; title: string; desc: string; fmts: string[]; tab: 'match' | 'conform'; link: string }> = [
  { k: 'catm', kind: 'dbcat-match', title: '모델-DB 일치 검증 결과', desc: '모델과 실제 DB 구조의 일치율 · 업무 영역별 · 다름/모델에만/DB에만 목록, ALTER 초안', fmts: ['csv(엑셀)', 'sql'], tab: 'match', link: 'DB 카탈로그 › 모델 비교' },
  { k: 'catc', kind: 'dbcat-conform', title: 'DB 표준 준수 진단', desc: '실제 컬럼명을 표준 사전에 대어 판정 — 전체 사전(공통 + 기관) · 그중 공통표준 준수율, 미등록 단어 목록', fmts: ['csv(엑셀)'], tab: 'conform', link: 'DB 카탈로그 › 표준 준수' },
];

export function CatOutCards({ code }: { code: string }) {
  const api = useApi();
  const q = useQuery({
    queryKey: ['dbcat', 'outputs', code],
    queryFn: async ({ signal }) => {
      const r = await api.call('dbcatListOutputs', { path: { code }, signal });
      if (!r.ok) throw new CatFetchError(r.status, r.error.message);
      return r.data.items;
    },
    retry: false,
  });
  const denied = isCatDenied(q.error);
  return (
    <div id="catout">
      <div className="section-t">
        DB 카탈로그 산출물 <span className="caption muted">시스템 단위 · 수집한 판 기준</span>
      </div>
      <div className="ocards">
        {CARDS.map((c) => {
          const it = q.data?.find((x) => x.kind === c.kind) ?? null;
          return (
            <div key={c.k} className="ocard" data-k={c.k}>
              <b>{c.title}</b>
              <div className="caption muted" id={`${c.k}-c`}>
                {denied ? CAT_OUT_DENIED : it ? it.summary : c.desc}
              </div>
              <div className="f">
                {c.fmts.map((f) => (
                  <span key={f} className="badge">
                    {f}
                  </span>
                ))}
                {denied ? (
                  <span className="badge dim" id={`${c.k}-a`} role="link" aria-disabled="true" title={CAT_DENIED}>
                    {c.link}
                  </span>
                ) : (
                  <Link className="badge" id={`${c.k}-a`} to={catHref(code, it?.sourceId, it?.snapshotId, c.tab)}>
                    {c.link}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
