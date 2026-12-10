import { fail, type AppError } from '../common/errors.js';

/**
 * 전체 검색 커서(계약 — 뜻을 풀지 않는 글, 500자 이하). 결재 문서 = 마지막 문서의 (신청 시각 마이크로초, 번호), 모델 = 다음 줄 위치.
 * 모델은 정렬 키(영역 · 엔터티 · 속성 이름)가 길어 500자에 담기지 않으므로 위치를 쓴다 — 위치는 이 사람이 볼 수 있는 줄에서만 센 값이다.
 * 다른 묶음의 커서 · 손댄 커서는 400.
 */
const LABEL = { q: '검색어', group: '묶음', limit: '개수', cursor: '쪽 커서' } as const;
export const badField = (field: keyof typeof LABEL, code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_FORMAT' = 'VALIDATION_FORMAT'): AppError => fail(code, { label: LABEL[field] }, { field });

export interface DocCursor { at: string; id: string }
const DOC_RE = /^d:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)\|([^|\0]{1,64})$/;
const MODEL_RE = /^m:([1-9]\d{0,6})$/;
const enc = (s: string): string => Buffer.from(s, 'utf8').toString('base64url');
/** 우리가 만든 글만 푼다 — 다시 만들어 같지 않으면(채움 · 공백 · 남는 비트 · 깨진 UTF-8) 400 */
function dec(s: string): string {
  const t = Buffer.from(s, 'base64url').toString('utf8');
  if (enc(t) !== s) throw badField('cursor');
  return t;
}

export const encodeDocCursor = (c: DocCursor): string => enc(`d:${c.at}|${c.id}`);
export function decodeDocCursor(s: string): DocCursor {
  const m = DOC_RE.exec(dec(s));
  // 마이크로초 → 밀리초로 줄여 실제 날짜인지 본다(2월 31일 · 연도 0000 같은 값은 DB 오류가 된다)
  const ms = m ? new Date(`${m[1]!.slice(0, 23)}Z`) : null;
  if (!m || !ms || m[1]!.startsWith('0000') || Number.isNaN(ms.getTime()) || ms.toISOString().slice(0, 19) !== m[1]!.slice(0, 19)) throw badField('cursor');
  return { at: m[1]!, id: m[2]! };
}

export const encodeModelCursor = (offset: number): string => enc(`m:${offset}`);
export function decodeModelCursor(s: string): number {
  const m = MODEL_RE.exec(dec(s));
  if (!m) throw badField('cursor');
  return Number(m[1]);
}
