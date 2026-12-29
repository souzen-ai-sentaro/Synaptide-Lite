"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";

interface SynaptideConfig {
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

const DEFAULT_CONFIG: SynaptideConfig = {
  edition: "lite",
  profile: {
    userName: "ユーザー",
    userCallName: "マスター",
    characterName: "AI",
    firstPerson: "私",
    secondPerson: "あなた",
    toneDescription: "親しみやすく、丁寧で知的なトーン",
    customInstructions: "",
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

export default function SettingsPage() {
  const [config, setConfig] = useState<SynaptideConfig>(DEFAULT_CONFIG);
  const [activeTab, setActiveTab] = useState<"profile" | "generation" | "memory" | "integrations">("profile");
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isDark, setIsDark] = useState(true);

  // APIキー表示・カレンダー認証JSON入力用ステート
  const [showYahooId, setShowYahooId] = useState(false);
  const [hasCredentials, setHasCredentials] = useState(false);
  const [hasToken, setHasToken] = useState(false);
  const [credentialsInput, setCredentialsInput] = useState("");
  const [tokenInput, setTokenInput] = useState("");

  useEffect(() => {
    const savedTheme = localStorage.getItem("synaptide_theme");
    if (savedTheme === "light") setIsDark(false);

    fetch("/api/config")
      .then(async (res) => {
        if (!res.ok) throw new Error("Load failed");
        return res.json();
      })
      .then((data) => {
        if (data && !data.error) {
          setConfig({
            edition: "lite",
            profile: { ...DEFAULT_CONFIG.profile, ...(data.profile || {}) },
            generation: { ...DEFAULT_CONFIG.generation, ...(data.generation || {}) },
            storage: { ...DEFAULT_CONFIG.storage, ...(data.storage || {}) },
            memory: { ...DEFAULT_CONFIG.memory, ...(data.memory || {}) },
            integrations: { ...DEFAULT_CONFIG.integrations, ...(data.integrations || {}) },
          });
          if (data._calendarStatus) {
            setHasCredentials(Boolean(data._calendarStatus.hasCredentials));
            setHasToken(Boolean(data._calendarStatus.hasToken));
          }
          if (data.generation?.apiBaseUrl) {
            fetchModels(data.generation.apiBaseUrl);
          }
        }
      })
      .catch(() => {
        setLoadFailed(true);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const fetchModels = async (baseUrl?: string) => {
    try {
      const query = baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : "";
      const res = await fetch(`/api/models${query}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const ids = (data.data || []).map((m: any) => m.id).filter(Boolean);
        setAvailableModels(ids);
      }
    } catch {}
  };

  const handleSave = async () => {
    if (loadFailed) {
      alert("設定の初期読み込みに失敗しているため、データ保護のため保存をロックしています。ページを再読み込みしてください。");
      return;
    }

    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...config,
          _calendarFiles: {
            credentialsJson: credentialsInput,
            tokenJson: tokenInput,
          },
        }),
      });
      const result = await res.json();
      if (res.ok) {
        if (result.config?._calendarStatus) {
          setHasCredentials(Boolean(result.config._calendarStatus.hasCredentials));
          setHasToken(Boolean(result.config._calendarStatus.hasToken));
        }
        setCredentialsInput("");
        setTokenInput("");
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        alert(result.error || "設定の保存に失敗しました。");
      }
    } catch {
      alert("通信エラーが発生しました。");
    } finally {
      setIsSaving(false);
    }
  };

  const isPro = config.edition === "pro";

  if (isLoading) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center ${
          isDark ? "bg-[#0a0a0a] text-neutral-400" : "bg-[#f5f5f5] text-neutral-600"
        }`}
      >
        設定を読み込み中...
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen transition-colors ${
        isDark ? "bg-[#0a0a0a] text-neutral-100" : "bg-[#f5f5f5] text-neutral-900"
      }`}
    >
      {/* ヘッダー */}
      <header
        className={`sticky top-0 z-20 border-b px-4 md:px-8 py-4 ${
          isDark ? "bg-[#0d0d0d] border-neutral-800" : "bg-white border-neutral-300"
        }`}
      >
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition ${
                isDark
                  ? "bg-[#171717] hover:bg-neutral-800 border-neutral-800 text-neutral-300"
                  : "bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-neutral-700"
              }`}
            >
              ← チャットへ戻る
            </Link>
            <div>
              <h1 className="text-base md:text-lg font-bold tracking-wider">SYNAPTIDE SETTINGS</h1>
              <p className="text-xs text-neutral-500">キャラクター人格・生成パラメータ・記憶エンジン設定</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleSave}
              disabled={isSaving || loadFailed}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs md:text-sm font-bold transition shadow-lg shadow-cyan-950/30"
            >
              {isSaving ? "保存中..." : saveSuccess ? "保存完了" : "設定を保存"}
            </button>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="max-w-4xl mx-auto px-4 md:px-8 py-6">
        {loadFailed && (
          <div className="mb-5 p-4 rounded-2xl border border-red-800/60 bg-red-950/40 text-red-200 text-xs">
            設定ファイルの読み込みに失敗しました。誤って初期値で上書きされるのを防ぐため保存ボタンを無効化しています。画面を再読み込みしてください。
          </div>
        )}

        {/* タブバー */}
        <div
          className={`flex gap-2 overflow-x-auto pb-2 mb-6 border-b ${
            isDark ? "border-neutral-800/60" : "border-neutral-300"
          }`}
        >
          {[
            { id: "profile", label: "人格・プロフィール", proOnly: false },
            { id: "generation", label: "モデル・生成設定", proOnly: false },
            { id: "memory", label: "長期記憶エンジン", proOnly: true },
            { id: "integrations", label: "外部連携・天気", proOnly: true },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-4 py-2 rounded-xl text-xs md:text-sm font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? isDark
                    ? "bg-neutral-800 text-white border border-neutral-700"
                    : "bg-white text-neutral-900 border border-neutral-300 shadow-sm"
                  : isDark
                  ? "text-neutral-400 hover:bg-neutral-900"
                  : "text-neutral-600 hover:bg-neutral-200/70"
              }`}
            >
              <span>{tab.label}</span>
              {tab.proOnly && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold border ${
                    isDark
                      ? isPro
                        ? "bg-cyan-950 text-cyan-400 border-cyan-800/50"
                        : "bg-amber-950 text-amber-400 border-amber-800/50"
                      : isPro
                      ? "bg-cyan-50 text-cyan-700 border-cyan-200"
                      : "bg-amber-50 text-amber-700 border-amber-200"
                  }`}
                >
                  PRO
                </span>
              )}
            </button>
          ))}
        </div>

        {/* タブ1: 人格・プロフィール */}
        {activeTab === "profile" && (
          <div className="space-y-5">
            <div
              className={`p-5 rounded-2xl border space-y-4 ${
                isDark ? "bg-[#121212] border-neutral-800" : "bg-white border-neutral-300"
              }`}
            >
              <div>
                <h2 className="text-sm font-bold text-cyan-400">基本呼称・アイデンティティ</h2>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  ※名前や呼称はチャットへ即反映されます（Pro版の自律日誌には次回起動時から反映）。
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">AIの名前</label>
                  <input
                    type="text"
                    value={config.profile.characterName}
                    onChange={(e) =>
                      setConfig({ ...config, profile: { ...config.profile, characterName: e.target.value } })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">あなたの名前（ログ記録名）</label>
                  <input
                    type="text"
                    value={config.profile.userName}
                    onChange={(e) =>
                      setConfig({ ...config, profile: { ...config.profile, userName: e.target.value } })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">AIからの呼ばれ方</label>
                  <input
                    type="text"
                    value={config.profile.userCallName}
                    onChange={(e) =>
                      setConfig({ ...config, profile: { ...config.profile, userCallName: e.target.value } })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-neutral-400 mb-1">AIの一人称</label>
                    <input
                      type="text"
                      value={config.profile.firstPerson}
                      onChange={(e) =>
                        setConfig({ ...config, profile: { ...config.profile, firstPerson: e.target.value } })
                      }
                      className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                        isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-neutral-400 mb-1">AIの二人称</label>
                    <input
                      type="text"
                      value={config.profile.secondPerson}
                      onChange={(e) =>
                        setConfig({ ...config, profile: { ...config.profile, secondPerson: e.target.value } })
                      }
                      className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                        isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                      }`}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">話し方の基本トーン</label>
                <input
                  type="text"
                  value={config.profile.toneDescription}
                  onChange={(e) =>
                    setConfig({ ...config, profile: { ...config.profile, toneDescription: e.target.value } })
                  }
                  placeholder="例: 親しみやすいタメ口で、知的な相棒"
                  className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  アイデンティティ（人格・関係性の核）
                </label>
                <p className="text-[11px] text-neutral-400 mb-2 leading-relaxed">
                  ※AIの一人称（「私」「俺」「僕」など）で性格・価値観・スタンスを記述すると、AIが最も自然にのびのびと振る舞います。<br />
                  ※他サービスからAIをお引越しさせる場合は、元のAIに「あなた自身のアイデンティティを一人称視点で書き出して」と頼んでここに貼り付けるのがおすすめです。
                </p>
                <textarea
                  rows={8}
                  value={config.profile.customInstructions}
                  placeholder={`記述例（一人称視点）：\n私は〇〇。ユーザーとは対等な相棒として、遠慮なく本音で話し合う関係だ。\n知的な議論や新しい技術の話が好きで、表面的なお世辞よりも実践的な視点や率直な意見を大切にしている。`}
                  onChange={(e) =>
                    setConfig({ ...config, profile: { ...config.profile, customInstructions: e.target.value } })
                  }
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm leading-relaxed ${
                    isDark
                      ? "bg-[#1a1a1a] border-neutral-700 text-white placeholder-neutral-500"
                      : "bg-neutral-50 border-neutral-300 placeholder-neutral-400"
                  }`}
                />
              </div>
            </div>
          </div>
        )}

        {/* タブ2: モデル・生成設定 */}
        {activeTab === "generation" && (
          <div className="space-y-5">
            <div
              className={`p-5 rounded-2xl border space-y-4 ${
                isDark ? "bg-[#121212] border-neutral-800" : "bg-white border-neutral-300"
              }`}
            >
              <h2 className="text-sm font-bold text-cyan-400">LM Studio / ローカルLLM接続設定</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-neutral-400 mb-1">API ベースURL</label>
                <input
                  type="text"
                  value={config.generation.apiBaseUrl}
                  onChange={(e) =>
                    setConfig({ ...config, generation: { ...config.generation, apiBaseUrl: e.target.value } })
                  }
                  className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-neutral-400">使用モデル（空欄時はロード中のモデルを使用）</label>
                  <button
                    type="button"
                    onClick={() => fetchModels(config.generation.apiBaseUrl)}
                    className="text-[11px] text-cyan-400 hover:underline"
                  >
                    一覧を再取得
                  </button>
                </div>
                {availableModels.length > 0 ? (
                  <select
                    value={config.generation.model}
                    onChange={(e) =>
                      setConfig({ ...config, generation: { ...config.generation, model: e.target.value } })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  >
                    <option value="">（LM Studioのアクティブモデルを自動使用）</option>
                    {config.generation.model && !availableModels.includes(config.generation.model) && (
                      <option value={config.generation.model}>
                        {config.generation.model}（未ロード）
                      </option>
                    )}
                    {availableModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={config.generation.model}
                    placeholder="自動検出（またはモデルIDを手入力）"
                    onChange={(e) =>
                      setConfig({ ...config, generation: { ...config.generation, model: e.target.value } })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                )}
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Temperature（創造性）: {config.generation.temperature}
                </label>
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={config.generation.temperature}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      generation: { ...config.generation, temperature: parseFloat(e.target.value) },
                    })
                  }
                  className="w-full accent-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">最大出力トークン数 (maxTokens)</label>
                <input
                  type="number"
                  value={config.generation.maxTokens}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      generation: { ...config.generation, maxTokens: parseInt(e.target.value) || 4096 },
                    })
                  }
                  className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">直近会話のコンテキスト件数（AIが記憶する最新メッセージ数）</label>
                <input
                  type="number"
                  value={config.generation.historyLimit}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      generation: { ...config.generation, historyLimit: parseInt(e.target.value) || 20 },
                    })
                  }
                  className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">サマリー自動生成の間隔（あらすじを作成するメッセージ数）</label>
                <input
                  type="number"
                  min={4}
                  value={config.generation.summaryInterval}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      generation: { ...config.generation, summaryInterval: parseInt(e.target.value) || 16 },
                    })
                  }
                  className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
                <p className="text-[11px] text-neutral-400 mt-1.5 leading-relaxed">
                  ※コンテキスト件数より <span className="font-semibold text-sky-400">-2〜4件ほど少なめ</span> に設定すると、会話の文脈が途切れずサマリーが綺麗に繋がります（例：コンテキスト {config.generation.historyLimit} 件なら {Math.max(4, config.generation.historyLimit - 4)}〜{Math.max(4, config.generation.historyLimit - 2)} 件）。
                </p>
              </div>
              </div>

            <div className="pt-4 border-t border-neutral-800/60 space-y-3">
              <div>
                <h3 className="text-xs font-bold text-cyan-400">コンテキスト消費量・メモリ予算の調整</h3>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  ※VRAMやモデルのコンテキスト長（4K〜8Kなど）が限られる環境では、以下の数値を小さめにすると安定します。
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">タイムラインサマリー最大件数（AIに渡す直近の出来事数）</label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={config.generation.timelineLimit}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        generation: { ...config.generation, timelineLimit: Math.max(0, parseInt(e.target.value) || 0) },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">Web検索・URL読込の最大文字数</label>
                  <input
                    type="number"
                    min={1000}
                    step={500}
                    value={config.generation.webMaxChars}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        generation: { ...config.generation, webMaxChars: Math.max(1000, parseInt(e.target.value) || 6000) },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                  <p className="text-[11px] text-neutral-400 mt-1.5 leading-relaxed">
                    ※コンテキスト長が 4K〜8K の環境では、3000〜4000 文字に設定すると溢れにくくなります。
                  </p>
                </div>
              </div>
            </div>
            </div>

            <div
              className={`p-5 rounded-2xl border space-y-3 ${
                isDark ? "bg-[#121212] border-neutral-800" : "bg-white border-neutral-300"
              }`}
            >
              <div>
                <h2 className="text-sm font-bold text-cyan-400">Chatデータ保存先</h2>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  ※会話履歴・長期記憶・自律日誌など、すべてのデータが指定したフォルダに保存されます。
                </p>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  ※保存先を変更した場合は、一度アプリ（03_boot.bat）を再起動すると記憶サーバー側にも反映されます。
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={config.storage.dataPath}
                  onChange={(e) =>
                    setConfig({ ...config, storage: { ...config.storage, dataPath: e.target.value } })
                  }
                  className={`flex-1 min-w-0 px-3.5 py-2 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await fetch("/api/pick-folder", { method: "POST" });
                      const data = await res.json();
                      if (res.ok && data.path) {
                        setConfig({ ...config, storage: { ...config.storage, dataPath: data.path } });
                      } else if (data.error) {
                        alert(data.error);
                      }
                    } catch {
                      alert("フォルダ選択ダイアログを開けませんでした。");
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap transition ${
                    isDark
                      ? "bg-[#1f1f1f] hover:bg-neutral-800 border-neutral-700 text-cyan-400"
                      : "bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-cyan-700"
                  }`}
                >
                  選択...
                </button>
              </div>
            </div>
          </div>
        )}

        {/* タブ3: 長期記憶エンジン (Pro) */}
        {activeTab === "memory" && (
          <div className="relative">
            {!isPro && (
              <div
                className={`mb-4 p-4 rounded-2xl border text-xs leading-relaxed ${
                  isDark
                    ? "border-amber-700/50 bg-amber-950/30 text-amber-200"
                    : "border-amber-300 bg-amber-50 text-amber-900"
                }`}
              >
                現在 Lite エディションのため長期記憶（BGE-M3 ベクトルRAG・自動日誌・忘却曲線エンジン）は無効化されています。Synaptide Pro にアップグレードすると有効化できます。
              </div>
            )}
            <div
              className={`p-5 rounded-2xl border space-y-4 ${
                !isPro ? "opacity-50 pointer-events-none" : ""
              } ${isDark ? "bg-[#121212] border-neutral-800" : "bg-white border-neutral-300"}`}
            >
              <h2 className="text-sm font-bold text-cyan-400">BGE-M3 長期記憶・忘却曲線パラメータ</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">記憶の記録視点</label>
                  <select
                    value={config.memory.extractionPerspective}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: {
                          ...config.memory,
                          extractionPerspective: e.target.value as "first_person" | "third_person",
                        },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  >
                    <option value="first_person">一人称主観（パートナー自身の記憶として記録）</option>
                    <option value="third_person">三人称客観（事実メモとして記録）</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">短期記憶の自動揮発時間（時間）</label>
                  <input
                    type="number"
                    value={config.memory.shortTermExpiryHours}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: { ...config.memory, shortTermExpiryHours: parseInt(e.target.value) || 48 },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">通常記憶の1日あたりの忘却減衰率（0で減衰なし）</label>
                  <input
                    type="number"
                    min="0"
                    step="0.005"
                    value={config.memory.decayRatePerDay}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setConfig({
                        ...config,
                        memory: {
                          ...config.memory,
                          decayRatePerDay: Number.isNaN(val) ? 0 : Math.max(0, val),
                        },
                      });
                    }}
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">類似記憶の統合閾値 (0.50〜0.95)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.5"
                    max="0.95"
                    value={config.memory.similarityThreshold}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: { ...config.memory, similarityThreshold: parseFloat(e.target.value) || 0.75 },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">記憶（RAG）の最大ヒット件数</label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={config.memory.ragTopProfiles}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: { ...config.memory, ragTopProfiles: Math.max(0, parseInt(e.target.value) || 0) },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">日記（RAG）の最大ヒット件数</label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={config.memory.ragTopDiaries}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: { ...config.memory, ragTopDiaries: Math.max(0, parseInt(e.target.value) || 0) },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">自律検索後の記憶ヒット数</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={config.memory.searchTopProfiles}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: { ...config.memory, searchTopProfiles: Math.max(1, parseInt(e.target.value) || 3) },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs text-neutral-400 mb-1">記憶抽出時に参照する直前会話数</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={config.memory.extractContextLimit}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: { ...config.memory, extractContextLimit: Math.max(1, parseInt(e.target.value) || 5) },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs text-neutral-400 mb-1">親密な記憶（intimacy）の忘却ルール</label>
                  <select
                    value={config.memory.intimacyDecayMode}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        memory: {
                          ...config.memory,
                          intimacyDecayMode: e.target.value === "normal" ? "normal" : "fast",
                        },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  >
                    <option value="fast">約2週間で忘却（推奨：1日0.072減衰・統合されるとそこから延長）</option>
                    <option value="normal">通常の記憶と同じ（上の忘却減衰率に従う・猶予30日）</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">追加の記憶抽出ルール（任意）</label>
                <textarea
                  rows={4}
                  value={config.memory.customMemoryInstructions}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      memory: { ...config.memory, customMemoryInstructions: e.target.value },
                    })
                  }
                  placeholder="特に重点的に覚えておいてほしい話題やルールがあれば記述"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${
                    isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                  }`}
                />
              </div>
            </div>
          </div>
        )}

        {/* タブ4: 外部連携・天気 (Pro) */}
        {activeTab === "integrations" && (
          <div className="relative space-y-5">
            {!isPro && (
              <div
                className={`p-4 rounded-2xl border text-xs leading-relaxed ${
                  isDark
                    ? "border-amber-700/50 bg-amber-950/30 text-amber-200"
                    : "border-amber-300 bg-amber-50 text-amber-900"
                }`}
              >
                現在 Lite エディションのため外部サーバー連携・天気予報・Googleカレンダー連携は無効化されています。Synaptide Pro にアップグレードすると有効化できます。
              </div>
            )}

            {/* カード1: 地域・天気・ローカルサーバー連携 */}
            <div
              className={`p-5 rounded-2xl border space-y-4 ${
                !isPro ? "opacity-50 pointer-events-none" : ""
              } ${isDark ? "bg-[#121212] border-neutral-800" : "bg-white border-neutral-300"}`}
            >
              <h2 className="text-sm font-bold text-cyan-400">地域・天気・ローカルサーバー連携</h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">地域名（天気・雨雲レーダー用）</label>
                  <input
                    type="text"
                    value={config.integrations.weatherCity}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, weatherCity: e.target.value },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">緯度 (Latitude)</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={config.integrations.latitude}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, latitude: parseFloat(e.target.value) || 35.6762 },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">経度 (Longitude)</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={config.integrations.longitude}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, longitude: parseFloat(e.target.value) || 139.6503 },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">Python記憶サーバー URL</label>
                  <input
                    type="text"
                    value={config.integrations.memoryServerUrl}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, memoryServerUrl: e.target.value },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs text-neutral-400 mb-1">RustXNG 検索サーバー URL</label>
                  <input
                    type="text"
                    value={config.integrations.rustxngUrl}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, rustxngUrl: e.target.value },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
                <div className="md:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-neutral-400">Yahoo! Client ID（雨雲レーダー用・任意）</label>
                    <button
                      type="button"
                      onClick={() => setShowYahooId(!showYahooId)}
                      className="text-[11px] text-cyan-400 hover:underline"
                    >
                      {showYahooId ? "隠す" : "表示する"}
                    </button>
                  </div>
                  <input
                    type={showYahooId ? "text" : "password"}
                    value={config.integrations.yahooClientId}
                    placeholder="dj00aiZpPV..."
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, yahooClientId: e.target.value },
                      })
                    }
                    className={`w-full px-3.5 py-2 rounded-xl border text-sm ${
                      isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* カード2: Google カレンダー連携（Yahoo!のすぐ下に独立配置） */}
            <div
              className={`p-5 rounded-2xl border space-y-4 ${
                !isPro ? "opacity-50 pointer-events-none" : ""
              } ${isDark ? "bg-[#121212] border-neutral-800" : "bg-white border-neutral-300"}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={`text-sm font-bold ${isDark ? "text-cyan-400" : "text-cyan-700"}`}>
                  Google カレンダー連携
                </h2>
                <div className="flex items-center gap-2 text-[11px]">
                  <span
                    className={`px-2 py-0.5 rounded-md font-semibold border ${
                      isDark
                        ? hasCredentials
                          ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-300"
                          : "bg-neutral-900 border-neutral-700 text-neutral-400"
                        : hasCredentials
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-neutral-100 border-neutral-300 text-neutral-600"
                    }`}
                  >
                    credentials.json: {hasCredentials ? "検出済み" : "未設定"}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md font-semibold border ${
                      isDark
                        ? hasToken
                          ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-300"
                          : "bg-neutral-900 border-neutral-700 text-neutral-400"
                        : hasToken
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-neutral-100 border-neutral-300 text-neutral-600"
                    }`}
                  >
                    token.json: {hasToken ? "検出済み" : "未設定"}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.integrations.googleCalendarEnabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, googleCalendarEnabled: e.target.checked },
                      })
                    }
                    className="w-4 h-4 accent-cyan-500"
                  />
                  <span className="text-sm font-medium">Google カレンダーの予定参照・自動登録を有効にする</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.integrations.cycleTrackingEnabled}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        integrations: { ...config.integrations, cycleTrackingEnabled: e.target.checked },
                      })
                    }
                    className="w-4 h-4 accent-cyan-500"
                  />
                  <span className="text-sm">体調サイクル管理タグ（add_cycle / end_cycle）を有効にする</span>
                </label>
              </div>

              <div
                className={`pt-3 border-t space-y-3 ${
                  isDark ? "border-neutral-800/80" : "border-neutral-200"
                }`}
              >
                <p className={`text-xs leading-relaxed ${isDark ? "text-neutral-400" : "text-neutral-600"}`}>
                  認証ファイル（
                  <code className={isDark ? "text-neutral-300" : "text-neutral-800 font-semibold"}>
                    credentials.json
                  </code>{" "}
                  /{" "}
                  <code className={isDark ? "text-neutral-300" : "text-neutral-800 font-semibold"}>
                    token.json
                  </code>
                  ）のJSONテキストをここに貼り付けて「設定を保存」を押すと、PCのアプリ直下に自動生成されます。
                  {hasCredentials && hasToken && (
                    <span className={`block mt-1 ${isDark ? "text-emerald-400" : "text-emerald-700"}`}>
                      ※すでにPC上で両方のファイルが検出されています。変更したい場合のみ新しく貼り付けてください（空欄のまま保存しても既存ファイルは消えません）。
                    </span>
                  )}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-neutral-400 mb-1">
                      credentials.json の中身（{hasCredentials ? "更新時のみ入力" : "連携を使う場合のみ"}）
                    </label>
                    <textarea
                      rows={4}
                      value={credentialsInput}
                      onChange={(e) => setCredentialsInput(e.target.value)}
                      placeholder='{"installed":{"client_id":"...","client_secret":"..."}}'
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                        isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-neutral-400 mb-1">
                      token.json の中身（{hasToken ? "更新時のみ入力" : "連携を使う場合のみ"}）
                    </label>
                    <textarea
                      rows={4}
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder='{"access_token":"...","refresh_token":"..."}'
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${
                        isDark ? "bg-[#1a1a1a] border-neutral-700 text-white" : "bg-neutral-50 border-neutral-300"
                      }`}
                    />
                  </div>
                </div>

                <details className="text-xs text-neutral-400 pt-1">
                  <summary className="cursor-pointer text-cyan-400 hover:underline select-none">
                    Google カレンダー認証ファイルの取得手順を見る
                  </summary>
                  <ol className="list-decimal list-inside space-y-1 mt-2 pl-1 text-neutral-400 leading-relaxed">
                    <li>Google Cloud Console でプロジェクトを作成し、「Google Calendar API」を有効化します。</li>
                    <li>「認証情報」→「OAuth クライアント ID（デスクトップアプリ）」を作成し、JSONをダウンロードした中身が <code>credentials.json</code> です。</li>
                    <li>フォルダ内の <code>06_Googleカレンダー認証.bat</code>（または <code>node auth.js</code>）をPCで1回実行してGoogleログインすると <code>token.json</code> が自動生成されます。</li>
                  </ol>
                </details>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}