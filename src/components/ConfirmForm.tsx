"use client";

import type { ComponentProps } from "react";
import { ActionForm } from "./ActionForm";
import { useT } from "./Lang";

/** An <ActionForm> that asks first, in the visitor's language: for a component the server and the browser both render. */
export function ConfirmForm({ confirm, ...form }: Omit<ComponentProps<typeof ActionForm>, "confirmText"> & { confirm: { id: string; en: string } }) {
  const t = useT();
  return <ActionForm {...form} confirmText={t(confirm.id, confirm.en)} />;
}
