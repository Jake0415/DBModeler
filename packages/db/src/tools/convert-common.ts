import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { convertCommon, formatPacked, packEdition, parseMockupSources, sourceHash } from '../dict-seed.js';

/**
 * 공통표준 원본(목업 docs/ux/mockups/assets/std-common.js · std-codes.js) → packages/db/seed-data/common-<판>.json (T-P2-101).
 * 실행: npm run build -w @neodb/db && node packages/db/dist/tools/convert-common.js
 * (dist/scripts가 아니라 tools — 운영 이미지 점검이 dist/scripts = migrate.js · seed.js로 고정)
 * 운영 시드(npm run db:seed)는 이 결과 파일만 읽는다 — 운영 설치에 목업 폴더가 없어도 된다.
 */
const at = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const commonJs = readFileSync(at('../../../../docs/ux/mockups/assets/std-common.js'), 'utf8');
const codesJs = readFileSync(at('../../../../docs/ux/mockups/assets/std-codes.js'), 'utf8');
const data = convertCommon(parseMockupSources(commonJs, codesJs), sourceHash([commonJs, codesJs]));
const out = at(`../../seed-data/common-${data.edition.ver}.json`);
writeFileSync(out, formatPacked(packEdition(data)));
const solved = data.terms.filter((t) => t.wordIds.length > 0).length;
console.log(`${out} — 단어 ${data.words.length} · 용어 ${data.terms.length}(구성 단어 풀림 ${solved}) · 엔터티 용어 ${data.entityTerms.length} · 도메인 ${data.domains.length} · 코드 ${data.codes.length} · 코드값 ${data.codeValues.length} · 해시 ${data.edition.sourceHash.slice(0, 12)}`);
