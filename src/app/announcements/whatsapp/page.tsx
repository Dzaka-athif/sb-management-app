import { Suspense } from "react";
import { T } from "@/components/Lang";
import { PageTitle, Skeleton } from "@/components/ui";
import { WhatsAppConsole } from "@/components/whatsapp/WhatsAppConsole";

export const metadata = { title: "WhatsApp" };

export default function PiketWhatsAppPage() {
  return (
    <>
      <PageTitle sub={
          <T
            id="Bot pengingat: pesan pribadi ke petugas, khotib dan muadzin, dan pengumuman ke grup."
            en="Reminder bot: private messages to people on duty, the khotib and the muadzin, and announcements to the group."
          />
        }>WhatsApp</PageTitle>
      <Suspense fallback={<Skeleton rows={6} />}>
        <WhatsAppConsole section="piket" />
      </Suspense>
    </>
  );
}
