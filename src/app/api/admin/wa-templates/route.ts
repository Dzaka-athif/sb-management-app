import { isAdmin } from "@/lib/auth";
import { addLinkButtons, createMissingTemplates, listTemplates } from "@/lib/whatsapp/templates";

/** Admin-only: the WhatsApp templates on the business account and their review status. */
export async function GET() {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json({ templates: await listTemplates() });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}

/**
 * Admin-only: submit the app-defined templates that don't exist yet (see
 * APP_TEMPLATES), or with `?action=links` add the link buttons to existing ones.
 */
export async function POST(request: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  try {
    if (new URL(request.url).searchParams.get("action") === "links") return Response.json({ edited: await addLinkButtons() });
    return Response.json({ created: await createMissingTemplates() });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
