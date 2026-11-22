import { isAdmin } from "@/lib/auth";
import { addLinkButtons, createMissingTemplates, listTemplates, syncTemplateTexts } from "@/lib/whatsapp/templates";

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
 * APP_TEMPLATES); `?action=links` adds the link buttons to existing ones,
 * `?action=sync` submits the bot's text and link where Meta's differ.
 */
export async function POST(request: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  try {
    const action = new URL(request.url).searchParams.get("action");
    if (action === "links") return Response.json({ edited: await addLinkButtons() });
    if (action === "sync") return Response.json({ edited: await syncTemplateTexts() });
    return Response.json({ created: await createMissingTemplates() });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
