#!/bin/zsh
set -euo pipefail
cd "${0:A:h:h}"
dir="$HOME/Library/Services"
dest="$dir/TideAtelier.app"
lsreg=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
mkdir -p "$dir"
if [[ -L "$dest" || -e "$dest" && "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$dest/Contents/Info.plist" 2>/dev/null || true)" != local.staratelier.chatgpt-service ]]; then
  echo "同名位置已有其他文件，未覆盖 $dest" >&2
  exit 1
fi
stage=$(mktemp -d "$dir/.tide-build.XXXXXX")
trap 'if [[ ! -d "$stage/previous.app" ]]; then rm -rf "$stage"; fi' EXIT
build="$stage/TideAtelier.app"
assets="$build/Contents/Resources"
mkdir -p "$build/Contents/MacOS" "$build/Contents/Helpers" "$assets/scripts"
cp service/Info.plist "$build/Contents/"
cp scripts/atelier.mjs "$assets/scripts/"
cp theme.css studio.css scenes.js tidal.js stills.js effects.js sound.js focus.js studio.js LICENSE.warm-atelier "$assets/"
/usr/bin/swiftc -swift-version 6 -O service/main.swift -o "$build/Contents/MacOS/TideAtelier"
/usr/bin/swiftc -swift-version 6 -O launcher/dock.swift -o "$build/Contents/Helpers/TideDock"
/usr/bin/codesign --force --sign - "$build/Contents/Helpers/TideDock"
/usr/bin/codesign --force --sign - "$build"
/usr/bin/codesign --verify --strict "$build"
if [[ -d "$dest" ]]; then mv "$dest" "$stage/previous.app"; fi
if ! mv "$build" "$dest"; then
  if [[ -d "$stage/previous.app" ]]; then mv "$stage/previous.app" "$dest"; fi
  exit 1
fi
if [[ -d "$stage/previous.app" ]]; then rm -rf "$stage/previous.app"; fi
"$lsreg" -f "$dest"
/System/Library/CoreServices/pbs -update
/usr/bin/swift -e 'import AppKit; NSUpdateDynamicServices()'
echo "已安装到 ChatGPT → 服务 → 打开星潮工坊"
