import { Room } from "@/features/room/Room";
import { SceneStage } from "@/features/scene/SceneStage";

export default function Home() {
  return (
    <main className="fixed inset-0 overflow-hidden bg-black">
      <SceneStage />
      <Room />
    </main>
  );
}
