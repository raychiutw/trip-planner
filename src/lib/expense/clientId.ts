export interface CryptoLike {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
}

function randomBytes(source: CryptoLike | null): Uint8Array {
  const bytes = new Uint8Array(16);
  if (source?.getRandomValues) return source.getRandomValues(bytes);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return bytes;
}

export function newClientId(source: CryptoLike | null = typeof crypto === 'undefined' ? null : crypto): string {
  if (source?.randomUUID) return source.randomUUID().toLowerCase();
  const bytes = randomBytes(source);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
