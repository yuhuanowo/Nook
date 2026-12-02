import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Room } from "@/features/room/Room";
import { SceneStage } from "@/features/scene/SceneStage";
import { RoomCode } from "@/lib/rooms/protocol";

export const metadata: Metadata = {
  title: "一起讀・Nook 窩",
  description: "朋友邀你來 Nook 一起讀書：同一個番茄鐘、同一扇窗，不用開鏡頭。",
};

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
