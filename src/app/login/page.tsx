import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Masuk admin" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <div className="rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Masuk admin</h1>
        <p className="mt-1.5 mb-6 text-muted">Khusus pengurus. Halaman ringkasan Rumah Sabilillah dapat dilihat tanpa masuk.</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
