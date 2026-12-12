#!/bin/zsh
set -euo pipefail
cd "${0:A:h:h}"
service="$HOME/Library/Services/TideAtelier.app"
if [[ ! -f "$service/Contents/Resources/scripts/atelier.mjs" ]]; then
  ./service/install.command
fi
/usr/bin/codesign --verify --strict "$service"
dir="$HOME/Applications"
dest="$dir/ChatGPT 星潮.app"
mkdir -p "$dir"
if [[ -L "$dest" || -e "$dest" && "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$dest/Contents/Info.plist" 2>/dev/null || true)" != local.staratelier.chatgpt-launcher ]]; then
  echo "已保留同名文件，无法安装至 $dest" >&2
  exit 1
fi
stage=$(mktemp -d "$dir/.tide-launcher.XXXXXX")
trap 'if [[ ! -d "$stage/previous.app" ]]; then rm -rf "$stage"; fi' EXIT
build="$stage/ChatGPT 星潮.app"
mkdir -p "$build/Contents/MacOS" "$build/Contents/Resources"
cp launcher/Info.plist "$build/Contents/"
/usr/bin/swiftc -swift-version 6 -O launcher/main.swift -o "$build/Contents/MacOS/TideLauncher"
/usr/bin/swift launcher/icon.swift "$build/Contents/Resources/Launcher.icns"
/usr/bin/codesign --force --sign - "$build"
/usr/bin/codesign --verify --strict "$build"
if [[ -d "$dest" ]]; then mv "$dest" "$stage/previous.app"; fi
if ! mv "$build" "$dest"; then
  if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" "$dest"; fi
  exit 1
fi
if [[ -d "$stage/previous.app" ]]; then rm -rf "$stage/previous.app"; fi
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$dest"
echo "已安装 $dest"
