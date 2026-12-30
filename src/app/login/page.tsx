import { Suspense } from "react";
import { T } from "@/components/Lang";
import { pageTitle } from "@/lib/i18n/server";
import { LoginForm } from "./LoginForm";

export const generateMetadata = () => pageTitle("Masuk admin", "Admin log in");

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <div className="sheet p-6 sm:p-8">
        <h1 className="display text-[2.4rem]"><T id="Masuk admin" en="Admin log in" /></h1>
        <p className="mt-2 mb-6 text-ink-2"><T
            id="Khusus pengurus. Penyewa tidak perlu masuk: buka link pribadi di pesan WhatsApp Anda."
            en="For the committee only. Renters don't need to log in: open the private link in your WhatsApp messages."
          /></p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
