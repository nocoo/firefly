import { describe, it, expect } from "bun:test";
import { websiteJsonLd, blogPostingJsonLd, breadcrumbJsonLd, collectionPageJsonLd } from "./jsonld";
import { SITE_URL, PERSON_ENTITY_ID, type SiteIdentity } from "./seo";
import type { PostWithCategory } from "@/models/types";

const testSite: SiteIdentity = {
  siteName: "Test Blog",
  siteTagline: "A test tagline",
  siteDescription: "A test blog description",
  siteAuthor: "Test Author",
  authorEmail: "test@example.com",
  twitterHandle: "@test",
};

describe("websiteJsonLd", () => {
  it("uses zh-CN inLanguage", () => {
    const result = JSON.parse(websiteJsonLd(testSite));
    expect(result.inLanguage).toBe("zh-CN");
    expect(result["@type"]).toBe("WebSite");
  });

  it("includes site name and URL from identity", () => {
    const result = JSON.parse(websiteJsonLd(testSite));
    expect(result.name).toBe("Test Blog");
    expect(result.url).toBe(SITE_URL);
    expect(result.description).toBe("A test blog description");
    expect(result.author["@id"]).toBe(PERSON_ENTITY_ID);
    expect(result.author.name).toBe("Test Author");
    expect(result.author.url).toBe(SITE_URL);
  });

  it("exposes the site owner's other public profiles", () => {
    const result = JSON.parse(websiteJsonLd({ ...testSite, sameAs: ["https://hexly.ai/"] }));
    expect(result.author.sameAs).toEqual(["https://hexly.ai/"]);
    expect(JSON.parse(websiteJsonLd({ ...testSite, sameAs: [] })).author.sameAs).toBeUndefined();
  });
});

describe("blogPostingJsonLd", () => {
  const post: PostWithCategory = {
    id: "1",
    title: "Test Post",
    slug: "test-post",
    content: "# Hello",
    content_html: "<h1>Hello</h1>",
    excerpt: "A test post",
    status: "published",
    featured_image: "https://example.com/test.jpg",
    comment_enabled: 1,
    comment_count: 0,
    view_count: 0,
    reading_time: 5,
    wp_id: null,
    wp_permalink: null,
    reference_url: null,
    reference_title: null,
    reference_description: null,
    reference_image: null,
    podcast_url: null,
    ai_agent_id: null,
    human_id: null,
    published_at: 1711238400, // 2024-03-24
    created_at: 1711238400,
    updated_at: 1711324800,
    category_id: "cat1",
    category_name: "Tech",
    category_slug: "tech",
  };

  it("uses zh-CN inLanguage", () => {
    const result = JSON.parse(blogPostingJsonLd(post, testSite));
    expect(result.inLanguage).toBe("zh-CN");
  });

  it("includes headline and URL", () => {
    const result = JSON.parse(blogPostingJsonLd(post, testSite));
    expect(result.headline).toBe("Test Post");
    expect(result["@type"]).toBe("BlogPosting");
  });

  it("uses site identity for author and publisher with shared @id", () => {
    const result = JSON.parse(blogPostingJsonLd(post, testSite));
    expect(result.author["@id"]).toBe(PERSON_ENTITY_ID);
    expect(result.author.name).toBe("Test Author");
    expect(result.author.url).toBe(SITE_URL);
    expect(result.publisher["@id"]).toBe(PERSON_ENTITY_ID);
    expect(result.publisher.name).toBe("Test Author");
  });

  it("uses authorOverride when provided without assigning owner @id", () => {
    const result = JSON.parse(
      blogPostingJsonLd(post, testSite, undefined, { name: "Claude Daily" }),
    );
    expect(result.author["@id"]).toBeUndefined();
    expect(result.author.name).toBe("Claude Daily");
    expect(result.author.url).toBeUndefined();
    // publisher should still be site author
    expect(result.publisher["@id"]).toBe(PERSON_ENTITY_ID);
    expect(result.publisher.name).toBe("Test Author");
  });

  it("assigns owner profiles to the publisher without misidentifying an article's author", () => {
    const result = JSON.parse(
      blogPostingJsonLd(
        post,
        {
          ...testSite,
          sameAs: ["https://hexly.ai/"],
        },
        undefined,
        { name: "Claude Daily" },
      ),
    );
    expect(result.publisher.sameAs).toEqual(["https://hexly.ai/"]);
    expect(result.author).toEqual({ "@type": "Person", name: "Claude Daily" });
    const empty = JSON.parse(blogPostingJsonLd(post, { ...testSite, sameAs: [] }));
    expect(empty.publisher.sameAs).toBeUndefined();
  });

  it("uses authorOverride with custom URL when provided", () => {
    const result = JSON.parse(
      blogPostingJsonLd(post, testSite, undefined, {
        name: "Claude Daily",
        url: "https://example.com/agents/claude-daily",
      }),
    );
    expect(result.author.name).toBe("Claude Daily");
    expect(result.author.url).toBe("https://example.com/agents/claude-daily");
  });

  it("includes keywords when provided", () => {
    const result = JSON.parse(blogPostingJsonLd(post, testSite, ["react", "nextjs"]));
    expect(result.keywords).toBe("react, nextjs");
  });

  it("includes article section from category", () => {
    const result = JSON.parse(blogPostingJsonLd(post, testSite));
    expect(result.articleSection).toBe("Tech");
  });

  it("includes reading time", () => {
    const result = JSON.parse(blogPostingJsonLd(post, testSite));
    expect(result.timeRequired).toBe("PT5M");
  });

  it("falls back to created_at when published_at is null", () => {
    const draft: PostWithCategory = { ...post, published_at: null };
    const result = JSON.parse(blogPostingJsonLd(draft, testSite));
    expect(result.datePublished).toBe(new Date(draft.created_at * 1000).toISOString());
  });

  it("omits image when featured_image is null", () => {
    const noImg: PostWithCategory = { ...post, featured_image: null };
    const result = JSON.parse(blogPostingJsonLd(noImg, testSite));
    expect(result).not.toHaveProperty("image");
  });

  it("omits timeRequired when reading_time is null", () => {
    const noRead: PostWithCategory = { ...post, reading_time: null };
    const result = JSON.parse(blogPostingJsonLd(noRead, testSite));
    expect(result).not.toHaveProperty("timeRequired");
  });

  it("omits articleSection when category_name is null", () => {
    const noCat: PostWithCategory = {
      ...post,
      category_id: null,
      category_name: null,
      category_slug: null,
    };
    const result = JSON.parse(blogPostingJsonLd(noCat, testSite));
    expect(result).not.toHaveProperty("articleSection");
  });

  it("omits keywords when tagNames is undefined or empty", () => {
    const noTags = JSON.parse(blogPostingJsonLd(post, testSite));
    const emptyTags = JSON.parse(blogPostingJsonLd(post, testSite, []));
    expect(noTags).not.toHaveProperty("keywords");
    expect(emptyTags).not.toHaveProperty("keywords");
  });

  it("uses empty string when excerpt is null", () => {
    const noExcerpt: PostWithCategory = { ...post, excerpt: null };
    const result = JSON.parse(blogPostingJsonLd(noExcerpt, testSite));
    expect(result.description).toBe("");
  });
});

