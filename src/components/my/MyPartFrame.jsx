import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { sizeOf } from "../../pure/layoutSize.js";
import { useWideScreen } from "../../hooks/useGridDrag.js";

// 幅の選び（span の値 → 札のキー）と高さの段。PC（1200px 以上）の格子でだけ効き、ほかの幅ではメニューにも出さない
const WIDTHS = [[1, "myBoard.size.w1"], [2, "myBoard.size.w2"], [3, "myBoard.size.w3"], [4, "myBoard.size.w4"]];
const ROWS = [1, 2, 3, 4];
// 格子の1段の高さと隙間（MyDashboard.css の grid-auto-rows・--my-gap と同じ）
const ROW_PX = 160;
const GAP_PX = 12;

/** 段を決めない部品（自動）の段の数: 中身の高さを測り、段に吸着する数（ceil）にする。段を決めた部品は測らない */
function useAutoRows(ref, enabled) {
  const [rows, setRows] = useState(null);
  const wide = useWideScreen();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!wide || !enabled || !el || typeof ResizeObserver === "undefined") {
      return undefined; // 狭い幅では測らない（段の数は下で null にして残さない）
    }
    const measure = () => {
      // 枠の高さは格子が決めるので、中の子の高さの合計（題・本体）に下の余白を足して中身の高さとする
      const pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
      const h = [...el.children].reduce((sum, c) => sum + c.getBoundingClientRect().height, 0) + pad + 2;
      setRows(Math.max(1, Math.ceil((h + GAP_PX) / (ROW_PX + GAP_PX))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [ref, enabled, wide]);
  return wide && enabled ? rows : null;
}

/** 題の横の札（部品が入っている＋パネルの段の名前。直前だけ色が違う） */
function PartTag({ tag }) {
  if (!tag) return null;
  return <span className={`my-part__kind${tag.urgent ? " my-part__kind--urgent" : ""}`}>{tag.text}</span>;
}

/** 枠に付ける大きさの属性（data-span・data-rows と段の数の変数。値が無ければ付けない） */
function sizeAttrs(size, autoRows) {
  const rows = size.rows ?? autoRows;
  return {
    "data-span": size.span ?? undefined,
    "data-rows": size.rows ?? undefined,
    style: rows ? { "--my-rows": rows } : undefined,
  };
}

/** ⋯ メニューの大きさの選び（PC の格子でだけ見せる。表示は CSS） */
function SizeMenu({ size, onSize, pick, t }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="my-part__size" role="group" aria-label={t("myBoard.size.title")}>
      {/* 畳んでおく（⋯ の下端の「外す」が画面の外へ出ないように） */}
      <button type="button" role="menuitem" aria-expanded={open} className="my-part__size-toggle" onClick={() => setOpen(!open)}>
        {t("myBoard.size.title")}<span aria-hidden="true">{open ? " ▴" : " ▾"}</span>
      </button>
      {open && (
        <>
          <span className="my-part__size-label">{t("myBoard.size.width")}（{t("myBoard.size.note")}）</span>
          {WIDTHS.map(([v, key]) => (
            <button key={v} type="button" role="menuitemradio" aria-checked={(size.span ?? 2) === v}
              onClick={pick(() => onSize({ span: v === 2 ? null : v }))}>{t(key)}</button>
          ))}
          <span className="my-part__size-label">{t("myBoard.size.height")}</span>
          {ROWS.map((n) => (
            <button key={n} type="button" role="menuitemradio" aria-checked={size.rows === n}
              onClick={pick(() => onSize({ rows: n }))}>{t("myBoard.size.rows", { n })}</button>
          ))}
          <button type="button" role="menuitemradio" aria-checked={size.rows === null}
            onClick={pick(() => onSize({ rows: null }))}>{t("myBoard.size.rowsAuto")}</button>
          <span className="my-part__size-note">{t("myBoard.size.orderNote")}</span>
        </>
      )}
    </div>
  );
}

/**
 * 格子（好きな位置に置く板）の ⋯ の大きさ: 幅と高さを1列・1段ずつ。キーボードで大きさを変える手段（取っ手は指とマウスだけ、#5249 の P2）。
 * 続けて押せるようにメニューは閉じない
 */
function GridSizeMenu({ size: s, onGridSize, t }) {
  // 端では押せなくする（黙って効かないと手応えが無い、visual-designer 4b の P2）。並びは数直線の向き（－ が左）
  const maxW = Math.min(s.maxW ?? 12, 12 - s.x);
  const maxH = s.maxH ?? 16;
  // 部品ごとの上限で止まった時は理由を出す（取っ手を引いても伸びない・＋が押せない時に分かるように）。板の端や全幅（12列・16段）は部品の上限でないので出さない
  const stops = [s.maxW < 12 && s.w >= s.maxW && t("myBoard.size.maxW", { n: s.maxW }), s.maxH < 16 && s.h >= s.maxH && t("myBoard.size.maxH", { n: s.maxH })].filter(Boolean);
  const steps = [
    ["width", -1, 0, "－", s.w <= s.minW], ["width", 1, 0, "＋", s.w >= maxW],
    ["height", 0, -1, "－", s.h <= s.minH], ["height", 0, 1, "＋", s.h >= maxH],
  ];
  return (
    <div className="my-part__grid-size" role="group" aria-label={t("myBoard.size.title")}>
      <span className="my-part__size-label" aria-live="polite">
        {t("myBoard.size.width")} {s.w} / 12・{t("myBoard.size.height")} {t("myBoard.size.rows", { n: s.h })}
      </span>
      {steps.map(([axis, dw, dh, sign, off]) => (
        <button key={axis + sign} type="button" role="menuitem" disabled={off} onClick={() => onGridSize(dw, dh)}>
          {t(`myBoard.size.${axis}`)} {sign}
        </button>
      ))}
      {stops.map((text) => <span key={text} className="my-part__size-note" role="note">{text}</span>)}
    </div>
  );
}

