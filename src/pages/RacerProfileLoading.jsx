import { useMinWidth } from "../hooks/useMinWidth";
import { useRootClass } from "../hooks/useRootClass";

// 読み込み中も、読み終わりの本体と同じ幅・同じ高さの場所を取る（PC の CLS。#4798 と同じ型）。
// 1440px 以上は見出しの幅の印（RacerProfileLoaded の左の面と同じ body.racer-pc-header）を先に付け、
// 読み終わりに見出しとページの幅が 1100px → 広い幅に変わって跳ねないようにする。高さは RacerProfile.css の
// .racer-profile-loading-box が画面の高さまで取り、読み終わりに伸びた分を跳ねとして数えさせない
export default function RacerProfileLoading({ racerId }) {
  useRootClass("body", "racer-pc-header", useMinWidth(1440));
  return (
    <div className="racer-profile-loading-box">
      <p className="racer-profile-loading">登録番号{racerId}の選手を読み込み中...</p>
    </div>
  );
}
