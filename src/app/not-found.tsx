import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { NotFoundView } from "./NotFoundView";

/** The words follow the room's language cookie, so this part is rendered on the server inside Suspense (the shell stays static). */
async function NotFoundBody() {
  const t = await getTranslations("notFound");
  return <NotFoundView title={t("title")} description={t("description")} home={t("home")} />;
}

/** Unknown address, or a share code / document that doesn't exist: the same dark room, not the framework's white page. */
export default function NotFound() {
  return (
    <main className="fixed inset-0 grid place-items-center overflow-y-auto bg-black px-6 text-white">
      <div className="w-full max-w-sm">
        <Suspense fallback={null}>
          <NotFoundBody />
        </Suspense>
      </div>
    </main>
  );
}
