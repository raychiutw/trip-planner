import { formatMinorUnits, type Currency } from '../splitCore';

const SYMBOL_OVERRIDES: Record<string, string> = { TWD: 'NT$' };
const symbols = new Map<string, string>();

export function symbolOf(code: string): string {
  let symbol = symbols.get(code);
  if (symbol === undefined) {
    try {
      symbol = SYMBOL_OVERRIDES[code]
        ?? new Intl.NumberFormat('zh-TW', { style: 'currency', currency: code }).formatToParts(0).find((p) => p.type === 'currency')?.value
        ?? code;
    } catch {
      symbol = code;
    }
    symbols.set(code, symbol);
  }
  return symbol;
}

export function groupDigits(text: string): string {
  const [int, frac] = text.split('.');
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

/** 不帶幣別符號的金額；單位已經寫在旁邊時用。 */
export function formatAmount(amount: number, code: string, currencies: readonly Currency[]): string {
  const currency = currencies.find((c) => c.code === code);
  return currency ? groupDigits(formatMinorUnits(Math.abs(amount), currency)) : String(Math.abs(amount));
}

export function formatMoney(amount: number, code: string, currencies: readonly Currency[]): string {
  const currency = currencies.find((c) => c.code === code);
  if (!currency) return `${code} ${amount}`;
  return `${amount < 0 ? '−' : ''}${symbolOf(code)}${formatAmount(amount, code, currencies)}`;
}
