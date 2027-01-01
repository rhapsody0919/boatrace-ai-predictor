/**
 * 更新のお知らせの候補（site-updates-candidates.js）が、旗・静的なデータ・src/utils だけを変えた PR を拾い、お知らせ自身のデータは拾わないことを守る。
 * 旗を変えた PR には「旗の PR」の印が付くことも見る。commit の列は固定で、git も gh も呼ばない。
 */
import { pickCandidates, toMarkdown } from "./site-updates-candidates.js";

const failures = [];
const check = (name, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(`${name}: 期待 ${JSON.stringify(expected)} 実際 ${JSON.stringify(actual)}`);
  }
};

const commit = (pr, ...files) => ({
  pr,
  files,
  subject: `feat: 見本 (#${pr})`,
  date: "2027-01-01",
  deploy: null,
});
const picked = (...files) => pickCandidates([commit(1, ...files)], new Set()).length === 1;

check("旗だけの PR を拾う", picked("src/config/featureFlags.js", "e2e/x.spec.js"), true);
check("src/data だけの PR を拾う", picked("src/data/theoryCatalog.js"), true);
check("src/utils だけの PR を拾う", picked("src/utils/assistTheory.js"), true);
check("お知らせの月のファイルだけの PR は拾わない", picked("src/data/siteUpdates/2027-01.js"), false);
check(
  "お知らせのデータだけの PR は拾わない",
  picked("src/data/siteUpdates.js", "src/data/siteUpdatesRecent.js"),
  false,
);
check(
  "お知らせと一緒に画面も変えた PR は拾う",
  picked("src/data/siteUpdates/2027-01.js", "src/data/theoryCatalog.js"),
  true,
);

const line = (...files) => toMarkdown([commit(1, ...files)]);
const MARK = "【旗の PR】";
check("featureFlags.js に印", line("src/config/featureFlags.js").includes(MARK), true);
check("*Flag.js に印", line("src/config/raceBundleFlag.js").includes(MARK), true);
check("inCautionPublic.js に印", line("src/config/inCautionPublic.js").includes(MARK), true);
check("旗でない設定には印なし", line("src/config/venueRules.js").includes(MARK), false);

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("OK: 更新のお知らせの候補の拾い方と旗の印");
