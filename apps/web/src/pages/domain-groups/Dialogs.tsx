/**
 * 도메인 그룹 · 분류의 창 — 그룹 추가 · 수정(#mo-group), 그룹 사용 중지 · 다시 사용(#mo-gst), 분류 추가 신청(#mo-class).
 * 창은 입력 · 막힘만 보인다. 저장 · 담기 · 권한 재확인은 화면(DomainGroupsPage)이 한다.
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DOMAIN_GROUP_LIMITS, type CheckProblem, type DomainGroupStatus } from '@neodb/domain';
import { Dialog } from '../../shell/Dialog';
import { Icon } from '../../shell/icons';
import type { CheckCtx } from '../dictionary/request/check';
import type { DomainGroup, GroupBody } from './dgPort';
import * as R from './dgRules';

const WIDTH = 560;

function Foot(p: { id: string; label: ReactNode; need: string; busy: boolean; onClose(): void; onGo(): void }) {
  return (
    <>
      {p.need ? (
        <span className="needs-msg" data-btn={p.id} role="status">
          {p.need}
        </span>
      ) : null}
      <button type="button" className="btn" onClick={p.onClose}>
        취소
      </button>
      <button type="button" className="btn primary" id={p.id} disabled={!!p.need || p.busy} title={p.need || undefined} onClick={p.onGo}>
        {p.label}
      </button>
    </>
  );
}

export function GroupDialog({ g, v, busy, onClose, onGo }: { g: DomainGroup | null; v: R.DgView; busy: boolean; onClose(): void; onGo(b: GroupBody): void }) {
  const [name, setName] = useState(g?.name ?? '');
  const [desc, setDesc] = useState(g?.description ?? '');
  const [why, setWhy] = useState('');
  const lock = g ? R.groupBlocks(v, g).name : null;
  const n = desc.trim().length;
  const max = DOMAIN_GROUP_LIMITS.description;
  const probs = R.groupFormProblems({ name, desc }, v.items, g?.id);
  const need = probs[0] ?? (name.trim() && desc.trim() && why.trim() ? '' : '그룹명 · 설명 · 변경 사유를 입력해야 저장할 수 있습니다');
  return (
    <Dialog
      labelledBy="mg-t"
      width={WIDTH}
      onClose={onClose}
      head={<h3 id="mg-t">{g ? `도메인 그룹 수정 — ${g.name}` : '도메인 그룹 추가'}</h3>}
      foot={<Foot id="g-go" label="저장" need={need} busy={busy} onClose={onClose} onGo={() => onGo({ name: name.trim(), description: desc.trim(), why: why.trim() })} />}
    >
      <div className="dg">
        <div className="caption muted u-mb-12">결재 없이 바로 반영됩니다. 변경 사유는 그룹 변경 기록과 감사 로그에 남습니다.</div>
        <div className="field">
          <label htmlFor="g-name">그룹명 *</label>
          <input className="input" id="g-name" maxLength={DOMAIN_GROUP_LIMITS.name} disabled={!!lock} aria-describedby="g-name-h" value={name} onChange={(e) => setName(e.target.value)} />
          <span className="help" id="g-name-h">
            {lock ?? '기관 안에서 겹치지 않는 이름 — 예: 날짜/시간, 번호, 금액'}
          </span>
        </div>
        <div className="field">
          <label htmlFor="g-desc" className="u-flex">
            설명 *{' '}
            <span className={n > max ? 'cntr over' : 'cntr'} id="g-cnt">
              {n}/{max}
            </span>
          </label>
          <textarea className="input" id="g-desc" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="g-why">변경 사유 *</label>
          <input className="input" id="g-why" maxLength={DOMAIN_GROUP_LIMITS.why} placeholder="예: 기관 사전 초기 구성, 공통표준 개정 반영" value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
        <ul className="probs" id="g-probs">
          {probs.map((m) => (
            <li className="blk" key={m}>
              {m}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

/** to = 창을 열 때 정한 목표 상태 — 열린 사이 그룹 상태가 바뀌어도 창의 뜻은 그대로 */
export function StatusDialog({ g, to, busy, onClose, onGo }: { g: DomainGroup; to: DomainGroupStatus; busy: boolean; onClose(): void; onGo(why: string): void }) {
  const [why, setWhy] = useState('');
  const off = to === 'retired';
  return (
    <Dialog
      labelledBy="ms-t"
      width={WIDTH}
      onClose={onClose}
      head={<h3 id="ms-t">{off ? `그룹 사용 중지 — ${g.name}` : `그룹 다시 사용 — ${g.name}`}</h3>}
      foot={<Foot id="s-go" label="저장" need={why.trim() ? '' : '변경 사유를 입력해야 저장할 수 있습니다'} busy={busy} onClose={onClose} onGo={() => onGo(why.trim())} />}
    >
      <div id="ms-sum" className="u-mb-12">
        {off ? (
          <div className="banner warning">
            <Icon name="warn" />
            <div>사용 중지된 그룹에는 새 분류를 신청할 수 없습니다. 분류가 없는 그룹만 사용 중지할 수 있습니다.</div>
          </div>
        ) : (
          <div className="caption muted">다시 사용하면 이 그룹에 분류를 신청할 수 있습니다.</div>
        )}
      </div>
      <div className="field">
        <label htmlFor="s-why">변경 사유 *</label>
        <input className="input" id="s-why" maxLength={DOMAIN_GROUP_LIMITS.why} value={why} onChange={(e) => setWhy(e.target.value)} />
      </div>
    </Dialog>
  );
}

