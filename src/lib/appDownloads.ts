export const APP_DOWNLOAD_PAGE_PATH = "/download-app";

// Published release only. Update this when the installer has actually been uploaded.
export const WINDOWS_APP_DOWNLOAD = {
    version: "0.5.0",
    platform: "Windows · 64-bit",
    size: "217 MB",
    url: "https://github.com/Lukasso7788/my-session/releases/download/desktop-v0.5.0/MySession-Setup-0.5.0.exe",
} as const;

export const MAC_APP_DOWNLOAD = {
    version: "0.4.4",
    appleSilicon: "https://github.com/Lukasso7788/my-session/releases/download/desktop-mac-v0.4.4/MySession-0.4.4-mac-arm64.dmg",
    intel: "https://github.com/Lukasso7788/my-session/releases/download/desktop-mac-v0.4.4/MySession-0.4.4-mac-x64.dmg",
} as const;

export const ANDROID_APP_PAGE_PATH = "/download-android";
export const ANDROID_APP_DOWNLOAD = {
    version: "0.2.14",
    size: "59.4 MB",
    url: "https://github.com/Lukasso7788/my-session/releases/download/android-v0.2.14/MySession-Android-0.2.14-native-preview.apk",
} as const;
