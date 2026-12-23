![Loot Split: fair loot for your party in Albion Online, without the maths](pictures/loot-split.png)

# Loot Split

Open the loot chests in the game, and Loot Split does the rest: it adds up what is in them, says what everybody gets, shows
who takes what, and who pays whom at the end. Free, for Windows 10 and 11. Your party needs nothing but a link.

> Loot Split is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.
>
> **Use it at your own risk.** Loot Split reads the game's network traffic, which Albion Online's terms may not allow, and that could affect your account.

## [⬇ Download Loot Split for Windows](https://github.com/snurrgos/loot-split/raw/main/LootSplit.zip) (35 MB, version 22)

1. Right-click the zip and choose "Extract All".
2. Open the new folder and double-click "Install Loot Split".
3. Windows may warn that it does not know the maker, because the program is not signed. If you trust where you got it,
   choose "More info" and "Run anyway".
4. Press "Allow it". Windows asks once each time you start it, because only an administrator may
   listen to the network. That part only listens.
5. Change zone once in the game. The top line then says that it hears your game, and your character's name is filled in.

There is nothing else to install and no account to make. Loot Split tells you when a
new version is out, and one press updates it: your splits are kept. From version 19 or older, do the same with the new zip once.
To remove it: Windows Settings, Apps, Loot Split.

![Taking the loot: what each gets, whose turn it is and how far everybody is](pictures/taking.png)

## How an evening goes

1. **Who shares.** Your party fills in by itself. Untick whoever gets no share.
2. **Scan the chests.** Open each loot chest once, then lock it in.
3. **Take the loot.** Everybody takes up to their share, one after the other. You see it fill up live.
4. **Finished.** It says who pays whom, with a line to paste in party chat.

## What it does and does not do

- It only reads what the game sends to your own PC. It sends nothing to the game and changes nothing in it.
- It asks albion-online-data.com for prices and albiononline.com for item pictures. Only item names go there.
- It asks this page if there is a new version. Nothing about you goes along, you can switch it off, and it only takes a version
  that is signed by its maker.
- Your splits stay on your PC. Only while you open a party page, or join one, does that split also go over the internet to
  the people in it.
- Loot Split is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.

## Together with your party

![The party page on a phone: who are you, your turn, and what you get at the end](pictures/phone.png)

**One person scans.** That is the host, and best your party leader. Everybody else waits and takes nothing until the chests are
locked in. Their programs do not scan, they only count what their own player takes afterwards.

The host chooses "I host the split" when Loot Split opens, presses "Open a party page", then "Copy the invite", and sends the link to the party.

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

In Loot Split, press Menu, then "Problem or idea?". You write what happened, copy the report and paste it in
[a new message here](https://github.com/snurrgos/loot-split/issues/new). Nothing is sent by itself, you can read all of it first, and the
names of players are not in the report. Everybody can read what you post here.

## Check the file

SHA-256 of LootSplit.zip: `089d9032031a936d1b0eeecda8582d6690afbd01d3ee4edea06144feb53f8d2d`

Free software under the GPL-3.0. The source is `loot-split.js` inside the zip. It comes with Node.js and the Cinzel lettering,
each under its own free licence, also inside.

Made by [Snurrgos](https://www.twitch.tv/snurrgos), who plays Albion live on Twitch.
