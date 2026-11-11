import { LoginForm } from "./LoginForm";

export const metadata = { title: "Masuk admin" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-sm py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Masuk admin</h1>
      <p className="mt-2 mb-8 text-muted">Khusus pengurus. Halaman ringkasan dapat dilihat tanpa masuk.</p>
      <LoginForm />
    </div>
  );
}
