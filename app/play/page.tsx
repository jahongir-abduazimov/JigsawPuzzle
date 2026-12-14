import { Suspense } from "react";
import PuzzleGame from "@/components/PuzzleGame";

export default function PlayPage() {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 grid place-items-center bg-[#24483b] text-sm text-white/70">Yuklanmoqda…</div>
      }
    >
      <PuzzleGame />
    </Suspense>
  );
}
