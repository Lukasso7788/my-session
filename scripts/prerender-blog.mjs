import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { marked } from "marked";
import { createServer } from "vite";

const DIST_DIR = path.resolve("dist");
const template = await readFile(path.join(DIST_DIR, "index.html"), "utf8");
const editorialManifest = JSON.parse(await readFile(path.resolve("src/data/blog-editorial-manifest.json"), "utf8"));
const editorialCoverSources = JSON.parse(await readFile(path.resolve("scripts/editorial-covers/sources.json"), "utf8"));
const editorialCoverBySlug = new Map(editorialCoverSources.map((source) => [source.slug, source]));
// Reuse the published starter article rather than maintaining a separate
// crawler-only copy that can drift from the client-rendered blog page.
const vite = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  optimizeDeps: { noDiscovery: true, entries: [] },
});
let starterFocusmatePost;
try {
  ({ starterFocusmatePost } = await vite.ssrLoadModule("/src/data/blogSeed.ts"));
} finally {
  await vite.close();
}

const pages = [
  {
    path: "blog",
    title: "MySession Blog | Body Doubling and Focus Guides",
    description: "Body doubling and focus guides you can use today.",
    canonical: "https://mysession.club/blog",
    type: "website",
  },
  {
    path: "blog/best-focusmate-alternatives",
    title: starterFocusmatePost.seo_title,
    description: starterFocusmatePost.meta_description,
    canonical: "https://mysession.club/blog/best-focusmate-alternatives",
    type: "article",
    headline: starterFocusmatePost.title,
    publishedAt: starterFocusmatePost.published_at,
    markdown: starterFocusmatePost.content_markdown,
    breadcrumb: { name: "Blog", path: "/blog" },
    image:
      "https://mysession.club/blog/focusmate-alternatives/focusmate-alternative-cover.jpg",
    imageAlt:
      "Three colleagues working together around laptops and documents at a shared office desk",
  },
];

