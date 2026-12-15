import { BootPaint } from "@/features/room/BootPaint";
import { LazyRoom, LazyScene } from "@/features/room/Lazy";

export default function Home() {
  return (
    <main className="fixed inset-0 overflow-hidden bg-black">
      <LazyScene />
      <BootPaint />
      <LazyRoom />
    </main>
  );
}
