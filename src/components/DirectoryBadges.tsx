import { renderDirectoryBadgesHtml } from "../config/directoryBadges.mjs";

export default function DirectoryBadges() {
  const html = renderDirectoryBadgesHtml();
  if (!html) return null;

  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
