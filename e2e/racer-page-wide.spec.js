import { test, expect } from "./fixtures.js";

// BOA-583: 選手ページのレース一覧・平均STカード・STの推移
test.describe("選手ページの表とグラフ（BOA-583）", () => {
  test.slow();

  test("1440px: レース一覧は決まり手・単勝配当まで横スクロール無しで見え、平均STカードは全会場の値だと分かる", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/racer/4069");
    // レース一覧は6列＋節の見出し行の表（BOA-623）
    const table = page.locator(".racer-vc-race-list .rrt-table").first();
    await expect(table).toBeVisible({ timeout: 30000 });
    // 以前はページの上限 800px で表示枠 734px、表 887px（決まり手・単勝配当が枠外）
    const m = await table.evaluate((el) => {
      const w = el.closest(".rrt-wrap");
      return { sw: w.scrollWidth, cw: w.clientWidth };
    });
    expect(m.sw).toBeLessThanOrEqual(m.cw);
    // 平均STカードは絞り込みに連動しない全会場の値（「桐生での平均ST」と読まれていた）。
    // 主は公式の出走表と同じ値、注記に直近30走（BOA-815。全期間の値は出さない）
    const stCard = page
      .locator(".racer-stat-card")
      .filter({ has: page.locator("h3", { hasText: "平均ST" }) })
      .first();
    await expect(stCard.locator("h3")).toContainText("平均ST（公式）");
    // 期間・出所は本文から見出しの「?」へ移した（plan.md §14 P-20、H5 オーナー承認 12/7）
    await stCard.locator("h3 button").click();
    await expect(page.getByRole("note")).toContainText("公式の期別成績の平均ST（全会場）");
    await page.keyboard.press("Escape");
    await expect(stCard).not.toContainText("勝率と同じ期");
    await expect(stCard).toContainText("直近30走:");
    await expect(stCard.locator(".racer-stat-value")).toHaveText(/^0\.\d{2}$/);
  });

  test("STの推移はフライングの走を赤い点で残し、ツールチップに会場とR番号を出す", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // 選手4069: 2026-06-17 宮島5R・2026-09-22 児島1R の2本がF
    await page.goto("/racer/4069");
    const chart = page.locator(".racer-stat-chart").filter({
      has: page.locator("h3", { hasText: "STの推移" }),
    });
    await expect(chart).toBeVisible({ timeout: 30000 });
    // フライングの印が2つ。共通の推移の図（P-32）では線から外し、図の上の帯に F の札
    await expect(chart.locator(".trc-flag text", { hasText: "F" })).toHaveCount(
      2,
    );
    // 吹き出し: 日付だけでなく会場とR番号（1行目は「月/日 会場 R グレード」）
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.locator(".trc-hit").boundingBox();
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
    await expect(chart.locator(".trc-tip-line").first()).toHaveText(
      /^\d{1,2}\/\d{2} .+ \d{1,2}R/,
    );
  });

  test("1024px: レース名が長い選手でも、レース一覧は単勝配当まで枠に収まる（ファン評価1周目）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 });
    // 選手5250: 全角英数字の長い節名（第２０回マンスリーＢＯＡＴＲＡＣＥ杯 男女Ｗ優勝戦）で 976/958 だった
    await page.goto("/racer/5250");
    // レース一覧は6列＋節の見出し行の表（BOA-623）
    const table = page.locator(".racer-vc-race-list .rrt-table").first();
    await expect(table).toBeVisible({ timeout: 30000 });
    const m = await table.evaluate((el) => {
      const w = el.closest(".rrt-wrap");
      return { sw: w.scrollWidth, cw: w.clientWidth };
    });
    expect(m.sw).toBeLessThanOrEqual(m.cw);
  });

  test("フライングのSTは、直近10走・結果タブでも公式と同じ「F.01」（ファン評価1周目）", async ({
    page,
  }) => {
    // 2026-09-22 児島1R: 山本修一（4069）がF.01。以前は直近10走で「-」、結果タブで「F0.01」
    await page.goto("/race/2026-09-22-16-01");
    await page.locator(".race-tabs-btn", { hasText: "結果" }).click();
    await expect(
      page.locator(".rr-st-value", { hasText: /^F/ }).first(),
    ).toHaveText(/^F\.\d{2}$/, { timeout: 30000 });

    // 2026-09-30 浜名湖6R の基本情報 → 山本修一（2号艇）の直近10走に 9/22 児島1R の F が入る
    await page.goto("/race/2026-09-30-06-06");
    await page.locator(".race-tabs-btn", { hasText: "基本情報" }).click();
    await page.locator(".rbit-bar-row").nth(1).click();
    // 行は日付のリンク先（race_id）で引く。直近10走は月日だけの表（BOA-623）
    const row = page
      .locator(".rrt-table tr", {
        has: page.locator('a[href$="/race/2026-09-22-16-01"]'),
      })
      .first();
    await expect(row).toContainText("F.01", { timeout: 30000 });
  });

  test("同じ日に2走ある日でも、Fの点に乗せるとその走（会場・R・Fの深さ）が出る（ファン評価2周目）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // 選手3928: 2026-09-19 は戸田5R（0.12）と9R（F.04）の2走。以前は 9R の F の点で 5R が出た
    await page.goto("/racer/3928");
    const chart = page.locator(".racer-stat-chart").filter({
      has: page.locator("h3", { hasText: "STの推移" }),
    });
    await expect(chart).toBeVisible({ timeout: 30000 });
    await chart.scrollIntoViewIfNeeded();
    // F の走は図の上の帯の札（共通の推移の図、P-32）。札の横の位置を押すとその走の吹き出し
    const dots = chart.locator(".trc-flag", { hasText: "F" });
    // 点は取得と描画の後に出る。boundingBox は待たずに null を返す（BOA-623 で履歴の取得列が
    // 増え、録画に無い取得が本番へ素通しになって遅くなったときに落ちた）。hover() は点が
    // 見える・止まるまで待ち、描き直しで外れた要素も探し直す。点は古い順なので本番に F が
    // 増えると .last() は別の走になる。F の点を順に hover し、9/19 戸田9R の点を探す
    await expect(dots.first()).toBeVisible({ timeout: 30000 });
    const label = chart.locator(".trc-tip-line").first();
    const count = await dots.count();
    let found = false;
    for (let i = 0; i < count && !found; i += 1) {
      const fb = await dots.nth(i).boundingBox();
      const hit = await chart.locator(".trc-hit").boundingBox();
      await page.mouse.click(fb.x + fb.width / 2, hit.y + 2);
      // hover の直後は tooltip の旧ラベルを読むことがあるので、落ち着くまで待つ
      found = await expect
        .poll(() => label.textContent().catch(() => ""), { timeout: 3000 })
        .toMatch(/^9\/19 戸田 9R/)
        .then(
          () => true,
          () => false,
        );
    }
    if (!found) {
      throw new Error(
        "選手3928 の 2026-09-19 戸田9R の F の点がグラフに無い（本番データが変わった）",
      );
    }
    await expect(label).toHaveText(/^9\/19 戸田 9R/);
    await expect(chart.locator(".trc-tip")).toContainText("F.04");
  });

  test("375px: 推移グラフは直近50走に絞り、そのことを書く（ファン評価2周目）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/racer/4069");
    const chart = page.locator(".racer-stat-chart").filter({
      has: page.locator("h3", { hasText: "STの推移" }),
    });
    await expect(chart).toBeVisible({ timeout: 30000 });
    // 絞ったことは「?」の頭の「集計期間」に書く（plan.md §14、オーナー 2026-12-03）
    await chart.locator(".term-hint__button").click();
    await expect(page.locator(".term-hint__popover")).toContainText("図は直近50走だけ。点線の平均は全走");
    // 線の頂点と F の札（値の無い走）を合わせた走の数（共通の推移の図、P-32）
    const dots = await chart.evaluate(
      (root) =>
        [...root.querySelectorAll(".racer-run-series .trc-stroke")]
          .map((pl) => pl.getAttribute("points").trim().split(/\s+/).length)
          .reduce((a, b) => a + b, 0) +
        root.querySelectorAll(".racer-run-series .trc-flag").length,
    );
    expect(dots).toBeLessThanOrEqual(50);
  });

  for (const theme of ["dark", "light"]) {
    test(`${theme}: 推移グラフのツールチップと軸の目盛りは、背景とのコントラスト比 4.5 以上（ユーザー確認）`, async ({
      page,
    }) => {
      // ダークでツールチップが白地に白字になり、日付・R が読めなかった（目盛りも暗かった）
      await page.addInitScript((t) => {
        try {
          localStorage.setItem("ryujin-radar-theme", t);
        } catch {
          // 保存できなくても data-theme を直接付ける
        }
        document.documentElement.setAttribute("data-theme", t);
      }, theme);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/racer/4069");
      const chart = page.locator(".racer-stat-chart").filter({
        has: page.locator("h3", { hasText: "STの推移" }),
      });
      await expect(chart).toBeVisible({ timeout: 30000 });
      await chart.scrollIntoViewIfNeeded();
      // 共通の推移の図（P-32）の吹き出しは点を押して出す
      const box = await chart.locator(".trc-hit").boundingBox();
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
      const tip = chart.locator(".trc-tip");
      await expect(tip).toBeVisible();
      const ratios = await chart.evaluate((root) => {
        const rgb = (c) => {
          const m = c.match(/[\d.]+/g).map(Number);
          return m.slice(0, 3);
        };
        const lum = ([r, g, b]) => {
          const f = (v) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const ratio = (a, b) => {
          const [l1, l2] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
          return (l1 + 0.05) / (l2 + 0.05);
        };
        // カードの背景（透明なら親をたどる）
        const bgOf = (el) => {
          let e = el;
          while (e) {
            const c = getComputedStyle(e).backgroundColor;
            if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
            e = e.parentElement;
          }
          return "rgb(255, 255, 255)";
        };
        // 吹き出しの1行目（日付・会場・R）と2行目（艇番→進入・着順・ST）、目盛りの数字
        const tipEl = root.querySelector(".trc-tip");
        const tipBg = bgOf(tipEl);
        const lines = tipEl.querySelectorAll(".trc-tip-line");
        const label = getComputedStyle(lines[0]).color;
        const item = getComputedStyle(lines[1]).color;
        const tick = root.querySelector(".trc-tick");
        return {
          label: ratio(tipBg, label),
          item: ratio(tipBg, item),
          tick: ratio(bgOf(root), getComputedStyle(tick).fill),
        };
      });
      expect(ratios.label).toBeGreaterThanOrEqual(4.5);
      expect(ratios.item).toBeGreaterThanOrEqual(4.5);
      expect(ratios.tick).toBeGreaterThanOrEqual(4.5);
    });
  }

  test("会場×枠番で絞ったカードは、1440pxで7枚1段・768pxで4＋3枚に並び、平均STは3桁（BOA-624）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // 以前は 1440px で5枚＋2枚に割れて右に3枠分の空きが出た。平均STは 0.17（2桁）だった
    await page.goto("/racer/4069");
    await page.locator("select").first().waitFor({ timeout: 30000 });
    await page.locator("select").nth(0).selectOption({ label: "児島" });
    await page.locator("select").nth(1).selectOption({ index: 1 });
    const grid = page.locator(".racer-vc-cards-grid");
    await expect(grid).toBeVisible({ timeout: 30000 });
    const rowsOf = () =>
      grid.evaluate((g) => {
        const tops = [...g.children].map((c) =>
          Math.round(c.getBoundingClientRect().top),
        );
        return [...new Set(tops)].map(
          (t) => tops.filter((x) => x === t).length,
        );
      });
    expect(await rowsOf()).toEqual([7]);
    await expect(
      grid
        .locator(".racer-stat-card", { hasText: "平均ST" })
        .locator(".racer-stat-value"),
    ).toHaveText(/^0\.\d{3}$/);
    await page.setViewportSize({ width: 768, height: 900 });
    await expect.poll(rowsOf).toEqual([4, 3]);
    // 481〜639px で4列にしていたときは、カードが 140px を切って見出しが2行に折れた
    await page.setViewportSize({ width: 600, height: 900 });
    await expect
      .poll(() =>
        grid.evaluate((g) =>
          [...g.querySelectorAll(".racer-stat-card h3")]
            .filter(
              (h) =>
                h.getBoundingClientRect().height >
                parseFloat(getComputedStyle(h).lineHeight) * 1.5,
            )
            .map((h) => h.textContent),
        ),
      )
      .toEqual([]);
  });
});
