"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LockIcon } from "@/components/Icons";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password.trim() || loading) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };

      if (!response.ok) {
        setError(data.error || "Autentikasi gagal. Periksa kembali password admin.");
        setLoading(false);
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setError("Tidak dapat menghubungi server autentikasi. Periksa koneksi jaringan.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col justify-between bg-[#09090B] text-[#F4F4F6] px-4 py-6 sm:px-6">
      <header className="w-full max-w-md mx-auto flex items-center justify-between border-b border-[#2A2A32] pb-4">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-sm text-[#9494A1]">/go</span>
          <span className="text-base font-semibold tracking-tight text-[#F4F4F6]">
            LinkedMe
          </span>
        </div>
        <span className="font-mono text-xs text-[#9494A1]">akses privat</span>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="w-full max-w-md mx-auto my-auto py-10"
      >
        <section className="rounded-lg border border-[#2A2A32] bg-[#111115] p-6 sm:p-8">
          <div className="flex items-center gap-2.5 mb-3">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded border border-[#636370] bg-[#18181E] text-[#F4F4F6]">
              <LockIcon className="w-4 h-4" />
            </span>
            <h1 className="text-xl font-semibold tracking-tight text-[#F4F4F6]">
              Masuk ke Direktori LinkedMe
            </h1>
          </div>

          <p className="text-sm text-[#BDBDC7] leading-relaxed mb-6">
            Masukkan password admin pemilik untuk mengakses pengelola bookmark proyek, shortlink pribadi, dan pengecekan status URL.
          </p>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="admin-password"
                  className="text-sm font-medium text-[#F4F4F6]"
                >
                  Password Admin
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="min-h-11 px-2 -my-2 text-xs font-mono text-[#BDBDC7] hover:text-[#F4F4F6] rounded"
                >
                  {showPassword ? "Sembunyikan" : "Tampilkan"}
                </button>
              </div>
              <input
                id="admin-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={error ? "true" : "false"}
                aria-describedby={error ? "login-error" : undefined}
                placeholder="Masukkan ADMIN_PASSWORD..."
                className="w-full min-h-11 rounded-md border border-[#636370] bg-[#18181E] px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder:text-[#9494A1] hover:border-[#9494A1]"
              />
            </div>

            {error && (
              <div
                id="login-error"
                role="alert"
                className="rounded-md border border-[#EF4444] bg-[#2A0E11] px-3.5 py-3 text-sm text-[#FCA5A5] leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !password.trim()}
              className="w-full min-h-11 rounded-md bg-[#F4F4F6] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-white active:bg-[#D4D4DC] disabled:bg-[#2A2A32] disabled:text-[#9494A1] transition-colors"
            >
              {loading ? "Memverifikasi sesi..." : "Buka Dashboard"}
            </button>
          </form>
        </section>
      </main>

      <footer className="w-full max-w-md mx-auto border-t border-[#2A2A32] pt-4 flex items-center justify-between text-xs text-[#9494A1]">
        <span>HTTP-only HMAC session</span>
        <span className="font-mono">Upstash Redis</span>
      </footer>
    </div>
  );
}
