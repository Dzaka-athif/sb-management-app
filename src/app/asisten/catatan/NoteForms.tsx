"use client";

import { ActionForm, type FormActionFn } from "@/components/ActionForm";
import { useT } from "@/components/Lang";
import { inputCls } from "@/components/styles";

/** The forms in NotesList. Client components: their confirm question and placeholder are plain strings, so `<T>` can't be used. */
export function DeleteNote({ action, id }: { action: FormActionFn; id: string }) {
  const t = useT();
  return (
    <ActionForm
      action={action}
      submitLabel={t("Hapus", "Delete")}
      pendingLabel={t("Menghapus…", "Deleting…")}
      variant="danger"
      layout="button"
      confirmText={t("Hapus catatan ini? Asisten tidak lagi mengingatnya.", "Delete this note? The assistant will no longer remember it.")}
    >
      <input type="hidden" name="id" value={id} />
    </ActionForm>
  );
}

/** The box at the end of a group's list. `first`: the group has no notes yet. */
export function AddNote({ action, groupId, groupName, first }: { action: FormActionFn; groupId: string; groupName: string; first: boolean }) {
  const t = useT();
  return (
    <ActionForm action={action} submitLabel={t("Tambah", "Add")} pendingLabel={t("Menyimpan…", "Saving…")} variant="secondary" layout="row" resetOnSuccess>
      <input type="hidden" name="grup_id" value={groupId} />
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t(`Catatan baru untuk ${groupName}`, `New note for ${groupName}`)}</span>
        <textarea
          name="isi"
          rows={1}
          required
          placeholder={
            first
              ? t("Belum ada catatan. Tulis satu hal yang perlu selalu diingat…", "No notes yet. Write one thing to always remember…")
              : t("Tambah catatan…", "Add a note…")
          }
          className={`${inputCls} field-sizing-content h-auto min-h-11 py-2.5`}
        />
      </label>
    </ActionForm>
  );
}
