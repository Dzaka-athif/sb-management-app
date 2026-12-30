"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Field, type ActionState } from "@/components/ActionForm";
import { useT } from "@/components/Lang";
import { inputCls, selectCls } from "@/components/styles";
import { buttonCls } from "@/components/ui";
import { WaText } from "@/app/demo/_parts/WaText";
import type { Pair } from "@/lib/i18n/shared";
import { simulateAction } from "../actions";

const EXAMPLES: Pair[] = [
  ["Buatkan pengumuman piket Jumat depan", "Write an announcement for next Friday's duty"],
  ["Siapa khotib Jumat ini?", "Who is the khotib this Friday?"],
  ["Rangkum diskusi minggu ini", "Summarise this week's discussion"],
  ["Buatkan kalender kegiatan bulan depan", "Make next month's activity calendar"],
];

/**
 * Ask the assistant from the website. The form keeps what was typed (it is not reset after a send), and the answer
 * shows beside it with the question it answers.
 */
export function AskForm({ groups, defaultGroup }: { groups: { id: string; nama: string }[]; defaultGroup: string }) {
  const t = useT();
  const [state, ask, pending] = useActionState<ActionState, FormData>(simulateAction, { ok: true, message: "" });
  const [, startTransition] = useTransition();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<{ text: string; group: string } | null>(null);
  const [copied, setCopied] = useState<"" | "ok" | "gagal">("");
  const textRef = useRef<HTMLTextAreaElement>(null);
  const answerRef = useRef<HTMLElement>(null);
  // On phones the answer sits under the form: bring it into view when the question goes and when the answer comes.
  const showAnswer = () => {
    if (window.matchMedia("(max-width: 1023px)").matches) answerRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  useEffect(() => {
    if (!pending && asked) showAnswer();
  }, [pending, state, asked]);
  const groupName = (id: string) => groups.find((g) => g.id === id)?.nama || t("Grup percobaan", "Test group");

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <form
        className="sheet overflow-hidden"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          if (!String(fd.get("teks") ?? "").trim()) {
            textRef.current?.focus();
            return;
          }
          setAsked({ text: String(fd.get("teks")), group: String(fd.get("grup_id") ?? "") });
          setCopied("");
          startTransition(() => ask(fd));
          requestAnimationFrame(showAnswer);
        }}
      >
        <div className="grid gap-4 p-4 sm:p-6">
          <Field label={t("Sebagai grup", "As group")} hint={t("Asisten membaca ingatan dan petunjuk grup ini.", "The assistant reads this group's memory and instructions.")}>
            <select name="grup_id" className={selectCls} defaultValue={defaultGroup}>
              <option value="">{t("Grup percobaan (tanpa konteks)", "Test group (no context)")}</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nama || t("Grup tanpa nama", "Unnamed group")}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Permintaan", "Request")}>
            <textarea
              ref={textRef}
              name="teks"
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
              }}
              className={`${inputCls} h-auto py-2.5`}
              placeholder={t("Tulis seperti di grup, mis. buatkan pengumuman jadwal khotbah bulan depan", "Write as you would in the group, e.g. write an announcement of next month's khotbah schedule")}
            />
          </Field>
          <div>
            <p className="mb-2 text-sm text-muted">{t("Contoh", "Examples")}</p>
            <ul className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((example) => t(...example)).map((x) => (
                <li key={x}>
                  <button
                    type="button"
                    onClick={() => {
                      setText(x);
                      textRef.current?.focus();
                    }}
                    className="min-h-11 rounded-md border border-line bg-surface px-3 text-left text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                  >
                    {x}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <Field label={t("Gambar atau PDF", "Picture or PDF")} optional hint={t("Mis. foto kalender bulan lalu sebagai contoh. JPG, PNG, WebP atau PDF, maks. 3,5 MB.", "E.g. a photo of last month's calendar as an example. JPG, PNG, WebP or PDF, max 3.5 MB.")}>
            <input
              name="gambar"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
              className="block w-full text-sm text-muted file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-md file:border file:border-line-strong file:bg-surface file:px-3.5 file:font-semibold file:text-ink hover:file:bg-well"
            />
          </Field>
          <Field label={t("Nama penanya", "Your name")} hint={t("Asisten menyapa dan mencatat dengan nama ini.", "The assistant greets you by this name and records it.")}>
            <input name="nama" defaultValue="Admin" className={`${inputCls} sm:max-w-xs`} />
          </Field>
        </div>
        <div className="flex flex-col gap-3 border-t border-line bg-well/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-sm text-muted">{t("Tidak dikirim ke WhatsApp.", "Not sent to WhatsApp.")}</p>
          <button type="submit" disabled={pending} className={`${buttonCls("primary")} max-sm:w-full`}>
            {pending ? t("Asisten berpikir…", "The assistant is thinking…") : t("Tanya asisten", "Ask the assistant")}
          </button>
        </div>
      </form>

      <section ref={answerRef} aria-label={t("Jawaban", "Answer")} aria-live="polite" className="sheet min-h-64 scroll-mt-4 overflow-hidden lg:sticky lg:top-6">
        {!asked ? (
          <div className="flex h-full min-h-64 flex-col items-center justify-center px-6 py-10 text-center">
            <p className="font-semibold text-ink">{t("Jawaban muncul di sini", "The answer appears here")}</p>
            <p className="mt-1 max-w-sm text-[0.92rem] text-muted">
              {t("Seperti di grup, tetapi hanya untuk Anda: tidak dikirim ke WhatsApp dan tidak masuk ingatan grup.", "As in the group, but only for you: it isn't sent to WhatsApp or added to the group's memory.")}
            </p>
          </div>
        ) : (
          <div>
            <div className="border-b border-line px-4 py-3.5 sm:px-6">
              <p className="text-sm text-muted">{t(`Anda bertanya, sebagai ${groupName(asked.group)}`, `You asked, as ${groupName(asked.group)}`)}</p>
              <p className="mt-0.5 font-medium whitespace-pre-line wrap-anywhere text-ink">{asked.text}</p>
            </div>
            <div className="px-4 py-4 sm:px-6">
              {pending ? (
                <div className="animate-pulse space-y-2.5 motion-reduce:animate-none" aria-label={t("Asisten berpikir", "The assistant is thinking")}>
                  <div className="h-3.5 w-11/12 rounded bg-well" />
                  <div className="h-3.5 w-9/12 rounded bg-well" />
                  <div className="h-3.5 w-10/12 rounded bg-well" />
                </div>
              ) : state.ok ? (
                <>
                  <div className="text-[0.95rem] leading-relaxed text-ink">
                    <WaText>{state.message}</WaText>
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(state.message);
                          setCopied("ok");
                        } catch {
                          setCopied("gagal");
                        }
                      }}
                      className={buttonCls("secondary")}
                    >
                      {copied === "ok" ? t("Tersalin", "Copied") : copied === "gagal" ? t("Gagal menyalin", "Copying failed") : t("Salin jawaban", "Copy answer")}
                    </button>
                  </div>
                </>
              ) : (
                <p role="alert" className="rounded-md bg-late-soft px-3 py-2 whitespace-pre-line wrap-anywhere text-late-ink">
                  {state.message}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
