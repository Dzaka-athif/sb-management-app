import "server-only";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { canViewRenters } from "../auth";
import { getSnapshotCached } from "../db/cached";
import type { Lang } from "../format";
import { langOf } from "../messages";
import { renterByCode } from "../renter-link";
import { isLang, LANG_COOKIE, RENTER_CODE_HEADER, translator } from "./shared";

/**
 * The language of the website for this visitor: what they picked with the
 * switch, else, for a renter on their own page, that renter's `bahasa`, else
 * Indonesian (also for a pengurus looking at a renter's page). Pages and Server
 * Actions only: never in the bot, a cron job or a "use cache" function.
 */
export const getLang = cache(async (): Promise<Lang> => {
  const picked = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(picked)) return picked;
  const code = (await headers()).get(RENTER_CODE_HEADER);
  if (!code || (await canViewRenters())) return "id";
  return langOf(renterByCode(code, (await getSnapshotCached()).renters));
});

export async function getT() {
  return translator(await getLang());
}

/** For `generateMetadata`: the tab title in the visitor's language. */
export async function pageTitle(id: string, en: string): Promise<Metadata> {
  return { title: (await getT())(id, en) };
}
