export const APP_DOWNLOAD_PAGE_PATH = "/download-app";

// Published release only. Update this when the installer has actually been uploaded.
export const WINDOWS_APP_DOWNLOAD = {
    version: "0.5.8",
    platform: "Windows · 64-bit",
    size: "122 MB",
    url: "https://github.com/Lukasso7788/my-session/releases/download/desktop-latest/MySession-Setup-0.5.8.exe",
} as const;

export const MAC_APP_DOWNLOAD = {
    version: "0.4.4",
    appleSilicon: "https://github.com/Lukasso7788/my-session/releases/download/desktop-mac-v0.4.4/MySession-0.4.4-mac-arm64.dmg",
    intel: "https://github.com/Lukasso7788/my-session/releases/download/desktop-mac-v0.4.4/MySession-0.4.4-mac-x64.dmg",
} as const;

export const ANDROID_APP_PAGE_PATH = "/download-android";
export const ANDROID_APP_DOWNLOAD = {
    version: "0.2.15",
    size: "59.5 MB",
    url: "https://github.com/Lukasso7788/my-session/releases/download/android-v0.2.15/MySession-Android-0.2.15-native-preview.apk",
} as const;
