"use client";

import { useActionState } from "react";
import { inputCls } from "@/components/ActionForm";
import { buttonCls } from "@/components/ui";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, { message: "" });
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block font-medium">Kata sandi</span>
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
        {pending ? "Memeriksa…" : "Masuk"}
      </button>
    </form>
  );
}
