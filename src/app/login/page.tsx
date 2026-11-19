import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Masuk admin" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <div className="sheet p-6 sm:p-8">
        <h1 className="text-[1.9rem] leading-tight font-bold tracking-tight">Masuk admin</h1>
        <p className="mt-2 mb-6 text-ink-2">Khusus pengurus. Halaman ringkasan Rumah Sabilillah dapat dilihat tanpa masuk.</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
