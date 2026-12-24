#!/bin/sh
# Takes away what the installer put here, by name, and nothing else. The saved splits (~/LootSplit) are not touched: Loot Split asks about those.
[ "$(/usr/bin/id -u)" = 0 ] || { echo "This needs an administrator."; exit 1; }
P="/Library/Application Support/Loot Split"; L=io.github.snurrgos.lootsplit
# A Loot Split whose window is gone may still be on. It saves its split when it is told to stop.
N="^/Library/Application Support/Loot Split/node "; /usr/bin/pkill -TERM -f "$N"; i=0; while /usr/bin/pgrep -f "$N" >/dev/null && [ $i -lt 20 ]; do /bin/sleep 0.5; i=$((i+1)); done; /usr/bin/pkill -KILL -f "$N"
/bin/launchctl bootout system/$L.listener 2>/dev/null
/bin/rm -f "/Library/LaunchDaemons/$L.listener.plist" "/Library/LaunchDaemons/$L.cleanup.plist" /var/run/loot-split.sock
/bin/rm -f "$P/node" "$P/loot-split.js" "$P/LootSplitListener" "$P/license.txt" "$P/node-license.txt" "$P/fonts-license.txt" "$P/notice.txt" "$P/uninstall.sh" "$P/cleanup.sh" "$P/$L.listener.plist" "$P/$L.cleanup.plist"
/bin/rmdir "$P" 2>/dev/null
/bin/rm -rf "/Applications/Loot Split.app"
for p in app parts node.arm64 node.x64; do /usr/sbin/pkgutil --forget $L.$p >/dev/null 2>&1; done
# Last, because it may be the one that started this
/bin/launchctl bootout system/$L.cleanup 2>/dev/null
exit 0
