# Investigation Board (SebsokK fork)

A fork of **[Investigation Board](https://github.com/mordachai/investigation-board)** by Mordachai, a shared clue board for Foundry VTT: everyone at the table creates, moves and connects notes on the scene, while the GM decides what the players have found.

This version is made for boards laid out **straight on a map**, where space is short and text has to stay readable. It is based on v6.2.0 and keeps all of its features.

<img width="900" alt="Photos, sticky notes and an index card joined by red yarn on a town map" src=".github/readme/fork-board.jpg" />

## Install

Paste this in the *Manifest URL* field of Foundry's *Install Module* window:

```
https://github.com/SebsokK/investigation-board/releases/latest/download/module.json
```

Foundry **v14**. The fork has the same id as the original, so it **replaces** it, and your existing notes keep working. If the original is installed, uninstall it first. Pasted and dropped images are kept in the module's `storage` folder: back it up before uninstalling.

> A GM must be online for players to create and edit notes.

Tested as GM on Foundry 14.371, not yet with a player account.

## What This Fork Changes

### Write on the board

**Double-click the board** to pin a sticky note there and type. **Double-click a note** to edit its text in place: stickies, photo captions, index cards and lists. Click elsewhere or press **Esc** to save. Zoomed out, the note grows while you write, so you can read it.

<img width="700" alt="A sticky note being edited in place, with the bar of actions above it" src=".github/readme/fork-write.jpg" />

### Common actions above the note

Select a note and a small bar gives you its color, red circles, picture, yarn, hide or reveal, and a larger view. **…** or a right-click opens the rest. Select several notes to hide, reveal or recolor them together.

<img width="700" alt="The bar above a selected photo, with its short menu open" src=".github/readme/fork-bar.jpg" />

### Notes that fit their text

Sticky notes, photos and index cards take the size of what is written on them. Resize one by hand and it keeps your size, until you tick **Fit note to text** in its settings.

### A handmade look

- Two handwritten fonts that stay readable when small: **Kalam** (the default) and **Gochi Hand**.
- Paper textures, lifted corners, a slight tilt around the pin, and softer paper and ink colors.
- **Red circles**: while writing, select words and click the circle, or type `((like this))`.
- Short animations when notes arrive or move. The tilt and the animations can be turned off.

### Also

- The toolbar has six buttons instead of twelve.
- Finish a yarn by clicking anywhere on the other note, not just on its pin.
- Notes in Rock Salt, the former default font, change to Kalam once per world.
- The Sci-Fi theme hasn't been tested with these changes. Its setting only shows in worlds that already use it.

---

*The rest of this page is adapted from the original documentation. Its videos and pictures show the original module.*

## Watch: Build a Case from Scratch

**Part 1: Setting up the investigation.** Reveal the map room by room with regions (no token vision or walls), track clues in Case Files and mark them found, then build the board with notes, photos and yarn.

[<img width="900" alt="Part 1: Setting up an investigation" src="https://raw.githubusercontent.com/mordachai/investigation-board/main/.github/readme/video-part-1.webp" />](https://youtu.be/ndYf-srGVl0)

**Part 2: Three ways to run it.** Clue and region buttons on a journal image, controls inside your journal text, and one-click macros for the hotbar or for map buttons with Macro Button.

[<img width="900" alt="Part 2: Three ways to run the investigation" src="https://raw.githubusercontent.com/mordachai/investigation-board/main/.github/readme/video-part-2.webp" />](https://youtu.be/6F_LjsjWrV8)

> English audio plays by default for English-language viewers. If you hear Portuguese, open ⚙ **Settings → Audio track → English**.

## Eight Notes, Three Boards

**Sticky** · **Photo** · **Index card** · **Handout** · **Document** · **List** · **Audio** · **Video**, plus standalone **pins**. The compendium *Investigation Board Scenes* ships three ready boards.

**Corkboard** (Classic theme)

<img width="900" alt="All notes on the Corkboard scene" src="https://raw.githubusercontent.com/mordachai/investigation-board/main/.github/readme/board-corkboard.webp" />

**Detective's Office** (Classic theme)

<img width="900" alt="All notes on the Detective's Office scene" src="https://raw.githubusercontent.com/mordachai/investigation-board/main/.github/readme/board-office.webp" />

## Quick Start

1. Open the **Investigation Board** toolbar (magnifying glass), then double-click the board for a sticky note, or pick another type in the toolbar. **…** holds handouts, audio, video, pins, notes from files and batch edit.
2. **Connect**: click a note's pin, or the yarn button above it, then another note. Right-click empty canvas while connecting to create a new linked note there.
3. **Drag anything in**: Actors, Items, Scenes, journal pages, sounds, image files, or paste an image (Ctrl+V).
4. **Select a note** for its common actions. **Right-click** it for all settings, stamps, frame swap and the linked document.
5. **GM**: open **Case Files** to decide what players have discovered, and reveal maps region by region.

**Shift + drag** a pin to move it · **Alt + drag** to resize it · **Delete**, **Ctrl+C / V**, **Ctrl+Z** work for everyone · **Esc** cancels a connection.

## What's Inside

- **Case Files** (GM): every clue in one window. Hidden, partly found (actor name stays "???") or found; the notes show up for players on cue. One button lists only what's still to be discovered.
- **Journal clue controls**: drop a clue into your journal and reveal it, show it to players or move the party from the text.
- **Scene Regions**: a veil over the scene, lifted one region at a time.
- **[Alternate Scenes](#alternate-scenes)**: show different versions of the same location to different players.
- **Macros**: one click turns clues and regions into hotbar macros. Pairs with [Macro Button](https://github.com/mordachai/macro-button).
- **Write on the board**: double-click a sticky note, photo, index card or list and type right on it. Circle the words that matter with **Ctrl+B**: a pen line, or neon in the Sci-Fi theme.
- **[Text on the scene](#text-on-the-scene)**: give a handout text and tick **Transparent BG**, and only the words show.
- **Scene levels**: notes stay on the level where they were made, so one level can be your notebook. The GM moves them with right-click → **Levels**.
- **Journal pages as documents**: right-click a text page → **Text to Document Note**. Long pages split into numbered notes, and unrevealed GM secrets are left out.
- **Video notes**: CCTV, CRT, projector or phone footage with grain, glitches and a running timestamp, played in sync for all. [Watch](https://youtu.be/Lvu1c6NTcsU)
- **[Lists and timelines](#lists-and-timelines)**: tick items off right on the board, keep a timeline that sorts itself, and hide items until they're discovered.
- **Adventures**: export an Adventure and its Case Files, alternate maps and macros go with it.

### Alternate Scenes

**Watch how to set up Alternate Scenes.** Add a different map for the same location, then choose who can see it by selecting players or assigning a key item. Preview the alternate map as the GM and show it to everyone when the time is right.

[<img width="900" alt="Watch the Alternate Scenes tutorial" src=".github/readme/video-alternate-scenes.webp" />](https://youtu.be/dJXCElLcG0E)

### Text on the scene

Handout notes can hold text. Write it in the edit window and pick its ink, font and size (up to 200). The font list shows each name in its own font; the Classic (left) and Sci-Fi (right) themes have their own fonts and inks. Tick **Transparent BG** to hide the picture and leave only the words on the scene, and untick **Pin** to hide the pin. Double-click the text on the board to change it.

<img width="49%" alt="Handout edit window with the font list open, Classic theme" src="https://raw.githubusercontent.com/mordachai/investigation-board/main/.github/readme/handout-text.webp" /> <img width="49%" alt="Handout edit window with the font list open, Sci-Fi theme" src="https://raw.githubusercontent.com/mordachai/investigation-board/main/.github/readme/handout-text-scifi.webp" />

### Lists and timelines

A List note holds one item per line. Click an item on the board to tick it off for everyone; double-click the note to edit its lines, and use the magnifying glass above it for a larger view. Pick a style in the note's **All Settings**: **Bullets**, **Boxes**, **Numbered** or **Timeline**.

**Timeline.** Write one event per line, date first:

```
14 Oct 1925, 22:15 | Delia leaves the party
14 Oct 1925, 23:40 | Lights seen in the boathouse
Day 3, night | Body found
```

The note sorts the events by date (the text stays as you wrote it). It reads dates like `1925-10-14`, `14 Oct 1925`, `10/14/1925`, times like `23:40` or `11pm`, words like *night* or *dawn*, and your world calendar's month names. Game dates such as `Day 3, 22:00` sort by their numbers. An event whose date it can't read stays after the line above it. The **Game time** button writes the current date and time from the game calendar.

**Hidden items (GM).** Right-click an item to hide it from players, and reveal it when they discover it. On a timeline you can also show only its date: players see when something happened, with its text blacked out. You can also start a line with `[hidden]` or `[date]` in the edit window, or use the eye button in the larger view. Players never see hidden lines, not even in the edit window, and editing the list doesn't remove them.

**Add Event / Add Item.** Right-click a list to add a line without opening the edit window. Anyone can add one. The GM can add it already hidden.

The **Timeline Dates** setting decides whether `05/10/1925` means 5 October or May 10. It's set from the GM's computer the first time and applies to everyone.

## Settings

| Setting | What it does |
| --- | --- |
| **Configure Appearance** | Font and size, default note and ink colors, pin set (or no pins), stamp color and folder, connection width. Players can set their own colors. |
| **Configure Note Defaults** (GM) | Default size and placeholder text of each note type. |
| **Player Permissions** (GM) | Optional: let players browse or upload files. The board itself needs no permission. |
| **Automatic Scale per Scene** | Sizes notes to the map's width. With it on, *Scene Scale* is a multiplier; off, a fixed scale. |
| **Note Tilt** | How much notes lean. 0 keeps them straight. |
| **Board Animations** | Notes and yarn move when added or moved. Each player can turn it off. |
| **Show Selection Controls** | Selection box and rotate handle on selected notes. **Allow Scaling** adds the resize handle. |
| **Drop Clues as Photos** | Clues dropped into a journal become small photos instead of links. Alt + drop does the other. |
| **Timeline Dates** | Whether timelines read `05/10/1925` as day first or month first. Set from the GM's computer the first time; the same for everyone. |
| **Character Name Key** | Where photo notes read an actor's name, e.g. `prototypeToken.name` or `system.alias`. |

## Credits and License

Investigation Board is made by [Mordachai](https://github.com/mordachai/investigation-board). If you like it, [support them on Ko-fi](https://ko-fi.com/W7W01A1ZN1).

The changes in this fork were made by SebsokK with Claude (AI).

[MIT License](LICENSE). The Kalam and Gochi Hand fonts are under the [SIL Open Font License](assets/fonts/kalam-OFL.txt).
