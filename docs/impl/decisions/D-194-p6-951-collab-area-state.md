# D-194 공동 편집이 영역 정리(사용 중지 · 삭제)를 바로 따름 — T-P6-951 P6A-1 · P6A-2

- 날짜: 2026-12-18 · 조정자 결정(위임 모드) · 사후 검토 대기
- 배경: T-P6-951 P6 권한 감사(dc4ad974) — 기준표 70칸 일치 · 우회 10항목 막힘 · 앞 단계 회귀 모두 통과. 높음 2:
  - **P6A-1**: 편집 연결이 열린 채 영역이 삭제(30일 보관)되면 다음 쓰기가 저장됨(ACK · readOnly false). F-1837 재현. collab doc-ctl은 적재 때만 deleted를 읽고(doc-ctl.ts:46 · 260), area-life.service.ts:187 정리가 collab에 알리지 않는다.
  - **P6A-2**: 사용 중지(off) 영역을 담당 모델러가 공동 편집으로 고칠 수 있음(새 접속도 readOnly false). domain areaOpenNotice('off')는 조회 전용이고 canSetWork는 409인데, collab은 deleted만 readOnly(D-190).
  - P6A-3 낮음(계정 id 'system' 등록 201)은 F-1880 그대로.

## 결정
1. **off도 조회 전용**(D-190 2항 확장): collab 열기 경로(store.ts readTarget · readVersion)가 `off_at is not null`도 싣고, doc-ctl blockReason은 `deleted || off`면 'read-only'(재판정이 풀지 못함). 목업 · domain areaOpenNotice('off')와 같다. 새 권한 없음.
2. **열린 연결도 바로 따름**: API area-life의 사용 중지 · 삭제 · 되살리기 · 다시 사용이 커밋된 뒤 AREA_DOC_PORT로 collab에 '영역 상태 바뀜'(areaId)을 알리고, collab은 그 영역의 열린 문서를 재판정한다(store를 held로 다시 읽어 readOnly를 켜거나 끈다). 알림이 실패해도(COLLAB_RPC_URL 없음 · collab 꺼짐) API 응답은 성공 — 대신 **collab이 쓰기를 받을 때 영역 상태를 다시 확인하는 안전망**을 둔다(쓰기 받기 전 재판정 주기 또는 저장 직전 확인 중 하나 — 구현자가 비용이 적은 쪽, 보고에 근거).
3. RPC 형이 packages(예: model-doc)에 있어 바꿔야 하면 같은 작업에서 **첫 커밋으로 더하기만**(지금 다른 packages 작업 없음).
4. 951 감사 시험(p6-matrix · p6-bypass)은 T-P6-407 브랜치가 이어받아 P6A-1 · 2 재현이 통과하도록 하고 **둘을 함께 병합**한다(예상 실패를 main에 넣지 않음).
- 되돌리기: 1은 blockReason 조건 한 줄 + store 칼럼, 2는 알림 호출 · 재판정 RPC 제거.
