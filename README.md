![Loot Split: fair loot for your party in Albion Online, without the maths](pictures/loot-split.png)

# Loot Split

Open the loot chests in the game, and Loot Split does the rest: it adds up what is in them, says what everybody gets, shows
who takes what, and who pays whom at the end. Free, for Windows 10 and 11 and for Mac. Your party needs nothing but a link.

> Loot Split is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.
>
> **Use it at your own risk.** Loot Split reads the game's network traffic, which Albion Online's terms may not allow, and that could affect your account.

> 🚧 **Under construction.** Loot Split is new and still being tested, and the Mac version is the newest part. Things can go wrong, so look at
> the numbers before anybody pays. **Feedback is very welcome**, also when everything worked: [write it here](https://github.com/snurrgos/loot-split/issues/new)
> (you need a free GitHub account), or see [Problem or idea?](#problem-or-idea)

**Not tested yet**, so tell us if you do one of these: a real split all the way to the payment, uninstalling on a Mac, and an Intel Mac.

**Known fault:** letting the next one go first gives an error when it is pressed on the party page, or by somebody who joined the split. The host
can still press it. A fix is on its way.

The pictures on this page are from an earlier version.

**On this page:** [Windows](#windows) · [Mac](#mac) · [How it works](#how-it-works) · [Together with your party](#together-with-your-party) · [Problem or idea?](#problem-or-idea)

The steps for Windows come first. **On a Mac? [Go to the Mac part](#mac).**

<a id="windows"></a>

## [⬇ Download Loot Split for Windows](https://github.com/snurrgos/loot-split/raw/main/LootSplit-Setup.exe) (25 MB, version 28)

1. Download it and double-click `LootSplit-Setup.exe`. Windows will warn you, see below.
2. Read the page "Before you install", tick the box and press Install.
3. Open Loot Split with its icon on the desktop or in the Start menu.
4. Change zone once in the game. The top line then says that it hears your game, and your character's name is filled in.

There is no account to make. Loot Split tells you when a new version is out.

### Why Windows warns you

Loot Split has no paid signature, so Windows does not know who made it. You will probably see:

- **In the browser:** that the file is not commonly downloaded. Choose "Keep".
- **When you open it:** "Windows protected your PC". Choose "More info", then "Run anyway".
- **A yellow question** about an "Unknown publisher", once, for the installer. Windows does not ask again when you play.

These warnings are there for a good reason. Only go on if you got the file from this page and you trust it. You can
[check the file](#check-the-file) first, and the [source](source) is here to read. If your Windows has Smart App Control on, it
blocks Loot Split altogether. Please don't switch that off for this: open your party's link in a browser instead.

### What it installs

- **Loot Split** itself, in Program Files, with an icon.
- **Loot Split Listener**, a small Windows service with administrator rights. Windows lets only an administrator listen to the
  network, so this part is allowed once, during the install. It is off until Loot Split opens and stops when Loot Split closes.
  It only passes on what goes between your PC and Albion's own servers, and only to Loot Split on the same PC. It sends nothing
  to the game or the internet.
- **One rule in Windows' firewall**, so that Albion's own servers can reach that part. Nothing else can.

Uninstalling removes all three.

### If you have version 22 or older

Install this one over it. The first time you open it, it closes the old one, takes over your splits and settings, and removes the
old program. Don't uninstall the old one yourself first: that deletes your saved splits.

### To remove it from Windows

Windows Settings, Apps, Loot Split. It asks if your saved splits may go too.

### The older version

If this one does not work for you, [version 22](https://github.com/snurrgos/loot-split/raw/main/LootSplit.zip) (35 MB) is still
here. Remove the new one first and answer No when it asks about your splits. Then right-click the zip, choose "Extract All" and
double-click "Install Loot Split" in the new folder. Tell us [what went wrong](https://github.com/snurrgos/loot-split/issues/new),
please.

<a id="mac"></a>

## [⬇ Download Loot Split for Mac](https://github.com/snurrgos/loot-split/raw/main/LootSplit.pkg) (82 MB, version 28)

For macOS 13.5 or newer. It has been used on a Mac with an Apple chip. It is built for Intel Macs too, but nobody has tried it on one yet:
[tell us](https://github.com/snurrgos/loot-split/issues/new) how it goes.

1. Download it and open `LootSplit.pkg`. Your Mac stops it the first time, see below.
2. Go through the installer. It asks for your Mac's password once.
3. Open Loot Split from Applications.
4. Change zone once in the game. Your character's name is then filled in.

### Why your Mac stops it

Loot Split has no paid signature from Apple, so your Mac can't check who made it. If you got the file from this page and you trust it,
you can allow this one file:

1. Open `LootSplit.pkg`. Your Mac says that it could not check it. Press **Done** (Swedish: **Klar**), not the button that moves it to the Trash.
2. Open **System Settings**, then **Privacy & Security**, and scroll down to the line about LootSplit.pkg.
   (Swedish: **Systeminställningar**, **Integritet och säkerhet**.)
3. Press **Open Anyway** (Swedish: **Öppna ändå**) and confirm.

This allows only this file. Your Mac's protection stays on, and please leave it on. You can [check the file](#check-the-file) first, and
the [source](source) is here to read.

### What it installs on a Mac

- **Loot Split** in Applications.
- **Loot Split Listener**, the small part that hears the game. macOS lets only an administrator listen to the network, and that is why the
  installer asks for your password. It is off until Loot Split opens and stops when Loot Split closes. macOS itself gives it only what
  goes between your Mac and Albion's own servers. It opens no port, gives its administrator rights away before it passes anything on, and
  sends nothing to the game or the internet.
- **A small part that tidies up.** It takes the listener away if you put Loot Split in the Trash.

Your Mac may say that Loot Split has added background items. Those are the last two.

### To remove it from a Mac

Open Loot Split. In the menu **Loot Split** at the top of the screen, choose **Uninstall Loot Split…**. It asks if your saved splits may go
too. You can also put Loot Split in the Trash: the rest goes about a minute later, and your saved splits stay in the folder LootSplit in
your home folder.

![Taking the loot: what each gets, whose turn it is and how far everybody is](pictures/taking.png)

## How it works

Albion's servers tell your game what is in a chest when you open it, and which items move. Loot Split listens to those same
messages on your own computer and does the sums. It works the same on Windows and Mac.

1. **It listens.** A small part picks out only the messages between your computer and Albion's own servers. Everything else is left alone.
2. **It reads the chests.** Open a loot chest, and Loot Split sees every item in it, how many there are and the value the game gives them.
   If the game has no value for an item, it looks up a market price.
3. **It works out the shares.** The value of all chests together, divided by everybody who shares. With 6,000,000 silver of loot and
   4 people, everybody may take 1,500,000.
4. **It counts who takes what.** You take in turns. What leaves a chest counts for whoever's turn it is, and what is put back is taken off
   again. Somebody who has Loot Split too gets their own takes counted by their own program.
5. **It settles up.** Whoever took more than their share pays those who got less, in as few payments as possible. Loot Split only says who
   pays whom. You pay each other in the game yourselves.

It can't see a chest that nobody with Loot Split has opened, and it can't take, move or pay anything for you. If it is not sure who took
something, it asks.

## How an evening goes

1. **Who shares.** Your party fills in by itself. Untick whoever gets no share.
2. **Scan the chests.** Open each loot chest once, then lock it in.
3. **Take the loot.** Everybody takes up to their share, one after the other. You see it fill up live.
4. **Finished.** It says who pays whom, with a line to paste in party chat.

## What it does and does not do

- It only reads what the game sends to your own PC or Mac. It sends nothing to the game and changes nothing in it.
- It asks albion-online-data.com for prices and albiononline.com for item pictures. Only item names go there.
- It asks this page if there is a new version. Nothing about you goes along, you can switch it off, and only news
  that is signed by its maker counts.
- Your splits stay on your PC or Mac. Only while you open a party page, or join one, does that split also go over the internet to
  the people in it.
- Loot Split is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.

## Together with your party

![The party page on a phone: who are you, your turn, and what you get at the end](pictures/phone.png)

**One person scans.** That is the host, and best your party leader. Everybody else waits and takes nothing until the chests are
locked in. Their programs do not scan, they only count what their own player takes afterwards.

The host chooses "I host the split" when Loot Split opens, presses "Make an invite link", then "Copy the invite link", and sends the link to the party.

- **Without Loot Split:** open the link in a browser and follow the split there. Nothing to install.
- **With Loot Split:** choose "I join somebody else's split" when it opens, and paste the link. Your own game then says what you took.

**Messages.** Everybody on the party page can write to each other, with ready-made buttons such as "I want to go first" or their
own words. You can mute anybody for yourself, and the host can send people out or switch messages off.

**Your turn.** It says so in large letters, with a sound you can switch off. The host or the party leader changes the order by
dragging the names, or with arrows.

**The party leader** locks the chests in, says whose turn it is and ticks who has paid. That is the host, until they let somebody
else lead. Nobody can take the lead from somebody else: they ask, and the party leader says yes or no.

Whoever has the link can come in until the host locks the page, so do not post it in public. The page runs at Cloudflare, a
hosting company. It holds character names, the split and the last 30 messages, never a password, and forgets the split when the host closes the
page, or an hour after the host's program was last seen.

## Problem or idea?

Loot Split is under construction, so what you write really helps. Good to know: Windows or Mac, how many you were, what you expected and
what happened instead.

In Loot Split, press Menu, then "Problem or idea?". You write what happened, copy the report and paste it in
[a new message here](https://github.com/snurrgos/loot-split/issues/new). Nothing is sent by itself, you can read all of it first, and the
names of players are not in the report. Everybody can read what you post here.

## Check the file

In PowerShell: `Get-FileHash .\LootSplit-Setup.exe`. It should say:

- LootSplit-Setup.exe, version 28: `118a6980c09da7baf3d21bb8c122e4e747f57897bebe72b907d21f4ce7cd387a`
- LootSplit.zip, version 22: `089d9032031a936d1b0eeecda8582d6690afbd01d3ee4edea06144feb53f8d2d`

On a Mac, in Terminal: `shasum -a 256 ~/Downloads/LootSplit.pkg`. It should say:

- LootSplit.pkg, version 28: `f608ca956c3917258f11c9e594c5751b8cc46cf6c1cdcc7433ce6887d0005a42`

Free software under the GPL-3.0, with the [source](source) on this page. It comes with Node.js, Microsoft's WebView2 control (Windows only) and
the Cinzel lettering, each under its own licence, which is installed along with it.

Made by [Snurrgos](https://www.twitch.tv/snurrgos), who plays Albion live on Twitch.
