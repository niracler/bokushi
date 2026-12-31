import { initTheme, onThemeChange, type ThemeName } from "./theme";

interface HassEntityState {
    entity_id: string;
    state: string;
    attributes: Record<string, unknown>;
}

interface RoomSandboxBundle {
    sandbox: boolean;
    card: {
        diorama: {
            model: string;
            [key: string]: unknown;
        };
        [key: string]: unknown;
    };
    states: Record<string, HassEntityState>;
}

interface HakoniwaCardElement extends HTMLElement {
    setConfig(config: Record<string, unknown>): void;
    hass?: {
        states: Record<string, HassEntityState>;
        themes?: { darkMode?: boolean };
        callService(
            domain: string,
            service: string,
            serviceData?: Record<string, unknown>,
        ): Promise<void>;
    };
}

const THEME_PRESETS: Record<
    ThemeName,
    {
        sun: { state: string; elevation: number; azimuth: number };
        livingLux: string;
        bedroomLux: string;
        lampsOn: boolean;
    }
> = {
    light: {
        sun: { state: "above_horizon", elevation: 42, azimuth: 152 },
        livingLux: "strong",
        bedroomLux: "28",
        lampsOn: false,
    },
    dark: {
        sun: { state: "below_horizon", elevation: -22, azimuth: 320 },
        livingLux: "weak",
        bedroomLux: "0",
        lampsOn: true,
    },
};

const AMBIENT_LAMP_IDS = ["light.table_lamp", "light.entry_lamp", "light.bedroom_donut"] as const;

function applyThemePreset(
    states: Record<string, HassEntityState>,
    theme: ThemeName,
): Record<string, HassEntityState> {
    const preset = THEME_PRESETS[theme];
    const nextStates: Record<string, HassEntityState> = {
        ...states,
        "sun.sun": {
            entity_id: "sun.sun",
            state: preset.sun.state,
            attributes: {
                elevation: preset.sun.elevation,
                azimuth: preset.sun.azimuth,
            },
        },
        "sensor.living_illuminance": {
            ...states["sensor.living_illuminance"],
            state: preset.livingLux,
        },
        "sensor.bedroom_illuminance": {
            ...states["sensor.bedroom_illuminance"],
            state: preset.bedroomLux,
        },
    };

    for (const lampId of AMBIENT_LAMP_IDS) {
        const lamp = nextStates[lampId];
        if (lamp) {
            nextStates[lampId] = {
                ...lamp,
                state: preset.lampsOn ? "on" : "off",
            };
        }
    }

    return nextStates;
}

function applySandboxService(
    states: Record<string, HassEntityState>,
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
): Record<string, HassEntityState> {
    const entityId = typeof serviceData?.entity_id === "string" ? serviceData.entity_id : null;
    if (!entityId) return states;
    const prev = states[entityId];
    if (!prev) return states;

    let nextState = prev.state;
    const nextAttrs: Record<string, unknown> = { ...prev.attributes };

    if (service === "turn_on") {
        nextState = domain === "climate" ? "cool" : "on";
        if (domain === "climate") {
            nextAttrs.hvac_action = "cooling";
        }
        if (typeof serviceData?.brightness_pct === "number") {
            nextAttrs.brightness = Math.round((serviceData.brightness_pct / 100) * 255);
        } else if (typeof serviceData?.brightness === "number") {
            nextAttrs.brightness = serviceData.brightness;
        }
        if (typeof serviceData?.color_temp_kelvin === "number") {
            nextAttrs.color_temp_kelvin = serviceData.color_temp_kelvin;
            delete nextAttrs.rgb_color;
        }
        if (Array.isArray(serviceData?.rgb_color)) {
            nextAttrs.rgb_color = serviceData.rgb_color;
        }
    } else if (service === "turn_off") {
        nextState = "off";
        if (domain === "climate") {
            nextAttrs.hvac_action = "off";
        }
    } else if (service === "set_temperature" && typeof serviceData?.temperature === "number") {
        nextAttrs.temperature = serviceData.temperature;
    } else if (service === "set_hvac_mode" && typeof serviceData?.hvac_mode === "string") {
        nextState = serviceData.hvac_mode;
        nextAttrs.hvac_action =
            nextState === "heat"
                ? "heating"
                : nextState === "dry"
                  ? "drying"
                  : nextState === "fan_only"
                    ? "fan"
                    : nextState === "off"
                      ? "off"
                      : "cooling";
    } else if (service === "set_fan_mode" && typeof serviceData?.fan_mode === "string") {
        nextAttrs.fan_mode = serviceData.fan_mode;
    } else if (service === "set_percentage" && typeof serviceData?.percentage === "number") {
        nextState = serviceData.percentage > 0 ? "on" : "off";
        nextAttrs.percentage = serviceData.percentage;
    } else if (service === "set_preset_mode" && typeof serviceData?.preset_mode === "string") {
        nextState = "on";
        nextAttrs.preset_mode = serviceData.preset_mode;
    } else if (service === "oscillate" && typeof serviceData?.oscillating === "boolean") {
        nextAttrs.oscillating = serviceData.oscillating;
    } else if (service === "set_humidity" && typeof serviceData?.humidity === "number") {
        nextState = "on";
        nextAttrs.humidity = serviceData.humidity;
    } else if (service === "set_mode" && typeof serviceData?.mode === "string") {
        nextState = "on";
        nextAttrs.mode = serviceData.mode;
    } else if (service === "media_play_pause") {
        nextState = prev.state === "playing" ? "paused" : "playing";
    } else if (service === "media_play") {
        nextState = "playing";
    } else if (service === "media_pause") {
        nextState = "paused";
    } else if (service === "volume_set" && typeof serviceData?.volume_level === "number") {
        nextAttrs.volume_level = serviceData.volume_level;
    } else if (service === "start") {
        nextState = "cleaning";
    } else if (service === "pause") {
        nextState = "paused";
    } else if (service === "return_to_base" || service === "stop") {
        nextState = "docked";
    }

    return {
        ...states,
        [entityId]: { ...prev, state: nextState, attributes: nextAttrs },
    };
}

