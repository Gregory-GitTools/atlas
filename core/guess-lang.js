// Язык короткого текста без пометки (описание места из OSM, подпись снимка Commons) — для кнопки «Перевести».
// По письму (кириллица, греческое, арабское, японское), латиница — по частым словам и особым буквам.
// Среди кандидатов и языки без моделей переводчика (немецкий, финский…): выиграл такой — null, а не ошибка
// «финский как эстонский». Не уверен (мало слов, ничья) — тоже null. guessLang(text) → "et" | "en" | … | null
const WORDS = {
  en: "the and of in is to with from for on at by this was are which near built",
  et: "ja on ei see ka ning oli mis kus kui või aastal juures asub üks seal",
  es: "el la los las y de del en es por con una para que se al",
  fr: "le la les et des du est une pour dans sur au avec par qui",
  it: "il lo la gli le di del della e è che per una con nel sul",
  pt: "o os as e do da dos das em é um uma com para no na que",
  hr: "i je u na se od za su sa iz kod koji ili pa",
  hu: "a az és egy hogy nem van volt is meg mint ez után",
  vi: "và của là có cho trong những được với này các một",
  // без моделей — только чтобы не принять их за соседей
  de: "der die das und ist mit von zu im den auf für ein eine nicht",
  fi: "ja on ei se oli kun myös joka tai sekä vuonna kanssa",
  nl: "de het een en van is op met voor niet zijn bij",
  sv: "och är en ett av på med för som det till",
  pl: "i w na z się jest do że nie od dla przez",
  lv: "un ir ar no uz par kas tā arī",
  lt: "ir yra su iš į kad bet tai",
};
const LETTERS = {
  et: /õ/g, pt: /[ãõç]/g, es: /[ñ¿¡]/g, fr: /[çœèêàù]/g, it: /[àèìòù]/g, hr: /[čćšžđ]/g, hu: /[őű]/g,
  vi: /[ơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđ]/g,
  de: /ß/g, fi: /[äö]/g, pl: /[ąęłńśźż]/g, lv: /[āēīūģķļņ]/g, lt: /[ąęėįųū]/g,
};
const SETS = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Set(v.split(" "))]));
const HAS_MODEL = new Set(["en", "et", "es", "fr", "it", "pt", "hr", "hu", "vi"]);

export function guessLang(text) {
  const s = String(text || "").toLowerCase();
  const letters = s.match(/\p{L}/gu) || [];
  if (letters.length < 8) return null;
  const share = (re) => (s.match(re) || []).length / letters.length;
  if (share(/\p{Script=Cyrillic}/gu) > 0.5) return "ru";
  if (share(/\p{Script=Greek}/gu) > 0.5) return "el";
  if (share(/\p{Script=Arabic}/gu) > 0.5) return "ar";
  if (share(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu) > 0.3) return "ja";
  if (share(/\p{Script=Latin}/gu) < 0.7) return null;
  const words = s.match(/\p{L}+/gu);
  const score = {};
  for (const [k, set] of Object.entries(SETS)) score[k] = words.filter((w) => set.has(w)).length;
  for (const [k, re] of Object.entries(LETTERS)) score[k] = (score[k] || 0) + Math.min(3, (s.match(re) || []).length);
  const [[best, a], [, b] = [null, 0]] = Object.entries(score).sort((x, y) => y[1] - x[1]);
  if (a < 2 || a === b) return null;
  return HAS_MODEL.has(best) ? best : null;
}
