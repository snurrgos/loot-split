[← Back to Loot Split](../README.md)

# The source, and building it yourself

Loot Split is free software under the [GPL-3.0](../LICENSE). You may read it, change it and share it under the same licence. The
[source](../source) is what the programs on this page are built from.

| Folder | What is in it |
|---|---|
| [app](../source/app) | The program: its window's pages, how it reads the game, prices and updates |
| [lib](../source/lib) | The splitting rules and the reader of the game's messages |
| [common](../source/common) | Look, letters and words that all pages share |
| [share](../source/share) | The party page that friends open in a browser |
| [windows](../source/windows) | The Windows window, listener and installer |
| [mac](../source/mac) | The Mac window, listener and installer |

## Look at it without the game

With [Node.js](https://nodejs.org) 20 or newer, in the `source` folder:

    npm run demo

It opens a made-up party of five. Nothing is installed.

## Build it

`build.js` makes the installers, and its first lines say what each command does and needs. For the Mac: `node build.js mac`, on a Mac
with Apple's command line tools. For Windows: `node build.js setup`, with the .NET SDK and NSIS. The versions of Node.js that go into the
installers come from nodejs.org, and the build only takes the exact published files.

## What comes with it

Node.js, Microsoft's WebView2 control (Windows only) and the Cinzel and Inter letters, each under its own licence, which is installed along with it.

## The other folders on this page

`update` is what installed programs look at to hear about a new version. `pictures` and `docs` belong to these pages.
