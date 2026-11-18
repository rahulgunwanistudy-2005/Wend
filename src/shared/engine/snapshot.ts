import { AREA } from './types';

export function pack(bytes: ArrayLike<number>): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

export function unpack(encoded: string): Uint8Array {
  const text = atob(encoded);
  if (text.length !== AREA) throw new Error('Invalid map size');
  return Uint8Array.from(text, (byte) => byte.charCodeAt(0));
}
