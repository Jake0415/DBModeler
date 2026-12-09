/**
 * 왼쪽 열 [사전] 탭(PN-32 · T-P2-406g) — 목업 model.html 60 ~ 71줄 · renderDict 217 · 바구니 231 · 끌어 놓기 1983 ~ 1997.
 * - 검색: dictionarySearchItems(용어 · 80건) — 용어명 · 약어(대문자) · 더 있으면 ‘<n>건 중 80건 …’(071) · 없음 문구(072).
 * - 끌기: 용어를 엔터티 위에 놓으면 속성 추가(놓는 쪽은 모델 화면 캔버스). 키보드 대안: 용어에서 Enter = 선택한 엔터티에 추가.
 * - [후보 등록]은 후보 큐 API가 없어 흐리게 + 이유(078 ~ 080 — 계약 없음). [바구니에 담기]는 dict.request(082) · 이미 사전에 있음(083) · 담음(084).
 * - 칩 ‘용어 · 단어 · 도메인’은 누른 하나만 켜짐(074 — 목업 ‘확인 필요’: 목록은 용어만).
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ApiClient, DictSearchItem } from '@neodb/api-client';
import type { ToastAction } from '../../../shell/Toast';
import { useBasket } from '../../dictionary/request/basketStore';
import { addRows, newRowKey } from '../../dictionary/request/basket';
import { josa } from '../../system/areaRules';
import { DICT_LIMIT, basketRowOf, dictMoreText, dictNoneText, srcBadge, wizardHref } from './dictModel';

export const TERM_MIME = 'application/x-neodb-term';
const NO_CAND = '후보 큐가 아직 연결되지 않아 이 화면에서 후보로 올릴 수 없습니다 — 사전 화면에서 신청하세요';

export interface DictTabProps {
  api: ApiClient;
  uid: string;
  areaId: string;
  areaName: string;
  selected: { id: string; name: string } | null;
  canRequest: boolean;
  /** 검색어 요청(트리 용어 · 도메인 행 — 번호가 바뀌면 받는다) */
  request: { q: string | null; focus: boolean; n: number };
  toast(text: string, type?: 'success' | 'info' | 'danger', actions?: ToastAction[]): void;
  /** 끄는 중(캔버스 놓기 상태) */
  onDrag(on: boolean): void;
  /** 키보드 대안 — 선택한 엔터티에 추가 */
  onPick(t: DictSearchItem): void;
}

const CHIPS = ['용어', '단어', '도메인'] as const;

