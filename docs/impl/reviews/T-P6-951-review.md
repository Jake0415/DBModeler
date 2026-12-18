# T-P6-951 P6 권한 감사 기록

## 결과(opus-5-5 medium · dc4ad974)

요약: T-P6-951 P6 권한 감사 — 기준표 P6 70칸 모두 일치, 우회 시도 10항목 막힘, 높음 2 · 낮음 1 발견(재현 시험 남김)
결과: succeeded
브랜치 · 커밋: Jake0415/t-p6-951 dc4ad974
바꾼 파일: e2e/rbac/p6-matrix.spec.ts(새) · e2e/rbac/p6-bypass.spec.ts(새) · e2e/rbac/T-P6-951-audit.md(새) · e2e/rbac/surface-map.json(area.manage 표면)
추적 ID: 덮음 — 지시서 1 · 2 · 3항 전부 / 못 덮음 — 없음. ‘점검 다시 돌리기’는 계약에 API가 없음([새로 고침] = GET /ops/status 재호출) → 상태 · 알림 · 확인 3 API로 봄.
검증(모두 --workers=1, 파일 하나씩, 시작 직전 여유 메모리):
- p6-matrix 12.5GB: 16 통과 · 0 실패 · 0 건너뜀 — 칸 70(area.manage 14 · settings 14 · model.view 42), 요청 허용 116 · 거부 160 · 세션 없음 46 · 임시 비밀번호 23. 일치 70 · 불일치 0 · 미실행 0.
- p6-bypass 11.9GB: 10 통과 · 1 실패(맨 끝 ‘[발견 P6A-1 · P6A-2]’ 예상 실패) · 0 건너뜀.
- 회귀: permissions 29 · collab-permissions 30 · standard-content-audit 10 · p3-matrix 31 · p3-approvals 16 · p3-bypass 18 · p4-matrix 18 · p4-bypass 18 · p5-matrix 16 · p5-bypass 15 — 모두 통과, 실패 · 건너뜀 0(메모리 11.2 ~ 12.2GB). p5-bypass의 예전 예상 실패 P5A-2 · P5A-4도 이제 통과.
- tsc -p e2e/tsconfig.json: p6 두 파일 오류 0. trace:test · test:record 안 함.
발견:
- P6A-1 높음: 편집 연결이 열린 채 영역이 삭제(30일 보관)되면 다음 쓰기가 저장됨(ACK 1 · readOnly false). F-1837 재현. apps/collab/src/doc-ctl.ts:260 · :46(적재 때만 deleted), area-life.service.ts:187 cleanup이 collab에 알리지 않음.
- P6A-2 높음: 사용 중지(off) 영역을 담당 모델러가 공동 편집으로 고칠 수 있음(새 접속도 readOnly false · 저장). domain areaOpenNotice('off') = 조회 전용, canSetWork는 archived 409인데 collab은 deleted만 readOnly(D-190). apps/collab/src/store.ts:52 · doc-ctl.ts:260.
- P6A-3 낮음: 계정 id 'system' 등록 201 — F-1880 재현.
- 확인(발견 아님): D-190 새 접속 readOnly 강제 · 재접속 · 다른 편집자도 저장 안 됨 · 되살리면 저장(대조). 보관 중 영역 쓰기 13가지 = 없는 영역과 같은 응답. 자동 영구 삭제 감사 actor {system, 시스템}, audit.view 없는 역할 403, 감리 미노출. DA · 기관 담당자는 다른 시스템 감사 행도 봄 — 15-rbac 50줄 ‘전체’대로. SC-OPS 비Admin 403, Admin 응답 · /readyz · /healthz에 비밀 값 · DB 주소 없음. 참조 서명 model.edit 없는 계정 변경 불가.
남은 것 · 위험: P6A-1 · P6A-2 재현 시험은 고치기 전까지 실패.
조정자에게: P6A-1 · 2 처리 방향(collab에 영역 정리 알림 또는 저장 때 영역 상태 재확인 + off readOnly — D-190 2항 확장) 결정 필요.
지시 위반 자진 보고: 처음 빌드 · 시험 로그를 worktree 상위 폴더(../p6m.log 등)에 썼음 — 지웠음. 그 밖 없음.



### 판정(조정자)
- 기준표 70칸 일치 · 우회 10항목 막힘 · 앞 단계 회귀 통과. P6A-1 · P6A-2(높음) → [D-194](../decisions/D-194-p6-951-collab-area-state.md) · 후속 T-P6-407(F-1896 · F-1897) — 951 브랜치를 이어받아 함께 병합. P6A-3 낮음 = F-1880 그대로. 작업자 자진 보고(로그를 worktree 상위 폴더에 씀 — 지움)는 받아들임.
