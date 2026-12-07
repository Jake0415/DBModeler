# 시스템 홈 · 설정 › 시스템 E2E 사례 목록 (T-P2-405 작업자 보고, 2026-12-07)

> 404 서비스가 채워진 뒤 QA · 역할 시나리오(T-P2-407 등) · UX 화면 비교에서 쓴다. 405는 404 서비스가 껍데기(500)일 때 끝나서 목업과의 브라우저 나란히 비교를 하지 못했다.

| 사례 | 계정 | 단계 | 기대(목업 · BH) | 추적 ID |
|---|---|---|---|---|
| 시스템 홈 열기 | tmod | /system?system=ERP | 이름 · ‘Oracle 19c · ERP’ 배지 · 제목 ‘통합ERP · 시스템 홈 · NeoDB’ · 영역 행 · 상태 배지(system.html 22 · 40줄) | BH-system-001 · 009 · 019 · MS-system-1 |
| 영역 만들기(모델러) | tmod | [+ 업무 영역] → 이름 → [만들기] | /model?area=<새 id> + ‘업무 영역 ‘…’을(를) 만들었습니다 — v1 작업 버전’ | BH-system-005 · 010 · 011 |
| 영역 만들기(DA · Admin) | tda · tadm | 같음(tadm은 RQMS도) | 만들어짐 | BH-system-005 |
| 담당 밖 흐리게 | tda2 | /system?system=ERP | [+ 업무 영역] aria-disabled + 툴팁 ‘내 담당 시스템에 통합ERP이(가) 없어…’, 누르면 토스트 · 창 없음 | BH-system-006 |
| 역할 없음 숨김 | tbiz · town · taud · tview | 같음 | [+ 업무 영역] · ⋯ 없음, [시스템 설정] 없음 | BH-system-003 · 007 · 023 |
| #new | tmod / tda2 | /system?system=ERP#new | 창 열림 + #new 지움 / 창 없음 | BH-system-018 |
| 영역 정보 수정 | tmod | ⋯ › 영역 정보 수정 → 이름 바꿈 → 저장 | ‘업무 영역 정보를 바꿨습니다 · 1건 · 감사 로그에 기록’, 표 반영, 감사 로그 기록 | BH-system-027 · 031 |
| 이름 중복 | tmod | 다른 영역 이름으로 저장 | ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)’ | BH-system-029 |
| 바뀐 것 없음 · 빈 이름 | tmod | 그대로 저장 / 비우고 저장 | ‘바뀐 내용이 없습니다’ / ‘이름을 입력하세요’ | BH-system-028 · 030 |
| 시스템 등록 | tadm | 설정 #sys › [시스템 등록] → 입력 · 확인 체크 → 등록 | 새 시스템 선택 · 안내 토스트 · 기본 타입 매핑 | BH-settings-054 · 064 · SC-41 |
| 등록 검사 | tadm | 비운 채 / 같은 코드 | 오류 요약 n건 · 첫 칸 포커스 / ‘같은 코드의 시스템이 있습니다…’ | BH-settings-056 ~ 063 |
| DBMS 고정 | tadm | 시스템 탭 · 시스템 정보 창 | DBMS 흐리게 · 읽기 전용 + 안내, PATCH에 dbms 없음 | BH-settings-046 · 066 · MD-40 |
| 명명 템플릿 저장 | tadm | PK 패턴 바꿈 → 저장 바 [저장] | 미리보기 줄 바뀜 · ‘저장됨 · HH:MM’ · 다시 열어도 값 남음 | BH-settings-048 |
| 최종 승인 체크 | tadm | 체크 끔 → 저장 | 다시 열면 꺼짐(시스템 홈 요약 ‘안 함’) — D-033 | BH-settings-052 · MD-40 |
| 설정 403 | tmod | /settings#sys | /error?code=403&need=Admin&what=설정 | BH-settings-001 · MS-settings-3 |
