import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { isDateStr, type DateStr } from "../dates";
import { env } from "../env";

/** Result of reading a transfer screenshot (spec §5.1 A.3). */
export interface ReceiptReading {
  isReceipt: boolean;
  amount: number | null;
  date: DateStr | null;
  senderName: string | null;
  recipientName: string | null;
  reference: string | null;
  /** 0–1 */
  confidence: number;
}

const MODEL = "claude-haiku-5-5";

// Schema sent to the model (structured outputs). Kept free of numeric
// constraints; ranges are validated after parsing.
const OutputSchema = z.object({
  is_payment_receipt: z.boolean(),
  amount_aud: z.number().nullable(),
  transfer_date: z.string().nullable(),
  sender_name: z.string().nullable(),
  recipient_name: z.string().nullable(),
  reference: z.string().nullable(),
  confidence: z.number(),
});

const NOT_A_RECEIPT: ReceiptReading = {
  isReceipt: false,
  amount: null,
  date: null,
  senderName: null,
  recipientName: null,
  reference: null,
  confidence: 0,
};

const PROMPT = `You are reading an image sent to a rent-collection WhatsApp bot for a small community house in Sydney, Australia. Renters send screenshots of Australian bank transfers (CommBank, Westpac, NAB, ANZ, PayID, Osko, etc.) as proof of rent payment. Text may be in English or Indonesian.

Decide whether the image is a completed payment/transfer receipt. If it is, extract:
- amount_aud: the amount transferred, as a number (e.g. 120 or 120.5), no currency symbol
- transfer_date: the date of the transfer as YYYY-MM-DD. Australian dates are day/month/year. If the year is missing, use {YEAR}.
- sender_name, recipient_name: account names as shown
- reference: the payment description/reference/receipt number, if visible
- confidence: 0 to 1, how sure you are that the amount and date are read correctly

Use null for anything not visible. If the image is not a payment receipt (a photo, a scheduled/failed transfer, an unrelated screenshot), set is_payment_receipt to false and the other fields to null with confidence 0.`;

let client: Anthropic | null = null;

/** Read a transfer screenshot with Claude vision. Never throws. */
export async function readReceipt(bytes: Uint8Array, mime: string, today: DateStr): Promise<ReceiptReading> {
  if (!env.anthropicApiKey) {
    // Demo mode: no AI. Mark as a receipt with unknown amount so the admin enters it.
    return { ...NOT_A_RECEIPT, isReceipt: true, confidence: 0 };
  }
  const mediaType = (["image/jpeg", "image/png", "image/gif", "image/webp"] as const).find((m) => m === mime);
  if (!mediaType) return NOT_A_RECEIPT;

  try {
    client ??= new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 });
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low", format: zodOutputFormat(OutputSchema) },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mediaType, data: Buffer.from(bytes).toString("base64") },
            },
            { type: "text", text: PROMPT.replace("{YEAR}", today.slice(0, 4)) },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") return NOT_A_RECEIPT;
    const out = response.parsed_output;
    if (!out) return NOT_A_RECEIPT;
    const parsed = OutputSchema.safeParse(out);
    if (!parsed.success) return NOT_A_RECEIPT;
    const o = parsed.data;
    const amount = o.amount_aud !== null && Number.isFinite(o.amount_aud) && o.amount_aud > 0 ? Math.round(o.amount_aud * 100) / 100 : null;
    return {
      isReceipt: o.is_payment_receipt,
      amount,
      date: o.transfer_date && isDateStr(o.transfer_date) ? o.transfer_date : null,
      senderName: o.sender_name?.trim() || null,
      recipientName: o.recipient_name?.trim() || null,
      reference: o.reference?.trim() || null,
      confidence: Math.min(1, Math.max(0, Number.isFinite(o.confidence) ? o.confidence : 0)),
    };
  } catch (err) {
    if (err instanceof Anthropic.APIError) console.error(`Claude API error ${err.status}:`, err.message);
    else console.error("Receipt reading failed", err);
    return NOT_A_RECEIPT;
  }
}
