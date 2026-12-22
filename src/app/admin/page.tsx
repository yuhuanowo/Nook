import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { AdminConsole } from "@/features/admin/console/AdminConsole";
import { requireAdmin } from "./_auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** Anyone who isn't an admin sees a plain 404: the console doesn't admit it exists. */
async function Gate({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
  // request time, always: without this the check ran at build (no DATABASE_URL there), decided
  // "not an admin" and the 404 was baked into the static page
  await connection();
  const admin = await requireAdmin();
  if (!admin) notFound();
  const s = (await searchParams).s;
  return <AdminConsole admin={{ name: admin.name, email: admin.email }} initial={typeof s === "string" ? s : null} />;
}

export default function AdminPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-background" />}>
      <Gate searchParams={searchParams} />
    </Suspense>
  );
}
