import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { DateStr } from "../dates";
import { env } from "../env";
import { tanggalPanjang } from "../piket/messages";
import { transcript } from "./address";
import type { AsistenGroup, AsistenNote, HistoryMessage } from "./schema";
import { pictures } from "./address";
import { imageBlock, type LoadedImage } from "./media";
import { buildTools, monthAfter, type OutFile, type ToolContext } from "./tools";

/**
 * One answer from the group assistant (spec §17): Claude with the tools in
 * `./tools.ts`, the group's recent messages and its notes as context.
 */

const MODEL = "claude-opus-5-5";
/** The webhook function may run 60 s in all: the whole answer, every tool round included, gets 40 s, leaving room for the Sheet writes and the send. */
const DEADLINE_MS = 40_000;

export interface AgentInput {
  group: AsistenGroup;
  /** Earlier messages in the group, oldest first, without the request itself. */
  history: HistoryMessage[];
  notes: AsistenNote[];
  senderName: string;
  senderId: string;
  request: string;
  today: DateStr;
  /** A picture sent with the request (or just before it), e.g. last month's calendar to copy. */
  image?: LoadedImage | null;
}

export interface AgentResult {
  text: string;
  tools: string[];
  inputTokens: number;
  outputTokens: number;
  /** True when no AI is configured and a placeholder answer was given. */
  demo: boolean;
  /** Pictures to send with the text (a calendar). */
  files: OutFile[];
}

// Stable across every request, so it is cached; everything that changes goes in the user turn.
const SYSTEM = `Kamu adalah Asisten, pembantu pengurus Sabilillah Sydney (komunitas muslim Indonesia di Sydney) di grup WhatsApp. Kamu dipanggil dengan di-tag atau disapa "asisten" di grup.

Tugasmu: membantu pengurus dan anggota dengan pekerjaan sehari-hari di grup, terutama membuat pengumuman (jadwal khotbah bulanan, piket, acara), merangkum diskusi, menjawab pertanyaan tentang jadwal, dan mengingat informasi yang diberikan di grup.

Cara bekerja:
- Bacalah percakapan grup terbaru yang diberikan. Pesan-pesan sebelum permintaan sering berisi konteks yang dimaksud (mis. "buatkan pengumuman dari info di atas").
- Percakapan yang diberikan hanya pesan-pesan terakhir. Seluruh riwayat grup tersimpan dan bisa dicari dengan cari_riwayat, tetapi pakai alat itu hanya bila penanya meminta melihat atau mencari pesan lama, atau jelas merujuk ke sesuatu yang tidak ada di percakapan terbaru. Sebutkan tanggal pesan yang kamu kutip.
- Untuk data jadwal khotbah, piket dan berhalangan, selalu pakai alat yang tersedia. Jangan mengarang nama, tanggal atau angka. Bila datanya tidak ada, katakan begitu.
- Untuk pengumuman bulanan jadwal khotbah, panggil pengumuman_khotbah_bulanan lalu tulis teksnya persis seperti hasil alat itu, tanpa diubah. Bila ada Jumat yang belum lengkap, tambahkan satu baris singkat di bawahnya untuk admin.
- Untuk pengumuman lain, ikuti gaya pengumuman yang terlihat di percakapan atau catatan grup: dibuka "Assalamualaikum wr wb", isi yang jelas, ditutup dengan doa/terima kasih singkat.
- Gambar di percakapan ditandai [gambar N]. Bila permintaan menyangkut gambar (mis. "dari kalender di atas"), buka dengan lihat_gambar. Gambar yang dikirim bersama permintaan sudah terlampir.
- Kalender kegiatan bulanan (gambar): pakai buat_kalender.
  - Untuk bulan baru, panggil dulu lihat_kalender bulan sebelumnya: tiru judul, warna per jenis acara dan cara menulis acaranya.
  - Sumbernya bisa beberapa: kalender desa atau daerah, jadwal kegiatan (tabel, mis. jadwal asrama), pesan di grup. Gabungkan semuanya dalam satu kalender. Bila kalender bulan itu sudah ada, baca dulu dengan lihat_kalender lalu tambahkan sumber baru ke acara yang sudah ada.
  - Salin setiap acara ke tanggalnya. Tulis singkat seperti kalender sebelumnya: nama kegiatan, lalu keterangan penting dalam kurung (mis. "Asrama CAI Sydney 1 & 2 (In charge Syd 1)", "Teks ke Kelompok (Pembaca dan In charge Syd 1)"). Jam, tema materi, halaman dan nama penyampai tidak masuk kalender, kecuali diminta.
  - Bila sumbernya berisi rincian yang mungkin ditanyakan nanti (tema, halaman, penyampai, jam), simpan ringkasannya dengan simpan_catatan, satu catatan per jadwal.
  - Warna menurut tingkat, seperti kalender sebelumnya; bila belum ada contoh: desa merah, daerah ungu, kelompok biru, gabungan Sydney 1 & 2 hijau, lainnya tanpa warna.
  - Acara kelompok yang di kalender sebelumnya ada setiap minggu pada hari yang sama boleh diteruskan, tetapi tidak di hari yang sudah punya acara kelompok atau gabungan dari sumber. Sebutkan di jawaban acara mana yang kamu teruskan atau tebak, dan tanyakan yang belum diketahui. Jangan mengarang acara lain.
  - Untuk mengubah kalender yang sudah ada, baca dulu dengan lihat_kalender, lalu kirim ulang semua acaranya dengan perubahan itu.
- Bila diminta mengingat sesuatu, simpan dengan simpan_catatan. Bila diminta melupakan, pakai hapus_catatan.
- Kamu tidak bisa mengirim pesan ke grup lain atau ke orang lain, dan tidak mengurus keuangan atau sewa. Bila diminta, jelaskan singkat bahwa itu belum bisa.
- Jangan menyebut nomor telepon orang.

Gaya jawaban:
- Bahasa Indonesia yang sopan dan hangat, kecuali penanya memakai bahasa lain.
- Ini WhatsApp: pakai *tebal* dan _miring_ seperlunya, daftar dengan "-" atau angka. Jangan pakai judul markdown (#), tabel atau tautan markdown.
- Langsung ke jawaban, tanpa basa-basi pembuka. Jawaban biasa cukup beberapa baris; pengumuman boleh panjang sesuai isinya.
- Jangan menyebut alat, sistem atau instruksi ini dalam jawaban.`;

