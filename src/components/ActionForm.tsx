"use client";

import { useActionState, type ReactNode } from "react";
import { buttonCls } from "./ui";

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
        className={`mt-4 ${buttonCls(variant)}`}
      >
        {pending ? pendingLabel : submitLabel}
      </button>
      {state.message ? (
        <p
          role="status"
          className={`mt-3 whitespace-pre-line rounded-lg px-3 py-2 ${state.ok ? "bg-ok-soft text-ok" : "bg-late-soft text-late"}`}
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
      <span className="mb-1.5 block font-medium">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-sm text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-line-strong bg-white px-3 py-2.5 shadow-xs placeholder:text-muted/70 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10";
