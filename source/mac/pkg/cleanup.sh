#!/bin/sh
# macOS starts this when Loot Split in Applications is changed or gone, and once at each start of the Mac. If the program was put in
# the Trash, the listening part and everything else the installer put here goes too. The saved splits (~/LootSplit) are not touched.
P="/Library/Application Support/Loot Split"; A="/Applications/Loot Split.app"; L=io.github.snurrgos.lootsplit
# An update takes the old one away for a moment, so it has to be gone for a whole minute
i=0; while [ $i -lt 12 ]; do [ -e "$A" ] && exit 0; /bin/sleep 5; i=$((i+1)); done
# Moved to another folder is not gone
/usr/bin/mdfind "kMDItemCFBundleIdentifier == '$L'" 2>/dev/null | /usr/bin/grep -v -e '/\.Trash' -e '^/Volumes/' | /usr/bin/grep -q . && exit 0
# Still on, with a split perhaps: wait until it is closed
while /usr/bin/pgrep -f "^$P/node " >/dev/null; do /bin/sleep 10; done
[ -e "$A" ] && exit 0
exec "$P/uninstall.sh"
