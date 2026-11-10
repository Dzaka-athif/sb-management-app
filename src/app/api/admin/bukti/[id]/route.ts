import { isAdmin } from "@/lib/auth";
import { readProof } from "@/lib/blob";
import { readSnapshot } from "@/lib/db/store";

/** Admin-only access to a payment's receipt screenshot (spec §5.4). */
export async function GET(_req: Request, ctx: RouteContext<"/api/admin/bukti/[id]">) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const snap = await readSnapshot();
  const payment = snap.payments.find((p) => p.id === id);
  if (!payment?.bukti_url) return new Response("Not found", { status: 404 });
  const proof = await readProof(payment.bukti_url);
  if (!proof) return new Response("Not found", { status: 404 });
  const body = proof.body instanceof Uint8Array ? new Blob([new Uint8Array(proof.body)]) : proof.body;
  return new Response(body, {
    headers: {
      "Content-Type": proof.contentType,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
