import { SceneCanvas } from "@/features/scene/SceneCanvas";
import { Shell } from "@/features/shell/Shell";

export default function Home() {
  return (
    <main className="fixed inset-0 overflow-hidden">
      <div
        id="scene-slot"
        className="absolute inset-0"
        style={{ background: "linear-gradient(180deg, #0b1020 0%, #141b3a 45%, #2a2347 80%, #3a2a3f 100%)" }}
      >
        <SceneCanvas />
      </div>
      <Shell />
    </main>
  );
}
