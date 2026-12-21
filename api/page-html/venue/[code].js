/** /api/page-html/venue/{1〜24}（配線しない。会場コードはパスの末尾。docs/design/raw-html-body/design.md §12.2）。中身は api/_lib/pageHtml.js */
import { createPageHtmlHandler } from "../../_lib/pageHtml.js";

export const config = { maxDuration: 15 };

export default createPageHtmlHandler("venue");
