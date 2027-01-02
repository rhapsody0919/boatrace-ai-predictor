import { StrictMode, lazy, Suspense } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import './styles/cssOrder.js'
import './styles/design-tokens.css'
import './index.css'
import './styles/indicators.css'
import { prepareUrlLocale } from './i18n'
import AppRouter from './AppRouter.jsx'
import { createAppQueryClient, refreshOnClearCache } from './config/queryClient.js'
import { onClearCache } from './services/cacheQueries.js'
import { dropArticleHead, prepareArticle, prerenderedArticleId } from './components/blog/prepareArticle.js'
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

  const root = document.getElementById('root')
  // 読みの控え（TanStack Query）はタブに1つ
  const queryClient = createAppQueryClient()
  refreshOnClearCache(queryClient, onClearCache)
  const app = (
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AppRouter />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>
  )
  const render = () => createRoot(root).render(app)
  // build の時に本文を入れた記事は、材料がそろってから引き継ぐ。そろわなければ描かず、静的な本文を残す（docs/adr/0125）
  const articleId = prerenderedArticleId(root.dataset.prerender, window.location.pathname)
  if (root.dataset.prerender && !articleId) dropArticleHead(document)
  // /en/ 等は訳が揃ってから描く（先に描くと ja の字が出る）
  const localeReady = prepareUrlLocale(window.location.pathname)
  if (articleId)
    prepareArticle(articleId).then(
      () => hydrateRoot(root, app),
      (error) => console.error('記事の材料がそろわないので静的な本文のまま出す:', error),
    )
  else if (localeReady) localeReady.finally(render)
  else render()
}
