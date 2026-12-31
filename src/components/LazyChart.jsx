/**
 * 図の部品を後から読む枠。失敗は図の枠の中だけで受ける（画面の読み直し・失敗の画面に流すとページごと消える）。
 */
import { Component, Suspense, lazy } from "react";
import InlineFetchError from "./InlineFetchError";

// 待つ上限（目安・根拠なし）
const PAGE_TIMEOUT_MS = 3000;

async function reloadIfPageArrives() {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PAGE_TIMEOUT_MS);
  try {
    const res = await fetch(window.location.href, { cache: "no-store", signal: abort.signal });
    await res.text();
    if (res.ok) window.location.reload();
  } catch {
    // 届かないだけ。失敗の表示と画面を残す
  } finally {
    clearTimeout(timer);
  }
}

export default class LazyChart extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, Chart: lazy(props.load) };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // 失敗した import を覚えるブラウザは同じ文書では取り直せないので、取れなければ画面を読み直す。
  // 圏外や弱い電波で読み直すとページごと失うので、今のページの HTML が届く時だけにする
  retry = () => {
    const { load } = this.props;
    load().then(
      () => this.setState({ failed: false, Chart: lazy(load) }),
      () => reloadIfPageArrives(),
    );
  };

  render() {
    const { failed, Chart } = this.state;
    const { load, message, height, fallback, ...props } = this.props;
    // 失敗の表示も図と同じ高さを取り、下の段を上げない
    if (failed)
      return (
        <div style={{ minHeight: height }}>
          <InlineFetchError message={message} onRetry={this.retry} />
        </div>
      );
    return (
      <Suspense fallback={fallback ?? <div style={{ minHeight: height }} />}>
        <Chart {...props} />
      </Suspense>
    );
  }
}
