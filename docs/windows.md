[← Back to Loot Split](../README.md)

# Loot Split on Windows

For Windows 10 and 11. **[⬇ Download LootSplit-Setup.exe](https://github.com/snurrgos/loot-split/raw/main/LootSplit-Setup.exe)** (25 MB, version 28)

1. Download it and double-click `LootSplit-Setup.exe`. Windows will warn you, see below.
2. Read the page "Before you install", tick the box and press Install.
3. Open Loot Split with its icon on the desktop or in the Start menu.
4. Change zone once in the game. The top line then says that it hears your game, and your character's name is filled in.

There is no account to make. Loot Split tells you when a new version is out.

## Why Windows warns you

Loot Split has no paid signature, so Windows does not know who made it. You will probably see:

- **In the browser:** that the file is not commonly downloaded. Choose "Keep".
- **When you open it:** "Windows protected your PC". Choose "More info", then "Run anyway".
- **A yellow question** about an "Unknown publisher", once, for the installer. Windows does not ask again when you play.

These warnings are there for a good reason. Only go on if you got the file from this page and you trust it. You can
[check the file](safety.md#check-the-file) first, and the [source](../source) is here to read. If your Windows has Smart App Control on, it
blocks Loot Split altogether. Please don't switch that off for this: open your party's link in a browser instead.

## What it installs

- **Loot Split** itself, in Program Files, with an icon.
- **Loot Split Listener**, a small Windows service with administrator rights. Windows lets only an administrator listen to the
  network, so this part is allowed once, during the install. It is off until Loot Split opens and stops when Loot Split closes.
  It only passes on what goes between your PC and Albion's own servers, and only to Loot Split on the same PC. It sends nothing
  to the game or the internet.
- **One rule in Windows' firewall**, so that Albion's own servers can reach that part. Nothing else can.

Uninstalling removes all three.

## To remove it

Windows Settings, Apps, Loot Split. It asks if your saved splits may go too.

## If you have version 22 or older

Install this one over it. The first time you open it, it closes the old one, takes over your splits and settings, and removes the
old program. Don't uninstall the old one yourself first: that deletes your saved splits.

## The older version

Only if the new one does not work for you: [version 22](https://github.com/snurrgos/loot-split/raw/main/LootSplit.zip) (35 MB) is still
here. Remove the new one first and answer No when it asks about your splits. Then right-click the zip, choose "Extract All" and
double-click "Install Loot Split" in the new folder. Please tell us [what went wrong](https://github.com/snurrgos/loot-split/issues/new).
