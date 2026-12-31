/**
 * レース詳細の6艇の表を、表の中でスクロールさせずページと一緒に流す（オーナー 2026-12-31）。表を包む要素の ref に渡す。
 * 横に収まる幅では表の箱の overflow を外し（箱が残ると sticky がページに効かない）、艇番の行をサイトのヘッダーの下に貼り付ける。
 * 収まらない幅は今までの表の中のスクロール（高さの上限を含む）を残す。/my など、レース詳細の外の表は変えない
 */
export function stickyTableHead(root) {
  if (!root?.closest(".race-detail-page-v2") || typeof ResizeObserver === "undefined")
    return undefined;
  const wrap = root.matches(".drt-table-wrapper")
    ? root
    : root.querySelector(".drt-table-wrapper");
  const table = wrap?.querySelector("table");
  if (!table) return undefined;
  // レース詳細の印。行見出しを短くする CSS はこの印で掛ける（測る前に付ける）
  wrap.dataset.pageScroll = "";
  const header = document.querySelector(".app-header");
  // 名前の段（2段目）が隠れた後は、艇番の横に姓を出す（DataRaceTable.css の drt-head-stuck）
  const markStuck = () => {
    const [boatRow, nameRow] = table.tHead.rows;
    const under = (header?.offsetHeight ?? 0) + boatRow.offsetHeight;
    // 出走表の姓は名前の段から写す（直前情報の表は段が無いので部品が data-surname を持つ）
    [...(nameRow?.cells ?? [])].forEach((cell, i) => {
      const surname = cell.querySelector(".drt-name-part")?.textContent;
      const th = boatRow.cells[i];
      [th, th.querySelector("button")].forEach((el) => {
        if (surname && el) el.dataset.surname = surname;
      });
    });
    const body = nameRow ?? table.tBodies[0];
    const edge = nameRow ? body.getBoundingClientRect().bottom : body.getBoundingClientRect().top;
    // 横に収まらず貼り付けていない表では出さない
    table.classList.toggle("drt-head-stuck", wrap.hasAttribute("data-page-head") && edge < under);
  };
  const measure = () => {
    // ヘッダーは流すと低くなる（Header.jsx の compressed）ので、高さは測る
    wrap.style.setProperty("--drt-head-top", `${header?.offsetHeight ?? 0}px`);
    wrap.toggleAttribute("data-page-head", table.offsetWidth <= wrap.clientWidth + 1);
    markStuck();
  };
  const observer = new ResizeObserver(measure);
  // ヘッダーは余白だけ変わることがあるので border-box で見る（content-box だと 1440px で 20px 空いた）
  [header, wrap, table].filter(Boolean).forEach((el) => observer.observe(el, { box: "border-box" }));
  window.addEventListener("scroll", markStuck, { passive: true });
  return () => {
    observer.disconnect();
    window.removeEventListener("scroll", markStuck);
  };
}
