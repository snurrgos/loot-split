![Loot Split: fair loot for your party in Albion Online, without the maths](pictures/loot-split.png)

**Loot Split adds up the loot chests in Albion Online, shows who takes what, and says who pays whom at the end.**
It's free, and your party needs nothing but a link.

<a id="windows"></a><a id="mac"></a>

| Windows 10 and 11 | Mac (macOS 13.5 or newer) |
|:---:|:---:|
| **[⬇ Download for Windows](https://github.com/snurrgos/loot-split/raw/main/LootSplit-Setup.exe)** | **[⬇ Download for Mac](https://github.com/snurrgos/loot-split/raw/main/LootSplit.pkg)** |
| version 2.12, 25 MB | version 2.12, 82 MB |
| [How to install it](docs/windows.md) | [How to install it](docs/mac.md) |

Windows or your Mac will warn you the first time, because Loot Split has no paid signature. The install pages show what to press.

> 🚧 **Under construction.** Loot Split is new and still being tested, so look at the numbers before anybody pays.
> **Feedback is very welcome**, also when everything worked: [tell us how it went](https://github.com/snurrgos/loot-split/issues/new) (you need a free GitHub account).
>
> ⚠️ **Do you have a version before 2.8? Please update.** Older versions counted any single thing worth more than 214,748 silver
> far too low. 2.8 counts it with the full value your game shows.
>
> **What is tested:** version 2.12 has only been tried with a made-up game so far. It is version 2.10 with the picture for
> streamers and “Close split” added, and 2.10 has been used on Windows in a real game, by the host only. Several people with Loot Split open in the same real split is not tested yet. Not tested yet: dragging the file for streamers into OBS on Windows or a Mac (it works in OBS on Linux), a long split, uninstalling on a Mac, and Intel Macs.

> ⚠️ **Use it at your own risk.** Loot Split reads the game's network traffic, which Albion Online's terms may not allow, and that could affect your account.
> It is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.

## How it works

1. **Who shares.** Say that you host. Your party fills in by itself, and every name has a switch: In or Out.
2. **Scan the chests.** Press “Start scanning chests” and open the loot chests in the game. They get in by themselves. A bank waits until you press “Add it”, because it can be your own. Press “Done” and the chests are locked. “Scan more” opens it again. A sign always says if it is scanning.
3. **Take.** Everybody at once, or one at a time: press a name, and that person takes. You see who took what. Drag a name to move it. “Copy for party chat” gives you a text to paste in the game.
4. **Pay each other.** It says who pays whom. You trade the silver in the game yourselves.

**Undo** takes back your last press. Done? **Close split** at the top ends it at any time and keeps it in Earlier splits. **Cancel split** is for one that went wrong: it is not kept there.

| Scan the chests | Take the loot | Settle up |
|:---:|:---:|:---:|
| ![Scanning: what is in the chest, what it is worth, and the button that locks it](pictures/scanning.png) | ![Taking the loot: whose turn it is, what is left in the chest, and how far everybody is](pictures/taking.png) | ![Settling up: who pays whom, and how much](pictures/settle.png) |

The pictures show a made-up party, without the item pictures you see in the program.

## Read more

- [Together with your party](docs/party.md): the invite link, turns, messages and the party leader
- [Show the split on your stream](docs/streaming.md): one file you drag into OBS, for streamers
- [What it reads and sends](docs/safety.md): how it hears the game, what stays with you, and how to check the files
- [Install, remove and the older version on Windows](docs/windows.md)
- [Install and remove on a Mac](docs/mac.md)
- [The source, and building it yourself](docs/building.md)

## Problem or idea?

In Loot Split, press Menu, then "Problem or idea?". You write what happened, copy the report and paste it in
[a new message here](https://github.com/snurrgos/loot-split/issues/new). Good to know: Windows or Mac, how many you were, what you expected
and what happened instead. Nothing is sent by itself, you can read all of it first, and the names of players are not in the report.
Everybody can read what you post here.

---

Free software under the [GPL-3.0](LICENSE). Made by [Snurrgos](https://www.twitch.tv/snurrgos), who plays Albion live on Twitch.
