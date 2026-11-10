"use client";

import { useActionState, type ReactNode } from "react";

export interface ActionState {
  ok: boolean;
  message: string;
}

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * A form bound to a Server Action that returns { ok, message }. Shows the
 * message under the form and disables the button while pending.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Menyimpan…",
  variant = "primary",
  confirmText,
  className = "",
  resetOnSuccess = false,
}: {
  action: Action;
  children?: ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  variant?: "primary" | "danger" | "secondary";
  confirmText?: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: true, message: "" });
  const btn =
    variant === "danger"
      ? "bg-late text-white hover:opacity-90"
      : variant === "secondary"
        ? "border border-line bg-white text-ink hover:bg-paper"
        : "bg-brand text-white hover:bg-brand-dark";
  return (
    <form
      action={formAction}
      className={className}
      key={resetOnSuccess && state.ok && state.message ? state.message : undefined}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {children}
      <button
        type="submit"
        disabled={pending}
        className={`mt-3 rounded-xl px-4 py-3 font-semibold disabled:opacity-60 ${btn}`}
      >
        {pending ? pendingLabel : submitLabel}
      </button>
      {state.message ? (
        <p
          role="status"
          className={`mt-2 whitespace-pre-line rounded-lg px-3 py-2 ${state.ok ? "bg-ok-soft text-ok" : "bg-late-soft text-late"}`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-sm text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls = "w-full rounded-xl border border-line bg-white px-3 py-3";
