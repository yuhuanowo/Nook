import { Suspense } from "react";
import { PrintView } from "./PrintView";

/** A note, study pack or quiz laid out for paper: the browser's print dialog saves it as a PDF. */
export default function PrintPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-neutral-500">準備列印…</p>}>
      <PrintView />
    </Suspense>
  );
}
