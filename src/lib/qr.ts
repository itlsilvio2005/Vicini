/** Solo link http(s) validi: il QR non deve mai puntare a schemi strani. */
export function linkValido(s: string): string | null {
  try {
    const u = new URL(s.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Nome file sicuro: lettere, numeri e trattini. */
export function nomeFileQr(base: string): string {
  const pulito = base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  return `qr-${pulito || 'vicini'}`;
}
