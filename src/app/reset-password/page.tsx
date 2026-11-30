import { Suspense } from "react";
import { ResetPasswordForm } from "@/modules/auth/components/reset-password-form";

export const metadata = {
  title: "Nova senha | Adega GS",
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#101114] px-6 text-white">
          <p className="text-sm text-gray-400">Carregando...</p>
        </main>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
