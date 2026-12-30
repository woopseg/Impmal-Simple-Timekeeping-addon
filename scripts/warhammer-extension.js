/* Warhammer 40,000 planetary environment extension for Simple Timekeeping.
 * Built against Foundry VTT v14 and Simple Timekeeping 3.1.0.
 * Version 0.1.28.
 */
(() => {
  "use strict";

  const BASE_MODULE_ID = "simple-timekeeping";
  const EXTENSION_ID = "st-warhammer-environment";
  const FILE_NAME = "planetary-data.json";
  const FilePickerAPI = foundry.applications.apps.FilePicker.implementation;
  const DEFAULT_SEASONS = ["Season I", "Season II", "Season III", "Season IV"];
  const WEATHER_PRESETS = [
    {
      id: "acidRain",
      label: "Acid Rain",
      color: "#B5C98A",
      icon: "fas fa-cloud-showers-heavy",
      weatherEffect: "rain",
      weatherEffect3d: "toxic"
    },
    {
      id: "extremeHeat",
      label: "Extreme Heat",
      color: "#F2A65A",
      icon: "fas fa-temperature-high",
      weatherEffect: "none",
      weatherEffect3d: "none"
    },
    {
      id: "extremeCold",
      label: "Extreme Cold",
      color: "#A9D7F5",
      icon: "fas fa-temperature-low",
      weatherEffect: "none",
      weatherEffect3d: "none"
    }
  ];

  // Values supported by the Levels 3D Preview weather-particle integration
  // used by Simple Timekeeping. Keep this list human-readable in the editor.
  const WEATHER_PARTICLE_PRESETS = [
    ["none", "None"], ["rain", "Rain"], ["heavyrain", "Heavy Rain"],
    ["snow", "Snow"], ["hail", "Hail"], ["smoke", "Smoke"],
    ["dust", "Dust"], ["sand", "Sand"],
    ["toxic", "Toxic"], ["embers", "Embers"], ["leaves", "Leaves"],
    ["stars", "Stars"], ["starfall", "Starfall"],
    ["mysteriouslights", "Mysterious Lights"]
  ];

  // Common Font Awesome classes already used by Simple Timekeeping weather
  // presets, plus a few useful environmental icons for custom entries.
  const WEATHER_ICON_CLASSES = [
    ["fas fa-cloud", "Cloud"], ["fas fa-sun", "Sun"],
    ["fas fa-cloud-sun", "Partly cloudy"], ["fas fa-smog", "Overcast / smog"],
    ["fas fa-cloud-showers-heavy", "Heavy rain"], ["fas fa-cloud-rain", "Rain"],
    ["fas fa-bolt", "Lightning"], ["fas fa-snowflake", "Snowflake"],
    ["fas fa-snowman", "Snowman"], ["fas fa-cloud-meatball", "Hail"],
    ["fas fa-water", "Mist / water"], ["fas fa-wind", "Wind"],
    ["fas fa-hurricane", "Hurricane"], ["fas fa-poo-storm", "Storm"],
    ["fas fa-star", "Star"], ["fas fa-tint", "Droplet"],
    ["fas fa-magic", "Magic"], ["fas fa-hat-wizard", "Arcane"],
    ["fas fa-ghost", "Ghost / void"], ["fas fa-moon", "Moon"],
    ["fas fa-meteor", "Meteor"], ["fas fa-icicles", "Icicles"],
    ["fas fa-cloud-sun-rain", "Sunshower"], ["fas fa-temperature-high", "High temperature"],
    ["fas fa-temperature-low", "Low temperature"], ["fas fa-fire", "Fire / heat"],
    ["fas fa-volcano", "Volcanic"], ["fas fa-leaf", "Leaves"],
    ["fas fa-eye", "Eye"], ["fas fa-skull", "Toxic / deadly"]
  ];

  // Bundled test clip removed in 0.1.27; profiles still pointing at it are dropped on load.
  const REMOVED_BUNDLED_EFFECT = "modules/st-warhammer-environment/assets/weather/wind-streams-strong.webm";
  const MONTH_COUNT = 12;
  const emptyMonths = () => Array.from({ length: MONTH_COUNT }, () => ({ name: "", abbr: "" }));
  const safeId = value => String(value ?? "").replace(/[^a-zA-Z0-9_-]/g, "_");
  const makeId = (prefix = "item") => `${prefix}-${foundry.utils.randomID(8).toLowerCase()}`;
  const cleanId = value => String(value || "world").replace(/[^a-zA-Z0-9_-]/g, "_");
  const defaultData = () => ({
    schemaVersion: 3,
    weatherCatalogInitialized: false,
    weatherCatalogDeletedIds: [],
    activePlanetId: "planet-1",
    planets: [
      {
        id: "planet-1",
        name: "Planet 1",
        seasons: [...DEFAULT_SEASONS],
        months: emptyMonths(),
        biomes: [
          { id: "planet-1-biome-1", name: "Biome 1" },
          { id: "planet-1-biome-2", name: "Biome 2" },
          { id: "planet-1-biome-3", name: "Biome 3" }
        ]
      }
    ],
    locations: [],
    weatherProfiles: [],
    privateState: { locationWeather: {}, weatherHistory: [], gmNotes: [] },
    chronology: {
      enabled: false,
      anchorWorldTime: 0,
      checkNumber: 0,
      year: 1,
      fraction: 0,
      millennium: 42
    }
  });


  const BELLATOR_CALENDAR_ID = "bellator-limunox-360";
  const DECADE_DAYS = ["Primus", "Secundus", "Tertius", "Quartus", "Quintus", "Sextus", "Septimus", "Octavus", "Nonus", "Decimus"];
  let planetaryDataCache = null;
  let lastLocalRevision = 0;
  let simpleTimekeepingClassRef = null;
  let simpleTimekeepingInstanceRef = null;
  // ContextMenu instances retain the exact menuItems array passed at construction.
  // Keep those arrays live so an early (pre-catalog) handler cannot shadow newer menus.
  const capturedWeatherMenuEntryArrays = new Set();
  let simpleTimekeepingBaseWeatherPresets = null;

  const IMPERIAL_SETTING_KEYS = {
    enabled: "imperialDateEnabled",
    checkNumber: "imperialCheckNumber",
    year: "imperialYear",
    fraction: "imperialYearFraction",
    millennium: "imperialMillennium",
    anchorWorldTime: "imperialAnchorWorldTime"
  };

  function getImperialSettings() {
    const get = key => game.settings.get(EXTENSION_ID, IMPERIAL_SETTING_KEYS[key]);
    return {
      enabled: get("enabled"),
      checkNumber: get("checkNumber"),
      year: get("year"),
      fraction: get("fraction"),
      millennium: get("millennium"),
      anchorWorldTime: get("anchorWorldTime")
    };
  }

  function refreshImperialDateDisplay() {
    globalThis.ui?.simpleTimekeeping?.updateDateTimeText?.();
    globalThis.ui?.simpleTimekeeping?.onUpdateWorldTime?.();
  }

  function registerModuleSettings() {
    const settings = [
      ["imperialDateEnabled", { name: "Display Imperial Date", hint: "Show the Imperial date alongside the selected local planetary calendar.", scope: "world", config: true, type: Boolean, default: true }],
      ["imperialDisplayDefaultMigrated", { scope: "world", config: false, type: Boolean, default: false }],
      ["imperialCheckNumber", { name: "Imperial Check Number", hint: "The first digit in the Imperial date (0–9).", scope: "world", config: true, type: Number, default: 0 }],
      ["imperialYear", { name: "Imperial Year", hint: "The year within the millennium (1–1000). Example: 412 in 3 412 854.M42.", scope: "world", config: true, type: Number, default: 1 }],
      ["imperialYearFraction", { name: "Imperial Year Fraction", hint: "The fractional year (0–999). Example: 854 in 3 412 854.M42.", scope: "world", config: true, type: Number, default: 0 }],
      ["imperialMillennium", { name: "Imperial Millennium", hint: "The millennium number. Example: 42 for M42.", scope: "world", config: true, type: Number, default: 42 }],
      ["imperialAnchorWorldTime", { name: "Imperial Date Anchor — World Time (seconds)", hint: "Enter the Foundry World Time timestamp (total in-game seconds) at which the Imperial date above is valid. This is NOT a real-time speed multiplier. Use the current World Time value to anchor the date to this moment, or 0 to anchor it at the start of the world timeline.", scope: "world", config: true, type: Number, default: 0 }],
      ["imperialSettingsMigrated", { scope: "world", config: false, type: Boolean, default: false }],
      ["legacyDataScrubbed", { scope: "world", config: false, type: Boolean, default: false }],
      // Bumped by a GM whenever the public data file is rewritten, so every client re-reads it live.
      ["dataRevision", { scope: "world", config: false, type: Number, default: 0, onChange: (value, options, userId) => onDataRevisionChanged(value, userId) }]
    ];
    for (const [key, config] of settings) game.settings.register(EXTENSION_ID, key, config);
    game.settings.registerMenu(EXTENSION_ID, "environmentManager", {
      name: "Planetary Environment Manager",
      label: "Open Environment Manager",
      hint: "Manage planets, locations, biomes and available weather presets.",
      icon: "fa-solid fa-globe",
      type: PlanetaryEnvironmentApp,
      restricted: true
    });
    game.settings.registerMenu(EXTENSION_ID, "imperialAnchorManager", {
      name: "Imperial Date Anchor",
      label: "Set Anchor to Current World Time",
      hint: "Set the Imperial date anchor to the world's current in-game time. Use this after entering the Imperial date that should be valid right now.",
      icon: "fa-solid fa-clock-rotate-left",
      type: ImperialDateAnchorApp,
      restricted: true
    });
    Hooks.on("updateSetting", setting => {
      const key = String(setting?.key || "").split(".").pop();
      if ((setting?.namespace === EXTENSION_ID || String(setting?.key || "").startsWith(`${EXTENSION_ID}.`)) && (Object.values(IMPERIAL_SETTING_KEYS).includes(key) || key === "imperialDateEnabled")) refreshImperialDateDisplay();
    });
  }

  async function migrateImperialSettings(data) {
    if (!game.user.isGM || game.settings.get(EXTENSION_ID, "imperialSettingsMigrated")) return;
    const old = data?.chronology;
    if (old && typeof old === "object") {
      const values = {
        enabled: Boolean(old.enabled),
        checkNumber: Math.clamp(Number(old.checkNumber) || 0, 0, 9),
        year: Math.clamp(Math.trunc(Number(old.year) || 1), 1, 1000),
        fraction: Math.clamp(Math.trunc(Number(old.fraction) || 0), 0, 999),
        millennium: Math.max(1, Math.trunc(Number(old.millennium) || 42)),
        anchorWorldTime: Number.isFinite(Number(old.anchorWorldTime)) ? Number(old.anchorWorldTime) : 0
      };
      for (const [key, value] of Object.entries(values)) {
        await game.settings.set(EXTENSION_ID, IMPERIAL_SETTING_KEYS[key], value);
      }
    }
    await game.settings.set(EXTENSION_ID, "imperialSettingsMigrated", true);
  }

  function createBellatorCalendar(planet = null) {
    return {
      id: BELLATOR_CALENDAR_ID,
      name: "Warhammer 40000 Local Planetary Calendar",
      description: "A fixed 360-day local planetary calendar: twelve 30-day months, ten-day decads and four 90-day seasons.",
      years: { yearZero: 0, firstWeekday: 0 },
      // Month names are intentionally empty out of the box (long names break the
      // one-line panel). The GM enters them per planet in the Environment Manager.
      months: { values: Array.from({ length: MONTH_COUNT }, (_, index) => {
        const custom = planet?.months?.[index];
        const name = String(custom?.name || "").trim() || `M${index + 1}`;
        return { name, abbreviation: String(custom?.abbr || "").trim() || name, ordinal: index + 1, days: 30 };
      }) },
      days: {
        values: DECADE_DAYS.map((name, index) => ({ name, abbreviation: `D-${["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][index]}`, ordinal: index + 1 })),
        daysPerYear: 360, hoursPerDay: 24, minutesPerHour: 60, secondsPerMinute: 60
      },
      seasons: { values: DEFAULT_SEASONS.map((name, index) => ({
        name: planet?.seasons?.[index] || name,
        dayStart: index * 90 + 1,
        dayEnd: (index + 1) * 90
      })) },
      // This calendar deliberately has no moons. The Old World Mannslieb and
      // Morrslieb belong to the separate Warhammer Fantasy Imperial preset.
      moons: { values: [] }
    };
  }

  function registerBellatorCalendar(SimpleTimekeepingClass) {
    const calendars = SimpleTimekeepingClass?.CALENDARS;
    if (!Array.isArray(calendars)) {
      console.warn(`${EXTENSION_ID} | Simple Timekeeping did not expose its calendar registry.`);
      return;
    }
    if (!calendars.some(calendar => calendar.id === BELLATOR_CALENDAR_ID)) calendars.push(createBellatorCalendar(activePlanet()));

    // The base module has already initialized its default calendar by the time
    // it emits initSimpleTimekeeping. Apply the selected extension calendar now,
    // before the base application renders.
    const selectedCalendar = game.settings.get(BASE_MODULE_ID, "configuration")?.calendar;
    if (selectedCalendar === BELLATOR_CALENDAR_ID) {
      CONFIG.time.worldCalendarConfig = calendars.find(calendar => calendar.id === BELLATOR_CALENDAR_ID);
      game.time.initializeCalendar();
    }
  }

  function activePlanet() {
    const data = planetaryDataCache;
    return data?.planets?.find(item => item.id === data.activePlanetId) || data?.planets?.[0] || null;
  }

  /**
   * Writes the active planet's month and season names into the calendar object that
   * Simple Timekeeping itself keeps in its registry. Replacing CONFIG.time.worldCalendarConfig
   * with a private copy was not enough: ST re-reads its registry on every configuration
   * change (including each weather change) and silently restored the default names.
   */
  function applyPlanetCalendarNames() {
    const registry = simpleTimekeepingClassRef?.CALENDARS;
    const entry = Array.isArray(registry) ? registry.find(calendar => calendar.id === BELLATOR_CALENDAR_ID) : null;
    if (!entry) return;
    const fresh = createBellatorCalendar(activePlanet());
    entry.months.values.forEach((month, index) => Object.assign(month, fresh.months.values[index]));
    entry.seasons.values.forEach((season, index) => { season.name = fresh.seasons.values[index].name; });
    if (game.settings.get(BASE_MODULE_ID, "configuration")?.calendar !== BELLATOR_CALENDAR_ID) return;
    CONFIG.time.worldCalendarConfig = entry;
    game.time.initializeCalendar();
    const app = globalThis.ui?.simpleTimekeeping;
    app?.onUpdateWorldTime?.();
    if (app?.calendarView?.rendered) app.calendarView.render();
  }

  function normalizeWeatherProfile(profile, index = 0) {
    const source = profile && typeof profile === "object" ? profile : {};
    const numeric = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
    const normalized = {
      id: String(source.id || makeId("weather")),
      label: String(source.label || source.name || `Weather ${index + 1}`),
      color: /^#[0-9a-f]{6}$/i.test(String(source.color || "")) ? String(source.color) : "#B0C4DE",
      icon: String(source.icon || "fas fa-cloud"),
      weatherEffect: source.weatherEffect == null ? "none" : String(source.weatherEffect),
      customWeatherEffect: String(source.customWeatherEffect || ""),
      weatherEffect3d: source.weatherEffect3d == null ? "none" : String(source.weatherEffect3d),
      source: ["simple-timekeeping", "module"].includes(source.source) ? source.source : "custom",
      audio: {
        src: String(source.audio?.src || ""),
        loop: source.audio?.loop !== false,
        volume: Math.clamp(numeric(source.audio?.volume, 0.5), 0, 1)
      },
      colorCorrection: {
        enabled: Boolean(source.colorCorrection?.enabled),
        tint: /^#[0-9a-f]{6}$/i.test(String(source.colorCorrection?.tint || "")) ? String(source.colorCorrection.tint) : "#FFFFFF",
        saturation: Math.clamp(numeric(source.colorCorrection?.saturation), -1, 1),
        contrast: Math.clamp(numeric(source.colorCorrection?.contrast), -1, 1),
        brightness: Math.clamp(numeric(source.colorCorrection?.brightness), -1, 1)
      },
      gameplay: {
        activeEffects: Array.isArray(source.gameplay?.activeEffects) ? source.gameplay.activeEffects : []
      }
    };
    return normalized;
  }

  function seedWeatherCatalog(SimpleTimekeepingClass, data) {
    if (!data) return false;
    // The catalog is reconciled on every load. Existing records always win, so
    // edits are preserved; explicit deletions are tracked to prevent defaults
    // from silently reappearing on the next launch.
    const upstream = SimpleTimekeepingClass?.WEATHER_PRESETS
      || globalThis.ui?.simpleTimekeeping?.constructor?.WEATHER_PRESETS;
    const presets = Array.isArray(upstream) ? upstream : [];
    const deleted = new Set(Array.isArray(data.weatherCatalogDeletedIds) ? data.weatherCatalogDeletedIds : []);
    const defaults = [
      ...presets.filter(preset => preset.id !== "wildMagicWinds").map(preset => ({
        ...preset,
        label: preset.label || SIMPLE_WEATHER_LABELS[preset.id] || (game.i18n.localize(`simple-timekeeping.weather.${preset.id}`) !== `simple-timekeeping.weather.${preset.id}` ? game.i18n.localize(`simple-timekeeping.weather.${preset.id}`) : preset.id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, char => char.toUpperCase())),
        source: "simple-timekeeping"
      })),
      ...WEATHER_PRESETS.map(preset => ({ ...preset, source: "module" }))
    ];
    const existingIds = new Set((data.weatherProfiles || []).map(profile => String(profile.id)));
    let changed = false;
    for (const preset of defaults) {
      if (!preset.id || deleted.has(String(preset.id)) || existingIds.has(String(preset.id))) continue;
      data.weatherProfiles.push(normalizeWeatherProfile(preset, data.weatherProfiles.length));
      existingIds.add(String(preset.id));
      changed = true;
    }
    if (!data.weatherCatalogInitialized) {
      data.weatherCatalogInitialized = true;
      changed = true;
    }
    return changed;
  }

  function normalizeData(data) {
    const base = defaultData();
    if (!data || typeof data !== "object") return base;
    const planets = Array.isArray(data.planets) ? data.planets : base.planets;
    // Ids end up in HTML attributes and as lookup keys, so they are reduced to a safe alphabet.
    // Every reference to an id goes through the same function, so links stay consistent.
    const normalizedPlanets = planets.map((planet, index) => ({
      id: safeId(planet.id || makeId("planet")),
      name: String(planet.name || `Planet ${index + 1}`),
      seasons: Array.from({ length: 4 }, (_, i) => String(planet.seasons?.[i] || DEFAULT_SEASONS[i])),
      months: Array.from({ length: MONTH_COUNT }, (_, i) => ({
        name: String(planet.months?.[i]?.name ?? "").trim().slice(0, 24),
        abbr: String(planet.months?.[i]?.abbr ?? "").trim().slice(0, 12)
      })),
      biomes: Array.isArray(planet.biomes) ? planet.biomes.map((biome, biomeIndex) => ({
        id: safeId(biome.id || makeId("biome")),
        name: String(biome.name || `Biome ${biomeIndex + 1}`)
      })) : []
    }));
    const activeId = safeId(data.activePlanetId);
    const locations = Array.isArray(data.locations) ? data.locations.map(location => ({
      id: safeId(location.id || makeId("location")),
      name: String(location.name || "Unnamed Location"),
      planetId: safeId(location.planetId || normalizedPlanets[0]?.id || ""),
      biomeId: safeId(location.biomeId || "")
    })) : [];
    const locationWeather = {};
    for (const [key, value] of Object.entries(data.privateState?.locationWeather && typeof data.privateState.locationWeather === "object" ? data.privateState.locationWeather : {})) {
      locationWeather[safeId(key)] = value;
    }
    return {
      schemaVersion: 3,
      weatherCatalogInitialized: Boolean(data.weatherCatalogInitialized),
      weatherCatalogDeletedIds: Array.isArray(data.weatherCatalogDeletedIds) ? [...new Set(data.weatherCatalogDeletedIds.map(String))] : [],
      activePlanetId: normalizedPlanets.some(p => p.id === activeId) ? activeId : (normalizedPlanets[0]?.id ?? null),
      planets: normalizedPlanets,
      chronology: {
        enabled: Boolean(data.chronology?.enabled),
        anchorWorldTime: Number.isFinite(Number(data.chronology?.anchorWorldTime)) ? Number(data.chronology.anchorWorldTime) : 0,
        checkNumber: Math.clamp(Number(data.chronology?.checkNumber) || 0, 0, 9),
        year: Math.clamp(Math.trunc(Number(data.chronology?.year) || 1), 1, 1000),
        fraction: Math.clamp(Math.trunc(Number(data.chronology?.fraction) || 0), 0, 999),
        millennium: Math.max(1, Math.trunc(Number(data.chronology?.millennium) || 42))
      },
      locations,
      weatherProfiles: Array.isArray(data.weatherProfiles) ? data.weatherProfiles
        // The bundled test clip was removed; a profile that still points at it would play nothing.
        .filter(profile => !(profile?.id === "strongWind" && profile?.customWeatherEffect === REMOVED_BUNDLED_EFFECT))
        .map((profile, index) => {
          const normalized = normalizeWeatherProfile(profile, index);
          normalized.id = safeId(normalized.id);
          if (normalized.source === "module" && !WEATHER_PRESETS.some(preset => preset.id === normalized.id)) normalized.source = "custom";
          if (normalized.source === "custom" && WEATHER_PRESETS.some(preset => preset.id === normalized.id)) normalized.source = "module";
          return normalized;
        }) : [],
      privateState: {
        locationWeather,
        weatherHistory: Array.isArray(data.privateState?.weatherHistory) ? data.privateState.weatherHistory : [],
        gmNotes: Array.isArray(data.privateState?.gmNotes) ? data.privateState.gmNotes : []
      }
    };
  }

  const SIMPLE_WEATHER_LABELS = {
    clear: "Clear", partlyCloudy: "Partly Cloudy", cloudy: "Cloudy", overcast: "Overcast",
    rain: "Rain", thunderstorm: "Thunderstorm", drizzle: "Drizzle", snow: "Snow",
    blizzard: "Blizzard", hail: "Hail", fog: "Fog", mist: "Mist", windy: "Windy",
    sandstorm: "Sandstorm", heatwave: "Heatwave", coldSnap: "Cold Snap"
  };

  function getBuiltInWeatherDefaults() {
    // Use a stable snapshot of the upstream defaults, not the live array that
    // installWeatherPresets mutates to reflect the editable catalog.
    const upstream = (simpleTimekeepingBaseWeatherPresets || []).filter(preset => preset.id !== "wildMagicWinds");
    const simpleDefaults = upstream.map(preset => ({
      ...preset,
      label: SIMPLE_WEATHER_LABELS[preset.id] || preset.label || preset.name || String(preset.id).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase()),
      source: "simple-timekeeping"
    }));
    return [
      ...simpleDefaults,
      ...WEATHER_PRESETS.map(preset => ({ ...preset, source: "module" }))
    ].map((preset, index) => normalizeWeatherProfile(preset, index));
  }

  class PlanetaryPrivateStore {
    static get flagKey() { return "planetaryPrivateState"; }
    static get journalName() { return "Simple Timekeeping — GM Planetary State"; }

    static findJournal() {
      // The second predicate supports migration from the earlier 3.1.2
      // modified distribution, which stored this flag under the upstream ID.
      return game.journal.find(entry =>
        entry.getFlag(EXTENSION_ID, this.flagKey) !== undefined ||
        entry.getFlag(BASE_MODULE_ID, this.flagKey) !== undefined
      ) || null;
    }

    static async load() {
      if (!game.user.isGM) return { locationWeather: {}, weatherHistory: [], gmNotes: [] };
      const entry = this.findJournal();
      const state = entry?.getFlag(EXTENSION_ID, this.flagKey) ?? entry?.getFlag(BASE_MODULE_ID, this.flagKey);
      if (!state || typeof state !== "object") return { locationWeather: {}, weatherHistory: [], gmNotes: [] };
      return {
        locationWeather: state.locationWeather && typeof state.locationWeather === "object" ? state.locationWeather : {},
        weatherHistory: Array.isArray(state.weatherHistory) ? state.weatherHistory : [],
        gmNotes: Array.isArray(state.gmNotes) ? state.gmNotes : []
      };
    }

    static async migrateLegacyNamespace() {
      if (!game.user.isGM) return false;
      const legacyEntry = game.journal.find(entry =>
        entry.getFlag(BASE_MODULE_ID, this.flagKey) !== undefined &&
        entry.getFlag(EXTENSION_ID, this.flagKey) === undefined
      );
      if (!legacyEntry) return false;
      const state = await this.load();
      await this.save(state);
      return true;
    }

    static async save(state) {
      if (!game.user.isGM) throw new Error("Only a GM can save private planetary state.");
      const safeState = {
        locationWeather: state?.locationWeather && typeof state.locationWeather === "object" ? state.locationWeather : {},
        weatherHistory: Array.isArray(state?.weatherHistory) ? state.weatherHistory : [],
        gmNotes: Array.isArray(state?.gmNotes) ? state.gmNotes : []
      };
      let entry = this.findJournal();
      if (!entry) {
        entry = await JournalEntry.create({
          name: this.journalName,
          ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
          flags: { [EXTENSION_ID]: { [this.flagKey]: safeState } }
        });
      } else {
        await entry.update({
          [`flags.${EXTENSION_ID}.${this.flagKey}`]: safeState,
          [`flags.${BASE_MODULE_ID}.${this.flagKey}`]: new foundry.data.operators.ForcedDeletion()
        });
        // Reassert private ownership in case permissions were changed manually.
        if ((entry.ownership?.default ?? 0) !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE) {
          await entry.update({ ownership: { ...entry.ownership, default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE } });
        }
      }
      return safeState;
    }
  }

  class PlanetaryDataStore {
    static get directory() {
      return `${EXTENSION_ID}/worlds/${cleanId(game.world?.id || "world")}`;
    }

    static get legacyDirectory() {
      return `modules/${BASE_MODULE_ID}/worlds/${cleanId(game.world?.id || "world")}`;
    }

    static async findDataFile(directory) {
      try {
        const listing = await FilePickerAPI.browse("data", directory);
        return (listing.files || []).find(file => String(file).endsWith(`/${FILE_NAME}`) || String(file).endsWith(FILE_NAME)) || null;
      } catch (_error) {
        return null;
      }
    }

    /** Direct URL of the public file. Everyone can fetch it; browsing the Data folder needs a permission players lack. */
    static publicUrl(directory = this.directory) {
      return foundry.utils.getRoute(`${directory}/${FILE_NAME}`);
    }

    /** @returns {Promise<{status:"ok",data:object}|{status:"missing"}|{status:"error",error:Error}>} */
    static async fetchPublic(url) {
      try {
        const response = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
        if (response.status === 404) return { status: "missing" };
        if (!response.ok) return { status: "error", error: new Error(`HTTP ${response.status} while reading ${FILE_NAME}`) };
        return { status: "ok", data: await response.json() };
      } catch (error) {
        return { status: "error", error };
      }
    }

    /** Stand-in defaults used after a failed read. They must never be written over the real file. */
    static standIns = new WeakSet();

    static async load() {
      let result = await this.fetchPublic(this.publicUrl());
      let legacySource = false;
      if (result.status === "missing" && game.user.isGM) {
        // GM only: an older build stored the file inside the base module's folder.
        const legacyUrl = await this.findDataFile(this.legacyDirectory);
        if (legacyUrl) {
          const legacy = await this.fetchPublic(legacyUrl);
          if (legacy.status === "ok") { result = legacy; legacySource = true; }
        }
      }
      if (result.status === "ok") {
        try { return await this.processLoaded(result.data, legacySource); }
        catch (error) { result = { status: "error", error }; }
      }
      if (result.status === "error") {
        // Never treat a failed read as "no data": the next save would overwrite the real file with defaults.
        console.warn(`${EXTENSION_ID} | Could not read planetary data; using defaults without saving.`, result.error);
        if (game.user.isGM) ui.notifications.error("Warhammer Planetary Environment: could not read its data file. Defaults are shown and saving is blocked, so your file stays as it is. See the console.");
      }
      const fallback = normalizeData(defaultData());
      fallback.privateState = await PlanetaryPrivateStore.load();
      if (result.status === "error") this.standIns.add(fallback);
      planetaryDataCache = fallback;
      return fallback;
    }

    static async processLoaded(rawData, legacySource) {
      const publicData = normalizeData(rawData);
      if (game.user.isGM) {
        // Older 3.1.1 files contained weather states in the public JSON. Move those
        // fields into the GM-only JournalEntry and rewrite the public file without them.
        const legacyPrivate = {
          locationWeather: {},
          weatherHistory: Array.isArray(rawData.weatherHistory) ? rawData.weatherHistory : [],
          gmNotes: []
        };
        for (const location of rawData?.locations || []) {
          if (location.weatherId || location.weatherMode || location.locked || location.temperature != null || location.endsAt != null) {
            legacyPrivate.locationWeather[safeId(location.id)] = {
              weatherMode: location.weatherMode || "mixed", weatherId: location.weatherId || "clear",
              temperature: location.temperature ?? null, locked: Boolean(location.locked), endsAt: location.endsAt ?? null
            };
          }
        }
        if (Object.keys(legacyPrivate.locationWeather).length || legacyPrivate.weatherHistory.length) {
          const existing = await PlanetaryPrivateStore.load();
          if (!Object.keys(existing.locationWeather).length && !existing.weatherHistory.length) {
            await PlanetaryPrivateStore.save(legacyPrivate);
          }
          await this.writePublic(publicData);
        }
      }
      const privateState = await PlanetaryPrivateStore.load();
      if (game.user.isGM) {
        await PlanetaryPrivateStore.migrateLegacyNamespace();
        if (legacySource) await this.writePublic(publicData);
        // One-time cleanup of the old public copy inside the base module's folder
        // (it may hold fields that must not stay publicly served). The folder is
        // wiped by any Simple Timekeeping update anyway, so this is never repeated.
        if (legacySource || !game.settings.get(EXTENSION_ID, "legacyDataScrubbed")) {
          if (legacySource || await this.findDataFile(this.legacyDirectory)) await this.writePublicTo(this.legacyDirectory, publicData);
          await game.settings.set(EXTENSION_ID, "legacyDataScrubbed", true);
        }
      }
      publicData.privateState = privateState;
      planetaryDataCache = publicData;
      return publicData;
    }

    static async ensureDirectory(path) {
      const segments = path.split("/").filter(Boolean);
      let current = "";
      for (const segment of segments) {
        current = current ? `${current}/${segment}` : segment;
        try {
          await FilePickerAPI.browse("data", current);
        } catch (_error) {
          try { await FilePickerAPI.createDirectory("data", current, { notify: false }); }
          catch (createError) {
            try { await FilePickerAPI.browse("data", current); }
            catch (_browseError) { throw createError; }
          }
        }
      }
    }

    static async writePublicTo(directory, normalized) {
      const publicData = {
        schemaVersion: normalized.schemaVersion,
        weatherCatalogInitialized: normalized.weatherCatalogInitialized,
        weatherCatalogDeletedIds: normalized.weatherCatalogDeletedIds,
        activePlanetId: normalized.activePlanetId,
        planets: normalized.planets,
        locations: normalized.locations,
        weatherProfiles: normalized.weatherProfiles
      };
      await this.ensureDirectory(directory);
      const file = new File([JSON.stringify(publicData, null, 2)], FILE_NAME, { type: "application/json" });
      await FilePickerAPI.upload("data", directory, file, {}, { notify: false });
      return publicData;
    }

    static async writePublic(normalized) {
      return this.writePublicTo(this.directory, normalized);
    }

    static async save(data) {
      if (!game.user.isGM) throw new Error("Only a GM can save planetary data.");
      if (this.standIns.has(data)) throw new Error("the data file could not be read, and saving now would replace it with defaults. Close this window and open it again to retry, or import a backup.");
      const normalized = normalizeData(data);
      const privateState = await PlanetaryPrivateStore.save(normalized.privateState);
      await this.writePublic(normalized);
      normalized.privateState = privateState;
      planetaryDataCache = normalized;
      lastLocalRevision = Date.now();
      await game.settings.set(EXTENSION_ID, "dataRevision", lastLocalRevision);
      return normalized;
    }
  }

  class ImperialDateAnchorApp extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "st-warhammer-imperial-anchor",
      tag: "section",
      window: {
        title: "Imperial Date Anchor",
        icon: "fa-solid fa-clock-rotate-left",
        frame: true,
        positioned: true,
        resizable: false
      },
      position: { width: 430, height: "auto" }
    };

    async _renderHTML() {
      const current = Number(game.time.worldTime) || 0;
      const anchor = Number(game.settings.get(EXTENSION_ID, "imperialAnchorWorldTime")) || 0;
      const format = value => new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(value);
      const root = document.createElement("div");
      root.className = "st-warhammer-environment st-we-anchor-manager";
      root.innerHTML = `<p>Set the anchor to the current in-game moment. The Imperial date entered in Module Settings will be treated as correct at this exact World Time value.</p><dl><dt>Current World Time</dt><dd>${format(current)} seconds</dd><dt>Saved Imperial Date Anchor</dt><dd>${format(anchor)} seconds</dd></dl><p class="hint">This is a timestamp on the Foundry game timeline, not a real-time speed multiplier.</p><footer class="st-we-footer"><button type="button" data-action="close">Close</button><button type="button" data-action="set-anchor" class="primary">Set Anchor to Current World Time</button></footer>`;
      return root;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    async _onRender(context, options) {
      super._onRender(context, options);
      const root = this.element;
      if (root.dataset.anchorBound) return;
      root.dataset.anchorBound = "true";
      root.addEventListener("click", async event => {
        const button = event.target.closest("button[data-action]");
        if (!button) return;
        if (button.dataset.action === "close") {
          await this.close();
          return;
        }
        if (button.dataset.action === "set-anchor") {
          const current = Number(game.time.worldTime) || 0;
          await game.settings.set(EXTENSION_ID, "imperialAnchorWorldTime", current);
          refreshImperialDateDisplay();
          ui.notifications.info(`Imperial Date Anchor set to ${current} World Time seconds.`);
          await this.render({ force: true });
        }
      });
    }
  }

  class PlanetaryEnvironmentApp extends foundry.applications.api.ApplicationV2 {
    constructor(data = null) {
      super();
      this.data = data ? normalizeData(data) : null;
      this.activeTab = "planets";
      this.selectedPlanetId = this.data?.activePlanetId || this.data?.planets[0]?.id || null;
      this.dirty = false;
      this.pendingChronology = null;
      this.weatherEditorId = null;
      this.weatherDraft = null;
    }

    static DEFAULT_OPTIONS = {
      id: "st-warhammer-environment",
      tag: "section",
      window: {
        title: "Planetary Environment",
        icon: "fa-solid fa-globe",
        frame: true,
        positioned: true,
        resizable: true,
        minimizable: true
      },
      position: { width: 590, height: "auto" }
    };

    async render(options, _options) {
      // Import/export and all data editing are GM and Assistant GM only (isGM covers both).
      if (!game.user.isGM) { ui.notifications.warn("Only a GM can open the Planetary Environment Manager."); return this; }
      return super.render(options, _options);
    }

    get selectedPlanet() {
      return this.data.planets.find(planet => planet.id === this.selectedPlanetId) || this.data.planets[0] || null;
    }

    async _renderHTML() {
      if (!this.data) {
        this.data = await PlanetaryDataStore.load();
        this.selectedPlanetId = this.data.activePlanetId || this.data.planets[0]?.id || null;
      }
      const root = document.createElement("div");
      root.className = "st-warhammer-environment";
      root.innerHTML = this.renderContent();
      return root;
    }

    _replaceHTML(result, content, options) {
      content.replaceChildren(result);
    }

    renderContent() {
      const tabs = [
        ["planets", "Planets"], ["locations", "Locations"], ["weather", "Weather Catalog"]
      ];
      const tabHtml = tabs.map(([id, label]) => `<button type="button" class="st-we-tab ${this.activeTab === id ? "active" : ""}" data-tab="${id}">${label}</button>`).join("");
      let body = "";
      if (this.activeTab === "planets") body = this.renderPlanets();
      else if (this.activeTab === "locations") body = this.renderLocations();
      else body = this.renderWeatherCatalog();
      const editorActions = this.activeTab === "weather" && this.weatherEditorId
        ? `<div class="st-we-editor-actions"><button type="button" data-action="cancel-weather">Back</button><button type="button" data-action="save-weather" class="primary">Save Weather</button></div>`
        : "";
      return `<nav class="st-we-tabs">${tabHtml}</nav><div class="st-we-body">${body}</div>${editorActions}<footer class="st-we-footer"><span class="st-we-status">${this.dirty ? "Unsaved changes" : "Public catalog: Data · Hidden weather state: GM Journal"}</span><div><button type="button" data-action="export">Export JSON</button><button type="button" data-action="import">Import JSON</button><button type="button" data-action="close">Close</button><button type="button" data-action="save" class="primary">Save &amp; Close</button></div><input type="file" accept="application/json,.json" data-role="import-file" hidden></footer>`;
    }

    renderPlanets() {
      const selected = this.selectedPlanet;
      const options = this.data.planets.map(p => `<option value="${this.escape(p.id)}" ${p.id === selected?.id ? "selected" : ""}>${this.escape(p.name)}</option>`).join("");
      if (!selected) return `<div class="st-we-empty">No planets configured. Add a planet to begin.</div><button type="button" data-action="add-planet">Add Planet</button>`;
      const seasonFields = selected.seasons.map((season, index) => `<label>Season ${index + 1}<input type="text" data-season="${index}" value="${this.escape(season)}" maxlength="64"></label>`).join("");
      const biomeRows = selected.biomes.map((biome, index) => `<div class="st-we-biome-row"><input type="text" data-biome-name="${this.escape(biome.id)}" value="${this.escape(biome.name)}" placeholder="Biome name"><button type="button" data-action="remove-biome" data-id="${this.escape(biome.id)}" title="Remove biome"><i class="fa-solid fa-trash"></i></button></div>`).join("");
      const monthFields = selected.months.map((month, index) => `<div class="st-we-month-row"><span>${index + 1}</span><input type="text" data-month-name="${index}" value="${this.escape(month.name)}" maxlength="24" placeholder="M${index + 1}"><input type="text" data-month-abbr="${index}" value="${this.escape(month.abbr)}" maxlength="12" placeholder="abbr."></div>`).join("");
      return `<div class="st-we-toolbar"><label class="st-we-grow">Planet<select data-role="planet-select">${options}</select></label><button type="button" data-action="add-planet">Add Planet</button><button type="button" data-action="remove-planet" ${this.data.planets.length <= 1 ? "disabled" : ""}>Remove</button></div><label>Planet name<input type="text" data-role="planet-name" value="${this.escape(selected.name)}" maxlength="96"></label><h3>Climate seasons</h3><div class="st-we-season-grid">${seasonFields}</div><h3>Months</h3><p class="hint">Keep names short: long month names make the Simple Timekeeping panel wrap onto two lines. Empty fields show M1–M12. Applies to the Warhammer 40000 Local Planetary Calendar.</p><div class="st-we-month-grid">${monthFields}</div><div class="st-we-section-heading"><h3>Biomes</h3><button type="button" data-action="add-biome">Add Biome</button></div><div class="st-we-biomes">${biomeRows || `<p class="hint">No biomes configured for this planet.</p>`}</div>`;
    }

    renderLocations() {
      const planetOptions = this.data.planets.map(p => `<option value="${this.escape(p.id)}">${this.escape(p.name)}</option>`).join("");
      const rows = this.data.locations.map(location => {
        const planet = this.data.planets.find(p => p.id === location.planetId);
        const biome = planet?.biomes.find(b => b.id === location.biomeId);
        const weather = this.data.privateState.locationWeather[location.id] || {};
        return `<div class="st-we-location-row"><div><strong>${this.escape(location.name)}</strong><small>${this.escape(planet?.name || "Unassigned planet")} · ${this.escape(biome?.name || "No biome")} · ${this.escape(weather.weatherId || "No weather set")}</small></div><button type="button" data-action="remove-location" data-id="${this.escape(location.id)}" title="Remove location"><i class="fa-solid fa-trash"></i></button></div>`;
      }).join("");
      return `<div class="st-we-toolbar"><h3>Weather Locations</h3><button type="button" data-action="add-location">Add Location</button></div><p class="hint">Locations are shared weather owners. Scenes will reference a location rather than keeping independent weather states.</p><div class="st-we-location-list">${rows || `<p class="st-we-empty">No locations configured yet.</p>`}</div><div class="st-we-add-location" hidden><label>Location name<input type="text" data-role="new-location-name" placeholder="e.g. M-17 Industrial"></label><label>Planet<select data-role="new-location-planet">${planetOptions}</select></label><label>Biome<select data-role="new-location-biome"></select></label><button type="button" data-action="confirm-location" class="primary">Create Location</button></div>`;
    }

    renderWeatherCatalog() {
      if (this.weatherEditorId) return this.renderWeatherEditor();
      const rows = this.data.weatherProfiles.map(profile => `
        <div class="st-we-weather-row" data-weather-id="${this.escape(profile.id)}">
          <span class="st-we-weather-swatch" style="background:${this.escape(profile.color)}"></span>
          <span class="st-we-weather-icon"><i class="${this.escape(profile.icon)}"></i></span>
          <span class="st-we-weather-label"><strong>${this.escape(profile.label)}</strong><small>${profile.source === "simple-timekeeping" ? "Simple Timekeeping preset" : profile.source === "module" ? "Planetary Environment preset" : "Custom weather"} · ${this.escape(profile.weatherEffect || "No Foundry effect")} · ${this.escape(profile.weatherEffect3d || "No 3D effect")}</small></span>
          <button type="button" data-action="edit-weather" data-id="${this.escape(profile.id)}" title="Edit weather"><i class="fa-solid fa-pen"></i></button>
          <button type="button" data-action="remove-weather" data-id="${this.escape(profile.id)}" title="Delete weather"><i class="fa-solid fa-trash"></i></button>
        </div>`).join("");
      return `<div class="st-we-toolbar"><h3>Weather Catalog</h3><div class="st-we-toolbar-actions"><button type="button" data-action="restore-effects" title="Restore built-in weather entries to their original settings">Restore Effects</button><button type="button" data-action="add-weather" class="primary">Create Weather</button></div></div>
        <p class="hint">Manage the weather presets available to Simple Timekeeping. Changes are stored in the Planetary Environment data file. Wild Magic Winds is excluded.</p>
        <div class="st-we-weather-list">${rows || `<p class="st-we-empty">No weather entries. Create the first one.</p>`}</div>`;
    }

    renderFoundryWeatherOptions(selectedId) {
      const registry = CONFIG.weatherEffects || {};
      const entries = Object.entries(registry).map(([id, config]) => ({
        id,
        label: config?.label ? game.i18n.localize(config.label) : id
      })).sort((a, b) => a.label.localeCompare(b.label));
      const selected = String(selectedId || "none");
      if (selected !== "none" && selected !== "custom" && !entries.some(entry => entry.id === selected)) {
        entries.unshift({ id: selected, label: `${selected} (currently unavailable)` });
      }
      return `<option value="none" ${selected === "none" ? "selected" : ""}>None</option><option value="custom" ${selected === "custom" ? "selected" : ""}>Custom Effect</option>` + entries.map(entry =>
        `<option value="${this.escape(entry.id)}" ${entry.id === selected ? "selected" : ""}>${this.escape(entry.label)}</option>`
      ).join("");
    }

    renderWeatherChoiceOptions(choices, selectedValue, noneLabel = "None") {
      const selected = String(selectedValue || "none");
      const entries = [...choices];
      if (selected !== "none" && !entries.some(([value]) => value === selected)) {
        entries.unshift([selected, `${selected} (currently unavailable)`]);
      }
      return entries.map(([value, label]) =>
        `<option value="${this.escape(value)}" ${value === selected ? "selected" : ""}>${this.escape(value === "none" ? noneLabel : label)}</option>`
      ).join("");
    }

    renderWeatherIconOptions(selectedValue) {
      const choices = WEATHER_ICON_CLASSES;
      const selected = String(selectedValue || "fas fa-cloud");
      const entries = choices.map(([value, label]) => [value, label]);
      if (!entries.some(([value]) => value === selected)) entries.unshift([selected, `${selected} (custom / unavailable)`]);
      return entries.map(([value, label]) =>
        `<option value="${this.escape(value)}" ${value === selected ? "selected" : ""}>${this.escape(label)} · ${this.escape(value)}</option>`
      ).join("");
    }

    startWeatherPreview() {
      if (this.weatherPreviewActive || !canvas?.ready || !canvas.weather) return;
      const selected = this.element?.querySelector('[data-weather-field="weatherEffect"]')?.value || "none";
      const originalId = canvas.scene?.weather || "none";
      this.weatherPreviewOriginal = originalId;
      const view = canvas.app?.view;
      this.weatherPreviewOriginalFilter = view?.style?.filter ?? "";
      this.weatherPreviewOriginalTint = weatherTintOverlay ? {
        hidden: weatherTintOverlay.hidden,
        backgroundColor: weatherTintOverlay.style.backgroundColor,
        opacity: weatherTintOverlay.style.opacity
      } : null;
      this.weatherPreviewActive = true;
      const draft = this.captureWeatherEditor();
      stopCustomWeatherVideo();
      const config = selected === "none" || selected === "custom" ? null : CONFIG.weatherEffects?.[selected];
      canvas.weather.initializeEffects(config || null);
      if (selected === "custom" && draft?.customWeatherEffect) {
        playCustomWeatherVideo(draft.customWeatherEffect);
      }
      if (view) {
        const cc = draft?.colorCorrection;
        if (cc?.enabled) {
          const saturation = Math.max(0, 1 + Number(cc.saturation || 0));
          const contrast = Math.max(0, 1 + Number(cc.contrast || 0));
          const brightness = Math.max(0, 1 + Number(cc.brightness || 0));
          view.style.filter = `saturate(${saturation}) contrast(${contrast}) brightness(${brightness})`;
          const tint = String(cc.tint || "#FFFFFF").toUpperCase();
          if (tint !== "#FFFFFF") {
            if (!weatherTintOverlay || !weatherTintOverlay.isConnected) {
              weatherTintOverlay = document.createElement("div");
              weatherTintOverlay.id = "st-we-weather-tint-overlay";
              const parent = view.parentElement;
              if (parent) { if (getComputedStyle(parent).position === "static") parent.style.position = "relative"; parent.appendChild(weatherTintOverlay); }
            }
            if (weatherTintOverlay) { weatherTintOverlay.style.backgroundColor = tint; weatherTintOverlay.style.opacity = "0.18"; weatherTintOverlay.hidden = false; }
          } else if (weatherTintOverlay) weatherTintOverlay.hidden = true;
        }
      }
    }

    stopWeatherPreview() {
      if (!this.weatherPreviewActive) return;
      const originalId = this.weatherPreviewOriginal || "none";
      const config = originalId === "none" ? null : CONFIG.weatherEffects?.[originalId];
      canvas?.weather?.initializeEffects(config || null);
      const view = canvas?.app?.view;
      if (view && this.weatherPreviewOriginalFilter !== undefined) view.style.filter = this.weatherPreviewOriginalFilter;
      stopCustomWeatherVideo();
      const activeProfile = getSceneWeatherProfile(canvas?.scene);
      if (activeProfile?.weatherEffect === "custom" && activeProfile?.customWeatherEffect) {
        playCustomWeatherVideo(activeProfile.customWeatherEffect);
      }
      if (weatherTintOverlay) {
        if (this.weatherPreviewOriginalTint) {
          weatherTintOverlay.style.backgroundColor = this.weatherPreviewOriginalTint.backgroundColor;
          weatherTintOverlay.style.opacity = this.weatherPreviewOriginalTint.opacity;
          weatherTintOverlay.hidden = this.weatherPreviewOriginalTint.hidden;
        } else weatherTintOverlay.hidden = true;
      }
      this.weatherPreviewActive = false;
      this.weatherPreviewOriginal = null;
      this.weatherPreviewOriginalFilter = undefined;
      this.weatherPreviewOriginalTint = null;
    }

    async close(options = {}) {
      this.stopWeatherPreview();
      return super.close(options);
    }

    renderWeatherEditor() {
      const existing = this.data.weatherProfiles.find(item => item.id === this.weatherEditorId);
      const profile = existing || this.weatherDraft || normalizeWeatherProfile({ id: "", label: "New Weather", source: "custom" });
      const value = (key, fallback = "") => this.escape(profile[key] ?? fallback);
      return `<div class="st-we-section-heading"><h3>${existing ? "Edit Weather" : "Create Weather"}</h3><span class="hint">${existing?.source === "simple-timekeeping" || existing?.source === "module" ? "Built-in preset" : "Custom entry"}</span></div>
        <div class="st-we-weather-editor">
          <label>Display name<input type="text" data-weather-field="label" value="${value("label")}" maxlength="80" required></label>
          <div class="st-we-season-grid">
            <label>Catalog color<input type="color" data-weather-field="color" value="${value("color", "#B0C4DE")}"></label>
            <label>Icon class<select data-weather-field="icon">${this.renderWeatherIconOptions(profile.icon)}</select></label>
          </div>
          <h3>Visual effects</h3>
          <div class="st-we-season-grid">
            <label>Foundry weather effect<select data-weather-field="weatherEffect">${this.renderFoundryWeatherOptions(profile.weatherEffect)}</select></label>
            <label>Levels 3D particle preset<select data-weather-field="weatherEffect3d">${this.renderWeatherChoiceOptions(WEATHER_PARTICLE_PRESETS, profile.weatherEffect3d, "None")}</select></label>
          </div>
          <button type="button" class="st-we-preview-button" data-role="weather-preview" title="Hold to preview; release to stop"><i class="fa-solid fa-eye"></i> Hold to preview effect</button>
          <p class="hint">Preview temporarily changes only the canvas weather layer on this client. It does not update or save the Scene.</p>
          <h3>Custom weather effect file</h3>
          <div class="st-we-file-picker-row"><input type="text" data-weather-field="customWeatherEffect" value="${this.escape(profile.customWeatherEffect || "")}" placeholder="Select an image or video file"><button type="button" data-action="browse-custom-weather" title="Browse for a custom weather effect"><i class="fa-solid fa-folder-open"></i> Browse</button></div>
          <p class="hint">This file is used only when Foundry weather effect is set to Custom Effect. It replaces the native Foundry weather effect; only one of these two visual effect sources runs at a time.</p>
          <h3>Sound</h3>
          <div class="st-we-file-picker-row"><input type="text" data-weather-field="audio.src" value="${this.escape(profile.audio?.src || "")}" placeholder="Select an audio file"><button type="button" data-action="browse-audio" title="Browse for an audio file"><i class="fa-solid fa-folder-open"></i> Browse</button></div>
          <div class="st-we-season-grid">
            <label>Volume (0–1)<input type="number" data-weather-field="audio.volume" min="0" max="1" step="0.05" value="${Number(profile.audio?.volume ?? 0.5)}"></label>
            <label class="st-we-inline-label"><span>Loop audio</span><input type="checkbox" data-weather-field="audio.loop" ${profile.audio?.loop !== false ? "checked" : ""}></label>
          </div>
          <h3>Color correction settings</h3>
          <label class="st-we-inline-label"><span>Enable color correction</span><input type="checkbox" data-weather-field="colorCorrection.enabled" ${profile.colorCorrection?.enabled ? "checked" : ""}></label>
          <div class="st-we-season-grid">
            <label>Tint<input type="color" data-weather-field="colorCorrection.tint" value="${this.escape(profile.colorCorrection?.tint || "#FFFFFF")}"></label>
            <label>Saturation (-1 to 1)<input type="number" data-weather-field="colorCorrection.saturation" min="-1" max="1" step="0.05" value="${Number(profile.colorCorrection?.saturation || 0)}"></label>
            <label>Contrast (-1 to 1)<input type="number" data-weather-field="colorCorrection.contrast" min="-1" max="1" step="0.05" value="${Number(profile.colorCorrection?.contrast || 0)}"></label>
            <label>Brightness (-1 to 1)<input type="number" data-weather-field="colorCorrection.brightness" min="-1" max="1" step="0.05" value="${Number(profile.colorCorrection?.brightness || 0)}"></label>
          </div>
          <p class="hint">Color correction is applied while this weather preset is active on the current scene.</p>
          <h3>Future gameplay hooks</h3>
          <p class="hint">Reserved data field for later Active Effect links and Region exposure rules. No character effects are applied in this stage.</p>
        </div>`;
    }

    escape(value) {
      return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    }

    async _onRender(context, options) {
      super._onRender(context, options);
      const root = this.element;
      if (this.activeTab === "weather" && this.weatherEditorId) {
        // ApplicationV2 may preserve a compact catalog frame position. Apply
        // the editor geometry to the actual outer frame after it is attached.
        const viewportHeight = Math.max(620, Math.min(860, window.innerHeight - 90));
        const frame = this.element?.closest(".application") || this.window?.element || this.element;
        this.setPosition({ width: 760, height: viewportHeight });
        const applyEditorFrame = () => {
          const actualFrame = this.element?.closest(".window-app, .application") || frame || this.element;
          if (!actualFrame) return;
          actualFrame.classList.add("st-we-weather-editor-window");
          actualFrame.style.width = "760px";
          actualFrame.style.height = `${viewportHeight}px`;
          actualFrame.style.minHeight = `${viewportHeight}px`;
          actualFrame.style.maxHeight = `${viewportHeight}px`;
          const content = actualFrame.querySelector(".window-content");
          if (content) {
            content.style.display = "flex";
            content.style.flexDirection = "column";
            content.style.height = "calc(100% - 2.5rem)";
            content.style.minHeight = "0";
            content.style.overflow = "hidden";
          }
          const appContent = actualFrame.querySelector(".st-warhammer-environment");
          if (appContent) {
            appContent.style.display = "flex";
            appContent.style.flexDirection = "column";
            appContent.style.flex = "1 1 auto";
            appContent.style.height = "100%";
            appContent.style.minHeight = "0";
          }
          const body = actualFrame.querySelector(".st-we-body");
          if (body) {
            body.style.flex = "1 1 0";
            body.style.height = "auto";
            body.style.maxHeight = "none";
            body.style.minHeight = "0";
            body.style.overflowY = "auto";
          }
        };
        applyEditorFrame();
        queueMicrotask(applyEditorFrame);
        requestAnimationFrame(() => requestAnimationFrame(applyEditorFrame));
      } else {
        const frame = this.element?.closest(".window-app, .application") || this.window?.element;
        frame?.classList?.remove("st-we-weather-editor-window");
      }
      const weatherEffectSelect = root.querySelector('[data-weather-field="weatherEffect"]');
      const customWeatherFile = root.querySelector('[data-weather-field="customWeatherEffect"]');
      const particlePreset = root.querySelector('[data-weather-field="weatherEffect3d"]');
      const customSelected = weatherEffectSelect?.value === "custom";
      if (customWeatherFile) customWeatherFile.required = customSelected;
      if (particlePreset) particlePreset.disabled = false;
      const previewButton = root.querySelector('[data-role="weather-preview"]');
      if (previewButton && !previewButton.dataset.bound) {
        previewButton.dataset.bound = "true";
        previewButton.addEventListener("pointerdown", event => {
          event.preventDefault();
          this.captureWeatherEditor();
          this.startWeatherPreview();
        });
        const stopPreview = () => this.stopWeatherPreview();
        previewButton.addEventListener("pointerup", stopPreview);
        previewButton.addEventListener("pointercancel", stopPreview);
        previewButton.addEventListener("pointerleave", stopPreview);
      }
      // Explicitly route the frame close control through ApplicationV2.close().
      // Capture phase prevents another handler from swallowing the close click.
      const frameClose = this.window?.close;
      if (frameClose && !frameClose.dataset.stWarhammerCloseBound) {
        frameClose.dataset.stWarhammerCloseBound = "true";
        frameClose.addEventListener("click", event => {
          event.preventDefault();
          event.stopImmediatePropagation();
          void this.close();
        }, { capture: true });
      }
      root.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
        this.captureInputs();
        this.activeTab = button.dataset.tab;
        this.render({ force: true });
      }));
      if (!root.dataset.stWarhammerBound) {
        root.dataset.stWarhammerBound = "true";
        root.addEventListener("change", async event => {
          const target = event.target;
          if (target.matches('[data-weather-field="weatherEffect"]')) {
            const customSelected = target.value === "custom";
            const customFile = root.querySelector('[data-weather-field="customWeatherEffect"]');
            const particlePreset = root.querySelector('[data-weather-field="weatherEffect3d"]');
            if (customFile) customFile.required = customSelected;
            if (particlePreset) {
              particlePreset.disabled = false;
            }
            this.captureWeatherEditor();
          }
          if (target.matches('[data-role="import-file"]')) {
            const file = target.files?.[0];
            target.value = "";
            if (!file || !game.user.isGM) return;
            try {
              const parsed = JSON.parse(await file.text());
              const imported = normalizeData(parsed);
              const confirmed = await foundry.applications.api.DialogV2.confirm({
                window: { title: "Import Planetary Data" },
                content: "<p>Replace the planets, locations, weather catalog and GM-private weather state with the contents of this file? Nothing is written until you press Save &amp; Close.</p><p>Only import files you trust.</p>"
              });
              if (!confirmed) return;
              this.data = imported;
              // The Imperial date lives in world settings; it is applied on Save, not on import.
              this.pendingChronology = parsed.chronology && typeof parsed.chronology === "object" ? imported.chronology : null;
              this.selectedPlanetId = this.data.activePlanetId || this.data.planets[0]?.id;
              this.dirty = true;
              this.render({ force: true });
            } catch (error) {
              ui.notifications.error(`Invalid planetary JSON: ${error.message}`);
            }
            return;
          }
          if (target.matches('[data-role="planet-select"]')) {
            this.captureInputs();
            this.selectedPlanetId = target.value;
            this.render({ force: true });
          }
          if (target.matches('[data-role="new-location-planet"]')) this.updateNewLocationBiomes();
        });
        root.addEventListener("click", event => this.onAction(event));
        root.addEventListener("input", event => {
          if (event.target.matches("[data-season], [data-month-name], [data-month-abbr], [data-biome-name], [data-role='planet-name'], [data-weather-field]")) this.dirty = true;
        });
      }
      this.updateNewLocationBiomes();
    }

    captureInputs() {
      if (this.weatherEditorId) this.captureWeatherEditor();
      const root = this.element;
      const planet = this.selectedPlanet;
      if (!root) return;
      if (!planet) return;
      const name = root.querySelector('[data-role="planet-name"]');
      if (name) planet.name = name.value.trim() || planet.name;
      root.querySelectorAll("[data-season]").forEach(input => { planet.seasons[Number(input.dataset.season)] = input.value.trim() || DEFAULT_SEASONS[Number(input.dataset.season)]; });
      root.querySelectorAll("[data-month-name]").forEach(input => { planet.months[Number(input.dataset.monthName)].name = input.value.trim(); });
      root.querySelectorAll("[data-month-abbr]").forEach(input => { planet.months[Number(input.dataset.monthAbbr)].abbr = input.value.trim(); });
      root.querySelectorAll("[data-biome-name]").forEach(input => {
        const biome = planet.biomes.find(item => item.id === input.dataset.biomeName);
        if (biome) biome.name = input.value.trim() || biome.name;
      });
    }

    captureWeatherEditor() {
      const record = this.data.weatherProfiles.find(item => item.id === this.weatherEditorId) || this.weatherDraft;
      if (!record || !this.element) return record;
      const get = selector => this.element.querySelector(`[data-weather-field="${selector}"]`);
      const read = (key, current) => {
        const field = get(key);
        if (!field) return current;
        if (field.type === "checkbox") return field.checked;
        if (field.type === "number") return Number(field.value);
        return field.value.trim();
      };
      record.label = read("label", record.label) || record.label;
      record.color = read("color", record.color);
      record.icon = read("icon", record.icon) || "fas fa-cloud";
      record.weatherEffect = read("weatherEffect", record.weatherEffect) || "none";
      record.customWeatherEffect = read("customWeatherEffect", record.customWeatherEffect);
      record.weatherEffect3d = read("weatherEffect3d", record.weatherEffect3d) || "none";
      record.audio.src = read("audio.src", record.audio.src);
      record.audio.loop = read("audio.loop", record.audio.loop);
      record.audio.volume = Math.clamp(read("audio.volume", record.audio.volume), 0, 1);
      record.colorCorrection.enabled = read("colorCorrection.enabled", record.colorCorrection.enabled);
      record.colorCorrection.tint = read("colorCorrection.tint", record.colorCorrection.tint);
      record.colorCorrection.saturation = Math.clamp(read("colorCorrection.saturation", record.colorCorrection.saturation), -1, 1);
      record.colorCorrection.contrast = Math.clamp(read("colorCorrection.contrast", record.colorCorrection.contrast), -1, 1);
      record.colorCorrection.brightness = Math.clamp(read("colorCorrection.brightness", record.colorCorrection.brightness), -1, 1);
      return record;
    }

    updateNewLocationBiomes() {
      const planetSelect = this.element?.querySelector('[data-role="new-location-planet"]');
      const biomeSelect = this.element?.querySelector('[data-role="new-location-biome"]');
      if (!planetSelect || !biomeSelect) return;
      const planet = this.data.planets.find(p => p.id === planetSelect.value);
      biomeSelect.innerHTML = `<option value="">No biome</option>` + (planet?.biomes || []).map(b => `<option value="${this.escape(b.id)}">${this.escape(b.name)}</option>`).join("");
    }

    openWeatherFilePicker(field, type) {
      this.captureWeatherEditor();
      const current = this.element?.querySelector(`[data-weather-field="${field}"]`)?.value || "";
      try {
        const picker = new FilePickerAPI({
          type,
          current,
          callback: path => {
            const input = this.element?.querySelector(`[data-weather-field="${field}"]`);
            if (!input) return;
            input.value = String(path || "");
            this.captureWeatherEditor();
            this.dirty = true;
          }
        });
        picker.render(true);
      } catch (error) {
        console.error(`${EXTENSION_ID} | Could not open ${type} file picker.`, error);
        ui.notifications.error("Could not open the file browser. Check the Foundry console for details.");
      }
    }

    async onAction(event) {
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      if (action !== "cancel-weather") this.captureInputs();
      if (action === "browse-audio") {
        this.openWeatherFilePicker("audio.src", "audio");
        return;
      } else if (action === "browse-custom-weather") {
        this.openWeatherFilePicker("customWeatherEffect", "any");
        return;
      }
      if (action === "add-planet") {
        const id = makeId("planet");
        this.data.planets.push({ id, name: "New Planet", seasons: [...DEFAULT_SEASONS], months: emptyMonths(), biomes: [] });
        this.selectedPlanetId = id;
        this.activeTab = "planets";
      } else if (action === "remove-planet") {
        if (this.data.planets.length <= 1) return;
        const id = this.selectedPlanetId;
        this.data.planets = this.data.planets.filter(p => p.id !== id);
        this.data.locations = this.data.locations.map(location => location.planetId === id ? { ...location, planetId: this.data.planets[0].id, biomeId: "" } : location);
        this.selectedPlanetId = this.data.planets[0].id;
      } else if (action === "add-biome") {
        if (!this.selectedPlanet) return;
        this.selectedPlanet.biomes.push({ id: makeId("biome"), name: `Biome ${this.selectedPlanet.biomes.length + 1}` });
      } else if (action === "remove-biome") {
        const id = button.dataset.id;
        this.selectedPlanet.biomes = this.selectedPlanet.biomes.filter(b => b.id !== id);
        this.data.locations.forEach(location => { if (location.biomeId === id) location.biomeId = ""; });
      } else if (action === "add-location") {
        this.element.querySelector(".st-we-add-location").hidden = false;
        this.updateNewLocationBiomes();
        return;
      } else if (action === "confirm-location") {
        const name = this.element.querySelector('[data-role="new-location-name"]')?.value.trim();
        const planetId = this.element.querySelector('[data-role="new-location-planet"]')?.value;
        const biomeId = this.element.querySelector('[data-role="new-location-biome"]')?.value || "";
        if (!name || !planetId) return ui.notifications.warn("Enter a location name and select a planet.");
        const id = makeId("location");
        this.data.locations.push({ id, name, planetId, biomeId });
        this.data.privateState.locationWeather[id] = { weatherMode: "mixed", weatherId: "clear", temperature: null, locked: false, endsAt: null };
      } else if (action === "remove-location") {
        this.data.locations = this.data.locations.filter(location => location.id !== button.dataset.id);
        delete this.data.privateState.locationWeather[button.dataset.id];
      } else if (action === "add-weather") {
        const record = normalizeWeatherProfile({ id: makeId("weather"), label: "New Weather", source: "custom" });
        this.weatherDraft = record;
        this.weatherEditorId = record.id;
        this.dirty = true;
        this.render({ force: true });
        return;
      } else if (action === "edit-weather") {
        this.weatherEditorId = button.dataset.id;
        this.render({ force: true });
        return;
      } else if (action === "cancel-weather") {
        this.weatherEditorId = null;
        this.weatherDraft = null;
        this.render({ force: true });
        return;
      } else if (action === "save-weather") {
        const record = this.captureWeatherEditor();
        if (!record?.label?.trim()) return ui.notifications.warn("Enter a weather name.");
        if (record.weatherEffect === "custom" && !record.customWeatherEffect) {
          return ui.notifications.warn("Select a Custom Weather Effect File or choose a standard Foundry effect.");
        }
        if (this.weatherDraft) this.data.weatherProfiles.push(this.weatherDraft);
        this.weatherDraft = null;
        this.weatherEditorId = null;
        this.dirty = true;
        // Update Simple Timekeeping's live preset array immediately so the new
        // entry appears in its weather context menu without closing the manager.
        this.data.weatherCatalogInitialized = true;
        planetaryDataCache = this.data;
        await refreshWeatherMenuIntegration();
        this.render({ force: true });
        return;
      } else if (action === "restore-effects") {
        const confirmed = await foundry.applications.api.DialogV2.confirm({
          window: { title: "Restore Built-in Weather Effects" },
          content: "<p>Restore all built-in Simple Timekeeping and Planetary Environment weather entries to their original default settings?</p><p>Custom weather entries will not be changed or deleted.</p>"
        });
        if (!confirmed) return;
        const defaults = getBuiltInWeatherDefaults();
        const defaultsById = new Map(defaults.map(profile => [profile.id, profile]));
        this.data.weatherProfiles = this.data.weatherProfiles.map(profile => {
          const original = defaultsById.get(profile.id);
          if (!original) return profile;
          defaultsById.delete(profile.id);
          return normalizeWeatherProfile({ ...original, id: profile.id, source: original.source });
        });
        for (const profile of defaultsById.values()) this.data.weatherProfiles.push(normalizeWeatherProfile(profile, this.data.weatherProfiles.length));
        const builtInIds = new Set(defaults.map(profile => profile.id));
        this.data.weatherCatalogDeletedIds = this.data.weatherCatalogDeletedIds.filter(id => !builtInIds.has(id));
        this.dirty = true;
        ui.notifications.info("Built-in weather effects restored. Custom entries were left unchanged.");
      } else if (action === "remove-weather") {
        const target = this.data.weatherProfiles.find(item => item.id === button.dataset.id);
        if (!target) return;
        const confirmed = await foundry.applications.api.DialogV2.confirm({
          window: { title: "Delete Weather" },
          content: `<p>Delete the weather entry <strong>${this.escape(target.label)}</strong>?</p>`
        });
        if (!confirmed) return;
        this.data.weatherProfiles = this.data.weatherProfiles.filter(item => item.id !== target.id);
        if (!this.data.weatherCatalogDeletedIds.includes(target.id)) this.data.weatherCatalogDeletedIds.push(target.id);
        this.dirty = true;
      } else if (action === "close") {
        await this.close();
        return;
      } else if (action === "save") {
        try {
          this.data.activePlanetId = this.selectedPlanetId;
          if (this.weatherDraft) {
            this.captureWeatherEditor();
            this.data.weatherProfiles.push(this.weatherDraft);
            this.weatherDraft = null;
            this.weatherEditorId = null;
          }
          this.data = await PlanetaryDataStore.save(this.data);
          if (this.pendingChronology) {
            for (const [key, value] of Object.entries(this.pendingChronology)) {
              const settingKey = IMPERIAL_SETTING_KEYS[key];
              if (settingKey) await game.settings.set(EXTENSION_ID, settingKey, value);
            }
            this.pendingChronology = null;
          }
          await refreshWeatherMenuIntegration();
          installWeatherCatalogCompatibilityPatch(simpleTimekeepingClassRef || globalThis.ui?.simpleTimekeeping?.constructor);
          this.dirty = false;
          applyPlanetCalendarNames();
          ui.notifications.info("Planetary data saved.");
          await this.close();
          return;
        } catch (error) {
          console.error(`${EXTENSION_ID} | Planetary data save failed`, error);
          ui.notifications.error(`Could not save planetary data: ${error.message}`);
        }
      } else if (action === "export") {
        if (PlanetaryDataStore.standIns.has(this.data)) return ui.notifications.warn("The data file could not be read, so there is nothing to export.");
        this.data.activePlanetId = this.selectedPlanetId;
        this.data.chronology = getImperialSettings();
        foundry.utils.saveDataToFile(JSON.stringify(this.data, null, 2), "application/json", "simple-timekeeping-planetary-data.json");
        ui.notifications.warn("The export contains GM-private weather state and notes. Keep the file confidential.");
        return;
      } else if (action === "import") {
        if (!game.user.isGM) return;
        this.element.querySelector('[data-role="import-file"]').click();
        return;
      }
      this.dirty = true;
      this.render({ force: true });
    }

  }


  function imperialDateComponents(timeSeconds) {
    const raw = getImperialSettings();
    const chronology = {
      checkNumber: Math.clamp(Math.trunc(Number(raw.checkNumber) || 0), 0, 9),
      year: Math.clamp(Math.trunc(Number(raw.year) || 1), 1, 1000),
      fraction: Math.clamp(Math.trunc(Number(raw.fraction) || 0), 0, 999),
      millennium: Math.max(1, Math.trunc(Number(raw.millennium) || 42)),
      anchorWorldTime: Number.isFinite(Number(raw.anchorWorldTime)) ? Number(raw.anchorWorldTime) : 0
    };
    const terranYearSeconds = 365.2422 * 86400;
    const elapsed = Number(timeSeconds) - chronology.anchorWorldTime;
    const elapsedThousandths = Math.floor(elapsed * 1000 / terranYearSeconds);
    const absoluteYear = (chronology.millennium * 1000) + chronology.year + Math.floor((chronology.fraction + elapsedThousandths) / 1000);
    const fraction = ((chronology.fraction + elapsedThousandths) % 1000 + 1000) % 1000;
    const millennium = Math.floor((absoluteYear - 1) / 1000);
    const year = ((absoluteYear - 1) % 1000) + 1;
    return { checkNumber: chronology.checkNumber, year, fraction, millennium };
  }

  function installCalendarYearDisplayExtension(SimpleTimekeepingClass) {
    const prototype = SimpleTimekeepingClass?.prototype;
    if (!prototype || prototype.__warhammerCalendarYearPatched || typeof prototype.openCalendar !== "function") return;
    const originalOpenCalendar = prototype.openCalendar;
    prototype.openCalendar = function (...args) {
      const result = originalOpenCalendar.apply(this, args);
      const view = this.calendarView;
      let needsSecondRender = false;
      if (view) {
        const viewPrototype = Object.getPrototypeOf(view);
        if (!viewPrototype.__warhammerImperialYearPatched && typeof viewPrototype._prepareContext === "function") {
          const originalPrepareContext = viewPrototype._prepareContext;
          viewPrototype._prepareContext = async function (...contextArgs) {
            const context = await originalPrepareContext.apply(this, contextArgs);
            if (CONFIG.time.worldCalendarConfig?.id !== BELLATOR_CALENDAR_ID) return context;
            // Local years are 360 days, Imperial years 365.2422, so two neighbouring local years can
            // fall into the same Imperial year. Label each option with the Imperial year at the start
            // of the viewed month; add the year fraction only where two labels would otherwise be equal.
            const dates = context.yearOptions.map(option => {
              const localYear = Number(option.value);
              const monthStartDay = ui.simpleTimekeeping.constructor.monthsToDays(this.viewed.month, localYear);
              const anchor = game.time.calendar.componentsToTime({ year: localYear, day: monthStartDay, hour: 0, minute: 0, second: 0 });
              return imperialDateComponents(anchor);
            });
            const key = date => `${date.year}.${date.millennium}`;
            const counts = new Map();
            dates.forEach(date => counts.set(key(date), (counts.get(key(date)) || 0) + 1));
            context.yearOptions = context.yearOptions.map((option, index) => {
              const date = dates[index];
              const base = `${date.year}.M${String(date.millennium).padStart(2, "0")}`;
              return { ...option, label: counts.get(key(date)) > 1 ? `${base} · .${String(date.fraction).padStart(3, "0")}` : base };
            });
            return context;
          };
          Object.defineProperty(viewPrototype, "__warhammerImperialYearPatched", { value: true });
          // The base method starts its first render before returning the view.
          // Render once more after patching so the visible calendar uses Imperial
          // year labels while retaining local year indices internally.
          needsSecondRender = true;
        }
      }
      return needsSecondRender ? Promise.resolve(result).then(async value => { await view.render({ force: true }); return value; }) : result;
    };
    Object.defineProperty(prototype, "__warhammerCalendarYearPatched", { value: true });
  }

  function installDateDisplayExtensions(SimpleTimekeepingClass) {
    const prototype = SimpleTimekeepingClass?.prototype;
    if (!prototype || prototype.__warhammerDateDisplayPatched || typeof prototype.updateDateTimeText !== "function") return;
    const originalUpdate = prototype.updateDateTimeText;
    prototype.updateDateTimeText = function (...args) {
      const result = originalUpdate.apply(this, args);
      const time = this.secondsTicker?.displayTime ?? game.time.worldTime;
      const enabled = getImperialSettings().enabled;
      const fullDate = this.element?.querySelector("#full-date");
      const timeText = this.element?.querySelector("#date-time-text");
      if (!fullDate || !timeText) return result;
      if (enabled) {
        const localYear = String(game.time.calendar.timeToComponents(time).year);
        let localDate = fullDate.textContent || "";
        const escapedYear = localYear.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        localDate = localDate.replace(new RegExp(`(?:,\\s*|\\s+)${escapedYear}\\s*$`), "").replace(/[\s,;:-]+$/, "");
        fullDate.textContent = localDate;
        let badge = this.element.querySelector("#imperial-year-badge");
        if (!badge) {
          badge = document.createElement("span");
          badge.id = "imperial-year-badge";
          badge.className = "st-we-imperial-year-badge";
          fullDate.insertAdjacentElement("afterend", badge);
        }
        const imperial = imperialDateComponents(time);
        badge.textContent = `${String(imperial.year).padStart(3, "0")}.M${String(imperial.millennium).padStart(2, "0")}`;
        badge.title = `${imperial.checkNumber}.${String(imperial.fraction).padStart(3, "0")}.${String(imperial.year).padStart(3, "0")}.M${String(imperial.millennium).padStart(2, "0")}`;
        badge.dataset.tooltip = badge.title;
        badge.hidden = false;
      } else {
        this.element.querySelector("#imperial-year-badge")?.remove();
      }
      return result;
    };
    Object.defineProperty(prototype, "__warhammerDateDisplayPatched", { value: true });
  }

  function installWeatherPresets(SimpleTimekeepingClass) {
    const presets = SimpleTimekeepingClass?.WEATHER_PRESETS;
    if (!Array.isArray(presets)) return;
    if (!simpleTimekeepingBaseWeatherPresets) simpleTimekeepingBaseWeatherPresets = presets.map(preset => ({ ...preset }));
    const catalog = planetaryDataCache?.weatherCatalogInitialized ? planetaryDataCache.weatherProfiles : null;
    const source = catalog || [
      ...presets.filter(preset => preset.id !== "wildMagicWinds"),
      ...WEATHER_PRESETS.filter(preset => !presets.some(existing => existing.id === preset.id))
    ];
    const runtimePresets = source.filter(preset => preset.id !== "wildMagicWinds").map(profile => ({
      id: profile.id,
      color: profile.color,
      icon: profile.icon,
      weatherEffect: profile.weatherEffect === "custom" ? "none" : profile.weatherEffect,
      weatherEffect3d: profile.weatherEffect === "custom" ? "none" : profile.weatherEffect3d,
      label: profile.label
    }));
    // Keep the original array reference used by Simple Timekeeping's generator and menus.
    presets.splice(0, presets.length, ...runtimePresets);
  }

  function installWeatherPresetSelectionPatch(SimpleTimekeepingClass) {
    const prototype = SimpleTimekeepingClass?.prototype;
    if (!prototype || prototype.__warhammerWeatherSelectionPatched || typeof prototype.setWeatherBadge !== "function") return;
    const original = prototype.setWeatherBadge;
    prototype.setWeatherBadge = async function (label, color, weatherEffect, weatherEffect3d, temperature = null) {
      const result = await original.call(this, label, color, weatherEffect, weatherEffect3d, temperature);
      const profiles = planetaryDataCache?.weatherProfiles || [];
      const normalizedLabel = String(label || "").toLowerCase();
      const labelMatch = profiles.find(item => normalizedLabel === String(item.label || "").toLowerCase());
      const matching = profiles.filter(item => (item.weatherEffect || "none") === (weatherEffect || "none") && (item.weatherEffect3d || "none") === (weatherEffect3d || "none"));
      const profile = labelMatch || matching.find(item => normalizedLabel.includes(String(item.id).toLowerCase()) || normalizedLabel.includes(String(item.label || "").toLowerCase())) || matching[0];
      for (const scene of (this.viewedScenes || [])) {
        if (profile) await scene.setFlag(EXTENSION_ID, "weatherProfileId", profile.id);
        else await scene.unsetFlag(EXTENSION_ID, "weatherProfileId");
      }
      return result;
    };
    Object.defineProperty(prototype, "__warhammerWeatherSelectionPatched", { value: true });
  }

  function installDynamicWeatherContextMenuPatch(SimpleTimekeepingClass) {
    const prototype = SimpleTimekeepingClass?.prototype;
    if (!prototype || prototype.__warhammerDynamicWeatherMenuPatched || typeof prototype._getWeatherContextEntries !== "function") return;

    const original = prototype._getWeatherContextEntries;
    prototype._getWeatherContextEntries = function (...args) {
      const baseEntries = original.apply(this, args) || [];
      const generateEntry = baseEntries.find(entry =>
        String(entry.name ?? entry.label ?? "").toLowerCase().includes("generate")
      ) || baseEntries[0];

      const profiles = planetaryDataCache?.weatherCatalogInitialized
        ? planetaryDataCache.weatherProfiles
        : (this.constructor.WEATHER_PRESETS || []);

      // Foundry V14's ContextMenuEntry API uses label/onClick. Build the menu
      // from one source only; do not wrap the instance method a second time.
      const entries = [];
      if (generateEntry) {
        entries.push({
          label: generateEntry.label ?? generateEntry.name,
          icon: generateEntry.icon,
          onClick: generateEntry.onClick ?? generateEntry.callback
        });
      }

      for (const profile of profiles) {
        if (!profile || profile.id === "wildMagicWinds") continue;
        entries.push({
          label: String(profile.label || `simple-timekeeping.weather.${profile.id}`),
          icon: `<i class="${profile.icon || "fas fa-cloud"}"></i>`,
          onClick: async () => selectWeatherProfile(this, profile)
        });
      }

      capturedWeatherMenuEntryArrays.add(entries);
      // Bound the retained references in case the application is rendered repeatedly.
      while (capturedWeatherMenuEntryArrays.size > 24) {
        capturedWeatherMenuEntryArrays.delete(capturedWeatherMenuEntryArrays.values().next().value);
      }
      return entries;
    };
    Object.defineProperty(prototype, "__warhammerDynamicWeatherMenuPatched", { value: true });
  }

  function refreshCapturedWeatherMenuEntries(app) {
    if (!app || typeof app._getWeatherContextEntries !== "function" || !capturedWeatherMenuEntryArrays.size) return;
    // Build once from the current catalog, then mutate every array already captured
    // by a ContextMenu constructor. Older listeners may fire first and suppress
    // newer menus (the Warhammer ContextMenu wrapper intentionally allows one menu).
    const latestEntries = app._getWeatherContextEntries();
    const snapshot = [...latestEntries];
    for (const capturedEntries of capturedWeatherMenuEntryArrays) {
      capturedEntries.splice(0, capturedEntries.length, ...snapshot);
    }
  }

  function captureSimpleTimekeepingInstance(SimpleTimekeepingClass) {
    const prototype = SimpleTimekeepingClass?.prototype;
    if (!prototype || prototype.__warhammerInstanceCapturePatched || typeof prototype._onRender !== "function") return;
    const original = prototype._onRender;
    prototype._onRender = function (...args) {
      simpleTimekeepingInstanceRef = this;
      return original.apply(this, args);
    };
    Object.defineProperty(prototype, "__warhammerInstanceCapturePatched", { value: true });
  }


  async function refreshWeatherMenuIntegration() {
    // Prefer the live top-bar instance. A stale captured instance can survive
    // application re-renders, so verify that its weather control is connected.
    const capturedApp = simpleTimekeepingInstanceRef;
    const uiApp = globalThis.ui?.simpleTimekeeping;
    const isLiveWeatherApp = app => Boolean(
      app?.element?.isConnected && app.element.querySelector?.("#weather")
    );
    const app = isLiveWeatherApp(capturedApp) ? capturedApp
      : isLiveWeatherApp(uiApp) ? uiApp
      : capturedApp || uiApp;
    const SimpleTimekeepingClass = simpleTimekeepingClassRef || app?.constructor;

    if (SimpleTimekeepingClass) {
      // The ContextMenu instances capture their entries during _onRender.
      // Refresh the shared preset array and builder before rebuilding the app.
      installWeatherPresets(SimpleTimekeepingClass);
      installWeatherPresetSelectionPatch(SimpleTimekeepingClass);
      installDynamicWeatherContextMenuPatch(SimpleTimekeepingClass);
    }

    // Update arrays retained by already-created ContextMenu handlers before rendering.
    // A stale handler can otherwise open its original menu first and block the new one.
    refreshCapturedWeatherMenuEntries(app);

    // Remove an obsolete per-instance override left by earlier integration builds.
    if (app && Object.prototype.hasOwnProperty.call(app, "_getWeatherContextEntries")) {
      delete app._getWeatherContextEntries;
    }

    if (app && typeof app.render === "function") {
      try {
        // Await the render lifecycle: the weather ContextMenu handlers are
        // registered from _onRender, so returning before it completes leaves
        // the previous menu entries attached to the top-bar control.
        await app.render({ force: true });
      } catch (error) {
        console.warn(`${EXTENSION_ID} | Could not refresh Simple Timekeeping weather menu`, error);
      }
    }
  }

  async function selectWeatherProfile(app, profile) {
    if (!profile) return;
    const isCustom = profile.weatherEffect === "custom";
    const nativeEffect = isCustom || profile.weatherEffect === "none" ? "" : (profile.weatherEffect || "");
    const particlePreset = isCustom ? "none" : (profile.weatherEffect3d || "none");
    await app.setWeatherBadge(
      profile.label || `simple-timekeeping.weather.${profile.id}`,
      profile.color || "#B0C4DE",
      isCustom ? "none" : (profile.weatherEffect || "none"),
      isCustom ? "none" : (profile.weatherEffect3d || "none")
    );
    const scenes = app.viewedScenes || [canvas?.scene].filter(Boolean);
    for (const scene of scenes) {
      if (!scene) continue;
      if (game.user.isGM) {
        await scene.update({
          weather: nativeEffect,
          "flags.levels-3d-preview.particlePreset2": particlePreset
        });
        await scene.setFlag(EXTENSION_ID, "weatherProfileId", profile.id);
      }
    }
    if (canvas?.scene && scenes.some(scene => scene?.id === canvas.scene.id)) {
      activeWeatherProfileId = null;
      await applyWeatherRuntime(canvas.scene);
    }
  }

  function installWeatherCatalogCompatibilityPatch(SimpleTimekeepingClass) {
    if (!SimpleTimekeepingClass || SimpleTimekeepingClass.__warhammerWeatherCatalogPatched) return;
    const descriptor = Object.getOwnPropertyDescriptor(SimpleTimekeepingClass, "CLIMATE_DATA");
    if (!descriptor?.get) return;
    Object.defineProperty(SimpleTimekeepingClass, "CLIMATE_DATA", {
      configurable: true,
      get() {
        const source = descriptor.get.call(this);
        const allowed = new Set((this.WEATHER_PRESETS || []).map(preset => preset.id));
        const fallbackId = allowed.has("clear") ? "clear" : allowed.values().next().value;
        return Object.fromEntries(Object.entries(source || {}).map(([zone, climate]) => {
          const weather = {};
          for (const [season, weights] of Object.entries(climate.weather || {})) {
            const filtered = Object.fromEntries(Object.entries(weights || {}).filter(([id]) => allowed.has(id)));
            weather[season] = Object.keys(filtered).length ? filtered : (fallbackId ? { [fallbackId]: 1 } : {});
          }
          return [zone, { ...climate, weather }];
        }));
      }
    });
    Object.defineProperty(SimpleTimekeepingClass, "__warhammerWeatherCatalogPatched", { value: true });
  }

  function installMoonVisibilityPatch(SimpleTimekeepingClass) {
    const prototype = SimpleTimekeepingClass?.prototype;
    if (!prototype || prototype.__warhammerMoonVisibilityPatched || typeof prototype.updateMoonBadge !== "function") return;
    const original = prototype.updateMoonBadge;
    prototype.updateMoonBadge = function (...args) {
      const result = original.apply(this, args);
      const calendar = CONFIG.time.worldCalendarConfig;
      if (calendar?.id === BELLATOR_CALENDAR_ID && !(calendar.moons?.values?.length)) {
        const badge = this.element?.querySelector("#moon-phase");
        if (badge) badge.classList.add("hidden");
      }
      return result;
    };
    Object.defineProperty(prototype, "__warhammerMoonVisibilityPatched", { value: true });
  }


  function hexToHue(hex) {
    const value = String(hex || "#FFFFFF").replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(value)) return 0;
    const r = parseInt(value.slice(0, 2), 16) / 255;
    const g = parseInt(value.slice(2, 4), 16) / 255;
    const b = parseInt(value.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    if (!delta) return 0;
    const hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    return Math.round((hue * 60 + 360) % 360);
  }

  let activeWeatherAudio = null;
  let activeWeatherProfileId = null;
  let activeWeatherVideo = null;
  let weatherTintOverlay = null;
  const originalCanvasFilter = new WeakMap();

  function stopCustomWeatherVideo() {
    if (!activeWeatherVideo) return;
    try {
      activeWeatherVideo.pause();
      activeWeatherVideo.removeAttribute("src");
      activeWeatherVideo.load();
      activeWeatherVideo.remove();
    } catch (_) {}
    activeWeatherVideo = null;
  }

  function playCustomWeatherVideo(src) {
    stopCustomWeatherVideo();
    if (!src || !canvas?.app?.view?.parentElement) return;
    const video = document.createElement("video");
    video.className = "st-we-custom-weather-video";
    video.src = src;
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.setAttribute("aria-hidden", "true");
    const parent = canvas.app.view.parentElement;
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    parent.appendChild(video);
    activeWeatherVideo = video;
    const promise = video.play();
    if (promise?.catch) promise.catch(error => console.warn(`${EXTENSION_ID} | Custom weather video could not start`, error));
  }

  const sceneNativeEffect = scene => (scene?.weather && scene.weather !== "none" ? scene.weather : "none");

  function getSceneWeatherProfile(scene) {
    const profiles = planetaryDataCache?.weatherProfiles;
    if (!scene || !profiles?.length) return null;
    const sceneEffect = sceneNativeEffect(scene);
    // A profile is only valid while the scene still shows what it describes. If the GM
    // changed the scene's weather by other means, the stored profile id is stale.
    const consistent = profile => (profile.weatherEffect === "custom" ? sceneEffect === "none" : (profile.weatherEffect || "none") === sceneEffect);
    const explicit = profiles.find(profile => profile.id === scene.getFlag?.(EXTENSION_ID, "weatherProfileId"));
    if (explicit && consistent(explicit)) return explicit;
    if (sceneEffect !== "none") {
      const matches = profiles.filter(profile => profile.weatherEffect === sceneEffect);
      if (matches.length === 1) return matches[0];
    }
    return null;
  }

  function stopWeatherAudio() {
    try { activeWeatherAudio?.stop?.(); } catch (_) {}
    activeWeatherAudio = null;
  }

  let weatherRuntimeSeq = 0;

  async function applyWeatherRuntime(scene = canvas?.scene) {
    if (!scene || !canvas?.ready || canvas.scene?.id !== scene.id) return;
    // Several scene updates can arrive back to back; only the newest run may start audio.
    const seq = ++weatherRuntimeSeq;
    const profile = getSceneWeatherProfile(scene);
    stopWeatherAudio();
    stopCustomWeatherVideo();
    // Replace the canvas weather layer: nothing for a custom file, otherwise the scene's own
    // native effect (also when no catalog profile describes it).
    if (profile?.weatherEffect === "custom") {
      canvas.weather?.initializeEffects?.(null);
    } else {
      const nativeId = sceneNativeEffect(scene);
      canvas.weather?.initializeEffects?.(nativeId !== "none" ? (CONFIG.weatherEffects?.[nativeId] || null) : null);
    }
    const view = canvas.app?.view;
    if (view) {
      if (!originalCanvasFilter.has(view)) originalCanvasFilter.set(view, view.style.filter || "");
      const cc = profile?.colorCorrection;
      if (cc?.enabled) {
        const saturation = Math.max(0, 1 + Number(cc.saturation || 0));
        const contrast = Math.max(0, 1 + Number(cc.contrast || 0));
        const brightness = Math.max(0, 1 + Number(cc.brightness || 0));
        view.style.filter = `saturate(${saturation}) contrast(${contrast}) brightness(${brightness})`;
        const tint = String(cc.tint || "#FFFFFF").toUpperCase();
        if (tint !== "#FFFFFF") {
          if (!weatherTintOverlay || !weatherTintOverlay.isConnected) {
            weatherTintOverlay = document.createElement("div");
            weatherTintOverlay.id = "st-we-weather-tint-overlay";
            const parent = view.parentElement;
            if (parent) {
              if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
              parent.appendChild(weatherTintOverlay);
            }
          }
          if (weatherTintOverlay) {
            weatherTintOverlay.style.backgroundColor = tint;
            weatherTintOverlay.style.opacity = "0.18";
            weatherTintOverlay.hidden = false;
          }
        } else if (weatherTintOverlay) weatherTintOverlay.hidden = true;
      } else {
        view.style.filter = originalCanvasFilter.get(view) || "";
        if (weatherTintOverlay) weatherTintOverlay.hidden = true;
      }
    }
    if (profile?.weatherEffect === "custom" && profile?.customWeatherEffect) {
      playCustomWeatherVideo(profile.customWeatherEffect);
    }
    if (profile?.audio?.src) {
      try {
        const playback = globalThis.AudioHelper?.play || foundry.audio?.AudioHelper?.play;
        if (typeof playback === "function") {
          // Local playback only: every client runs this itself, so nothing is pushed to others.
          const sound = await playback({ src: profile.audio.src, volume: Math.clamp(Number(profile.audio.volume ?? 0.5), 0, 1), loop: profile.audio.loop !== false }, false);
          if (seq !== weatherRuntimeSeq) { try { sound?.stop?.(); } catch (_) {} return; }
          activeWeatherAudio = sound;
        }
      } catch (error) {
        console.warn(`${EXTENSION_ID} | Weather audio playback failed`, error);
      }
    }
    if (seq === weatherRuntimeSeq) activeWeatherProfileId = profile?.id || null;
  }

  function installWeatherRuntimeHooks() {
    Hooks.on("canvasReady", () => { activeWeatherProfileId = null; void applyWeatherRuntime(); });
    Hooks.on("updateScene", (scene, changes) => {
      const flagChanged = Object.keys(changes || {}).some(key => key === `flags.${EXTENSION_ID}.weatherProfileId` || key.startsWith(`flags.${EXTENSION_ID}.`));
      if (scene.id === canvas?.scene?.id && (Object.hasOwn(changes, "weather") || changes.flags?.[EXTENSION_ID]?.weatherProfileId || flagChanged)) {
        activeWeatherProfileId = null;
        void applyWeatherRuntime(scene);
      }
    });
    Hooks.on("deleteScene", scene => { if (scene.id === canvas?.scene?.id) { stopWeatherAudio(); stopCustomWeatherVideo(); activeWeatherProfileId = null; } });
  }

  async function migrateImperialDisplayDefault() {
    const key = "imperialDisplayDefaultMigrated";
    if (!game.user.isGM || game.settings.get(EXTENSION_ID, key)) return;
    // Earlier releases defaulted this switch off, which made the feature look
    // broken on fresh installations. Enable it once during this upgrade.
    await game.settings.set(EXTENSION_ID, "imperialDateEnabled", true);
    await game.settings.set(EXTENSION_ID, key, true);
  }

  Hooks.once("init", () => registerModuleSettings());

  // Simple Timekeeping 3.1.0+ emits this integration hook after its own
  // initialization and before rendering its application. We use that public
  // extension point rather than editing or replacing any upstream files.
  Hooks.on("initSimpleTimekeeping", SimpleTimekeepingClass => {
    if (!game.modules.get(BASE_MODULE_ID)?.active) return;
    simpleTimekeepingClassRef = SimpleTimekeepingClass;
    captureSimpleTimekeepingInstance(SimpleTimekeepingClass);
    registerBellatorCalendar(SimpleTimekeepingClass);
    installWeatherPresets(SimpleTimekeepingClass);
    installWeatherCatalogCompatibilityPatch(SimpleTimekeepingClass);
    installWeatherPresetSelectionPatch(SimpleTimekeepingClass);
    installDynamicWeatherContextMenuPatch(SimpleTimekeepingClass);
    installDateDisplayExtensions(SimpleTimekeepingClass);
    installCalendarYearDisplayExtension(SimpleTimekeepingClass);
    installMoonVisibilityPatch(SimpleTimekeepingClass);
  });

  let runtimeHooksInstalled = false;

  /** Loads the public data, reconciles the weather catalog (GM saves it) and applies everything to this client. */
  async function initializeData() {
    let data = await PlanetaryDataStore.load();
    planetaryDataCache = data;
    const timekeepingClass = simpleTimekeepingClassRef || globalThis.ui?.simpleTimekeeping?.constructor;
    captureSimpleTimekeepingInstance(timekeepingClass);
    if (seedWeatherCatalog(timekeepingClass, data)) {
      installWeatherPresets(timekeepingClass);
      // Only a GM persists the reconciled catalog, and never after a failed read.
      if (game.user.isGM && !PlanetaryDataStore.standIns.has(data)) {
        data = await PlanetaryDataStore.save(data);
        planetaryDataCache = data;
      }
    } else {
      installWeatherPresets(timekeepingClass);
    }
    installWeatherCatalogCompatibilityPatch(timekeepingClass);
    await refreshWeatherMenuIntegration();
    applyPlanetCalendarNames();
    refreshImperialDateDisplay();
    if (runtimeHooksInstalled) void applyWeatherRuntime();
  }

  /** A GM saved new public data: re-read it on every other client. */
  function onDataRevisionChanged(value, userId) {
    if (userId === game.user.id || Number(value) === lastLocalRevision) return;
    if (!runtimeHooksInstalled) return;
    initializeData().catch(error => console.warn(`${EXTENSION_ID} | Could not apply updated planetary data`, error));
  }

  Hooks.once("ready", () => {
    if (!game.modules.get(BASE_MODULE_ID)?.active) {
      ui.notifications.error("Warhammer Planetary Environment requires Simple Timekeeping 3.1.0 or newer.");
      return;
    }
    initializeData().then(async () => {
      // After a failed read the old chronology is unknown: leave the migration for the next launch.
      if (!PlanetaryDataStore.standIns.has(planetaryDataCache)) await migrateImperialSettings(planetaryDataCache);
      await migrateImperialDisplayDefault();
      installWeatherRuntimeHooks();
      runtimeHooksInstalled = true;
      void applyWeatherRuntime();
    }).catch(error => console.warn(`${EXTENSION_ID} | Planetary profile initialization failed`, error));
    console.info(`${EXTENSION_ID} | Warhammer Planetary Environment add-on initialized.`);
  });
})();
