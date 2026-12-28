import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useParams, useLocation } from "react-router-dom";
import ReactMarkdown from "react-markdown";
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
import { blogRehypePlugins, blogRemarkPlugins } from "../utils/blogMarkdownSanitize.js";
import BlogChart from "../components/blog/BlogChart";
import { stripBlogLeadingH1 } from "../utils/blogLeadingH1.js";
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

/** 段落の中身が図のタグ1つだけ（前後の空白を除く）か */
const isChartOnlyParagraph = (node) => {
  const kids = (node?.children ?? []).filter(
    (c) => !(c.type === "text" && c.value.trim() === ""),
  );
  return kids.length === 1 && kids[0].tagName === "ryujin-chart";
};

const UI_TEXT = {
  ja: {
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

function useBlogMarkdownLoader({
  id,
  basePost,
  mdPath,
  t,
  setContent,
  setCharts,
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

    // Load markdown content
    fetch(mdPath)
      .then((response) => {
        if (!response.ok) {
          throw new Error(t.loadError);
        }
        return response.text();
      })
      // 図の JSON も取ってから本文と一緒に描く（後から図が伸びて下の段落が動かないように）
      .then((text) =>
        loadBlogCharts(text).then((loadedCharts) => {
          if (cancelled) return;
          setCharts(loadedCharts);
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

function useArticleContent(content, charts, chartLang) {
  return useMemo(
    () => (
      <ReactMarkdown
        // gfm と、日本語の約物の隣の ** を太字にする cjk-friendly（blogMarkdownSanitize.js）
        remarkPlugins={blogRemarkPlugins}
        // 生の HTML を許可リストで削ってから描く（script・iframe・on*・javascript: を通さない）
        rehypePlugins={blogRehypePlugins}
        components={{
          // ブログの図（docs/design/blog-charts/contract.md）。1行のタグは段落に包まれるので、
          // タグだけの段落は p を外して図をそのまま置く（p の中に figure を入れない）
          "ryujin-chart": ({ src }) => (
            <BlogChart src={src} result={charts.get(src)} lang={chartLang} />
          ),
          p: ({ node, ...props }) =>
            isChartOnlyParagraph(node) ? props.children : <p {...props} />,
          // 表は横に流せる箱に入れ、375px で列を1〜2文字幅に潰さない
          table: ({ node, ...props }) => (
            <div className="blog-post-table-scroll"><table {...props} /></div>
          ),
          // Custom link renderer to open external links in new tab
          a: ({ node, ...props }) => {
            const isExternal = props.href?.startsWith("http");
            return (
              <a
                {...props}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
              />
            );
          },
          // 実寸法をwidth/height属性で渡し、ブラウザに事前スペースを確保させる
          // （CLS対策）。一律のaspect-ratio指定は使わない — 記事画像は比率が
          // 様々でトリミングにより画像が欠ける実害があったため撤回された経緯がある
          // （2026-09-07 PR#559）。実寸法ベースなら自然な比率のままCLSも防げる
          img: ({ node, ...props }) => (
            <img
              {...props}
              loading="lazy"
              decoding="async"
              width={BLOG_IMAGE_DIMENSIONS[props.src]?.width}
              height={BLOG_IMAGE_DIMENSIONS[props.src]?.height}
            />
          ),
        }}
      >
        {stripBlogLeadingH1(content)}
      </ReactMarkdown>
    ),
    // contentが変わらない限りReactMarkdown要素を再生成しない。読了進捗バーの
    // scroll起因の再レンダーのたびに記事全文を再パースしていた問題への対処
    [content, charts, chartLang],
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
    setLoading,
    setError,
  });

  useReadProgress(id, setReadProgress, setShowBackToTop);

  useTocHeadings(articleRef, content, setHeadings);

  const faqItems = useMemo(() => extractFaqItems(content), [content]);

  const articleContent = useArticleContent(content, charts, chartLang);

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
