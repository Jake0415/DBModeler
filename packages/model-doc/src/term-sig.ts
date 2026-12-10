// 연결 당시 참조 서명(MD-50 · T-P3-012 F-696) — 서명 모양 · 정규화 문자열 · 비교. 해시는 호출하는 쪽(FE WebCrypto · worker node:crypto)이 만든다.
// 기록(용어 연결 때)은 setAttrStd · setEntityStd의 sig 칸(015), 비교(‘연결 기준 변경’ MD-51 · 53)는 worker(014).
import { canonicalize } from './snapshot.js';
import { isTermSig, sigValue } from './mark-values.js';
import type { TermSig } from './schema.js';

export { isTermSig };

/** 사전 항목 하나 — id와 그 항목의 판(버전 번호 · 개정 시각 · 정의 내용 등 호출자가 정한 값. 정의가 바뀌면 달라져야 한다) */
export interface SigPart { id: string; ver: unknown }
/** 서명 근거 — 용어 · 단어(용어를 이루는 순서대로) · 도메인 · 도메인분류 · 도메인그룹 */
export interface TermSigSource { term: SigPart; words?: readonly SigPart[]; dom?: SigPart | null; cls?: SigPart | null; grp?: SigPart | null }

const part = (p: SigPart | null | undefined) => (p ? { id: p.id, ver: p.ver ?? null } : null);

/** 해시할 정규화 문자열(키 정렬 · NFC — canonicalize). 같은 근거면 어디서든 같은 문자열 */
export function termSigText(src: TermSigSource): string {
  return canonicalize({ term: part(src.term), words: (src.words ?? []).map(part), dom: part(src.dom), cls: part(src.cls), grp: part(src.grp) });
}

/** 근거 + 해시 → 저장할 서명(id만 남긴다) */
export function termSigOf(src: TermSigSource, h: string): TermSig {
  const sig: TermSig = { term: src.term.id, h };
  if (src.words?.length) sig.words = src.words.map((w) => w.id);
  if (src.dom) sig.dom = src.dom.id;
  if (src.cls) sig.cls = src.cls.id;
  if (src.grp) sig.grp = src.grp.id;
  return sigValue(sig)!;
}

/**
 * 저장한 서명과 지금 서명 비교 — same 같음 · relinked 가리키는 항목(id)이 달라짐 · changed 같은 항목인데 판(해시)이 달라짐(정의만 바뀐 경우 — F-696) ·
 * none 저장한 서명 없음(옛 연결 — 호출자가 추정 판정을 쓴다)
 */
export function compareTermSig(saved: TermSig | null | undefined, now: TermSig): 'same' | 'relinked' | 'changed' | 'none' {
  if (!saved || !isTermSig(saved)) return 'none';
  const ids = (s: TermSig) => canonicalize({ term: s.term, words: s.words ?? [], dom: s.dom ?? null, cls: s.cls ?? null, grp: s.grp ?? null });
  if (ids(saved) !== ids(now)) return 'relinked';
  return saved.h === now.h ? 'same' : 'changed';
}
