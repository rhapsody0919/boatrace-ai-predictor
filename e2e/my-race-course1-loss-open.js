// /my のレースボードに部品「1号艇のまくられ・差され」（myRace.nige.loss）だけを置いて開く
export async function openMyCourse1Loss(page, race) {
  await gotoMyCourse1Loss(page, race);
  const card = page.getByTestId("course1-loss");
  await card.waitFor({ timeout: 40000 });
  return card;
}

/** 開くだけ（カードが出ない取得の失敗の試験に使う） */
export async function gotoMyCourse1Loss(page, race) {
  await page.addInitScript(() => {
    localStorage.setItem("boatai:cookie-consent", "rejected");
    localStorage.setItem(
      "boatai-user:layout:myRace",
      JSON.stringify({ version: 1, scene: "myRace", items: [{ card: "myRace.nige.loss" }] }),
    );
  });
  await page.goto(`/my?race=${race}`, { waitUntil: "domcontentloaded" });
}
