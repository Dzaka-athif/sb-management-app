"use client";

import { useActionState } from "react";
import { login } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, { message: "" });
  return (
    <form action={action} className="space-y-3 rounded-2xl border border-line bg-white p-4 shadow-sm">
      <label className="block">
        <span className="mb-1 block font-semibold">Kata sandi</span>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="w-full rounded-xl border border-line px-3 py-3"
        />
      </label>
      {state.message ? (
        <p className="text-late" role="alert">
          {state.message}
        </p>
      ) : null}
      <button
        disabled={pending}
        className="w-full rounded-xl bg-brand px-4 py-3 text-lg font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "Memeriksa…" : "Masuk"}
      </button>
    </form>
  );
}
