"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/useAuth";
import { apiErrorCode, isNetworkError, login } from "@/services/authService";
import { Button } from "@/components/ui/button";
import { AuthShell, linkClass } from "@/components/public/auth-shell";
import { Field, Notice, Spinner, focusField } from "@/components/public/form-bits";

type Failure = "credentials" | "inactive" | "rateLimited" | "network" | "generic";

export default function SignIn() {
  const t = useTranslations("SignIn");
  const { setLogin } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [failure, setFailure] = useState<Failure | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = {
      email: /\S+@\S+\.\S+/.test(email) ? undefined : t("errors.email"),
      password: password ? undefined : t("errors.password"),
    };
    setErrors(next);
    setFailure(null);
    if (next.email || next.password) return focusField(next.email ? "email" : "password");

    setLoading(true);
    try {
      await login(email, password);
      setLogin();
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status;
      setFailure(
        isNetworkError(error) ? "network"
          : status === 403 && apiErrorCode(error) === "ORGANIZATION_INACTIVE" ? "inactive"
          : status === 401 ? "credentials"
          : status === 429 ? "rateLimited"
          : "generic",
      );
      setLoading(false);
    }
  };

  return (
    <AuthShell
      brand={t("brand")}
      footer={<>{t("noAccount")} <Link href="/sign-up" className={linkClass}>{t("signUpLink")}</Link></>}
    >
      <h1 className="mb-1 text-[22px] font-bold text-foreground">{t("title")}</h1>
      <p className="mb-5 text-muted">{t("lead")}</p>
      {failure && (
        <Notice kind={failure === "network" ? "network" : failure === "inactive" ? "info" : "error"}>
          {t(`errors.${failure}`)}
        </Notice>
      )}
      <form onSubmit={handleSubmit} noValidate>
        <Field
          id="email" type="email" autoComplete="email" label={t("email")} placeholder={t("emailPlaceholder")}
          value={email} onChange={(e) => setEmail(e.target.value)} disabled={loading} error={errors.email}
        />
        <Field
          id="password" type="password" autoComplete="current-password" label={t("password")} placeholder={t("passwordPlaceholder")}
          value={password} onChange={(e) => setPassword(e.target.value)} disabled={loading} error={errors.password}
        />
        <Button type="submit" className="h-12 w-full" disabled={loading}>
          {loading ? <><Spinner />{t("loading")}</> : t("submit")}
        </Button>
      </form>
    </AuthShell>
  );
}
