// exceljs 안의 SAX 도우미(saxes 감쌈) — 타입 선언이 없어 모양만 적는다(xlsx-reader.ts가 ParseSax로 좁혀 쓴다)
declare module 'exceljs/lib/utils/parse-sax.js' {
  const parseSax: (iterable: AsyncIterable<string | Uint8Array>) => AsyncGenerator<unknown[]>;
  export default parseSax;
}
