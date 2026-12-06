export type DirectoryBadge = {
  name: string;
  href: string;
  imgSrc: string;
  alt: string;
  width: number;
  height: number;
};

export const directoryBadges: DirectoryBadge[];

export function directoryBadgeRepeatCount(badges?: DirectoryBadge[]): number;

export function renderDirectoryBadgesHtml(badges?: DirectoryBadge[]): string;
