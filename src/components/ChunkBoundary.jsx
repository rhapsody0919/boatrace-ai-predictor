import { Component } from "react";
import DataFetchError from "./DataFetchError";
import Header from "./Header";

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
    // ヘッダは各ページの中にあるので、塊が取れないと一緒に消える。App.jsx と同じ外枠で出す
    return (
      <div className="app">
        <Header />
        <div className="container">
          <main className="main-content chunk-error-page">
            <DataFetchError />
          </main>
        </div>
      </div>
    );
  }
}
