import "server-only";
import { isAdmin } from "@/lib/auth";
import { LangSwitch } from "./LangSwitch";
import { SiteHeader } from "./NavLinks";

/** The site header, with the way to Admin only for someone who can open it. */
export async function HeaderForVisitor() {
  return <SiteHeader admin={await isAdmin()} langSwitch={<LangSwitch />} />;
}