for (const post of editorialManifest) {
  const markdown = await readFile(path.resolve("src/content/blog", post.markdownFile), "utf8");
  if (!markdown.includes("## ")) throw new Error(`Editorial article ${post.slug} has no sections`);
  const route = post.route || `/blog/${post.slug}`;
  pages.push({
    path: route.slice(1),
    title: post.seoTitle,
    description: post.metaDescription,
    canonical: `https://mysession.club${route}`,
    type: "article",
    headline: post.title,
    publishedAt: post.publishedAt,
    markdown,
    image: `https://mysession.club${post.coverImagePath}`,
    imageAlt: post.coverImageAlt,
    photoCredit: editorialCoverBySlug.get(post.slug)?.kind === "screenshot" ? null : editorialCoverBySlug.get(post.slug),
    breadcrumb: route.startsWith("/guides/")
      ? { name: "Body doubling", path: "/body-doubling" }
      : { name: "Blog", path: "/blog" },
  });
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function replaceMeta(html, selector, replacement) {
  const patterns = {
    description: /<meta\s+name="description"[\s\S]*?\/?>/i,
    ogTitle: /<meta\s+property="og:title"[\s\S]*?\/?>/i,
    ogDescription: /<meta\s+property="og:description"[\s\S]*?\/?>/i,
    ogType: /<meta\s+property="og:type"[\s\S]*?\/?>/i,
    ogUrl: /<meta\s+property="og:url"[\s\S]*?\/?>/i,
    twitterCard: /<meta\s+name="twitter:card"[\s\S]*?\/?>/i,
    twitterTitle: /<meta\s+name="twitter:title"[\s\S]*?\/?>/i,
    twitterDescription: /<meta\s+name="twitter:description"[\s\S]*?\/?>/i,
    canonical: /<link\s+rel="canonical"[\s\S]*?\/?>/i,
  };
  return html.replace(patterns[selector], replacement);
}

function renderPage(page) {
  const title = escapeAttribute(page.title);
  const description = escapeAttribute(page.description);
  const canonical = escapeAttribute(page.canonical);
  let html = template.replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`);
  html = replaceMeta(html, "description", `<meta name="description" content="${description}" />`);
  html = replaceMeta(html, "ogTitle", `<meta property="og:title" content="${title}" />`);
  html = replaceMeta(html, "ogDescription", `<meta property="og:description" content="${description}" />`);
  html = replaceMeta(html, "ogType", `<meta property="og:type" content="${page.type}" />`);
  html = replaceMeta(html, "ogUrl", `<meta property="og:url" content="${canonical}" />`);
  html = replaceMeta(
    html,
    "twitterCard",
    `<meta name="twitter:card" content="${page.image ? "summary_large_image" : "summary"}" />`,
  );
  html = replaceMeta(html, "twitterTitle", `<meta name="twitter:title" content="${title}" />`);
  html = replaceMeta(
    html,
    "twitterDescription",
    `<meta name="twitter:description" content="${description}" />`,
  );
  html = replaceMeta(html, "canonical", `<link rel="canonical" href="${canonical}" />`);

  if (page.image) {
    const image = escapeAttribute(page.image);
    const imageAlt = escapeAttribute(page.imageAlt || page.title);
    html = html.replace(
      "</head>",
      `    <meta property="og:image" content="${image}" />\n` +
        `    <meta property="og:image:alt" content="${imageAlt}" />\n` +
        `    <meta property="og:image:width" content="1200" />\n` +
        `    <meta property="og:image:height" content="630" />\n` +
        `    <meta name="twitter:image" content="${image}" />\n` +
        `    <meta name="twitter:image:alt" content="${imageAlt}" />\n  </head>`,
    );
  }

  if (page.path === 'blog') {
    // Same published sources as the client: expose the article directory without JS.
    const cards = pages.filter(post => post.markdown).map(post => `<li><h2><a href="/${escapeAttribute(post.path)}">${escapeAttribute(post.headline)}</a></h2><p>${escapeAttribute(post.description)}</p></li>`).join('');
    const directoryLink = `<p>Looking for tools people use alongside focus sessions? <a href="https://www.adhdproducts.directory/" rel="sponsored nofollow" data-directory-listing="67215caa-d6a7-46c0-ac91-8c59173186e0">ADHD Product Directory</a></p>`;
    const content = `<main class="seo-prerender"><nav><a href="/">MySession</a></nav><h1>Body doubling and focus guides</h1><p>${description}</p>${directoryLink}<ul>${cards}</ul></main>`;
    const handoff = '<script id="seo-prerender-clear">(function(){var root=document.getElementById("root");if(root)root.innerHTML="";})();</script>';
    html = html.replace('<div id="root"></div>', `<div id="root">${content}</div>${handoff}`);
  }

  if (page.markdown) {
    const articleHtml = marked.parse(page.markdown, { async: false, gfm: true });
    const coverHtml = page.image
      ? `<figure><img src="${escapeAttribute(page.image)}" alt="${escapeAttribute(page.imageAlt)}" width="1200" height="630" decoding="async" />${page.photoCredit ? `<figcaption>Photo by <a href="${escapeAttribute(page.photoCredit.sourcePage)}">${escapeAttribute(page.photoCredit.photographer)}</a> on Pexels В· MySession composition</figcaption>` : ""}</figure>`
      : "";
    const breadcrumb = page.breadcrumb || { name: "Blog", path: "/blog" };
    const visibleContent = `<main class="seo-prerender"><nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="${escapeAttribute(breadcrumb.path)}">${escapeAttribute(breadcrumb.name)}</a></nav><article><h1>${escapeAttribute(page.headline)}</h1>${coverHtml}${articleHtml}</article></main>`;
    const prerenderStyles = `<style>.seo-prerender{box-sizing:border-box;max-width:860px;margin:auto;padding:24px 16px;font:16px/1.6 Arial,sans-serif;color:#2f2f2f;overflow-wrap:anywhere}.seo-prerender figure{margin:0}.seo-prerender figcaption{font-size:12px;color:#64748b;text-align:right}.seo-prerender img{display:block;width:100%;height:auto;max-width:100%}.seo-prerender table{display:block;max-width:100%;overflow-x:auto}.seo-prerender a{color:#2563eb}</style>`;
    html = html.replace("</head>", `${prerenderStyles}</head>`);
    const clearBeforePaint = '<script id="seo-prerender-clear">(function(){var root=document.getElementById("root");if(root)root.innerHTML="";})();</script>';
    html = html.replace('<div id="root"></div>', `<div id="root">${visibleContent}</div>${clearBeforePaint}`);
    const structuredData = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: page.headline,
      description: page.description,
      mainEntityOfPage: page.canonical,
      image: page.image,
      datePublished: page.publishedAt,
      author: { "@type": "Organization", name: "MySession Editorial" },
      publisher: { "@type": "Organization", name: "MySession", url: "https://mysession.club" },
    }).replaceAll("<", "\\u003c");
    html = html.replace("</head>", `    <script type="application/ld+json">${structuredData}</script>\n  </head>`);
  }

  return html;
}

for (const page of pages) {
  const outputDirectory = path.join(DIST_DIR, ...page.path.split("/"));
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(path.join(outputDirectory, "index.html"), renderPage(page), "utf8");
}

console.log(`[prerender-blog] Wrote ${pages.length} route-specific HTML files.`);
