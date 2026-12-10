/**
 * 머리글 매핑 요약 줄 — 공용 헤더 매핑(@neodb/rules mapHeaders · 서버 읽기 결과 SheetMapping)을 사전 엑셀 일괄 ‘열 매핑 확인’
 * (목업 excel-import.html 168줄 · T-P3-104 mapsum)과 같은 모양으로 보인다: ‘{시트} | 필수 항목 n/m 연결 | 알림 배지’.
 * 정의서 가져오기(SC-36a)는 열 매핑을 고르게 하지 않는다(목업 import-excel.html 236 ~ 245줄 — 이름으로 읽고 빠진 필수 열은 파일 오류) — 읽은 결과만 보인다.
 * 104(excel-import)가 같은 요약을 쓰면 이 부품을 공용 자리로 옮겨 함께 쓴다(보고에 적음).
 */
import type { HeaderColumn, SheetMapping } from '@neodb/api-client';
import { MODEL_DEF_HEADER_SPEC } from '@neodb/domain';

export interface MapNote {
  badge: string;
  tone: 'warning' | 'info';
  text: string;
}

const label = (k: string): string => (MODEL_DEF_HEADER_SPEC.labels as Readonly<Record<string, string>>)[k] ?? k;
const heads = (cs: readonly HeaderColumn[]): string => cs.map((c) => `‘${c.header}’`).join(', ');

/** 시트 하나의 알림 — 빠진 필수(경고) · 겹친 열(경고) · 가져오지 않는 열(정보) · 예전 양식(정보) 차례 */
export function mapNotes(s: SheetMapping): MapNote[] {
  const out: MapNote[] = [];
  if (s.missing.length) out.push({ badge: `빠진 필수 ${s.missing.length}`, tone: 'warning', text: `${s.missing.map((k) => `‘${label(k)}’`).join(', ')} 열이 없습니다` });
  const dup = s.columns.filter((c) => c.status === 'duplicate');
  if (dup.length) out.push({ badge: `겹친 열 ${dup.length}`, tone: 'warning', text: `${heads(dup)} 열은 앞 열과 같은 항목이라 읽지 않습니다` });
  const ign = s.columns.filter((c) => c.status === 'ignored' && c.header.trim());
  if (ign.length) out.push({ badge: `가져오지 않음 ${ign.length}`, tone: 'info', text: `${heads(ign)} 열은 가져오지 않습니다` });
  if (s.legacy) out.push({ badge: '예전 양식', tone: 'info', text: '표준용어 · 원천 열은 가져오지 않습니다' });
  return out;
}

export function MapSum({ sheets }: { sheets: readonly SheetMapping[] }) {
  const shown = sheets.filter((s) => s.data); // 데이터 시트만 — 안내 · 빈 시트는 읽지 않는다(목업 240 · 241줄), 빠진 필수 열은 파일 오류(문제 목록)로
  if (!shown.length) return null;
  return (
    <div id="xi-map" className="u-mb-8">
      {shown.map((s) => (
        <div className="mapsum" key={s.sheet} data-sheet={s.sheet}>
          <b>{s.sheet}</b>
          <span className="sep" aria-hidden="true" />
          필수 항목 <b>{s.req}</b> 연결
          {mapNotes(s).map((n) => (
            <span key={n.badge} className="mapnote">
              <span className="sep" aria-hidden="true" />
              <span className={`badge b-${n.tone}`}>{n.badge}</span> {n.text}
            </span>
          ))}
        </div>
      ))}
      <div className="caption muted">머리글 이름으로 자동 연결했습니다(위치로 연결하지 않음).</div>
    </div>
  );
}
