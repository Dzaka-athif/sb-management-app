import { LoginForm } from "./LoginForm";

export const metadata = { title: "Masuk admin" };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-1 text-2xl font-bold">Masuk admin</h1>
      <p className="mb-4 text-muted">Khusus pengurus. Halaman ringkasan dapat dilihat tanpa masuk.</p>
      <LoginForm />
    </div>
  );
}
