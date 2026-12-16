/* =====================================================================
   Feriados: nacionais, do estado de São Paulo e de Sorocaba.
   Os móveis (Carnaval, Sexta-feira Santa, Corpus Christi) saem da Páscoa.
   Pontos facultativos aparecem na agenda, mas não cancelam compromissos.
   ===================================================================== */

export type HolidayKind = "nacional" | "estadual" | "municipal" | "facultativo";
export type Holiday = { date: string; name: string; kind: HolidayKind };
export type HolidayRegion = "nacional" | "sp" | "sorocaba";

export const HOLIDAY_REGIONS: { value: HolidayRegion; label: string }[] = [
  { value: "nacional", label: "Só nacionais" },
  { value: "sp", label: "Nacionais e de São Paulo (estado)" },
  { value: "sorocaba", label: "Nacionais, de SP e de Sorocaba" },
];
export const HOLIDAY_STORAGE_KEY = "monevo-holidays";
export const DEFAULT_HOLIDAY_REGION: HolidayRegion = "sorocaba";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

function shift(date: string, days: number) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + days);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

const cache = new Map<string, Holiday[]>();

export function holidaysOfYear(year: number, region: HolidayRegion = DEFAULT_HOLIDAY_REGION): Holiday[] {
  const key = `${year}-${region}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const e = easter(year);
  const list: Holiday[] = [
    { date: iso(year, 1, 1), name: "Confraternização Universal", kind: "nacional" },
    { date: shift(e, -48), name: "Carnaval", kind: "facultativo" },
    { date: shift(e, -47), name: "Carnaval", kind: "facultativo" },
    { date: shift(e, -46), name: "Quarta-feira de Cinzas (até 14h)", kind: "facultativo" },
    { date: shift(e, -2), name: "Sexta-feira Santa", kind: "nacional" },
    { date: e, name: "Páscoa", kind: "facultativo" },
    { date: iso(year, 4, 21), name: "Tiradentes", kind: "nacional" },
    { date: iso(year, 5, 1), name: "Dia do Trabalho", kind: "nacional" },
    { date: shift(e, 60), name: "Corpus Christi", kind: "facultativo" },
    { date: iso(year, 9, 7), name: "Independência do Brasil", kind: "nacional" },
    { date: iso(year, 10, 12), name: "Nossa Senhora Aparecida", kind: "nacional" },
    { date: iso(year, 11, 2), name: "Finados", kind: "nacional" },
    { date: iso(year, 11, 15), name: "Proclamação da República", kind: "nacional" },
    { date: iso(year, 11, 20), name: "Dia da Consciência Negra", kind: "nacional" },
    { date: iso(year, 12, 25), name: "Natal", kind: "nacional" },
  ];
  if (region === "sp" || region === "sorocaba")
    list.push({ date: iso(year, 7, 9), name: "Revolução Constitucionalista", kind: "estadual" });
  if (region === "sorocaba")
    list.push({ date: iso(year, 8, 15), name: "Aniversário de Sorocaba", kind: "municipal" });
  list.sort((a, b) => a.date.localeCompare(b.date));
  cache.set(key, list);
  return list;
}

export function holidayOn(date: string, region: HolidayRegion = DEFAULT_HOLIDAY_REGION) {
  return holidaysOfYear(Number(date.slice(0, 4)), region).find((h) => h.date === date);
}

/** Feriado de verdade (não ponto facultativo): compromissos marcados para pular feriados não acontecem. */
export function isDayOff(date: string, region: HolidayRegion = DEFAULT_HOLIDAY_REGION) {
  const h = holidayOn(date, region);
  return !!h && h.kind !== "facultativo";
}

/** Feriados de hoje em diante, dentro do intervalo de dias. */
export function upcomingHolidays(from: string, days: number, region: HolidayRegion = DEFAULT_HOLIDAY_REGION) {
  const to = shift(from, days);
  const years = new Set([Number(from.slice(0, 4)), Number(to.slice(0, 4))]);
  return [...years]
    .flatMap((y) => holidaysOfYear(y, region))
    .filter((h) => h.date >= from && h.date <= to && h.name !== "Páscoa");
}

/** Região escolhida na Agenda (salva no navegador). */
export function currentHolidayRegion(): HolidayRegion {
  if (typeof window === "undefined") return DEFAULT_HOLIDAY_REGION;
  const value = window.localStorage.getItem(HOLIDAY_STORAGE_KEY);
  return value === "nacional" || value === "sp" || value === "sorocaba" ? value : DEFAULT_HOLIDAY_REGION;
}
