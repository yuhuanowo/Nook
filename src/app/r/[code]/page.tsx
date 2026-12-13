import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Room } from "@/features/room/Room";
import { SceneStage } from "@/features/scene/SceneStage";
import { RoomCode } from "@/lib/rooms/protocol";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("join");
  return { title: t("title"), description: t("description") };
}

async function JoinRoom({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!RoomCode.safeParse(code).success) notFound();
  return <Room roomCode={code} />;
}

export default function RoomPage({ params }: PageProps<"/r/[code]">) {
  return (
    <main className="fixed inset-0 overflow-hidden bg-black">
      <SceneStage />
      <Suspense>
        <JoinRoom params={params} />
      </Suspense>
    </main>
  );
}
