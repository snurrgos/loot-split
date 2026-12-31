[← Back to Loot Split](../README.md)

# What it reads and sends

> **Use it at your own risk.** Loot Split reads the game's network traffic, which Albion Online's terms may not allow, and that could affect your account.

## How it hears the game

Albion's servers tell your game what is in a chest when you open it, and which items move. Loot Split listens to those same
messages on your own computer and does the sums. It works the same on Windows and Mac.

1. **It listens.** A small part picks out only the messages between your computer and Albion's own servers. Everything else is left alone.
2. **It reads the chests.** Open a loot chest, and Loot Split sees every item in it, how many there are and the value the game gives them.
   If the game has no value for an item, it counts as 0, and the program says so.
3. **It works out the shares.** The value of all chests together, divided by everybody who shares. With 6,000,000 silver of loot and
   4 people, everybody may take 1,500,000.
4. **It counts who takes what.** Somebody who has Loot Split too gets their own takes counted by their own program. For the others you can take
   one at a time: what leaves the chest then counts for whoever's turn it is. Or everybody takes at once, and it asks who took what. What is
   put back is taken off again.
5. **It settles up.** Whoever took more than their share pays those who got less, in as few payments as possible. Loot Split only says who
   pays whom. You pay each other in the game yourselves.

It can't see a chest that nobody with Loot Split has opened, and it can't take, move or pay anything for you. If it is not sure who took
something, it asks.

## What it does and does not do

- It only reads what the game sends to your own PC or Mac. It sends nothing to the game and changes nothing in it.
- It asks albiononline.com for item pictures. Only item names go there. The value of an item is the one your own game shows, never from the market.
- It asks this page if there is a new version. Nothing about you goes along, you can switch it off, and only news
  that is signed by its maker counts.
- Your splits stay on your PC or Mac. Only while you open a party page, or join one, does that split also go over the internet to
  the people in it.
- Loot Split is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.

## Check the file

These numbers show that you have the same file as the one on this page.

On Windows, in PowerShell: `Get-FileHash .\LootSplit-Setup.exe`. It should say:

- LootSplit-Setup.exe, version 2.12: `181651687350a7916bd856b1b1ae4cf983dcddbc7dcbab20385638a202bead71`
- LootSplit.zip, version 22: `089d9032031a936d1b0eeecda8582d6690afbd01d3ee4edea06144feb53f8d2d`

On a Mac, in Terminal: `shasum -a 256 ~/Downloads/LootSplit.pkg`. It should say:

- LootSplit.pkg, version 2.12: `dc7541b7179447f904a556a8102bb44e5a34a513169e3f3690a6174ab9f47cb6`
