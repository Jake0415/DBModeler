/**
 * 엑셀 정의서 가져오기 ① 사전 준비도 띠(BH-import-excel-089 · F-1324 — 목업 import-excel.html 76 · 217 ~ 220줄 #xi-dict).
 * ‘사전(공통표준 + 기관): 단어 n(기관 n) · 용어 n(기관 n) · 결재 중인 단어 · 용어 추가 n’ — 수치만(경고 · 권유는 ③에서, 목업 U-11).
 * 값은 서버 GET /api/v1/dict-readiness(dictReadinessGet — 결재 중 문서 수는 부른 사람이 볼 수 있는 문서만). 못 읽으면(권한 없음 · 오류) 띠를 내지 않는다.
 */
import { useEffect, useState } from 'react';
import type { DictReadiness } from '@neodb/domain';
import { useApi } from '../../context';
import { Icon } from '../../shell/icons';

const f = (n: number): string => n.toLocaleString('ko-KR');

/** 띠 글 조각 — 굵게(b) 보일 수와 괄호 안 기관 수(목업 글자 그대로) */
export function readinessParts(d: DictReadiness): Array<{ t: string; b?: true }> {
  return [
    { t: '사전(공통표준 + 기관): 단어 ' }, { t: f(d.words), b: true }, { t: `(기관 ${f(d.wordsOrg)}) · 용어 ` }, { t: f(d.terms), b: true },
    { t: `(기관 ${f(d.termsOrg)}) · 결재 중인 단어 · 용어 추가 ` }, { t: f(d.pendAdds), b: true },
  ];
}

export function DictReadinessBand() {
  const api = useApi();
  const [d, setD] = useState<DictReadiness | null>(null);
  useEffect(() => {
    let live = true;
    void api.request<DictReadiness>('GET', '/api/v1/dict-readiness').then((r) => {
      if (live && r.ok) setD(r.data);
    });
    return () => {
      live = false;
    };
  }, [api]);
  if (!d) return null;
  return (
    <div className="banner u-mt-16" id="xi-dict">
      <Icon name="info" />
      <div className="grow">
        {readinessParts(d).map((p, i) => (p.b ? <b key={i}>{p.t}</b> : <span key={i}>{p.t}</span>))}
      </div>
    </div>
  );
}
