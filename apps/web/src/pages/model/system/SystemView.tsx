/**
 * 시스템 전체 ERD(영역 묶음 보기 — 목업 #sysview 127줄 · 2015 ~ 2084) · ?sys=1 로 바로 열림(BH-model-010).
 * 영역 카드(이름 · ‘지금 영역’ · 담당 · 상태) — 두 번 클릭 · ‘열기’ = 그 영역 모델 화면(109). 조회 전용 — 편집 키는 토스트(112).
 * 확대 막대(30 ~ 200% · 맞춤 — 113). 카드 안 엔터티 목록 · 엔터티 수 · 미준수 수 · [참조로 가져오기]는 601 대기(다른 영역 확정본 조회 API 없음).
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { ModelCtx } from '../registry';
import { useAreas } from '../../system/useCatalog';
import { useRel } from '../relations/relStore';

const STATE: Record<string, string> = { edit: '작업 중', review: '결재 중', confirmed: '확정' };
export const SYS_RO = '시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요';

export function SystemView({ ctx }: { ctx: ModelCtx }) {
  const st = useRel();
  const nav = useNavigate();
  const areas = (useAreas(ctx.system.code).data ?? []).filter((a) => !a.off);
  const [zoom, setZoom] = useState(1);
  if (!st.sys) return null;
  const open = (id: string) => void nav(`/model?area=${encodeURIComponent(id)}`);
  const z = (v: number) => setZoom(Math.max(0.3, Math.min(2, Math.round(v * 10) / 10)));
  return (
    <div id="sysview" role="region" aria-label="시스템 전체 ERD" style={{ display: 'block', background: 'var(--bg)', zIndex: 6 }}>
      <div className="banner info sys-ban" id="sys-ban">
        <div className="grow">
          <b>시스템 전체 ERD · 조회 전용</b> — {ctx.system.name}의 모든 업무 영역. 카드를 두 번 누르면 그 영역의 모델 화면으로 갑니다.
        </div>
      </div>
      <div id="sys-world" style={{ transform: `scale(${zoom})`, transformOrigin: '0 0', display: 'flex', flexWrap: 'wrap', gap: 24, padding: '120px 24px 24px' }}>
        {areas.map((a) => (
          <div key={a.id} className="grp sys-area" data-area={a.id} tabIndex={0} role="group" aria-label={`${a.name} 영역`} onDoubleClick={() => open(a.id)} onKeyDown={(e) => e.key === 'Enter' && open(a.id)}>
            <div className="flex">
              <b>{a.name}</b>
              {a.id === ctx.area.id && <span className="badge b-info">지금 영역</span>}
              <span className="grow" />
              <a
                href={`/model?area=${encodeURIComponent(a.id)}`}
                onClick={(e) => {
                  e.preventDefault();
                  open(a.id);
                }}
              >
                열기
              </a>
            </div>
            <div className="caption muted">
              v{a.version.ver} {STATE[a.version.state] ?? a.version.state} · 담당 {a.owner ?? '—'}
            </div>
          </div>
        ))}
      </div>
      <div className="cv-zoom" role="group" aria-label="확대 · 축소" style={{ zIndex: 7 }}>
        <button type="button" id="sys-zo" aria-label="축소" onClick={() => z(zoom - 0.1)}>
          −
        </button>
        <span className="mono" id="sys-zl">
          {Math.round(zoom * 100)}%
        </span>
        <button type="button" id="sys-zi" aria-label="확대" onClick={() => z(zoom + 0.1)}>
          +
        </button>
        <button type="button" id="sys-fit" onClick={() => z(1)}>
          맞춤
        </button>
      </div>
    </div>
  );
}
