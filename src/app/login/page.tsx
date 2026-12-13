import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Masuk admin" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <div className="sheet p-6 sm:p-8">
        <h1 className="display text-[2.4rem]">Masuk admin</h1>
        <p className="mt-2 mb-6 text-ink-2">Khusus pengurus. Penyewa tidak perlu masuk: buka link pribadi di pesan WhatsApp Anda.</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
