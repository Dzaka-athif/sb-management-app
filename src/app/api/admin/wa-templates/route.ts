import { isAdmin } from "@/lib/auth";
import { createMissingTemplates, listTemplates } from "@/lib/whatsapp/templates";

/** Admin-only: the WhatsApp templates on the business account and their review status. */
export async function GET() {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json({ templates: await listTemplates() });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}

/** Admin-only: submit the app-defined templates that don't exist yet (see APP_TEMPLATES). */
export async function POST() {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json({ created: await createMissingTemplates() });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
