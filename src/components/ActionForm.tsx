"use client";

import { useActionState, type ReactNode } from "react";
import { T, useT } from "./Lang";
import { buttonCls } from "./ui";

export interface ActionState {
  ok: boolean;
  message: string;
}

export type FormActionFn = (prev: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * A form bound to a Server Action that returns { ok, message }. Shows the
 * message and disables the button while pending.
 *
 * layout="footer": a full form in a card. The fields come first, then a footer
 *   bar (hairline on top) with the result message on the left and the button on
 *   the right. Use inside <FormCard>.
 * layout="row": one control and the button side by side (e.g. a select and "Sambungkan").
 * layout="inline" (default): a small form whose button sits right after the fields.
 */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel,
  variant = "primary",
  confirmText,
  className = "",
  resetOnSuccess = false,
  keepOnError = false,
  resultOnly = false,
  layout = "inline",
  secondary,
  id,
}: {
  action: FormActionFn;
  children?: ReactNode;
  submitLabel: ReactNode;
  /** Default "Menyimpan…". */
  pendingLabel?: ReactNode;
  variant?: "primary" | "danger" | "secondary";
  confirmText?: string;
  className?: string;
  resetOnSuccess?: boolean;
  /** React clears a form after its action, also when the action refused it. This keeps what was typed or ticked. */
  keepOnError?: boolean;
  /** Nothing left to send: show only the last result. Keep the form mounted with this, or its success message goes with it. */
  resultOnly?: boolean;
  /** "button": only hidden inputs as children, so the button sits flush (e.g. in a row of buttons). */
  layout?: "inline" | "footer" | "button" | "row";
  /** Extra control shown left of the submit button in the footer (e.g. a cancel link). */
  secondary?: ReactNode;
  /** Lets a submit button elsewhere on the page (form="…") send this form. */
  id?: string;
}) {
  const t = useT();
  const [state, formAction, pending] = useActionState(action, { ok: true, message: "" });
  const message = state.message ? (
    <p
      role="status"
      className={`whitespace-pre-line wrap-anywhere rounded-md px-3 py-2 text-[0.95rem] ${state.ok ? "bg-ok-soft text-ok-ink" : "bg-late-soft text-late-ink"}`}
    >
      {state.message}
    </p>
  ) : null;
  const button = (
    <button type="submit" disabled={pending} className={buttonCls(variant)}>
      {pending ? (pendingLabel ?? t("Menyimpan…", "Saving…")) : submitLabel}
    </button>
  );

  if (resultOnly) return message;

  return (
    <form
      id={id}
      action={formAction}
      className={className}
      key={resetOnSuccess && state.ok && state.message ? state.message : undefined}
      onReset={(e) => {
        if (keepOnError && !state.ok) e.preventDefault();
      }}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {layout === "footer" ? (
        <>
          <div className="p-4 sm:p-6">{children}</div>
          <div className="flex flex-col-reverse gap-3 rounded-b-xl border-t border-line bg-well/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0 flex-1">{message}</div>
            <div className="flex shrink-0 items-center justify-end gap-2">
              {secondary}
              {button}
            </div>
          </div>
        </>
      ) : layout === "row" ? (
        <>
          <div className="flex items-start gap-2">
            {children}
            <div className="shrink-0">{button}</div>
          </div>
          {message ? <div className="mt-2">{message}</div> : null}
        </>
      ) : (
        <>
          {children}
          <div className={children && layout !== "button" ? "mt-4" : ""}>{button}</div>
          {message ? <div className="mt-3">{message}</div> : null}
        </>
      )}
    </form>
  );
}

export function Field({
  label,
  hint,
  children,
  optional = false,
  className = "",
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  optional?: boolean;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="font-medium text-ink">{label}</span>
        {optional ? <span className="text-sm text-muted"><T id="opsional" en="optional" /></span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1.5 block text-sm leading-snug text-muted">{hint}</span> : null}
    </label>
  );
}

/** A labelled group of fields inside a form: heading + description on the left, fields on the right (wide screens). */
export function FieldGroup({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className="grid gap-4 border-t border-line py-6 first:border-t-0 first:pt-0 last:pb-0 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
      <div>
        <legend className="font-semibold text-ink">{title}</legend>
        {description ? <p className="mt-1 text-sm leading-snug text-muted">{description}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/**
 * Catalyst-style form row: bold label and grey hint on the left, the control on
 * the right (stacked on phones). The whole row is a <label>, so tapping the text
 * focuses the control. Don't put a second label (e.g. a checkbox) inside.
 */
export function RowField({
  label,
  hint,
  optional = false,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-2 py-5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
      <span>
        <span className="block font-medium text-ink">
          {label}
          {optional ? <span className="ml-2 text-sm font-normal text-muted"><T id="opsional" en="optional" /></span> : null}
        </span>
        {hint ? <span className="mt-0.5 block text-sm leading-snug text-muted">{hint}</span> : null}
      </span>
      <span className="block min-w-0">{children}</span>
    </label>
  );
}

/** A titled run of RowFields, separated from the next section by a rule. */
export function RowSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-6 first:border-t-0 first:pt-0 [&+section]:mt-6">
      <h3 className="mb-4 text-sm font-semibold tracking-wide text-muted uppercase">{title}</h3>
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}
