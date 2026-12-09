const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const numFmt = new Intl.NumberFormat("pt-BR");

/** "2026-01-31" → "31 de jan. de 2026" (datas sem fuso, tratadas como UTC). */
export const formatDate = (iso: string) => dateFmt.format(new Date(`${iso}T00:00:00Z`));
export const formatNumber = (n: number) => numFmt.format(n);
export const formatPercent = (ratio: number) => `${Math.round(ratio * 100)}%`;

const shortFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
/** "2027-01-05" → "05 de jan." */
export const formatShortDate = (iso: string) => shortFmt.format(new Date(`${iso}T00:00:00Z`));

const decimalFmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export const formatDecimal = (n: number) => decimalFmt.format(n);
