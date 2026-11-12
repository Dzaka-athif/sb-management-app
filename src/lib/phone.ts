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

/** A configured number with an optional label, e.g. Pak Harun. */
export interface NamedPhone {
  phone: string;
  name: string;
}

/**
 * Parse a comma-separated list of numbers that may carry names, in any of
 * these forms: "61400000021", "Pak Harun:61400000021",
 * "Pak Harun=+61 400 000 021", "61400000021 (Pak Harun)".
 */
export function parsePhoneList(raw: string): NamedPhone[] {
  const out: NamedPhone[] = [];
  for (const entry of String(raw ?? "").split(",")) {
    const match = entry.match(/\+?\d[\d\s\-().]*\d/);
    if (!match) continue;
    const phone = normalizePhone(match[0]);
    if (!phone || out.some((p) => p.phone === phone)) continue;
    const name = entry
      .replace(match[0], " ")
      .replace(/[:=()[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^-+|-+$/g, "")
      .trim();
    out.push({ phone, name });
  }
  return out;
}

/** "Pak Harun (+61400000021)", or just "+61400000021" without a name. */
export function formatNamedPhone(p: NamedPhone): string {
  return p.name ? `${p.name} (+${p.phone})` : `+${p.phone}`;
}
