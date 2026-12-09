// Directory badges shown on the homepage, directly above the footer.
//
// Add a verified badge by appending one object to `directoryBadges`.
// Do not invent image or link URLs: each entry should be that directory's
// official listing snippet (href, image, alt, and native pixel size).
//
// The ticker sits on the white footer bar, so light badge art is the one
// that belongs here. DevHub also publishes a dark SVG; use that only if this
// strip moves onto a dark surface.
//
// One badge is shown once, static and centered. Two or more scroll: the set
// appears once, then an aria-hidden copy of that same set makes the loop
// seamless. Badges are not repeated again just to fill the viewport.

export const launchScalerVerifyContent = "17af33d694f7223f4f77b19ae880ab46";

export const directoryBadges = [
  {
    name: "DevHub",
    href: "https://devhub.best/projects/mysession?utm_source=badge",
    imgSrc: "https://r2.direasy-multi-tenant.focusapps.app/uploads/616d0b1a-3979-4b8c-94d1-b4f1fedd3ead/1783239702078/53yqmim54zv/featured-on-light.svg",
    alt: "Featured on DevHub",
    width: 150,
    height: 44,
  },
  {
    name: "Builtbyindies",
    href: "https://builtbyindies.com/products/mysession?utm_source=badge&utm_medium=embed&utm_campaign=live",
    imgSrc: "https://builtbyindies.com/badge/d19b84f5-5c66-4fc8-a5f5-de4de745cef6.svg",
    alt: "BuiltByIndies",
    width: 250,
    height: 60,
  },
  {
    name: "FoundrList",
    href: "https://foundrlist.com/product/mysession?utm_source=badge&utm_medium=embed",
    imgSrc: "https://foundrlist.com/api/badge/mysession",
    alt: "Featured on FoundrList",
    width: 150,
    height: 48,
  },
  {
    name: "LaunchNest",
    href: "https://launchnest.io/p/mysession",
    imgSrc: "https://launchnest.io/badge/mysession.svg?variant=listed",
    alt: "MySession on LaunchNest",
    width: 220,
    height: 56,
  },
];

const DISPLAY_HEIGHT_PX = 36;
const GAP_PX = 28;
const PIXELS_PER_SECOND = 36;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function usableBadges(badges) {
  return badges.filter((badge) => {
    const width = Number(badge.width);
    const height = Number(badge.height);
    return Boolean(badge.name)
      && isHttpUrl(badge.href)
      && isHttpUrl(badge.imgSrc)
      && typeof badge.alt === "string"
      && badge.alt.trim().length > 0
      && Number.isFinite(width)
      && Number.isFinite(height)
      && width > 0
      && height > 0;
  });
}

function displayedWidth(badge) {
  return Math.round((Number(badge.width) * DISPLAY_HEIGHT_PX) / Number(badge.height));
}

function linkHtml(badge, crawlable) {
  const hidden = crawlable ? "" : ' tabindex="-1" aria-hidden="true"';
  const alt = crawlable ? escapeHtml(badge.alt) : "";
  return `<a class="ms-dir-badges__link" href="${escapeHtml(badge.href)}" target="_blank" rel="noopener"${hidden}><img src="${escapeHtml(badge.imgSrc)}" alt="${alt}" width="${Number(badge.width)}" height="${Number(badge.height)}"></a>`;
}

function rowHtml(badges, crawlable) {
  const hiddenRow = crawlable ? "" : ' aria-hidden="true"';
  return `<div class="ms-dir-badges__row"${hiddenRow}>${badges.map((badge) => linkHtml(badge, crawlable)).join("")}</div>`;
}

export function renderDirectoryBadgesHtml(badges = directoryBadges) {
  const list = usableBadges(badges);
  if (list.length === 0) return "";

  const staticBadge = list.length === 1;
  const setWidth = list.reduce((sum, badge) => sum + displayedWidth(badge) + GAP_PX, 0);
  const durationSec = Math.max(24, Math.round(setWidth / PIXELS_PER_SECOND));
  const track = staticBadge ? rowHtml(list, true) : `${rowHtml(list, true)}${rowHtml(list, false)}`;
  const sectionClass = staticBadge ? "ms-dir-badges ms-dir-badges--static" : "ms-dir-badges";
  const motion = staticBadge ? "" : ` style="--ms-dir-duration: ${durationSec}s"`;

  return `<section id="ms-dir-badges" class="${sectionClass}" role="region" aria-labelledby="ms-dir-badges-label"${motion}><div class="ms-dir-badges__bar"><p id="ms-dir-badges-label" class="ms-dir-badges__label">Featured on</p><div class="ms-dir-badges__viewport"><div class="ms-dir-badges__track">${track}</div></div></div></section>`;
}
