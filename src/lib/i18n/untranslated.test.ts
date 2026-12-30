import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

/**
 * Every Indonesian text on the website needs its English beside it (shared.ts).
 * This looks for Indonesian words in the pages and components outside
 * `t("…", "…")`, `<T id en>`, an `{ id, en }` object and a `["…", "…"]` pair.
 * Text that is meant to stay Indonesian (a WhatsApp message, a name stored in
 * the sheet, an example of what to type) gets `lang="id"` on its element, or
 * the comment `i18n-ok: <why>` on its line or the one above.
 */
const ROOTS = ["src/app", "src/components"];

// Without khotbah, jamaah and other Arabic words: those are the same in the English (spec §7.4).
const WORDS =
  "yang dan dari untuk tidak belum sudah ini itu dengan pesan penyewa bayar pembayaran minggu simpan hapus kirim terkirim gagal nomor grup catatan jadwal tanggal nama semua kamar rumah sewa tunggakan lunas ubah tambah batal batalkan isi pilih lihat buka tutup kalau atau akan bisa hanya masuk keluar jam hari bulan tahun pengingat asisten piket petugas pengaturan riwayat beranda cari aktif mati nyala contoh baru lama sekarang sebelum setelah orang bukti kuitansi sisa dibayar memuat menyimpan mengirim setiap tiap oleh pada lalu juga lagi masih harus boleh perlu dulu nanti besok kemarin jawaban pertanyaan tersimpan dihapus diubah dikirim diterima dibaca ditolak disetujui setujui tolak periksa jumlah tunai cicilan pengurus sambungkan terhubung terputus penyedia salin kosong kosongkan sendiri lain lainnya data tarif frekuensi mingguan bulanan alamat pribadi umum kalender aktivitas coba pengumuman libur anggota ketuk tulis balas balasan menunggu berhasil salah benar sedang ada";
const INDONESIAN = new RegExp(`\\b(${WORDS.replace(/\bdata\b /, "").split(" ").join("|")})\\b`, "i");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return p === join("src/app", "api") ? [] : files(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

function attr(el: ts.JsxOpeningLikeElement, name: string) {
  return el.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name);
}

/** The house is called this in either language. */
const NAME = /Rumah Sabilillah/g;

/** Has its English right there, or says it needs none. */
function translated(node: ts.Node): boolean {
  for (let n = node, p = node.parent; p; n = p, p = p.parent) {
    if (ts.isCallExpression(p) && p.arguments.length === 2 && /^(t|pageTitle|demoTitle|translator\(.*\)|\(await getT\(\)\))$/.test(p.expression.getText())) return true;
    if (ts.isJsxAttribute(p) && ts.isJsxOpeningLikeElement(p.parent.parent) && p.parent.parent.tagName.getText() === "T") return true;
    if (ts.isPropertyAssignment(p) && p.name.getText() === "id" && ts.isObjectLiteralExpression(p.parent) && p.parent.properties.some((x) => x.name?.getText() === "en")) return true;
    if (ts.isArrayLiteralExpression(p) && p.elements.length === 2 && p.elements[0] === n && ts.isStringLiteralLike(p.elements[1])) return true;
    if (ts.isJsxElement(p) && attr(p.openingElement, "lang")) return true;
    if (ts.isJsxSelfClosingElement(p) && attr(p, "lang")?.initializer?.getText() === '"id"') return true;
  }
  return false;
}

/** Not text for the reader: imports, types, class names, keys, comparisons, form values, log lines. */
function code(node: ts.Node): boolean {
  const p = node.parent;
  // The "all houses" value of the renter list's filter; what is shown for it is translated.
  if (ts.isStringLiteral(node) && node.text === "Semua") return true;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isCaseClause(p) || ts.isElementAccessExpression(p)) return true;
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.InKeyword].includes(p.operatorToken.kind)) return true;
  if (ts.isPropertyAssignment(p) && p.name === node) return true;
  for (let a: ts.Node = node; a; a = a.parent) {
    if (ts.isJsxAttribute(a)) return !/^(label|title|sub|description|hint|placeholder|alt|note|aria-label|aria-description|children|text|submitLabel|pendingLabel|confirmText|optional|name|message|value|defaultValue|empty|tag|detail)$/.test(a.name.getText()) || (/^(name|value|defaultValue)$/.test(a.name.getText()) && !/\s/.test(node.getText().trim()));
    if (ts.isCallExpression(a) && /(^|\.)(get|getAll|has|set|append|includes|startsWith|endsWith|indexOf|replace|split|join|fetch|error|warn|log|redirect|push|querySelector)$/.test(a.expression.getText())) return true;
  }
  // One lower-case word without spaces is a value in the data ("menunggu"), not a text.
  // So is a link's path or query ("/asisten/grup/", "&bulan=").
  if ((ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && /^[/&][a-z0-9_/?&=-]*$/.test(node.text)) return true;
  return !ts.isJsxText(node) && /^["'`]?[a-z0-9_:#/.-]*["'`]?$/.test(node.getText());
}

it("every Indonesian text on the site has an English one", () => {
  const left: string[] = [];
  for (const file of ROOTS.flatMap(files)) {
    const source = readFileSync(file, "utf8");
    const lines = source.split("\n");
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node) => {
      if ((ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && INDONESIAN.test(node.text.replace(NAME, "")) && !code(node) && !translated(node)) {
        const at = sf.getLineAndCharacterOfPosition(node.getStart()).line;
        const start = ts.isJsxText(node) ? at + (node.text.match(/^\s*/)?.[0].split("\n").length ?? 1) - 1 : at;
        if (![at - 1, at, start - 1, start].some((l) => lines[l]?.includes("i18n-ok"))) left.push(`${file}:${start + 1} ${node.text.trim().replace(/\s+/g, " ").slice(0, 80)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  expect(left).toEqual([]);
});
