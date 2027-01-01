import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { RECEIPT_MODEL } from "./models";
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
  /** Suggested part of the amount that pays the renter's separate old debt (null = no suggestion). */
  oldDebtPart: number | null;
  /** Short reason for the suggestion, shown to the admin. */
  splitReason: string | null;
}

/** What the AI needs to suggest a rent / old-debt split. Only sent when the renter has old debt. */
export interface SplitContext {
  caption: string;
  oldDebtRemaining: number;
  rentOverdue: number;
  nextRent: number;
}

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
  old_debt_amount_aud: z.number().nullable(),
  split_reason: z.string().nullable(),
});

const NOT_A_RECEIPT: ReceiptReading = {
  isReceipt: false,
  amount: null,
  date: null,
  senderName: null,
  recipientName: null,
  reference: null,
  confidence: 0,
  oldDebtPart: null,
  splitReason: null,
};

const PROMPT = `You are reading an image sent to a rent-collection WhatsApp bot for a small community house in Sydney, Australia. Renters send screenshots of Australian bank transfers (CommBank, Westpac, NAB, ANZ, PayID, Osko, etc.) as proof of rent payment. Text may be in English or Indonesian.

Decide whether the image is a completed payment/transfer receipt. If it is, extract:
- amount_aud: the amount transferred, as a number (e.g. 120 or 120.5), no currency symbol
- transfer_date: the date of the transfer as YYYY-MM-DD. Australian dates are day/month/year. If the year is missing, use {YEAR}.
- sender_name, recipient_name: account names as shown
- reference: the payment description/reference/receipt number, if visible
- confidence: 0 to 1, how sure you are that the amount and date are read correctly

Use null for anything not visible. If the image is not a payment receipt (a photo, a scheduled/failed transfer, an unrelated screenshot), set is_payment_receipt to false and the other fields to null with confidence 0.

Leave old_debt_amount_aud and split_reason null unless the section below asks for them.`;

const SPLIT_PROMPT = `
This renter also has an OLD DEBT that is tracked separately from weekly rent.
- Old debt still unpaid: \${OLD}
- Rent currently overdue: \${OVERDUE}
- Next rent bill: \${NEXT}
- The renter's message with the image: "{CAPTION}"

Decide how much of this transfer pays the old debt and put it in old_debt_amount_aud (the rest pays rent). Use the renter's message and the transfer reference/description: words like "utang", "hutang", "cicilan", "nyicil", "tunggakan lama", "old debt" point to the old debt; "sewa", "rent", "kos", a week or month name point to rent. If both are mentioned, split it (e.g. "sewa 80 + utang 40"). If nothing points to the old debt, use 0. Never more than the transfer amount or the old debt still unpaid. Put a short reason in Indonesian in split_reason (max 15 words).`;

let client: Anthropic | null = null;

/** Read a transfer screenshot with Claude vision. Never throws. */
export async function readReceipt(
  bytes: Uint8Array,
  mime: string,
  today: DateStr,
  split?: SplitContext,
): Promise<ReceiptReading> {
  if (!env.anthropicApiKey) {
    // Demo mode: no AI. Mark as a receipt with unknown amount so the admin enters it.
    return { ...NOT_A_RECEIPT, isReceipt: true, confidence: 0 };
  }
  const mediaType = (["image/jpeg", "image/png", "image/gif", "image/webp"] as const).find((m) => m === mime);
  if (!mediaType) return NOT_A_RECEIPT;

  try {
    client ??= new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 });
    const response = await client.messages.parse({
      model: RECEIPT_MODEL,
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
            { type: "text", text: PROMPT.replace("{YEAR}", today.slice(0, 4)) + (split && split.oldDebtRemaining > 0 ? splitPrompt(split) : "") },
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
    const wantsSplit = !!split && split.oldDebtRemaining > 0;
    const part =
      wantsSplit && o.old_debt_amount_aud !== null && Number.isFinite(o.old_debt_amount_aud)
        ? Math.round(Math.max(0, Math.min(o.old_debt_amount_aud, amount ?? 0, split!.oldDebtRemaining)) * 100) / 100
        : null;
    return {
      oldDebtPart: part,
      splitReason: wantsSplit ? o.split_reason?.trim().slice(0, 160) || null : null,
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

function splitPrompt(c: SplitContext): string {
  return SPLIT_PROMPT.replace("{OLD}", String(c.oldDebtRemaining))
    .replace("{OVERDUE}", String(c.rentOverdue))
    .replace("{NEXT}", String(c.nextRent))
    .replace("{CAPTION}", c.caption.replace(/"/g, "'").slice(0, 500) || "(tidak ada pesan)");
}
