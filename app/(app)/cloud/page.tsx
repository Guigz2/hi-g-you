import { Suspense } from "react";
import DriveView from "@/components/cloud/DriveView";

export default function CloudPage() {
  return (
    <Suspense fallback={<p className="px-8 py-8 text-sm text-budget-muted">Chargement…</p>}>
      <DriveView />
    </Suspense>
  );
}
