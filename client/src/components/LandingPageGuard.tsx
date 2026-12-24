"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/useAuth";
import { useUserStore } from "@/store/userStore";

export default function LandingPageGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const { user } = useUserStore();
  const router = useRouter();
  const t = useTranslations("Landing");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    // Só redireciona se estiver montado e autenticado
    if (mounted && isAuthenticated && user) {
      if (user.role === "admin") router.push("/backoffice-moved");
      else if (user.organization && !user.organization.enabled) router.push("/organization-disabled");
      else router.push("/dashboard");
    }
  }, [mounted, isAuthenticated, user, router]);

  // Logged in: don't flash the landing while redirecting
  if (mounted && isAuthenticated && user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface text-muted" role="status">
        <Loader2 className="mr-2 size-5 animate-spin motion-reduce:animate-none" aria-hidden />
        {t("redirecting")}
      </div>
    );
  }

  return <>{children}</>;
}
