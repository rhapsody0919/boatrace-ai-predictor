/**
 * 図の部品を後から読む枠。失敗は図の枠の中だけで受ける（画面の読み直し・失敗の画面に流すとページごと消える）。
 */
import { Component, Suspense, lazy } from "react";
import InlineFetchError from "./InlineFetchError";

export default class LazyChart extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, Chart: lazy(props.load) };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // 失敗した import を覚えるブラウザは同じ文書では取り直せないので、取れなければ画面を読み直す。
  // 圏外で読み直すとページごと失うので、そのときは枠を残す
  retry = () => {
    const { load } = this.props;
    load().then(
      () => this.setState({ failed: false, Chart: lazy(load) }),
      () => {
        if (navigator.onLine) window.location.reload();
      },
    );
  };

  render() {
    const { failed, Chart } = this.state;
    const { load, message, height, ...props } = this.props;
    if (failed)
      return <InlineFetchError message={message} onRetry={this.retry} />;
    return (
      <Suspense fallback={<div style={{ minHeight: height }} />}>
        <Chart {...props} />
      </Suspense>
    );
  }
}
