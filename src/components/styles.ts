/** Form control classes. Plain module (not "use client") so Server Components can use the strings. */
const control =
  "h-10 w-full rounded-lg border border-line-strong bg-white px-3 text-ink shadow-xs transition-colors placeholder:text-muted/60 hover:border-ink/30 focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15 disabled:bg-paper";

export const inputCls = control;

/** Native select with a custom chevron (same height and border as inputs). */
export const selectCls = `${control} appearance-none bg-[url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27%2366706c%27%3E%3Cpath%20d%3D%27M4.22%206.22a.75.75%200%200%201%201.06%200L8%208.94l2.72-2.72a.75.75%200%201%201%201.06%201.06l-3.25%203.25a.75.75%200%200%201-1.06%200L4.22%207.28a.75.75%200%200%201%200-1.06Z%27%2F%3E%3C%2Fsvg%3E")] bg-[length:1.1rem] bg-[right_0.75rem_center] bg-no-repeat pr-10`;

export const checkboxCls = "size-5 shrink-0 rounded border-line-strong accent-brand";
