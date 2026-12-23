import { formatMinorUnits, type Currency } from '../splitCore';

const SYMBOL_OVERRIDES: Record<string, string> = { TWD: 'NT$' };
const symbols = new Map<string, string>();

function symbolOf(code: string): string {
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

export function formatMoney(amount: number, code: string, currencies: readonly Currency[]): string {
  const currency = currencies.find((c) => c.code === code);
  if (!currency) return `${code} ${amount}`;
  const digits = groupDigits(formatMinorUnits(Math.abs(amount), currency));
  return `${amount < 0 ? '−' : ''}${symbolOf(code)}${digits}`;
}
