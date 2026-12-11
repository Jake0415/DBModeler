import { DOMAIN_GROUP_LIMITS, type CheckProblem } from '@neodb/domain';
import { josa } from './dict-check.js';

/**
 * 도메인 그룹 · 분류 판정(T-P3-301 · SC-17) — 목업 domain-groups.html groupBlock · gProblems · classState · cfProblems와 같은 문구. 순수.
 * 화면은 단추를 흐리게 하는 이유로, 서버는 저장 · 신청 직전 다시 검사로 쓴다. 권한(dict.group · dict.request)은 부르는 쪽이 먼저 본다.
 */
type Src = 'common' | 'org';
type Status = 'active' | 'retired';
const COMMON_GROUP = '공통(행안부) 표준은 조회 전용입니다';
/** ‘이름’ + 조사 */
const q = (w: string, pair: string) => `‘${w}’${josa(w, pair).slice(w.length)}`;

/* ---------- 그룹 ---------- */

/** 그룹을 쓰는 것 — 속한 분류 · 도메인 수 · 이 그룹을 가리키는 신청 중(화면은 바구니도) 새 분류 이름 */
export interface DomainGroupUse { src: Src; status: Status; classes: ReadonlyArray<{ name: string; status: Status }>; domains: number; pending: readonly string[] }
/** 못 하는 이유(할 수 있으면 null) — edit 고치기 · status 사용 중지 · 다시 사용 · name 이름 바꾸기 */
export interface DomainGroupBlocks { edit: string | null; status: string | null; name: string | null }

export function domainGroupBlocks(g: DomainGroupUse): DomainGroupBlocks {
  const common = g.src === 'common' ? COMMON_GROUP : null;
  const live = g.classes.filter((c) => c.status === 'active').map((c) => c.name);
  let status = common;
  if (!status && g.status === 'active') {
    if (live.length) status = `사용 중인 분류 ${live.length}개(${live.join(', ')})가 있어 사용 중지로 바꿀 수 없습니다 — 분류를 먼저 정리하세요`;
    else if (g.pending.length) status = `신청 중 · 바구니 분류 ${g.pending.length}개(${g.pending.join(', ')})가 이 그룹을 가리킵니다`;
  }
  const name = g.classes.length || g.domains
    ? `분류 ${g.classes.length}개 · 도메인 ${g.domains}개가 이 그룹 이름으로 묶여 있어 이름은 바꿀 수 없습니다(도메인의 도메인 그룹 값이 이름으로 저장됨) — 설명만 고칠 수 있습니다`
    : null;
  return { edit: common, status, name };
}

/** 그룹 추가 · 수정 입력의 막힘 문구 — self = 고치는 그룹 id(추가면 없음). 빈 칸은 여기서 말하지 않는다 */
export function domainGroupFormProblems(x: { name: string; description: string }, groups: ReadonlyArray<{ id: string; name: string; description: string }>, self?: string): string[] {
  const name = x.name.trim(), desc = x.description.trim(), max = DOMAIN_GROUP_LIMITS.description, out: string[] = [];
  if (name && groups.some((g) => g.id !== self && g.name.toLowerCase() === name.toLowerCase())) out.push(`같은 이름의 그룹 ${q(name, '이/가')} 있습니다`);
  if (/[<>]/.test(name)) out.push('그룹명에 < > 를 쓸 수 없습니다');
  if (desc.length > max) out.push(`설명은 ${max}자 이내 — 지금 ${desc.length}자`);
  const cur = groups.find((g) => g.id === self);
  if (cur && cur.name === name && cur.description === desc) out.push('바뀐 내용이 없습니다');
  return out;
}

/* ---------- 분류 신청 ---------- */

export interface ClassEntry { id: string; src: Src; name: string; fw: string; group: string; status: Status; desc?: string }
/** 분류 신청 한 줄 — 추가 = 네 칸, 변경 = 바꿀 칸만, 사용 중지 = 사유 */
export type ClassRequest =
  | { op: 'add'; name: string; fw: string; group: string; desc?: string }
  | { op: 'change'; id: string; name?: string; fw?: string; group?: string; desc?: string }
  | { op: 'retire'; id: string; why: string };
export interface ClassCtx {
  classes: readonly ClassEntry[];
  groups: ReadonlyArray<{ id: string; active: boolean }>;
  /** 형식단어 — 사전의 형식단어 + 같은 신청(바구니)의 새 형식단어 */
  formatWords: readonly string[];
  /** 신청 중이거나 바구니에 담긴 새 분류 이름(자기 자신 제외) */
  pending: readonly string[];
  /** 이 분류 이름으로 시작하는 도메인(parseDomName의 cls가 같은 것) */
  domainsOf: (className: string) => readonly string[];
}

