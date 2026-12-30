#!/usr/bin/env bash
# PreToolUse(Agent|Task|start_session|spawn_task): 統計や通説の判断を頼む依頼に「検証の結論の段」の決まりが入っていなければ止める。
# 決まりを知らない作り手が、過去の事実まで「合わない」「言えない」と切った（オーナーの指摘が3回、2026-12-29 に設置の了解）。
# 通す: 決まりを役の定義に持つ data-scientist・会話を引き継ぐ fork・依頼の文に「検証の結論の段」がある物。
# 「統計の注記を入れない」という SNS の決まり文句は、判断の依頼ではないので数えない（当たりの6割がこれだった）。
# 言葉で見分けるので見落としはある。厳しすぎるかの判断はしない。jq が無い・読めない入力は通す（作業を止めない）。
input=$(cat)
kind=$(jq -r '.tool_input.subagent_type // .tool_input.context // empty' <<<"$input" 2>/dev/null) || exit 0
case "$kind" in
  data-scientist|fork) exit 0 ;;
esac
prompt=$(jq -r '.tool_input | [.prompt, .background] | map(strings) | join("\n") | gsub("統計(の細かい|的な)?の?(注記|断り|脚注)"; "")' <<<"$input" 2>/dev/null) || exit 0
case "$prompt" in
  *検証の結論の段*) exit 0 ;;
  *統計*|*通説*|*セオリー*|*有意差*|*検定*) ;;
  *) exit 0 ;;
esac
jq -n '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:"統計や通説に触れる依頼に、段の決まりが入っていません。統計の判断なら data-scientist に頼むか、次の1行を依頼に足して出し直してください。\n「docs/knowledge/number-wording.md の「検証の結論の段」に従う。過去の事実（値・件数・期間）は関門を通らなくても出し、「逆だった」「差が小さい」「測っていない」を分けて書く」\n統計の判断を含まない依頼でも、この1行を足せば通ります。"}}'
exit 0
