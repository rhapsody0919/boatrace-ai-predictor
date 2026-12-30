import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './styles/cssOrder.js'
import './styles/design-tokens.css'
import './index.css'
import './styles/indicators.css'
import { prepareUrlLocale } from './i18n'
import AppRouter from './AppRouter.jsx'
import { installOnePendingPush } from './components/onePendingPush.js'
import { initTrackingIfConsented, recordFirstDay, recordMyArm, recordPerfTiming } from './utils/analytics'
import { pageViewPath } from './utils/raceUrlState'

// 完全版 f01 の撮影用の頁（docs/design/f01-stable-capture/）。ビルドの旗 VITE_SNS_CAPTURE=1 のときだけ
// （f01-capture.mjs がローカルの dev サーバーに付ける）。旗の無い本番のビルドでは、この分岐と頁のコードが消える
const snsCapture =
  import.meta.env.VITE_SNS_CAPTURE === '1' && window.location.pathname.startsWith('/sns-capture/')

if (snsCapture) {
  const F01Capture = lazy(() => import('./snsCapture/F01Capture.jsx'))
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Suspense fallback={null}>
        <F01Capture />
      </Suspense>
    </StrictMode>,
  )
} else {
  // 速さの計測（起動までの時間と LCP）。値を持つだけで、送るのは同意の後
  recordPerfTiming(import.meta.url, pageViewPath(window.location.pathname, window.location.search));
  // 初めて来た日を端末に書く（同意に依らない・送らない）。画面が印を書く前に呼ぶ（src/pure/returnReason.js）
  recordFirstDay();
  // ヘッダの出し分けの組を決める（公開の後だけ。同意に依らない・送らない。src/pure/myArm.js）
  recordMyArm();
  // 同意済みの場合のみGA+AdSenseを初期化
  initTrackingIfConsented();

  installOnePendingPush();

  const render = () =>
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <BrowserRouter>
          <AppRouter />
        </BrowserRouter>
      </StrictMode>,
    )
  // /en/ 等は訳が揃ってから描く（先に描くと ja の字が出る）
  const localeReady = prepareUrlLocale(window.location.pathname)
  if (localeReady) localeReady.finally(render)
  else render()
}