/** 검사 목록 — 막힘 · 주의 · 통과 */
export function Problems({ id, list }: { id: string; list: readonly CheckProblem[] | null }) {
  return (
    <ul className="probs" id={id} aria-live="polite">
      {list === null ? null : list.length ? (
        list.map((p, i) => (
          <li key={i} className={p.lvl === 'block' ? 'blk' : 'wrn'}>
            {p.lvl === 'block' ? '막힘' : '주의'} · {p.msg}
          </li>
        ))
      ) : (
        <li className="okk">검사 통과 — 바구니에 담을 수 있습니다</li>
      )}
    </ul>
  );
}

export function ClassDialog({ x, dict, groupId, busy, onClose, onGo }: { x: R.FormCtx; dict: CheckCtx | null; groupId: string | null; busy: boolean; onClose(): void; onGo(v: R.ClassValues): void }) {
  const live = x.view.items.filter((g) => g.status === 'active');
  const [v, setV] = useState<R.ClassValues>({ name: '', fw: '', groupId: live.find((g) => g.id === groupId)?.id ?? live[0]?.id ?? '', desc: '' });
  const set = (o: Partial<R.ClassValues>) => setV((cur) => ({ ...cur, ...o }));
  const name = v.name.trim();
  const probs = name ? R.addProblems(v, x, dict) : null;
  const free = R.freeWords(x);
  return (
    <Dialog
      labelledBy="mc-t"
      width={WIDTH}
      onClose={onClose}
      head={<h3 id="mc-t">도메인분류 추가 신청</h3>}
      foot={
        <Foot
          id="c-go"
          label={
            <>
              <Icon name="basket" />
              바구니에 담기
            </>
          }
          need={probs ? R.firstBlock(probs) : '분류명을 입력하세요'}
          busy={busy}
          onClose={onClose}
          onGo={() => onGo(v)}
        />
      }
    >
      <div className="dg">
        <div className="caption muted u-mb-12">분류는 도메인과 같은 결재로 등록됩니다. 바구니에 담아 도메인 신청과 함께 올리면 분류 → 도메인 순서로 반영됩니다.</div>
        <div className="field-row">
          <div className="field">
            <label htmlFor="c-name">분류명 *</label>
            <input className="input" id="c-name" maxLength={DOMAIN_GROUP_LIMITS.className} placeholder="예: 연월" value={v.name} onChange={(e) => set({ name: e.target.value })} />
            <span className="help" id="c-name-h">
              도메인명 = 분류명 + 타입 + 길이 — 예: {name ? `${name}C8, ${name}V100` : '연월C6'}
            </span>
          </div>
          <div className="field">
            <label htmlFor="c-group">도메인 그룹 *</label>
            <select className="input" id="c-group" value={v.groupId} onChange={(e) => set({ groupId: e.target.value })}>
              {live.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.src === 'common' ? ' (공통)' : ''}
                </option>
              ))}
            </select>
            <span className="help">공통 그룹 아래에도 기관 분류를 만들 수 있습니다(정책 — 그룹은 공통 그대로, 분류만 기관)</span>
          </div>
        </div>
        <div className="field">
          <label htmlFor="c-fw">연결 형식단어 *</label>
          <select className="input" id="c-fw" value={v.fw} onChange={(e) => set({ fw: e.target.value })}>
            <option value="">형식단어 고르기</option>
            {R.fwOptions(x).map((o) => (
              <option key={o.w} value={o.w}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="help" id="c-fw-h">
            {free.length ? `연결 안 된 형식단어 ${free.length}개: ${R.wordList(free)}.` : '모든 형식단어가 이미 분류에 연결되어 있습니다.'} 필요한 단어가 목록에 없으면 단어를 <b>형식단어 Y</b>로 먼저 신청하세요 —{' '}
            <Link to="/dictionary?basket=1">단어 신청 열기</Link> (같은 바구니에 담아 함께 결재하면 단어 → 분류 순서로 반영)
          </span>
        </div>
        <div className="field">
          <label htmlFor="c-desc">설명</label>
          <textarea className="input" id="c-desc" rows={2} maxLength={DOMAIN_GROUP_LIMITS.description} value={v.desc} onChange={(e) => set({ desc: e.target.value })} />
        </div>
        <Problems id="c-probs" list={probs} />
      </div>
    </Dialog>
  );
}
