# Warhammer Planetary Environment for Simple Timekeeping

A Foundry VTT v14 add-on for the [Simple Timekeeping](https://foundryvtt.com/packages/simple-timekeeping) module. It adds a Warhammer 40,000 planetary calendar, the Imperial date, and an editable weather catalog.

Needs Simple Timekeeping 3.1.0 or newer. That module is not included and its files are never changed.

## What it adds

- **Warhammer 40000 Local Planetary Calendar**: a fixed 360-day year of twelve 30-day months, ten-day weeks and four 90-day seasons, with no moons and no leap years. Each planet has its own month and season names.
- **Imperial date** next to the local date, counted from a moment you choose. It follows the Terran year, so it moves on its own as world time passes.
- **Planets, biomes and locations**, edited in the Planetary Environment Manager.
- **Weather catalog**: add, change or delete the weather entries offered by Simple Timekeeping. An entry can have an icon and colour, a Foundry effect or your own video file, a Levels 3D particle preset, a looping sound, and scene colour correction. Acid Rain, Extreme Heat and Extreme Cold are included.

## Setup

1. Enable Simple Timekeeping and this module.
2. In Simple Timekeeping's calendar list, choose **Warhammer 40000 Local Planetary Calendar**. (The "Imperial Calendar (Warhammer)" in the same list is the Warhammer Fantasy one, with Mannslieb and Morrslieb.)
3. Open **Configure Settings → Warhammer Planetary Environment** and enter the Imperial date: check number, year, year fraction and millennium. For 3 412 854.M42 these are 3, 412, 854 and 42.
4. Press **Set Anchor to Current World Time** there, so that this date is right for the current in-game moment.
5. Open the **Planetary Environment Manager** to name your planet, months, seasons and biomes. Empty month names are shown as M1–M12.

Pick weather from Simple Timekeeping's own weather menu.

## Where your data is kept

- **Public:** `Data/st-warhammer-environment/worlds/<world-id>/planetary-data.json`: planets, biomes, location names and the weather catalog. It is outside the module folder, so updates don't touch it. Players' browsers read this file, so don't put secrets in names.
- **Private:** a journal called `Simple Timekeeping — GM Planetary State`, visible to GMs only. Don't give players ownership of it.
- **Export** saves both parts in one file. Keep that file to yourself. **Import** replaces your data only after you press Save.

If the public file can't be read, the module shows default data and blocks saving, so that your file is not overwritten. Reopen the manager to try again, or import a backup.

## Not done yet

Locations are saved but don't control weather by themselves. Planned: weather generation per location, weather that expires, region overrides, a history view, and effects on characters.

## Foundry installation

Install through Foundry using this Manifest URL:

https://github.com/woopseg/Impmal-Simple-Timekeeping-addon/releases/download/v0.1.28/module.json
