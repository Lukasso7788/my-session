export type DirectoryBadge = {
  name: string;
  href: string;
  imgSrc: string;
  alt: string;
  width: number;
  height: number;
};

export const launchScalerVerifyContent: string;

export const directoryBadges: DirectoryBadge[];

export function renderDirectoryBadgesHtml(badges?: DirectoryBadge[]): string;
