[← Back to Loot Split](../README.md)

# Loot Split on a Mac

**[⬇ Download LootSplit.pkg](https://github.com/snurrgos/loot-split/raw/main/LootSplit.pkg)** (82 MB, version 2.13)

For macOS 13.5 or newer. Version 28 has been used with the real game on a Mac with an Apple chip. Version 2.13 has only been tried with a made-up game so far.
It is built for Intel Macs too, but nobody has tried it on one yet:
[tell us](https://github.com/snurrgos/loot-split/issues/new) how it goes.

1. Download it and open `LootSplit.pkg`. Your Mac stops it the first time, see below.
2. Go through the installer. It asks for your Mac's password once.
3. Open Loot Split from Applications.
4. Change zone once in the game. Your character's name is then filled in.

## Why your Mac stops it

Loot Split has no paid signature from Apple, so your Mac can't check who made it. If you got the file from this page and you trust it,
you can allow this one file:

1. Open `LootSplit.pkg`. Your Mac says that it could not check it. Press **Done** (Swedish: **Klar**), not the button that moves it to the Trash.
2. Open **System Settings**, then **Privacy & Security**, and scroll down to the line about LootSplit.pkg.
   (Swedish: **Systeminställningar**, **Integritet och säkerhet**.)
3. Press **Open Anyway** (Swedish: **Öppna ändå**) and confirm.

This allows only this file. Your Mac's protection stays on, and please leave it on. You can [check the file](safety.md#check-the-file) first, and
the [source](../source) is here to read.

## What it installs

- **Loot Split** in Applications.
- **Loot Split Listener**, the small part that hears the game. macOS lets only an administrator listen to the network, and that is why the
  installer asks for your password. It is off until Loot Split opens and stops when Loot Split closes. macOS itself gives it only what
  goes between your Mac and Albion's own servers. It opens no port, gives its administrator rights away before it passes anything on, and
  sends nothing to the game or the internet.
- **A small part that tidies up.** It takes the listener away if you put Loot Split in the Trash.

Your Mac may say that Loot Split has added background items. Those are the last two.

## To remove it

Open Loot Split. In the menu **Loot Split** at the top of the screen, choose **Uninstall Loot Split…**. It asks if your saved splits may go
too. You can also put Loot Split in the Trash: the rest goes about a minute later, and your saved splits stay in the folder LootSplit in
your home folder.
