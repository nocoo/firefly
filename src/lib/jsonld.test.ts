import { describe, expect, it } from "bun:test";
import { createMockPostWithAgent } from "@/data/core/test-utils";
import { blogPostingJsonLd, breadcrumbJsonLd, collectionPageJsonLd, websiteJsonLd } from "./jsonld";
import { PERSON_ENTITY_ID, SITE_URL, type SiteIdentity } from "./seo";

const site: SiteIdentity = {
  siteName: "Test Blog",
  siteTagline: "Tagline",
  siteDescription: "Description",
  siteAuthor: "Test Author",
  authorEmail: "test@example.com",
  twitterHandle: "@test",
};

const basePost = createMockPostWithAgent({
  featured_image: "https://example.com/test.jpg",
  reading_time: 5,
  published_at: 1711238400,
  created_at: 1711238400,
  updated_at: 1711324800,
  category_name: "Tech",
});

describe("jsonld", () => {
  it("websiteJsonLd emits owner identity and optional sameAs", () => {
    const full = JSON.parse(websiteJsonLd({ ...site, sameAs: ["https://hexly.ai/"] }));
    expect(full).toMatchObject({
      "@type": "WebSite",
      name: "Test Blog",
      url: SITE_URL,
      inLanguage: "zh-CN",
      author: { "@id": PERSON_ENTITY_ID, name: "Test Author", sameAs: ["https://hexly.ai/"] },
    });
    expect(JSON.parse(websiteJsonLd({ ...site, sameAs: [] })).author.sameAs).toBeUndefined();
  });

  it("blogPostingJsonLd covers full fields, authorOverride, and nullable fallbacks", () => {
    const full = JSON.parse(blogPostingJsonLd(basePost, site, ["react", "nextjs"]));
    expect(full).toMatchObject({
      "@type": "BlogPosting",
      image: "https://example.com/test.jpg",
      timeRequired: "PT5M",
      articleSection: "Tech",
      keywords: "react, nextjs",
      author: { "@id": PERSON_ENTITY_ID, name: "Test Author" },
      publisher: { "@id": PERSON_ENTITY_ID, name: "Test Author" },
    });

    const override = JSON.parse(
      blogPostingJsonLd(basePost, { ...site, sameAs: ["https://hexly.ai/"] }, undefined, {
        name: "Claude Daily",
      }),
    );
    expect(override.author).toEqual({ "@type": "Person", name: "Claude Daily" });
    expect(override.publisher.sameAs).toEqual(["https://hexly.ai/"]);

    const overrideUrl = JSON.parse(
      blogPostingJsonLd(basePost, site, undefined, { name: "Claude", url: "https://e.com/a" }),
    );
    expect(overrideUrl.author.url).toBe("https://e.com/a");

    const minimal = JSON.parse(
      blogPostingJsonLd(
        createMockPostWithAgent({
          published_at: null,
          excerpt: null,
          featured_image: null,
          reading_time: null,
          category_name: null,
        }),
        site,
        [],
      ),
    );
    expect(minimal.description).toBe("");
    for (const key of ["image", "timeRequired", "articleSection", "keywords"]) {
      expect(minimal).not.toHaveProperty(key);
    }
  });

  it("breadcrumbJsonLd and collectionPageJsonLd resolve paths and positions", () => {
    const crumbs = JSON.parse(
      breadcrumbJsonLd([
        { name: "Home", href: "/" },
        { name: "Tech", href: "/category/tech" },
      ]),
    );
    expect(crumbs.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Tech", item: `${SITE_URL}/category/tech` },
    ]);

    const col = JSON.parse(
      collectionPageJsonLd("Tech", "/category/tech", [{ url: `${SITE_URL}/p`, name: "P1" }]),
    );
    expect(col).toMatchObject({
      url: `${SITE_URL}/category/tech`,
      mainEntity: { numberOfItems: 1 },
    });
    expect(JSON.parse(collectionPageJsonLd("Home", "", [])).url).toBe(SITE_URL);
  });
});
