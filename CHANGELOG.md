# Changelog

## 0.1.28
- Fixed: if the data file could not be read, pressing Save in the Environment Manager replaced it with the defaults. Saving is now blocked until the file is read again or a backup is imported.
- Fixed: the first launch after an upgrade no longer resets the Imperial date when the old data file could not be read.
- New worlds start with one neutral planet. Existing data is not changed.
- README rewritten; the outdated install notes were removed.

## 0.1.27
- Month names are entered per planet and no longer revert to the defaults. Empty fields show M1–M12.
- Fixed the date line losing its last letter.
- Players read the public data directly and receive GM changes live.
- Weather: a stale scene profile no longer overrides changed weather, effects outside the catalog are kept, and sounds no longer get stuck looping.
- Removed the bundled test video and the built-in Strong Wind entry.
- Import asks for confirmation, and ids are cleaned.
- The year list shows Imperial years.

## 0.1.11
- File pickers for sounds and custom weather videos.

## 0.1.9
- The Weather Catalog scrolls. Added Restore Effects.

## 0.1.7
- Editable weather catalog.

## 0.1.3
- Imperial date moved to module settings.
