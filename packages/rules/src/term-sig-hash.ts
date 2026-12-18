import { termSigOf, termSigText, type SigPart, type TermSig } from '@neodb/model-doc';
import { sha256Hex } from './snapshot-hash.js';

/**
 * 참조 서명 근거(T-P6-302b · D-188 1항 — F-696 · MD-50) — 용어 · 단어(용어의 wordIds 순서) · 도메인 · 도메인분류의 판(ver) + 도메인그룹 id.
 * 그룹은 id만 싣는다 — domain_groups.rev는 이름 · 설명 수정에도 오르는 낙관적 잠금 값이라 틀린 ‘연결 기준 변경’을 만든다(그룹 소속 변경 = id 변경).
 * @neodb/db readTermSigSources가 이 모양으로 읽는다.
 */
export interface TermSigHashSource {
  term: SigPart;
  words?: readonly SigPart[];
  dom?: SigPart | null;
  cls?: SigPart | null;
  grp?: { id: string } | null;
}

/**
 * 근거 → 저장할 참조 서명(D-188 2항) — h = sha256Hex(termSigText(근거)). 순수 JS sha256이라 브라우저 · collab · API · worker가 같은 값.
 * 그룹 판 칸은 늘 null(되돌리기: 아래 grp 한 줄에 판 값을 넣는다).
 */
export function termSigHash(src: TermSigHashSource): TermSig {
  const norm = {
    term: src.term,
    words: src.words,
    dom: src.dom ?? null,
    cls: src.cls ?? null,
    grp: src.grp ? { id: src.grp.id, ver: null } : null,
  };
  return termSigOf(norm, sha256Hex(termSigText(norm)));
}