describe("breadcrumbJsonLd", () => {
  it("generates correct breadcrumb list", () => {
    const items = [
      { name: "Home", href: "/" },
      { name: "Tech", href: "/category/tech" },
      { name: "My Post", href: "/2026/03/my-post" },
    ];
    const result = JSON.parse(breadcrumbJsonLd(items));

    expect(result["@type"]).toBe("BreadcrumbList");
    expect(result.itemListElement).toHaveLength(3);
    expect(result.itemListElement[0].position).toBe(1);
    expect(result.itemListElement[0].item).toBe(SITE_URL);
    expect(result.itemListElement[1].item).toBe(`${SITE_URL}/category/tech`);
    expect(result.itemListElement[2].name).toBe("My Post");
  });
});

describe("collectionPageJsonLd", () => {
  it("generates CollectionPage with ItemList", () => {
    const items = [
      { url: `${SITE_URL}/2026/03/post-1`, name: "Post 1" },
      { url: `${SITE_URL}/2026/03/post-2`, name: "Post 2" },
    ];
    const result = JSON.parse(collectionPageJsonLd("Tech", "/category/tech", items));

    expect(result["@type"]).toBe("CollectionPage");
    expect(result.name).toBe("Tech");
    expect(result.url).toBe(`${SITE_URL}/category/tech`);
    expect(result.mainEntity["@type"]).toBe("ItemList");
    expect(result.mainEntity.numberOfItems).toBe(2);
    expect(result.mainEntity.itemListElement).toHaveLength(2);
    expect(result.mainEntity.itemListElement[0].position).toBe(1);
    expect(result.mainEntity.itemListElement[1].name).toBe("Post 2");
  });

  it("aligns root path CollectionPage.url with canonical SITE_URL without trailing slash", () => {
    const result = JSON.parse(collectionPageJsonLd("Home", "/", []));
    expect(result.url).toBe(SITE_URL);
  });

  it("uses zh-CN inLanguage", () => {
    const result = JSON.parse(collectionPageJsonLd("Test", "/test", []));
    expect(result.inLanguage).toBe("zh-CN");
  });
});
