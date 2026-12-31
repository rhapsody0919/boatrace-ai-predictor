import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useParams, useLocation } from "react-router-dom";
import {
  getPostById,
  getRelatedPosts,
  getRelatedPostsForLang,
  isBlogLangAvailable,
  getBlogOverride,
  getBlogMdSuffix,
} from "../data/blogPosts";
import { parseLangFromPath, localizePath } from "../config/languages";
import Header from "../components/Header";
import { blogSearchExclusion } from "../config/blogSearchExclusions.js";
import { useRobotsMeta } from "../hooks/useRobotsMeta";
import { useSocialMeta } from "../hooks/useSocialMeta";
import { extractFaqItems } from "../utils/blogFaqSchema";
// ビルドの時に画像のヘッダーから作る実寸の表（vite.config.js の仮想モジュール、BOA-908）
import BLOG_IMAGE_DIMENSIONS from "virtual:blog-image-dimensions";
import "./BlogPost.css";
import { errorMessageOf } from "../utils/errorMessage.js";
import ArticlePlain from "../components/blog/ArticlePlain";
import { loadBlogCharts } from "../utils/blogChartLoader.js";
import {
  ArticleHeadMeta,
  LoadingView,
  ErrorView,
  BackToTopButton,
  PostHeader,
  TocSection,
  SideToc,
  RelatedPostsSection,
  PostCta,
  SeeInstead,
} from "./BlogPostParts.jsx";

const UI_TEXT = {
  ja: {
    plainNotice: "表や画像を読み込めませんでした。文章だけを表示しています。",
    brandName: "龍神レーダー",
    backToBlog: "← ブログ一覧に戻る",
    backHref: "/blog",
    loading: "記事を読み込み中...",
    errorTitle: "エラー",
    notFound: "記事が見つかりません",
    loadError: "記事の読み込みに失敗しました",
    relatedPosts: "📌 関連記事",
    readMore: "続きを読む →",
    ctaTitle: "🚀 今すぐ龍神レーダー予想を試してみる",
    ctaDesc: "完全無料でAI予想を確認できます",
    ctaButton: "AI予想を見る",
    home: "ホーム",
    blogLabel: "ブログ",
    homeHref: "/",
    tocTitle: "目次",
    backToTop: "ページ上部に戻る",
  },
  en: {
    plainNotice: "Tables and images could not be loaded. Showing text only.",
    brandName: "Ryujin Radar",
    backToBlog: "← Back to blog list",
    backHref: "/en/blog",
    loading: "Loading article...",
    errorTitle: "Error",
    notFound: "Article not found",
    loadError: "Failed to load article",
    relatedPosts: "📌 Related articles",
    readMore: "Read more →",
    ctaTitle: "🚀 Try Ryujin Radar predictions now",
    ctaDesc: "Check AI predictions completely free",
    ctaButton: "View AI Predictions",
    home: "Home",
    blogLabel: "Blog",
    homeHref: "/en/",
    tocTitle: "Table of Contents",
    backToTop: "Back to top",
  },
  "zh-TW": {
    plainNotice: "無法載入表格與圖片，僅顯示文字。",
    brandName: "龍神雷達",
    backToBlog: "← 返回文章列表",
    backHref: "/zh-TW/blog",
    loading: "文章載入中...",
    errorTitle: "錯誤",
    notFound: "找不到文章",
    loadError: "文章載入失敗",
    relatedPosts: "📌 相關文章",
    readMore: "繼續閱讀 →",
    ctaTitle: "🚀 立即試用龍神雷達預測",
    ctaDesc: "完全免費查看AI預測",
    ctaButton: "查看AI預測",
    home: "首頁",
    blogLabel: "部落格",
    homeHref: "/zh-TW/",
    tocTitle: "目錄",
    backToTop: "回到頂部",
  },
  ko: {
    plainNotice: "표와 이미지를 불러오지 못했습니다. 글만 표시합니다.",
    brandName: "용신 레이더",
    backToBlog: "← 블로그 목록으로 돌아가기",
    backHref: "/ko/blog",
    loading: "기사를 불러오는 중...",
    errorTitle: "오류",
    notFound: "기사를 찾을 수 없습니다",
    loadError: "기사를 불러오지 못했습니다",
    relatedPosts: "📌 관련 기사",
    readMore: "더 읽기 →",
    ctaTitle: "🚀 지금 바로 용신 레이더 예측을 체험해보세요",
    ctaDesc: "완전 무료로 AI 예측을 확인할 수 있습니다",
    ctaButton: "AI 예측 보기",
    home: "홈",
    blogLabel: "블로그",
    homeHref: "/ko/",
    tocTitle: "목차",
    backToTop: "위로 이동",
  },
};

