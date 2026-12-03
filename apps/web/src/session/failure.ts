/**
 * 실패 문구 — 디자인 가이드 §11.2 `{동작}하지 않았습니다. {원인}. {다음 행동}`.
 * 원인 · 다음 행동은 서버 · api-client가 준 문구(@neodb/domain MESSAGES — 네트워크 실패도 error.server.internal)를 그대로 쓰고,
 * 첫 문장만 이 화면의 동작으로 바꾼다. 세 문장 꼴이 아닌 문구(모르는 응답)와 오류 정보가 없는 실패(요청이 예외로 끝남)는
 * 일시적 오류(error.server.internal)의 원인 · 다음 행동으로.
 */
import { formatMessage, type ApiError } from '@neodb/domain';

const sentences = (text: string): string[] => text.split(/\.\s+/);

/** head = 첫 문장 전체(예: ‘비밀번호를 바꾸지 않았습니다’) — ‘{동작}하지’ 꼴이 아닌 동작에 쓴다. err가 없으면 결과를 모르는 실패 */
export function failureSentence(head: string, err?: Pick<ApiError, 'message'>): string {
  const parts = err ? sentences(err.message) : [];
  const rest = parts.length >= 3 ? parts.slice(1) : sentences(formatMessage('error.server.internal')).slice(1);
  return [head, ...rest].join('. ');
}

/** action = ‘하지 않았습니다’ 앞에 붙는 동작(예: ‘로그아웃’). err가 없으면 결과를 모르는 실패 */
export function failureText(action: string, err?: Pick<ApiError, 'message'>): string {
  return failureSentence(`${action}하지 않았습니다`, err);
}
