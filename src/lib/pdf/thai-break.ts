// Thai has no spaces between words, and react-pdf only breaks lines at spaces
// or at hyphenation points — where it inserts a visible "-". Returning an
// empty string between word segments creates a zero-width *glue* node instead
// (textkit treats any part whose trim() is "" as glue), i.e. a clean line-break
// opportunity with no hyphen. Words come from Intl.Segmenter's Thai dictionary.
const THAI = /[฀-๿]/;
const segmenter = new Intl.Segmenter("th", { granularity: "word" });

//
// A trailing "" is added to every word too: textkit splits runs where the
// script changes (Thai "(" | Latin "Demo)"), and without glue at that seam it
// would also break there with a hyphen.
export function thaiHyphenation(word: string): string[] {
  if (!THAI.test(word)) return [word, ""];
  const parts: string[] = [];
  for (const { segment } of segmenter.segment(word)) {
    if (parts.length) parts.push("");
    parts.push(segment);
  }
  parts.push("");
  return parts;
}
