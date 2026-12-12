#!/bin/zsh
set -eu
dest="$HOME/Library/Services/TideAtelier.app"
if [[ ! -e "$dest" ]]; then echo '服务未安装。'; exit 0; fi
if [[ -L "$dest" || "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$dest/Contents/Info.plist")" != local.staratelier.chatgpt-service ]]; then
  echo "目录不属于星潮，未删除。" >&2
  exit 1
fi
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$dest"
trash=$(mktemp -d "$HOME/.Trash/星潮服务.XXXXXX")
mv "$dest" "$trash/"
/System/Library/CoreServices/pbs -update
/usr/bin/swift -e 'import AppKit; NSUpdateDynamicServices()'
echo '星潮菜单服务已移到废纸篓。当前窗口的外观不受影响。'
