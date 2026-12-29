import { getServerConfig } from "./serverConfig";

const weatherCodeMap: Record<number, string> = {
  0: "快晴",
  1: "概ね晴れ",
  2: "一部曇り",
  3: "曇り",
  45: "霧",
  48: "霧氷",
  51: "薄い霧雨",
  53: "霧雨",
  55: "強い霧雨",
  61: "小雨",
  63: "雨",
  65: "大雨",
  71: "小雪",
  73: "雪",
  75: "大雪",
  80: "にわか雨",
  81: "強いにわか雨",
  82: "激しいにわか雨",
  95: "雷雨",
};

let weatherCache: { key: string; text: string; timestamp: number } | null = null;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30分

export async function getCachedWeather(overrideLocation?: string): Promise<string> {
  const cfg = await getServerConfig();
  const locationName = overrideLocation?.trim() || cfg.integrations.weatherCity || "東京";
  const lat = cfg.integrations.latitude ?? 35.6762;
  const lon = cfg.integrations.longitude ?? 139.6503;
  const cacheKey = `${locationName}:${lat}:${lon}`;

  const now = Date.now();
  if (weatherCache && weatherCache.key === cacheKey && now - weatherCache.timestamp < CACHE_TTL_MS) {
    return weatherCache.text;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&models=jma_seamless`;

    const res = await fetch(url, { next: { revalidate: 1800 } });
    if (!res.ok) throw new Error("Open-Meteo通信エラー");

    const data = await res.json();
    const current = data.current;
    const currentWeather = weatherCodeMap[current.weather_code] || "不明";

    const maxTemp = data.daily.temperature_2m_max[0];
    const minTemp = data.daily.temperature_2m_min[0];
    const maxPop = data.daily.precipitation_probability_max[0];

    const resultText = `【${locationName}の概況】現在: ${currentWeather} ${current.temperature_2m}℃ (体感 ${current.apparent_temperature}℃) / 本日: 最高 ${maxTemp}℃ 最低 ${minTemp}℃ (最大降水確率 ${maxPop}%)`;

    weatherCache = { key: cacheKey, text: resultText, timestamp: now };
    return resultText;
  } catch (error) {
    console.error("天気情報取得失敗:", error);
    return `【${locationName}の気象情報】（※通信エラーにより現在取得できない）`;
  }
}