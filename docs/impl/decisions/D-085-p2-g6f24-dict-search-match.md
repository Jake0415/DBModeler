# D-085 — G6F24 사전 검색 포함 일치: 계약 매개변수 match 추가 · 작업 범위 넓힘

- 날짜: 2026-12-09 · 결정: 조정자(위임 모드) · 질문: T-P2-G6F24 작업자(msg_6e5f83174109)
## 배경
- 앞부분 일치는 서버가 아니라 rules planSearch(packages/rules/src/dict-search.ts 146 modeOf)가 2글자 이하 검색어에 적용(사전 화면 목업 dictionary.html isShort). 모델 화면(DictTab · NameAssist)과 사전 화면이 같은 operation dictionarySearchItems를 쓰고 구분 매개변수가 없다.
## 결정
- (B) 계약에 선택 매개변수 `match`(auto | contains, 기본 auto = 지금 동작) 추가 + rules planSearch match 옵션 + BE 전달 + FE 모델 화면 두 곳 match=contains. 한 작업(G6F24)에서 처리 — 다른 계약 작업이 돌지 않아 공용 패키지 범위 예외를 준다(잠금 파일 · PERMS · 마이그레이션 제외).
- 고르지 않음: (A) 계약 작업 따로 — 작업 하나 더 · 대기. (C) 비공개 매개변수 — 계약 밖 동작.
- 되돌리는 방법: match를 보내지 않으면 지금 동작(auto) 그대로.