/** 格子の部品の本体が下へあふれているか（スクロールの途中も追う。端まで送ると false） */
function useMoreBelow(ref, enabled) {
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof ResizeObserver === "undefined") return undefined;
    const check = () => setMore(el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    el.addEventListener("scroll", check, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, [ref, enabled]);
  return enabled && more;
}

/**
 * /my の部品の枠（docs/design/my-dashboard/screens.md §2・§3）。題（副題は題の下の行）・「詳しく →」・「⋯」（上へ・先頭へ・下へ・末尾へ・外す）・本体。
 * 先頭へ・末尾へは、部品が多いと上へ・下へで遠くへ運べない（38個目を先頭へ74タップ、visual-designer 2026-12-17）ため。
 * 4つは2列に並べ、メニューの高さを変えない（縦に伸ばすと画面の下の部品で「外す」がご意見のボタンに隠れた）
 * 持ち手 ⠿ のドラッグとキーは呼び手（MyDashboard）が持ち、gripProps で受ける。headExtra は見出しの右の部品ごとの操作（出走表の「行を選ぶ」）。
 * editable が false（新しい版・壊れた保存）の時は ⠿ と ⋯ を出さない（ADR-0108 決定2: 編集させない）
 */
export default function MyPartFrame({
  partKey, name, sub, detailTo, onDetail, editable, canUp, canDown, onUp, onDown, onTop, onBottom, onRemove,
  lifted, grabbed, gripProps, removeLabel, tag, children, item, onSize, headExtra, resizeProps, gridStyle, onGridSize, gridSize,
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const sectionRef = useRef(null);
  const bodyRef = useRef(null);
  const more = useMoreBelow(bodyRef, Boolean(gridStyle));

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !menuRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  const size = sizeOf(item);
  const autoRows = useAutoRows(sectionRef, Boolean(onSize) && size.rows === null);
  const pick = (fn) => () => {
    setMenuOpen(false);
    fn();
  };
  // 先頭へ・末尾へは部品が画面の外へ飛ぶので、動かした後にその部品まで送る（ファン評価 #5119 P2「消えた？」）
  const jump = (fn) => () => {
    pick(fn)();
    requestAnimationFrame(() => sectionRef.current?.scrollIntoView({ block: "center" }));
  };

  const attrs = sizeAttrs(size, autoRows);
  return (
    <section ref={sectionRef} className={`my-part${lifted ? " my-part--lifted" : ""}`} data-part-key={partKey} data-card={item?.card} aria-label={name} data-more={more || undefined}
      {...attrs} style={gridStyle ? { ...attrs.style, ...gridStyle } : attrs.style}>
      <div className="my-part__head">
        {editable && (
          <button type="button" className="my-part__grip" aria-label={t("myBoard.grip", { name })}
            aria-pressed={grabbed} {...gripProps}>⠿</button>
        )}
        <div className="my-part__title">
          <div className="my-part__name">
            <h2>{name}</h2>
            <PartTag tag={tag} />
          </div>
          {sub && <div className="my-part__sub">{sub}</div>}
        </div>
        {headExtra}
        {detailTo && (
          <Link className="my-part__more" to={detailTo} onClick={onDetail}>
            {t("myBoard.more")}
          </Link>
        )}
        {editable && (
          <div className="my-part__menu-wrap" ref={menuRef}>
            <button type="button" className="my-part__menu-btn" aria-haspopup="menu" aria-expanded={menuOpen}
              aria-label={t("myBoard.menu", { name })} onClick={() => setMenuOpen((v) => !v)}>⋯</button>
            {menuOpen && (
              <div className="my-part__menu" role="menu">
                <div className="my-part__menu-moves">
                  <button type="button" role="menuitem" disabled={!canUp} onClick={pick(onUp)}>{t("myBoard.menuUp")}</button>
                  <button type="button" role="menuitem" disabled={!canUp} onClick={jump(onTop)}>{t("myBoard.menuTop")}</button>
                  <button type="button" role="menuitem" disabled={!canDown} onClick={pick(onDown)}>{t("myBoard.menuDown")}</button>
                  <button type="button" role="menuitem" disabled={!canDown} onClick={jump(onBottom)}>{t("myBoard.menuBottom")}</button>
                </div>
                {onSize && <SizeMenu size={size} onSize={onSize} pick={pick} t={t} />}
                {onGridSize && <GridSizeMenu size={gridSize} onGridSize={onGridSize} t={t} />}
                <button type="button" role="menuitem" className="my-part__remove" onClick={pick(onRemove)}>
                  {removeLabel ?? t("myBoard.menuRemove")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="my-part__body" ref={bodyRef}>{children}</div>
      {/* 右下の取っ手（PC の格子で幅と高さを変える。表示は CSS、キーの操作は ⋯ の上へ・下へ） */}
      {resizeProps && <span className="my-part__resize" aria-hidden="true" title={t("myBoard.size.title")} data-testid="my-part-resize" {...resizeProps} />}
    </section>
  );
}
