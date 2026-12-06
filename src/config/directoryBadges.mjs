// Directory badges shown on the homepage, directly above the footer.
//
// Add a verified badge by appending one object to `directoryBadges`.
// Do not invent image or link URLs: each entry should be the directory's
// official snippet (href, image, alt, and native pixel size).
//
// With fewer than four badges, or when the set is narrower than a wide
// desktop, the set is repeated until the row is about 2400px so the CSS
// marquee still loops without a gap. Only the first link for each directory
// is exposed to assistive tech; extra copies and the duplicate row are
// aria-hidden. The duplicate row is what makes the loop seamless.

export const directoryBadges = [
  {
    name: "Fazier",
    href: "https://fazier.online",
    imgSrc: "https://fazier.online/badge.svg",
    alt: "Featured on Fazier",
    width: 210,
    height: 56,
  },
];

const DISPLAY_HEIGHT_PX = 36;
const GAP_PX = 28;
const TARGET_ROW_PX = 2400;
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

export function directoryBadgeRepeatCount(badges = directoryBadges) {
  const list = usableBadges(badges);
  if (list.length === 0) return 0;
  const setWidth = list.reduce((sum, badge) => sum + displayedWidth(badge) + GAP_PX, 0);
  return Math.max(1, Math.ceil(TARGET_ROW_PX / setWidth));
}

function linkHtml(badge, crawlable) {
  const hidden = crawlable ? "" : ' tabindex="-1" aria-hidden="true"';
  const className = crawlable ? "ms-dir-badges__link" : "ms-dir-badges__link ms-dir-badges__copy";
  const alt = crawlable ? escapeHtml(badge.alt) : "";
  return `<a class="${className}" href="${escapeHtml(badge.href)}" target="_blank" rel="noopener"${hidden}><img src="${escapeHtml(badge.imgSrc)}" alt="${alt}" width="${Number(badge.width)}" height="${Number(badge.height)}"></a>`;
}

function rowHtml(badges, repeats, crawlableFirst) {
  const parts = [];
  for (let index = 0; index < repeats; index += 1) {
    const crawlable = crawlableFirst && index === 0;
    parts.push(badges.map((badge) => linkHtml(badge, crawlable)).join(""));
  }
  const hiddenRow = crawlableFirst ? "" : ' aria-hidden="true"';
  return `<div class="ms-dir-badges__row"${hiddenRow}>${parts.join("")}</div>`;
}

export function renderDirectoryBadgesHtml(badges = directoryBadges) {
  const list = usableBadges(badges);
  if (list.length === 0) return "";

  const repeats = directoryBadgeRepeatCount(list);
  const setWidth = list.reduce((sum, badge) => sum + displayedWidth(badge) + GAP_PX, 0);
  const durationSec = Math.max(24, Math.round((repeats * setWidth) / PIXELS_PER_SECOND));

  return `<section id="ms-dir-badges" class="ms-dir-badges" role="region" aria-labelledby="ms-dir-badges-label" style="--ms-dir-duration: ${durationSec}s"><div class="ms-dir-badges__bar"><p id="ms-dir-badges-label" class="ms-dir-badges__label">Featured on</p><div class="ms-dir-badges__viewport"><div class="ms-dir-badges__track">${rowHtml(list, repeats, true)}${rowHtml(list, repeats, false)}</div></div></div></section>`;
}
