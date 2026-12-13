import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminConsole } from "@/features/admin/console/AdminConsole";
import { requireAdmin } from "./_auth";

export const metadata: Metadata = { title: "管理後台 · 窩 Nook", robots: { index: false, follow: false } };

/** Anyone who isn't an admin sees a plain 404: the console doesn't admit it exists. */
async function Gate({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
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
