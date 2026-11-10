/**
 * Normalise a phone number to WhatsApp's international digits-only format,
 * e.g. "+61 412 345 678" / "0412345678" → "61412345678",
 * "0812-3456-7890" → "6281234567890".
 */
export function normalizePhone(input: string): string {
  let digits = String(input ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("04") && digits.length === 10) return `61${digits.slice(1)}`;
  if (digits.startsWith("08") && digits.length >= 10 && digits.length <= 13) return `62${digits.slice(1)}`;
  return digits;
}

export function samePhone(a: string, b: string): boolean {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  return !!na && na === nb;
}
