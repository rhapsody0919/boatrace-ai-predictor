/** /api/page-html/top（配線しない。docs/design/raw-html-body/design.md §12.2）。中身は api/_lib/pageHtml.js */
import { createPageHtmlHandler } from "../_lib/pageHtml.js";

export const config = { maxDuration: 15 };

export default createPageHtmlHandler("top");