async function loadSandboxBundle(configUrl: string): Promise<RoomSandboxBundle> {
    const inlineEl = document.getElementById("room-sandbox-config");
    if (inlineEl?.textContent) {
        return JSON.parse(inlineEl.textContent) as RoomSandboxBundle;
    }
    const response = await fetch(configUrl, { cache: "no-cache" });
    if (!response.ok) {
        throw new Error(`Failed to load room sandbox config (${response.status})`);
    }
    return (await response.json()) as RoomSandboxBundle;
}

async function initRoomSandbox(): Promise<void> {
    const card = document.getElementById("hakoniwa-room") as HakoniwaCardElement | null;
    if (!card) return;

    const configUrl = card.dataset.configUrl;
    const baseUrl = (card.dataset.baseUrl ?? "").replace(/\/$/, "");
    if (!configUrl) return;

    const initialTheme = initTheme().theme;
    let appliedTheme: ThemeName = initialTheme;
    let configuredTheme: ThemeName = initialTheme;
    let isReady = false;

    const [bundle] = await Promise.all([
        loadSandboxBundle(configUrl),
        customElements.whenDefined("hakoniwa-card"),
    ]);

    let states: Record<string, HassEntityState> = applyThemePreset(
        { ...bundle.states },
        appliedTheme,
    );

    const pushHass = (): void => {
        card.hass = {
            states,
            themes: { darkMode: appliedTheme === "dark" },
            async callService(domain, service, serviceData) {
                states = applySandboxService(states, domain, service, serviceData);
                pushHass();
            },
        };
    };

    const resolvedModel = bundle.card.diorama.model.startsWith("/")
        ? `${baseUrl}${bundle.card.diorama.model}`
        : bundle.card.diorama.model;

    const baseCardConfig = {
        ...bundle.card,
        diorama: {
            ...bundle.card.diorama,
            model: resolvedModel,
        },
    };

    const themeToCardMode = (theme: ThemeName): "day" | "night" =>
        theme === "dark" ? "night" : "day";

    const applyCardThemeMode = (theme: ThemeName): void => {
        configuredTheme = theme;
        card.setConfig({
            ...baseCardConfig,
            theme_mode: themeToCardMode(theme),
        });
    };

    card.addEventListener("hakoniwa-ready", () => {
        isReady = true;
        if (appliedTheme !== configuredTheme) {
            applyCardThemeMode(appliedTheme);
        }
    });

    applyCardThemeMode(appliedTheme);
    pushHass();

    onThemeChange((state) => {
        if (state.theme === appliedTheme) return;
        appliedTheme = state.theme;
        states = applyThemePreset(states, state.theme);
        if (isReady) {
            applyCardThemeMode(state.theme);
        }
        pushHass();
    });
}

void initRoomSandbox();