function resolvePostView(id, lng, isTranslated) {
  const basePost = getPostById(id);
  const post =
    isTranslated && basePost
      ? { ...basePost, ...getBlogOverride(id, lng) }
      : basePost;
  const relatedPosts = isTranslated
    ? getRelatedPostsForLang(id, lng, 3)
    : getRelatedPosts(id, 3);
  const mdPath = isTranslated
    ? `/blog/${id}${getBlogMdSuffix(lng)}.md`
    : `/blog/${id}.md`;
  return { basePost, post, relatedPosts, mdPath };
}

function buildPostUrls(post, id, lang) {
  const postUrl = post
    ? `https://www.boat-ai.jp${localizePath(`/blog/${id}`, lang)}`
    : null;
  const postImageUrl = post
    ? post.image
      ? `https://www.boat-ai.jp${post.image}`
      : "https://www.boat-ai.jp/ogp-image.png"
    : null;
  return { postUrl, postImageUrl };
}

// この文書を開いた時のパス（このファイルは本体の束なので、起動の時に決まる）。performance の navigation の記録は
// E2E の時計の差し替えで空になるので使わない
const OPENED_PATH = globalThis.location?.pathname;

// 画面の中の移動で来た記事は、読み直せば新しい版の塊が取れる。直に開いた記事は読み直さない（読み直しを繰り返さない）
function reloadIfArrivedByNavigation() {
  if (!OPENED_PATH || navigator.onLine === false) return;
  if (OPENED_PATH !== window.location.pathname) window.location.reload();
}

// 本文の描画の塊（ADR-0123 の追記）。取れなければ null にして素の文字で出す
const loadArticleBody = () =>
  import("../components/blog/ArticleBody.jsx").then(
    (module) => module.default,
    (error) => {
      console.error("Error loading article renderer:", error);
      reloadIfArrivedByNavigation();
      return null;
    },
  );