/** 분류 신청 판정 — checkItem의 class 판정(추가)에 변경 · 사용 중지와 연결 경고를 더한 것 */
export function classProblems(x: ClassRequest, c: ClassCtx): CheckProblem[] {
  const out: CheckProblem[] = [];
  const B = (f: string, msg: string) => out.push({ f, msg, lvl: 'block' });
  const W = (f: string, msg: string) => out.push({ f, msg, lvl: 'warn' });
  const self = x.op === 'add' ? undefined : c.classes.find((y) => y.id === x.id);
  if (x.op !== 'add') {
    if (!self) B('name', '분류가 사전에 없음');
    else if (self.src === 'common') B('name', '공통 분류는 기관에서 바꿀 수 없음');
    else if (self.status !== 'active') B('name', '사용 중지된 분류입니다 — 변경 · 사용 중지를 담을 수 없습니다');
    if (out.length) return out;
  }
  const live = (name: string) => c.classes.some((y) => y.id !== self?.id && y.status === 'active' && y.name === name);
  const groupOk = (id: string) => c.groups.some((g) => g.id === id && g.active);
  const linked = (fw: string) => c.classes.find((y) => y.id !== self?.id && y.status === 'active' && y.fw === fw);
  const taken = (name: string) => { if (c.pending.includes(name)) B('name', `같은 이름의 분류 ${q(name, '을/를')} 신청 중이거나 바구니에 담았습니다`); };
  const fwWarn = (fw: string) => {
    const o = linked(fw);
    if (o) W('fw', `${q(fw, '은/는')} 이미 분류 ‘${o.name}’에 연결됨 — 형식단어 하나에 분류 하나가 원칙입니다(용어 검사가 첫 분류만 봄)`);
  };
  const fwBad = (fw: string) => { if (!c.formatWords.includes(fw)) B('fw', `‘${fw}’은 형식단어가 아님`); };
  const nameWarn = (name: string) => { if (/[\dA-Z]$/.test(name)) W('name', '분류명이 숫자나 영문 대문자로 끝나면 축약명과 붙어 도메인명 해석이 어긋날 수 있습니다'); };

  if (x.op === 'add') {
    const name = x.name.trim();
    if (!name) {
      B('name', '분류명을 입력하세요');
      return out;
    }
    if (live(name)) B('name', '같은 이름의 분류가 있음');
    else taken(name);
    if (!x.fw) B('fw', '연결 형식단어가 비어 있음');
    else fwBad(x.fw);
    if (!groupOk(x.group)) B('group', '도메인 그룹을 고르세요');
    if (x.fw) fwWarn(x.fw);
    nameWarn(name);
    return out;
  }

  const cls = self!, doms = c.domainsOf(cls.name);
  if (x.op === 'retire') {
    if (doms.length) B('name', `도메인 ${doms.length}개(${doms.slice(0, 4).join(', ')}${doms.length > 4 ? ' 외' : ''})가 이 분류를 써서 사용 중지로 바꿀 수 없습니다`);
    if (!x.why.trim()) B('why', '사용 중지 사유를 입력해야 담을 수 있습니다');
    return out;
  }
  const changed = (v: string | undefined, was: string): v is string => v !== undefined && v.trim() !== was;
  const name = x.name?.trim();
  if (!changed(x.name, cls.name) && !changed(x.fw, cls.fw) && !changed(x.group, cls.group) && !changed(x.desc, cls.desc ?? '')) {
    B('name', '바뀐 칸이 없습니다');
    return out;
  }
  if (changed(x.name, cls.name)) {
    if (!name) B('name', '분류명이 비어 있습니다');
    else {
      if (live(name)) B('name', `같은 이름의 분류 ${q(name, '이/가')} 있습니다`);
      else taken(name);
      if (doms.length) B('name', '도메인이 쓰는 분류는 이름을 바꿀 수 없음(도메인명이 분류명으로 시작)');
      nameWarn(name);
    }
  }
  if (changed(x.fw, cls.fw)) {
    if (!x.fw) B('fw', '연결 형식단어를 고르세요');
    else {
      fwBad(x.fw);
      fwWarn(x.fw);
    }
    if (cls.fw) W('fw', `기존 형식단어 ${q(cls.fw, '은/는')} 연결이 풀립니다 — ${q(cls.fw, '으로/로')} 끝나는 용어의 도메인 검사가 달라집니다`);
  }
  if (changed(x.group, cls.group) && !groupOk(x.group)) B('group', '사용 중인 도메인 그룹을 고르세요');
  return out;
}
