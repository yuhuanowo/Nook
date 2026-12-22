import { apiMessage } from "@/i18n/errors";
import type { Lang } from "@/i18n/lang";
import { MAX_FILE, MAX_TOTAL } from "@/lib/study/extract";
import { LibraryError } from "@/lib/study/library";

const MB = 1024 * 1024;

/** A library refusal (its `code`) in the student's language, from the `api.study` catalogue. */
export function libraryText(lang: Lang, e: LibraryError): string {
  switch (e.code) {
    case "unsupported":
      return apiMessage(lang, "study.unsupported");
    case "too-big":
      return apiMessage(lang, "study.tooBig", { max: MAX_FILE / MB });
    case "full":
      return apiMessage(lang, "study.full", { max: MAX_TOTAL / MB });
    case "no-asr":
      return apiMessage(lang, "study.noAsr");
    default:
      return apiMessage(lang, "study.fileNotFound");
  }
}
