"use client";

import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import { useT } from "@/components/Lang";
import { inputCls } from "@/components/styles";
import { buttonCls } from "@/components/ui";
import { login } from "./actions";

export function LoginForm() {
  const t = useT();
  const [state, action, pending] = useActionState(login, { message: "" });
  // The proxy sends you here with ?next=<page you wanted>; go back there after login.
  const next = useSearchParams().get("next") ?? "";
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="block">
        <span className="mb-1.5 block font-medium">{t("Kata sandi", "Password")}</span>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className={inputCls}
        />
      </label>
      {state.message ? (
        <p className="text-late" role="alert">
          {state.message}
        </p>
      ) : null}
      <button disabled={pending} className={`w-full ${buttonCls("primary")}`}>
        {pending ? t("Memeriksa…", "Checking…") : t("Masuk", "Log in")}
      </button>
    </form>
  );
}