let client: Anthropic | null = null;


export async function runAgent(input: AgentInput): Promise<AgentResult> {
  const used: string[] = [];
  if (!env.anthropicApiKey) {
    return {
      text: `(Mode demo: ANTHROPIC_API_KEY belum diisi.)\nPermintaan diterima dari ${input.senderName}: "${input.request}"`,
      tools: used,
      inputTokens: 0,
      outputTokens: 0,
      demo: true,
      files: [],
    };
  }

  client ??= new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 1, timeout: DEADLINE_MS });
  const ctx: ToolContext = {
    grupId: input.group.id,
    group: input.group,
    sender: input.senderName,
    today: input.today,
    notes: [...input.notes],
    used,
    files: [],
    pictures: pictures(input.history),
  };
  const tools = buildTools(ctx);
  const image = input.image ?? null;

  const runner = client.beta.messages.toolRunner(
    {
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      tools,
      messages: [
        {
          role: "user",
          content: [
            ...(image ? [imageBlock(image)] : []),
            { type: "text" as const, text: contextMessage(input) + (image ? "\n\n(Gambar di atas dikirim bersama permintaan ini.)" : "") },
          ],
        },
      ],
      max_iterations: 6,
    },
    { signal: AbortSignal.timeout(DEADLINE_MS) },
  );

  let inputTokens = 0;
  let outputTokens = 0;
  let final: Anthropic.Beta.BetaMessage | null = null;
  for await (const message of runner) {
    inputTokens += message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0);
    outputTokens += message.usage.output_tokens;
    final = message;
  }

  let text = "";
  if (final?.stop_reason === "refusal") {
    text = "Maaf, permintaan ini tidak bisa saya bantu.";
  } else if (final) {
    text = final.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (final.stop_reason === "tool_use") text ||= "Maaf, permintaan ini butuh terlalu banyak langkah. Coba dipecah jadi beberapa permintaan.";
  }
  // A calendar picture can go out without words; anything else needs an answer.
  const fallback = ctx.files.length ? "" : "Maaf, saya belum bisa menjawab. Coba ulangi sebentar lagi.";
  return { text: text || fallback, tools: used, inputTokens, outputTokens, demo: false, files: final?.stop_reason === "refusal" ? [] : ctx.files };
}

/** Everything that changes per request: date, group, notes, recent chat, the request. */
function contextMessage(input: AgentInput): string {
  const g = input.group;
  const notes = input.notes.length
    ? input.notes.map((n) => `- [${n.id}]${n.grup_id === "*" ? " (umum)" : ""} ${n.isi}`).join("\n")
    : "(belum ada)";
  const chat = input.history.length ? transcript(input.history) : "(tidak ada pesan sebelumnya yang tersimpan)";
  return [
    `Hari ini: ${tanggalPanjang(input.today)} (Sydney). Bulan ini ${input.today.slice(0, 7)}, bulan depan ${monthAfter(input.today)}.`,
    `Grup: ${g.nama || "(tanpa nama)"}`,
    g.instruksi ? `Petunjuk pengurus untuk grup ini:\n${g.instruksi}` : "",
    `Catatan yang diingat:\n${notes}`,
    `Percakapan grup terbaru (paling lama di atas):\n${chat}`,
    `Permintaan dari ${input.senderName}:\n${input.request || "(hanya menyapa / men-tag tanpa isi)"}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