export function DictTab(p: DictTabProps) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [chip, setChip] = useState<(typeof CHIPS)[number]>('용어');
  const [res, setRes] = useState<{ q: string; items: DictSearchItem[]; total: number } | null>(null);
  const [, , updateBasket] = useBasket(p.uid);
  const input = useRef<HTMLInputElement>(null);
  const seen = useRef(0);

  // 탭을 열 때 · 트리 용어 행에서 올 때 — 검색어를 넣고 초점(BH-model-070 · 389)
  useEffect(() => {
    if (p.request.n === seen.current) return;
    seen.current = p.request.n;
    if (p.request.q !== null) setQ(p.request.q);
    if (p.request.focus || p.request.q !== null) input.current?.focus();
  }, [p.request.n]);

  useEffect(() => {
    const v = q.trim();
    let live = true;
    const t = setTimeout(() => {
      void p.api
        .call('dictionarySearchItems', { query: { q: v, kind: 'term', limit: DICT_LIMIT, match: 'contains' } }) // D-085 — 목업 217: 용어명 · 약어(대문자) 포함
        .then((r) => {
          if (live && r.ok) setRes({ q: v, items: r.data.items.slice(0, DICT_LIMIT), total: r.data.total });
        })
        .catch(() => {});
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const basket = () => {
    const v = q.trim();
    if (!v) return p.toast('담을 용어를 검색창에 입력하세요', 'info');
    if (!p.canRequest) return p.toast('사전 신청 권한이 없습니다 — [후보 등록]을 쓰세요', 'info');
    if (res?.items.some((t) => t.name === v)) return p.toast(`‘${v}’은 이미 사전에 있습니다 — 끌어다 놓아 쓰세요`, 'info');
    let added = 0, count = 0;
    updateBasket((cur) => {
      const r = addRows({ ...cur, id: cur.id ?? newRowKey() }, [basketRowOf(v, p.areaName, p.selected?.name ?? null)]);
      added = r.added;
      count = r.basket.items.length;
      return r.basket;
    });
    const open: ToastAction[] = [{ label: '바구니 열기', fn: () => void nav('/dictionary?basket=1') }];
    if (added) p.toast(`‘${v}’${josa(v, '을/를').slice(v.length)} 바구니에 담았습니다 · 바구니 ${count}건`, 'success', open);
    else p.toast(`‘${v}’은 이미 바구니에 있습니다`, 'info', open);
  };

  const v = res?.q ?? '';
  const more = res ? dictMoreText(res.total, res.items.length) : null;
  return (
    <div className="side" id="side">
      <div style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
        <div className="flex u-mb-8">
          <b style={{ fontSize: 13 }}>사전</b>
        </div>
        <input ref={input} className="input" id="dict-q" value={q} placeholder="용어 검색 · 없으면 후보 등록" aria-label="사전 용어 검색" onChange={(ev) => setQ(ev.target.value)} />
        <div className="flex u-mt-8 u-gap-4" role="group" aria-label="사전 종류">
          {CHIPS.map((c) => (
            <button key={c} type="button" className={`chip u-h-28 u-fs-12${chip === c ? ' on' : ''}`} aria-pressed={chip === c} onClick={() => setChip(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="scroll" id="dict" role="list" aria-label="사전 용어">
        {res?.items.map((t) => {
          const b = srcBadge(t);
          return (
            <div
              key={t.id}
              className="dict-item"
              role="listitem"
              tabIndex={0}
              draggable
              aria-label={`${t.name} ${t.abbr} — Enter = 선택한 엔터티에 속성으로 추가`}
              onDragStart={(ev) => {
                ev.dataTransfer.setData(TERM_MIME, JSON.stringify(t));
                ev.dataTransfer.setData('text/plain', t.name);
                ev.dataTransfer.effectAllowed = 'copy';
                p.onDrag(true);
              }}
              onDragEnd={() => p.onDrag(false)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') {
                  ev.preventDefault();
                  p.onPick(t);
                }
              }}
            >
              <div className="l1">
                <b>{t.name}</b>
                <span className={`badge ${b.cls}`}>{b.text}</span>
              </div>
              <div className="l2">
                {t.abbr} · {t.domainName ?? '—'}
              </div>
            </div>
          );
        })}
        {res && !res.items.length && (
          <div className="caption muted" style={{ padding: 12 }}>
            {dictNoneText(v)}
          </div>
        )}
        {more && <div className="caption muted dict-more">{more}</div>}
      </div>
      <div style={{ padding: '10px 12px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="caption muted">용어를 엔터티에 끌어 놓으면 속성으로 추가됩니다</div>
        <div className="flex">
          <button type="button" className="btn sm grow" id="dict-cand" aria-disabled="true" style={{ opacity: 0.45 }} title={NO_CAND} onClick={() => p.toast(NO_CAND, 'info')}>
            후보 등록
          </button>
          <button type="button" className="btn sm grow" id="dict-bk" title="검색어를 용어 신청으로 내 바구니에 담습니다 — 사전 화면에서 한 번에 신청" onClick={basket}>
            바구니에 담기
          </button>
        </div>
        <div className="flex u-mt-4">
          <Link className="btn sm grow" to="/excel-import" title="표준 사전(단어 · 용어 · 도메인)을 엑셀로 한꺼번에 신청합니다 — 모델 엑셀 가져오기(정의서)와 다른 화면입니다">
            사전 엑셀 일괄
          </Link>
          <a className="btn sm grow" id="dict-wiz" href={wizardHref(p.areaId, p.selected?.id ?? null)}>
            용어 자동분석
          </a>
        </div>
      </div>
    </div>
  );
}
