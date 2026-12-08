/**
 * ‘처음 표준화’ 진행 띠(BH-standardize-054 — 목업 app.js flowBand 1892 ~ 1897줄 HTML · [닫기] · 흐린 버튼 알림). 단계 판정 · 문구는 band.ts.
 */
import { Link } from 'react-router';
import type { BandAct, BandStep } from './band';
import type { ChipKey } from './rules';

interface Props {
  steps: BandStep[];
  cur: number;
  why: string;
  noRole: boolean;
  onClose: () => void;
  onDim: (why: string) => void;
  /** 같은 화면(표준 맞추기) 링크 — 띠 목적지 주소(href)로 옮기고 칩을 그 필터로 맞춘다(TP2505w-01 · F-641 · 목업 1878 ~ 1890줄은 그 필터로 진입) */
  onSame: (f: ChipKey, href: string) => void;
}
type SameFn = Props['onSame'];

/** 표준 맞추기 링크면 그 칩(f), 아니면 null */
function sameChip(href: string): ChipKey | null {
  const [path, q = ''] = href.split('?');
  return path === '/standardize' ? ((new URLSearchParams(q).get('f') ?? '') as ChipKey) : null;
}
function sameClick(href: string, onSame: SameFn) {
  const f = sameChip(href);
  return f === null
    ? undefined
    : (e: React.MouseEvent) => {
        // R1-02: 보조 키 · 가운데 버튼은 브라우저 기본 동작(새 탭 · 새 창)에 맡긴다
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onSame(f, href);
      };
}

const FLOW_ACT: Record<string, string> = { '/term-wizard': 'wiz', '/model': 'check', '/import-excel': '' };
/** 목업 data-flow-act — 표준 맞추기 std · 검수 기준 위반 rule · 용어 자동분석 wiz · 모델 검증 check */
function flowAct(href: string): string {
  const [path, q = ''] = href.split('?');
  if (path === '/standardize') return q.includes('f=rule') ? 'rule' : 'std';
  return FLOW_ACT[path!] ?? '';
}

function Act({ a, why, onDim, onSame }: { a: BandAct; why: string; onDim: (why: string) => void; onSame: SameFn }) {
  if (a.t === 'note')
    return (
      <span className="fb-c">
        {a.text}
        {a.link && (
          <Link to={a.link.href} data-flow-act={flowAct(a.link.href) || undefined} onClick={sameClick(a.link.href, onSame)}>
            {a.link.label}
          </Link>
        )}
      </span>
    );
  if (a.t === 'dim')
    return (
      <a
        className="btn sm disabled"
        role="link"
        aria-disabled="true"
        aria-describedby="fb-why"
        data-flow-no=""
        tabIndex={0}
        onClick={(e) => {
          e.preventDefault();
          onDim(why);
        }}
        onKeyDown={(e) => e.key === 'Enter' && onDim(why)}
      >
        {a.label}
      </a>
    );
  return (
    <Link className={`btn sm${a.primary ? ' primary' : ''}`} to={a.href} data-flow-act={flowAct(a.href) || undefined} onClick={sameClick(a.href, onSame)}>
      {a.label}
    </Link>
  );
}

export function FlowBand({ steps, cur, why, noRole, onClose, onDim, onSame }: Props) {
  const now = steps[cur - 1]!;
  return (
    <div className="flowband" role="group" aria-label={`처음 표준화 진행 — 지금 ${cur}단계 ${now.name}`}>
      <b>처음 표준화</b>
      <ol>
        {steps.map((s) => (
          <li key={s.n} className={s.state} aria-current={s.state === 'cur' ? 'step' : undefined}>
            <span className="fb-n" aria-hidden="true">
              {s.state === 'done' ? '✓' : s.n}
            </span>
            <span>
              {s.name}
              {s.state === 'done' && <span className="sr-only"> 끝남</span>}
            </span>
            <span className="fb-c">{s.text}</span>
            {s.acts.map((a, i) => (
              <Act key={i} a={a} why={why} onDim={onDim} onSame={onSame} />
            ))}
          </li>
        ))}
      </ol>
      {why && !noRole && (
        <span className="fb-c" id="fb-why">
          {why}
        </span>
      )}
      <button type="button" className="btn sm ghost" data-flow-x="" title="이 영역에서는 다시 보이지 않습니다 — 마이페이지 › 환경에서 다시 켤 수 있습니다" onClick={onClose}>
        닫기
      </button>
    </div>
  );
}
