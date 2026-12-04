# 오픈소스 고지 (자리)

> 이 판에서는 **자리만** 둔다. 고지 본문(구성 요소별 이름 · 판 · 라이선스 · 저작권 표시)은 출고 전에 SBOM(`docs/sbom/*.cdx.json`)에서 만들어 이 파일을 채운다.
> 근거: 인프라 03 §11.2 ‘문서 — SBOM · 오픈소스 고지’.

- 이미지별 구성 요소 목록: `docs/sbom/` (CycloneDX JSON, syft로 생성 — 묶음에 있을 때)
- 기반 이미지: `node`(neodb/api) · `postgres`(neodb/postgres) · `nginx`(neodb/web) — 각 공식 이미지의 라이선스를 따른다
- 할 일: 라이선스별 고지 문구 생성 · 사람 확인(출고 전)
