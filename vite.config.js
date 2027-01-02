import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { buildImageDimensions } from './scripts/lib/blogImageDimensions.js'
import { e2eCoverageBuildPlugins } from './scripts/lib/e2eCoverageBuild.js'
import { shellVersionTags } from './src/pure/shellVersion.js'
import { localeChunks, localePreloadTags } from './src/pure/localePreload.js'
import { articleChunks, articlePreloadTags, pagePreloadTags, pageTable, racePredictionsPreloadTag } from './src/pure/articlePreload.js'

// 開発サーバーにはVercelのEdge Function(api/)が無く、/api/*がindex.htmlを返してJSON解析に
// 失敗し、フロントが本番では使われないフォールバック(Supabase直接クエリ)へ落ちていた。
// そのままだとローカル・e2eが本番と別の経路を通り、RPCとフォールバックの差分(BOA-304の
// weather等)を検知できず、重い直接クエリでe2eもタイムアウトしやすい(BOA-355)。
// 読み取り専用のAPIだけ本番へ転送し、開発・e2eも本番と同じ経路にする。
// admin/cron/sns-hub等の書き込み系は転送しない。未適用のapi/やRPCの変更を試す場合は
// API_PROXY_TARGET= (空文字)でプロキシを無効化する
const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'https://www.boat-ai.jp'
const READ_ONLY_API = '^/api/(predictions|races|accuracy|race-history|outcome-distribution|analogy|odds)(/|$|\\?)'

// ブログ画像の実寸の表を、ビルド・開発サーバーの起動時に画像のヘッダーから作って画面へ渡す（BOA-908）。
// 記事の PR が寸法の表を直さずに済むように。読めない JPEG があればビルドを落とす（scripts/lib/blogImageDimensions.js）
const BLOG_IMAGE_DIMENSIONS_ID = 'virtual:blog-image-dimensions'
function blogImageDimensionsPlugin() {
  return {
    name: 'blog-image-dimensions',
    resolveId(id) {
      return id === BLOG_IMAGE_DIMENSIONS_ID ? '\0' + BLOG_IMAGE_DIMENSIONS_ID : undefined
    },
    load(id) {
      if (id !== '\0' + BLOG_IMAGE_DIMENSIONS_ID) return undefined
      const dims = buildImageDimensions('public/images/blog', '/images/blog/')
      return `export default ${JSON.stringify(dims)}`
    },
  }
}

// index.html に配備の ID を入れる。/index.html を HTTP で取るサーバー側が、自分の版の外枠かを照らす（src/pure/shellVersion.js）
const shellVersionPlugin = {
  name: 'shell-version',
  transformIndexHtml: () => shellVersionTags(process.env),
}

// /en/ 等を直に開いた時は、訳の塊を本体と同時に取り始める（src/pure/localePreload.js）。dev は束が無いので何も入らない
const localePreloadPlugin = {
  name: 'locale-preload',
  transformIndexHtml: (_html, { bundle }) => localePreloadTags(localeChunks(bundle)),
}

// 記事と分けた画面を直に開いた時は、その塊を本体と同時に取り始める（src/pure/articlePreload.js）
const articlePreloadPlugin = {
  name: 'article-preload',
  transformIndexHtml: (_html, { bundle }) => [
    ...articlePreloadTags(articleChunks(bundle)),
    ...pagePreloadTags(pageTable(bundle)),
    // 束がある時（build）だけ。dev には入れない
    ...(bundle ? [racePredictionsPreloadTag()] : []),
  ],
}

// 会場の SSR の束（`vite build --ssr src/venueSsr/…`、docs/adr/0126）だけの設定。記事の --ssr の build には当てない。依存も束に入れて自己完結にし、public は写さない。画面の build は変えない
const venueSsrBuildPlugin = {
  name: 'venue-ssr-build',
  config: ({ build }) =>
    String(build?.ssr).startsWith('src/venueSsr/')
      ? {
          ssr: { noExternal: true },
          build: { copyPublicDir: false, rollupOptions: { output: { entryFileNames: 'venue.mjs', chunkFileNames: 'assets/[name]-[hash].mjs' } } },
        }
      : undefined,
}

// https://vite.dev/config/
export default defineConfig({
  // 網羅のビルド（E2E_SOURCEMAP=1 の build:e2e）だけ、訳のキーと CSS の境の印を記録する（docs/design/e2e-selected-scope/design.md 8章）
  plugins: [
    react(),
    shellVersionPlugin,
    localePreloadPlugin,
    articlePreloadPlugin,
    blogImageDimensionsPlugin(),
    venueSsrBuildPlugin,
    ...(process.env.E2E_SOURCEMAP === '1' ? e2eCoverageBuildPlugins() : []),
  ],
  base: '/', // Vercel用（カスタムドメイン boat-ai.jp）
  build: {
    outDir: 'dist',
    // CSS は1本にする（画面を塊に分けても、同じ詳細度の勝敗を決める順を src/styles/cssOrder.js のまま保つ）
    cssCodeSplit: false,
    // data/races.json を dist にコピー
    rollupOptions: {
      input: {
        main: './index.html'
      },
      output: {
        // 1本にすると名が style-*.css になる。選手の写しは main-*.css を探す（scripts/lib/racerSnapshotPlan.js の mainAssetsOf）
        assetFileNames: (asset) =>
          asset.names?.includes('style.css') ? 'assets/main-[hash][extname]' : 'assets/[name]-[hash][extname]',
      }
    }
  },
  publicDir: 'public',
  server: {
    proxy: apiProxyTarget
      ? { [READ_ONLY_API]: { target: apiProxyTarget, changeOrigin: true } }
      : undefined
  }
})
