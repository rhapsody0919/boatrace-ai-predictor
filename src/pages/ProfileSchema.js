export const TITLE = "龍神レーダーの運営者・開発者｜作った理由";
export const DESCRIPTION =
  "龍神レーダーの運営は株式会社アーティス、開発者はエンジニアの「らぷそでぃ」です。数字を見て分かる形にしたくて作った理由、数字の出し方の約束、ご意見の送り先をまとめました。";
/** 本文を最後に直した日。画面の「最終更新」と dateModified はここから出す */
export const UPDATED_ON = "2026-12-24";
export const SOCIAL_META = {
  title: TITLE,
  description: DESCRIPTION,
  url: "https://www.boat-ai.jp/profile",
  keywords:
    "龍神レーダー,運営者,開発者,株式会社アーティス,らぷそでぃ,インフラエンジニア",
};

export function buildPersonSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    dateModified: UPDATED_ON,
    mainEntity: {
      "@type": "Person",
      name: "らぷそでぃ",
      jobTitle: "インフラエンジニア",
      description: "龍神レーダー開発者",
      url: "https://www.boat-ai.jp/profile",
      // X は法人の Organization と同じ URL なので個人の sameAs には入れない（別の2者が同一と読める）
    },
  };
}

export function buildBreadcrumbSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "ホーム",
        item: "https://www.boat-ai.jp/",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "運営者プロフィール",
        item: "https://www.boat-ai.jp/profile",
      },
    ],
  };
}
