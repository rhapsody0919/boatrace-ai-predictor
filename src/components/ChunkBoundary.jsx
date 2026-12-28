import { Component } from "react";
import { useTranslation } from "react-i18next";
import DataFetchError from "./DataFetchError";
import { localizePath, parseLangFromPath } from "../config/languages";

// この画面にはヘッダが無いので、トップへの出口を置く。SPA の移動でなく <a> で読み直す
function TopLink() {
  const { t } = useTranslation();
  const { lng } = parseLangFromPath(window.location.pathname);
  return (
    <p style={{ textAlign: "center" }}>
      <a href={localizePath("/", lng)} style={{ display: "inline-block", padding: "0.75rem", color: "var(--text-primary)", textDecoration: "underline" }}>
        {t("nav.logoLabel")}
      </a>
    </p>
  );
}

/**
 * 画面の塊が取れなかった時だけ、再読み込みのボタンを出す。ほかの描画の失敗は今まで通り上へ投げる。
 * resetKey（今のパス）が変わると、失敗の画面を畳んで子を描き直す
 */
export default class ChunkBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (error.name !== "ChunkLoadError") throw error;
    return (
      <>
        <DataFetchError />
        <TopLink />
      </>
    );
  }
}
