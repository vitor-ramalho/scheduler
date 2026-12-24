"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CircleCheck, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { apiErrorCode, isNetworkError, register } from "@/services/authService";
import { Button } from "@/components/ui/button";
import { AuthShell, LegalLinks, linkClass } from "@/components/public/auth-shell";
import { Field, Notice, Spinner, focusField } from "@/components/public/form-bits";
import { SALES_WHATSAPP_URL } from "@/config/support";
import { isValidTaxId } from "@/lib/tax-id";

const FIELDS = ["firstName", "lastName", "email", "password", "organizationName", "organizationIdentifier", "organizationPhone", "organizationEmail"] as const;
type FieldName = (typeof FIELDS)[number];
type Values = Record<FieldName, string>;
type Errors = Partial<Record<FieldName, string>>;
const EMAIL = /\S+@\S+\.\S+/;
const EMPTY = Object.fromEntries(FIELDS.map((f) => [f, ""])) as Values;

export default function SignUp() {
  const t = useTranslations("SignUp");
  const done = useTranslations("SignUpDone");
  const [values, setValues] = useState<Values>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<"fixField" | "network" | "rateLimited" | "generic" | null>(null);
  const [registeredOrg, setRegisteredOrg] = useState<string | null>(null);

  const set = (name: FieldName) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value }));

  const validate = (): Errors => {
    const e: Errors = {};
    for (const f of FIELDS) if (!values[f].trim()) e[f] = t(`errors.${f}`);
    if (values.email.trim() && !EMAIL.test(values.email)) e.email = t("errors.email");
    if (values.organizationEmail.trim() && !EMAIL.test(values.organizationEmail)) e.organizationEmail = t("errors.organizationEmail");
    if (values.password.length < 8) e.password = t("errors.password");
    if (values.organizationIdentifier.trim() && !isValidTaxId(values.organizationIdentifier)) e.organizationIdentifier = t("errors.organizationIdentifierInvalid");
    return e;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const found = validate();
    setErrors(found);
    setNotice(null);
    if (Object.keys(found).length) return focusField(FIELDS.find((f) => found[f]));

    setLoading(true);
    try {
      const result = await register(values);
      setRegisteredOrg(result.organization.name);
    } catch (error) {
      const code = apiErrorCode(error);
      if (code === "EMAIL_IN_USE") {
        setErrors({ email: t("errors.emailInUse") });
        setNotice("fixField");
        focusField("email");
      } else if (code === "ORGANIZATION_NAME_IN_USE") {
        setErrors({ organizationName: t("errors.organizationNameInUse") });
        setNotice("fixField");
        focusField("organizationName");
      } else {
        const status = (error as { response?: { status?: number } }).response?.status;
        setNotice(isNetworkError(error) ? "network" : status === 429 ? "rateLimited" : "generic");
      }
    } finally {
      setLoading(false);
    }
  };

  if (registeredOrg !== null) {
    return (
      <AuthShell brand={t("brand")}>
        <div className="text-center">
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-primary-tint-strong text-primary-hover">
            <CircleCheck className="size-7" aria-hidden />
          </div>
          <h1 className="mb-2 text-[22px] font-bold text-foreground">{done("title")}</h1>
          <p className="mb-6 text-muted">{done("description", { organization: registeredOrg })}</p>
          <Button asChild className="h-12 w-full"><Link href="/sign-in">{done("signIn")}</Link></Button>
          <Button asChild variant="outline" className="mt-2.5 h-12 w-full">
            <a href={SALES_WHATSAPP_URL} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 size-4" aria-hidden />{done("whatsapp")}</a>
          </Button>
          <Button asChild variant="ghost" className="mt-2.5 h-12 w-full"><Link href="/">{done("home")}</Link></Button>
        </div>
      </AuthShell>
    );
  }

  const field = (name: FieldName, extra: Partial<React.ComponentProps<typeof Field>> = {}) => (
    <Field
      id={name} label={t(name)} placeholder={t(`${name}Placeholder`)}
      value={values[name]} onChange={set(name)} disabled={loading} error={errors[name]} {...extra}
    />
  );
  const group = "mb-3 mt-5 border-t border-border pt-4 text-xs font-semibold uppercase tracking-wider text-muted";

  return (
    <AuthShell
      brand={t("brand")}
      footer={<>
        {t("alreadyHaveAccount")} <Link href="/sign-in" className={linkClass}>{t("signInLink")}</Link>
        <div className="flex justify-center gap-4"><LegalLinks className="inline-flex min-h-12 items-center hover:text-foreground" /></div>
      </>}
    >
      <h1 className="mb-1 text-[22px] font-bold text-foreground">{t("title")}</h1>
      <p className="mb-5 text-muted">{t("lead")}</p>
      {notice && <Notice kind={notice === "network" ? "network" : "error"}>{t(`errors.${notice}`)}</Notice>}
      <form onSubmit={handleSubmit} noValidate>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">{t("groups.user")}</h2>
        <div className="grid gap-x-3 sm:grid-cols-2">
          {field("firstName", { autoComplete: "given-name" })}
          {field("lastName", { autoComplete: "family-name" })}
        </div>
        {field("email", { type: "email", autoComplete: "email" })}
        {field("password", { type: "password", autoComplete: "new-password", hint: t("passwordHint") })}
        <h2 className={group}>{t("groups.organization")}</h2>
        {field("organizationName", { autoComplete: "organization" })}
        {field("organizationIdentifier", { inputMode: "numeric" })}
        {field("organizationPhone", { type: "tel", autoComplete: "tel" })}
        {field("organizationEmail", { type: "email" })}
        <Button type="submit" className="h-12 w-full" disabled={loading}>
          {loading ? <><Spinner />{t("loading")}</> : t("submit")}
        </Button>
      </form>
    </AuthShell>
  );
}
