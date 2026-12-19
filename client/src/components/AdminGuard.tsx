"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUserStore } from "@/store/userStore";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";

export default function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user } = useUserStore();
  const router = useRouter();
  const t = useTranslations("Common");

  useEffect(() => {
    
    // Se não há usuário, redirecionar para login
    if (!user) {
      router.push("/sign-in");
      return;
    }

    // Se não é admin, redirecionar para dashboard (case-insensitive)
    if (user.role?.toUpperCase() !== 'ADMIN') {
      router.push("/dashboard");
      return;
    }
  }, [user, router]);

  // Loading enquanto verifica
  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Se não é admin, não mostrar nada (será redirecionado)
  if (user.role?.toUpperCase() !== 'ADMIN') {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-danger">{t("accessDenied")}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}