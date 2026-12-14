"use client";

import Link from "next/link";
import { buttonCls } from "@/components/ui";
import { DEMO } from "@/lib/demo/rent";
import type { SentMessage } from "./DemoProvider";
import { WaText } from "./WaText";

/** What the button just pressed would send on WhatsApp, along the bottom edge so it is in view wherever the button was. */
export function SentPanel({ messages, chat, onClose }: { messages: SentMessage[]; chat: boolean; onClose: () => void }) {
  const one = messages.length === 1;
  return (
    <section lang="en" aria-label="Messages this would send" className="slip-in fixed inset-x-0 bottom-0 z-20 border-t-[1.5px] border-ink bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p role="status" className="font-semibold text-pretty">
            {one ? `On the real site, ${messages[0].to} now gets this on WhatsApp` : `On the real site, ${messages.length} people now get a WhatsApp message`}
          </p>
          <span className="flex shrink-0 gap-2">
            {chat ? (
              <Link href={`${DEMO}/sb-management/chat`} className={buttonCls("secondary")}>
                Open the chat
              </Link>
            ) : null}
            <button type="button" onClick={onClose} className={buttonCls("secondary")}>
              Close
            </button>
          </span>
        </div>
        <div className="mt-3 max-h-[34vh] overflow-y-auto overscroll-contain border-t border-line" tabIndex={0} role="group" aria-label="Message text">
          {one ? (
            <div lang="id" className="max-w-[65ch] py-3 text-[0.95rem] text-ink-2">
              <WaText>{messages[0].text}</WaText>
              {messages[0].link ? (
                <Link href={messages[0].link.url} className="mt-3 inline-block font-semibold underline">
                  {messages[0].link.text}
                </Link>
              ) : null}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {messages.map((m, i) => (
                <li key={i}>
                  <details open={i === 0}>
                    <summary className="py-2.5 font-medium" lang="id">
                      {m.to}
                    </summary>
                    <div lang="id" className="max-w-[65ch] pb-4 text-[0.95rem] text-ink-2">
                      <WaText>{m.text}</WaText>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
