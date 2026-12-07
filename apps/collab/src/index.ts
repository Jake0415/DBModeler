// @neodb/collab — 공동 편집 서버(Hocuspocus 4.9.0 · yjs 13.6) 앱 틀. T-P2-403a.
// 지금은 서버를 띄우지 않는다. T-P2-403이 이 자리에 채운다:
//  - Hocuspocus 서버 생성 · 포트(환경 변수) · 종료 처리
//  - onAuthenticate(세션 확인 · 권한 → readOnly) — @neodb/rules PERMS
//  - 문서 불러오기 · 저장(@neodb/db) · 갱신 검사(@neodb/model-doc validateUpdate)
export const COLLAB_SERVICE = 'collab' as const;