function useBlogMarkdownLoader({
  id,
  basePost,
  mdPath,
  t,
  setContent,
  setCharts,
  setBody,
  setLoading,
  setError,
}) {
  useEffect(() => {
    if (!basePost) {
      setError(t.notFound);
      setLoading(false);
      return;
    }

    // 記事を移ったら、前の記事の本文を出したままにしない。前の記事の取得が後から返っても捨てる
    let cancelled = false;
    setLoading(true);
    setError(null);

    // 本文と描画の塊を同時に取り、揃ってから1回で描く
    const bodyLoad = loadArticleBody();
    fetch(mdPath)
      .then((response) => {
        if (!response.ok) {
          throw new Error(t.loadError);
        }
        return response.text();
      })
      // 図の JSON も取ってから本文と一緒に描く（後から図が伸びて下の段落が動かないように）
      .then((text) =>
        Promise.all([loadBlogCharts(text), bodyLoad]).then(([loadedCharts, Body]) => {
          if (cancelled) return;
          setCharts(loadedCharts);
          setBody(() => Body);
          setContent(text);
          setLoading(false);
        }),
      )
      .catch((err) => {
        console.error("Error loading blog post:", err);
        if (cancelled) return;
        setError(errorMessageOf(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mdPath/t は id/isTranslated から導出される
  }, [id, basePost, mdPath]);
}

function useReadProgress(id, setReadProgress, setShowBackToTop) {
  useEffect(() => {
    // rAFで間引き、フリングスクロール中に毎イベントscrollHeight（強制リフロー）や
    // setStateを連発しないようにする
    let rafId = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const scrollTop = window.scrollY;
        const docHeight =
          document.documentElement.scrollHeight - window.innerHeight;
        setReadProgress(
          docHeight > 0
            ? Math.max(0, Math.min(100, (scrollTop / docHeight) * 100))
            : 0,
        );
        setShowBackToTop(scrollTop > 600);
      });
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [id, setReadProgress, setShowBackToTop]);
}

function useTocHeadings(articleRef, content, setHeadings) {
  // 目次のid/テキストは、実際にDOMへレンダーされたh2/h3から収集する（見出しテキストの
  // 一致判定に頼らないため、同名見出しの重複やMarkdownリンクを含む見出しでもズレない）
  // 描画の前（useLayoutEffect）に集める。useEffect だと本文を描いた後に目次が本文の上へ足され、本文が約90px
  // 下がった（GSC のモバイルの CLS 不良、2026-12-09 に本番の 375px で 0.05）
  useLayoutEffect(() => {
    if (!articleRef.current) {
      setHeadings([]);
      return;
    }
    const elements = Array.from(articleRef.current.querySelectorAll("h2, h3"));
    setHeadings(
      elements.map((el, i) => {
        const headingId = `toc-heading-${i}`;
        el.id = headingId;
        return {
          level: el.tagName === "H2" ? 2 : 3,
          text: el.textContent,
          id: headingId,
        };
      }),
    );
  }, [content, articleRef, setHeadings]);
}

function useArticleContent(Body, content, charts, chartLang, notice) {
  return useMemo(
    () =>
      Body ? (
        <Body content={content} charts={charts} chartLang={chartLang} imageDimensions={BLOG_IMAGE_DIMENSIONS} />
      ) : (
        <ArticlePlain content={content} notice={notice} />
      ),
    // contentが変わらない限り本文の要素を再生成しない。読了進捗バーの
    // scroll起因の再レンダーのたびに記事全文を再パースしていた問題への対処
    [Body, content, charts, chartLang, notice],
  );
}

function usePostSocialMeta(post, postUrl, postImageUrl) {
  // 画面に出ない所（<title>・meta description・OGP/Twitter）だけ metaTitle・metaDescription を優先する。
  // h1・一覧カードは title・description のまま（「競艇」は画面に出さない。code-style.md 例外1）
  const metaTitle = post?.metaTitle ?? post?.title;
  const metaDescription = post?.metaDescription ?? post?.description;

  useSocialMeta({
    title: metaTitle,
    description: metaDescription,
    url: postUrl,
    image: postImageUrl,
    keywords: post?.tags.join(", "),
  });
  return { metaTitle, metaDescription };
}

function PostBody({
  post,
  t,
  lang,
  headings,
  articleRef,
  articleContent,
  relatedPosts,
}) {
  return (
    <div className="blog-post-container">
      <PostHeader post={post} t={t} />
      <SeeInstead id={post.id} lang={lang} />

      {/* PC（1100px 以上）は本文の右に目次を常に出し、広い画面の空きを使う。狭い幅は本文の上の畳む目次 */}
      <div className="blog-post-layout">
        <div className="blog-post-main">
          {headings.length > 0 && <TocSection headings={headings} t={t} />}

          <article className="blog-post-content" ref={articleRef}>
            {articleContent}
          </article>
        </div>
        {headings.length > 0 && <SideToc headings={headings} t={t} />}
      </div>

      {/* Related Posts */}
      {relatedPosts.length > 0 && (
        <RelatedPostsSection relatedPosts={relatedPosts} t={t} lang={lang} />
      )}

      {/* CTA */}
      <PostCta t={t} />
    </div>
  );
}

export default function BlogPost() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const [content, setContent] = useState("");
  // 記事の図の JSON（src ごと）。本文と同じ時点でそろえる（src/utils/blogChartLoader.js）
  const [charts, setCharts] = useState(() => new Map());
  // 本文の描画の部品。塊が取れない時は null
  const [Body, setBody] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [readProgress, setReadProgress] = useState(0);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [headings, setHeadings] = useState([]);
  const articleRef = useRef(null);

  const { lng } = parseLangFromPath(pathname);
  const isTranslated = lng !== "ja" && isBlogLangAvailable(id, lng);
  const t = UI_TEXT[isTranslated ? lng : "ja"];
  const chartLang = isTranslated ? lng : "ja";

  const { basePost, post, relatedPosts, mdPath } = resolvePostView(
    id,
    lng,
    isTranslated,
  );

  // noindex は、記事の id が一覧に無いときと、検索から外した記事（読み込み・取得の失敗では出さない）
  useRobotsMeta(!basePost || Boolean(blogSearchExclusion(id)));

  const { postUrl, postImageUrl } = buildPostUrls(post, id, chartLang);

  useBlogMarkdownLoader({
    id,
    basePost,
    mdPath,
    t,
    setContent,
    setCharts,
    setBody,
    setLoading,
    setError,
  });

  useReadProgress(id, setReadProgress, setShowBackToTop);

  useTocHeadings(articleRef, content, setHeadings);

  const faqItems = useMemo(() => extractFaqItems(content), [content]);

  const articleContent = useArticleContent(Body, content, charts, chartLang, t.plainNotice);

  const { metaTitle, metaDescription } = usePostSocialMeta(
    post,
    postUrl,
    postImageUrl,
  );

  if (loading) {
    return <LoadingView t={t} />;
  }

  if (error || !post) {
    return <ErrorView t={t} error={error} />;
  }

  return (
    <>
      <ArticleHeadMeta
        post={post}
        t={t}
        metaTitle={metaTitle}
        metaDescription={metaDescription}
        url={postUrl}
        imageUrl={postImageUrl}
        content={content}
        faqItems={faqItems}
        lang={chartLang}
      />

      <Header />

      <div
        className="reading-progress-bar"
        style={{ width: `${readProgress}%` }}
      />

      {showBackToTop && <BackToTopButton t={t} />}

      <PostBody
        post={post}
        t={t}
        lang={chartLang}
        headings={headings}
        articleRef={articleRef}
        articleContent={articleContent}
        relatedPosts={relatedPosts}
      />
    </>
  );
}
