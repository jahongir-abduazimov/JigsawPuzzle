import { Suspense } from "react";
import Home from "@/components/Home";

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-bg" />}>
      <Home />
    </Suspense>
  );
}
