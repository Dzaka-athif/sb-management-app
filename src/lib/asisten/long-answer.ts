/** What people see when an answer takes long (spec §17). */

/** The whole answer ran out of time. Asking the same again won't help, so it gets its own message. */
export class TooLongError extends Error {
  constructor() {
    super("Waktu habis: permintaan terlalu besar untuk satu jawaban");
    this.name = "TooLongError";
  }
}

const FAILED = "Maaf, asisten sedang ada gangguan. Coba ulangi sebentar lagi.";
const TOO_LONG = 'Maaf, permintaan ini terlalu besar untuk sekali jawab. Coba dipersempit, mis. "3 bulan terakhir" atau satu grup saja, lalu lanjutkan ke bagian berikutnya.';
export const STILL_WORKING = "Sebentar ya, masih saya cari. Jawabannya menyusul, tidak perlu diulang.";

export const failureText = (err: unknown) => (err instanceof TooLongError ? TOO_LONG : FAILED);

/** An answer usually takes 10 to 25 seconds; past this, people think it's lost and ask again. */
export const NOTICE_AFTER_MS = 35_000;

/** Do the work; if it takes long, say once that it's still going. The notice always lands before the answer. */
export async function withNotice<T>(send: (text: string) => Promise<unknown>, work: () => Promise<T>, afterMs = NOTICE_AFTER_MS): Promise<T> {
  let notice: Promise<unknown> | null = null;
  const timer = setTimeout(() => {
    notice = send(STILL_WORKING).catch((err) => console.error("[asisten] notice failed", err));
  }, afterMs);
  try {
    return await work();
  } finally {
    clearTimeout(timer);
    await notice;
  }
}
