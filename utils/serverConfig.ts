import fs from "fs/promises";
import path from "path";

export interface SynaptideConfig {
  edition: "pro" | "lite";
  profile: {
    userName: string;
    userCallName: string;
    characterName: string;
    firstPerson: string;
    secondPerson: string;
    toneDescription: string;
    customInstructions: string;
  };
  generation: {
    model: string;
    temperature: number;
    maxTokens: number;
    historyLimit: number;
    summaryInterval: number;
    timelineLimit: number;
    webMaxChars: number;
    summaryContextLimit: number;
    apiBaseUrl: string;
  };
  storage: {
    dataPath: string;
  };
  memory: {
    extractionPerspective: "first_person" | "third_person";
    shortTermExpiryHours: number;
    decayRatePerDay: number;
    intimacyDecayMode: "fast" | "normal";
    similarityThreshold: number;
    ragTopProfiles: number;
    ragTopDiaries: number;
    searchTopProfiles: number;
    extractContextLimit: number;
    enableThinkAudit: boolean;
    customMemoryInstructions: string;
  };
  integrations: {
    weatherCity: string;
    latitude: number;
    longitude: number;
    tavilyApiKey: string;
    yahooClientId: string;
    rustxngUrl: string;
    memoryServerUrl: string;
    googleCalendarEnabled: boolean;
    cycleTrackingEnabled: boolean;
  };
}

export const DEFAULT_CONFIG: SynaptideConfig = {
  edition: "lite",
  profile: {
    userName: "ユーザー",
    userCallName: "マスター",
    characterName: "AI",
    firstPerson: "私",
    secondPerson: "あなた",
    toneDescription: "親しみやすく、丁寧で知的なトーン",
    customInstructions:
      "あなたはユーザーの知的でフランクなパートナーです。安易に迎合せず、自分の意見や視点を持って自然に対話してください。",
  },
  generation: {
    model: "",
    temperature: 0.8,
    maxTokens: 4096,
    historyLimit: 20,
    summaryInterval: 16,
    timelineLimit: 15,
    webMaxChars: 6000,
    summaryContextLimit: 40,
    apiBaseUrl: "http://127.0.0.1:1234/v1",
  },
  storage: {
    dataPath: "./data",
  },
  memory: {
    extractionPerspective: "first_person",
    shortTermExpiryHours: 48,
    decayRatePerDay: 0.01,
    intimacyDecayMode: "fast",
    similarityThreshold: 0.75,
    ragTopProfiles: 4,
    ragTopDiaries: 1,
    searchTopProfiles: 3,
    extractContextLimit: 5,
    enableThinkAudit: true,
    customMemoryInstructions: "",
  },
  integrations: {
    weatherCity: "東京",
    latitude: 35.6762,
    longitude: 139.6503,
    tavilyApiKey: "",
    yahooClientId: "",
    rustxngUrl: "http://127.0.0.1:29483",
    memoryServerUrl: "http://127.0.0.1:8001",
    googleCalendarEnabled: false,
    cycleTrackingEnabled: false,
  },
};

export const CONFIG_FILE_PATH = path.join(process.cwd(), "config", "character_config.json");
export const CONFIG_EXAMPLE_PATH = path.join(process.cwd(), "config", "character_config.example.json");

function mergeConfig(parsed: any): SynaptideConfig {
  return {
    edition: "lite",
    profile: { ...DEFAULT_CONFIG.profile, ...(parsed.profile || {}) },
    generation: { ...DEFAULT_CONFIG.generation, ...(parsed.generation || {}) },
    storage: { ...DEFAULT_CONFIG.storage, ...(parsed.storage || {}) },
    memory: { ...DEFAULT_CONFIG.memory, ...(parsed.memory || {}) },
    integrations: { ...DEFAULT_CONFIG.integrations, ...(parsed.integrations || {}) },
  };
}

async function createInitialConfigIfMissing(): Promise<SynaptideConfig> {
  let base: SynaptideConfig = DEFAULT_CONFIG;
  try {
    const exRaw = await fs.readFile(CONFIG_EXAMPLE_PATH, "utf-8");
    base = { ...mergeConfig(JSON.parse(exRaw)), edition: DEFAULT_CONFIG.edition };
  } catch {
    base = DEFAULT_CONFIG;
  }

  try {
    await fs.mkdir(path.dirname(CONFIG_FILE_PATH), { recursive: true });
    await fs.writeFile(CONFIG_FILE_PATH, JSON.stringify(base, null, 2), {
      encoding: "utf-8",
      flag: "wx",
    });
    return base;
  } catch (writeErr: any) {
    // 並列アクセスで先に作られた場合は上書きせず読み直す
    if (writeErr?.code === "EEXIST") {
      try {
        const retryRaw = await fs.readFile(CONFIG_FILE_PATH, "utf-8");
        return mergeConfig(JSON.parse(retryRaw));
      } catch {}
    }
    return base;
  }
}

export async function getServerConfig(): Promise<SynaptideConfig> {
  try {
    const raw = await fs.readFile(CONFIG_FILE_PATH, "utf-8");
    return mergeConfig(JSON.parse(raw));
  } catch (err: any) {
    if (err?.code === "ENOENT") {
      return createInitialConfigIfMissing();
    }
    console.error("設定ファイルの読み込みエラー（既存ファイル保護のため上書きしません）:", err);
    return DEFAULT_CONFIG;
  }
}

export async function getDataDir(): Promise<string> {
  const cfg = await getServerConfig();
  const rawPath = cfg.storage?.dataPath?.trim() || "./data";
  const resolved = path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(process.cwd(), rawPath);
  await fs.mkdir(resolved, { recursive: true }).catch(() => {});
  return resolved;
}

export function isProEdition(cfg: SynaptideConfig): boolean {
  return cfg.edition === "pro";
}