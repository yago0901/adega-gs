import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { LoginForm } from "@/modules/auth/components/login-form";
import { resolvePostLoginPath } from "@/modules/auth/post-login";

function LoginFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#101114] px-6 text-white">
      <p className="text-sm text-gray-400">Carregando...</p>
    </main>
  );
}

async function HomeContent() {
  await connection();
  const destination = await resolvePostLoginPath();

  if (destination !== "/") {
    redirect(destination);
  }

  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm />
    </Suspense>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <HomeContent />
    </Suspense>
  );
}
