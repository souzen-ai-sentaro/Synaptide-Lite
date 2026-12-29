"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import { Virtuoso } from "react-virtuoso";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { toPng } from "html-to-image";
import QRCode from "qrcode";

interface AppConfig {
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
    apiBaseUrl: string;
  };
  storage: {
    dataPath: string;
  };
  memory: {
    extractionPerspective: "first_person" | "third_person";
    shortTermExpiryHours: number;
    decayRatePerDay: number;
    similarityThreshold: number;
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

const getFormattedDate = () => {
  const d = new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
};

const getFormattedTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanReplyText(raw: string, charName: string, userCallName: string): string {
  if (!raw) return "";
  const safeChar = escapeRegExp(charName || "パートナー");
  const safeUser = escapeRegExp(userCallName || "あなた");
  const prefixRegex = new RegExp(
    `^(?:${safeChar}|${safeUser}|パートナー|assistant|最終的な返答|返答|bot)[：:]\\s*`,
    "i"
  );

  return raw
    .replace(/<\/?(?:think|reply|replay)>/gi, "")
    .replace(
      /<(memory|web|search_calendar|add_event|update_event|delete_event|add_cycle|end_cycle|radar|notebook)>[\s\S]*?(<\/\1>|$)/gi,
      ""
    )
    .replace(/<update_status[^>]*>[\s\S]*?(<\/update_status>|$)/gi, "")
    .replace(/\[\s*\d{4}[-/年]\d{1,2}[-/月]\d{1,2}[^\]]*\](?:\s*[^：:\n]+[：:])?/g, "")
    .replace(/\[\s*\d{1,2}:\d{1,2}(?::\d{1,2})?\s*\](?:\s*[^：:\n]+[：:])?/g, "")
    .trim()
    .replace(prefixRegex, "")
    .trim();
}

export default function Home() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  // チャット・ルーム関連State
  const [messages, setMessages] = useState<any[]>([]);
  const [selectedImagesBase64, setSelectedImagesBase64] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | number | null>(null);
  const [editInput, setEditInput] = useState("");
  const [editingId, setEditingId] = useState<string | number | null>(null);
  const [editContent, setEditContent] = useState("");
  const [isTyping, setIsTyping] = useState(false);

  const [rooms, setRooms] = useState<string[]>(["メインルーム"]);
  const [archivedRooms, setArchivedRooms] = useState<string[]>([]);
  const [currentRoom, setCurrentRoom] = useState("メインルーム");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [renamingRoom, setRenamingRoom] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);

  // モデル選択
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [selectedModel, setSelectedModel] = useState("");

  // ビュー・Proモーダル・トースト
  const [currentView, setCurrentView] = useState<"chat" | "memory" | "diary">("chat");
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [proModalFeature, setProModalFeature] = useState<string | null>(null);
  const [memoryToast, setMemoryToast] = useState<string | null>(null);

  // 記憶・歴史（Pro版機能）
  const [memories, setMemories] = useState<any[]>([]);
  const [newMemoryText, setNewMemoryText] = useState("");
  const [newMemoryType, setNewMemoryType] = useState("preference");
  const [isMemoryEnabled, setIsMemoryEnabled] = useState(true);
  const [editingDataId, setEditingDataId] = useState<string | null>(null);
  const [editDataContent, setEditDataContent] = useState("");

  const [newHistoryText, setNewHistoryText] = useState("");
  const [newHistoryType, setNewHistoryType] = useState("milestone");
  const [historyEvents, setHistoryEvents] = useState<any[]>([]);
  const [selectedHistoryDate, setSelectedHistoryDate] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [episodeSummaries, setEpisodeSummaries] = useState<any[]>([]);
  const [isEditingHistorySummary, setIsEditingHistorySummary] = useState(false);
  const [editHistorySummaryText, setEditHistorySummaryText] = useState("");

  // 右サイドバー（タイムライン・サマリー・自由帳）
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState(false);
  const [dailySummary, setDailySummary] = useState("");
  const [isEditingSummary, setIsEditingSummary] = useState(false);
  const [editSummaryText, setEditSummaryText] = useState("");
  const [rollingSummary, setRollingSummary] = useState("");
  const [rollingCount, setRollingCount] = useState(0);
  const [lastSummaryMsgId, setLastSummaryMsgId] = useState<string | null>(null);

  const [notebookInfo, setNotebookInfo] = useState<{
    content: string;
    length: number;
    hasNote: boolean;
  }>({
    content: "",
    length: 0,
    hasNote: false,
  });
  const [isPeekingNotebook, setIsPeekingNotebook] = useState(false);

  // スマホ接続QRモーダル用State
  const [isMobileModalOpen, setIsMobileModalOpen] = useState(false);
  const [networkInfo, setNetworkInfo] = useState<{
    lanUrls: string[];
    tailscaleUrls: string[];
  }>({ lanUrls: [], tailscaleUrls: [] });
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const handleOpenMobileModal = async () => {
    setIsUserMenuOpen(false);
    setIsSidebarOpen(false);
    setIsMobileModalOpen(true);
    try {
      const res = await fetch("/api/network");
      if (!res.ok) return;
      const data = await res.json();
      const lanUrls: string[] = Array.isArray(data.lanUrls) ? data.lanUrls : [];
      const tailscaleUrls: string[] = Array.isArray(data.tailscaleUrls) ? data.tailscaleUrls : [];
      setNetworkInfo({ lanUrls, tailscaleUrls });

      const allUrls = [...lanUrls, ...tailscaleUrls];
      const nextQr: Record<string, string> = {};
      for (const u of allUrls) {
        nextQr[u] = await QRCode.toDataURL(u, { width: 200, margin: 2 });
      }
      setQrMap(nextQr);
    } catch (e) {
      console.error("ネットワーク情報取得失敗:", e);
    }
  };

  // Zeta風 範囲選択スクショ用State
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [startMsgId, setStartMsgId] = useState<number | string | null>(null);
  const [endMsgId, setEndMsgId] = useState<number | string | null>(null);
  const [includeThoughtInScreenshot, setIncludeThoughtInScreenshot] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [screenshotPreviewUrl, setScreenshotPreviewUrl] = useState<string | null>(null);
  const hiddenCaptureRef = useRef<HTMLDivElement>(null);

  const virtuosoRef = useRef<any>(null);
  const messagesRef = useRef<any[]>(messages);
  messagesRef.current = messages;
  const currentRoomRef = useRef<string>(currentRoom);
  currentRoomRef.current = currentRoom;
  const displayMessages = useMemo(() => messages.slice(-100), [messages]);

  const isDark = theme === "dark";
  const isPro = config ? config.edition === "pro" : true;
  const characterName = config?.profile?.characterName || "パートナー";
  const userName = config?.profile?.userName || "ユーザー";
  const userCallName = config?.profile?.userCallName || "あなた";

  // テーマ切替
  const handleToggleTheme = () => {
    const next = isDark ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("synaptide_theme", next);
  };

  // 初回ロード：テーマ、設定、LM Studioモデル一覧、ディスク上の部屋一覧を取得
  useEffect(() => {
    const savedTheme = (localStorage.getItem("synaptide_theme") as "dark" | "light") || "dark";
    setTheme(savedTheme);

    const savedMemoryState = localStorage.getItem("isMemoryEnabled");
    if (savedMemoryState !== null) {
      setIsMemoryEnabled(savedMemoryState === "true");
    }

    const initApp = async () => {
      let loadedCfg: AppConfig | null = null;
      try {
        const cfgRes = await fetch("/api/config");
        if (cfgRes.ok) {
          loadedCfg = await cfgRes.json();
          setConfig(loadedCfg);
        }
      } catch (err) {
        console.error("設定取得失敗:", err);
      }

      // LM Studio からモデル一覧を取得
      try {
        const modelsRes = await fetch("/api/models", {
          signal: AbortSignal.timeout(4000),
        });
        if (modelsRes.ok) {
          const modelsData = await modelsRes.json();
          const ids = Array.isArray(modelsData.data)
            ? modelsData.data.map((m: any) => m.id).filter(Boolean)
            : [];
          if (ids.length > 0) {
            setAvailableModels(ids);
            const preferred = loadedCfg?.generation?.model;
            setSelectedModel(preferred && ids.includes(preferred) ? preferred : ids[0]);
          } else if (loadedCfg?.generation?.model) {
            setAvailableModels([loadedCfg.generation.model]);
            setSelectedModel(loadedCfg.generation.model);
          }
        }
      } catch {
        if (loadedCfg?.generation?.model) {
          setAvailableModels([loadedCfg.generation.model]);
          setSelectedModel(loadedCfg.generation.model);
        }
      }

      // ディスクから部屋一覧を取得
      let initialRoom = "メインルーム";
      try {
        const roomRes = await fetch("/api/history?type=rooms");
        if (roomRes.ok) {
          const roomData = await roomRes.json();
          if (roomData && !Array.isArray(roomData)) {
            const active =
              Array.isArray(roomData.active) && roomData.active.length > 0
                ? roomData.active
                : ["メインルーム"];
            const archived = Array.isArray(roomData.archived) ? roomData.archived : [];
            setRooms(active);
            setArchivedRooms(archived);
            const savedRoom = localStorage.getItem("currentRoom");
            initialRoom =
              savedRoom && (active.includes(savedRoom) || archived.includes(savedRoom))
                ? savedRoom
                : active[0];
          }
        }
      } catch (err) {
        console.error("部屋一覧取得失敗:", err);
      }

      setCurrentRoom(initialRoom);

      try {
        const msgRes = await fetch(`/api/history?roomId=${encodeURIComponent(initialRoom)}`);
        const msgs = await msgRes.json();
        setMessages(Array.isArray(msgs) ? msgs : []);
      } catch {
        setMessages([]);
      }

      await loadDailySummary();
      loadNotebook();
      if (loadedCfg?.edition !== "lite") {
        loadMemories();
      }
      setIsLoaded(true);
    };

    initApp();
  }, []);

  useEffect(() => {
    localStorage.setItem("isMemoryEnabled", isMemoryEnabled.toString());
  }, [isMemoryEnabled]);

  useEffect(() => {
    if (isLoaded && currentRoom) {
      localStorage.setItem("currentRoom", currentRoom);
    }
  }, [currentRoom, isLoaded]);

  // メッセージ件数が増えた瞬間（送信直後・部屋切替）だけ末尾へ移動。ストリーミング中の追従は Virtuoso の followOutput に一本化
  useEffect(() => {
    const displayCount = Math.min(messages.length, 100);
    if (virtuosoRef.current && displayCount > 0) {
      virtuosoRef.current.scrollToIndex({
        index: displayCount - 1,
        align: "end",
        behavior: "auto",
      });
    }
  }, [messages.length, currentRoom]);

  // バックグラウンド履歴同期ポーリング
  const isTypingRef = useRef(isTyping);
  useEffect(() => {
    isTypingRef.current = isTyping;
  }, [isTyping]);

  const extractAbortSetRef = useRef<Set<AbortController>>(new Set());
  const abortPendingExtractions = () => {
    for (const ctrl of extractAbortSetRef.current) {
      ctrl.abort();
    }
    extractAbortSetRef.current.clear();
  };

  useEffect(() => {
    if (!isLoaded || currentView !== "chat") return;

    const pollInterval = setInterval(async () => {
      if (document.visibilityState !== "visible" || isTypingRef.current) return;

      try {
        const res = await fetch(`/api/history?roomId=${encodeURIComponent(currentRoom)}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) return;
        const serverData = await res.json();

        setMessages((prev) => {
          if (Array.isArray(serverData) && serverData.length > prev.length) {
            return serverData;
          }
          return prev;
        });
      } catch {}
    }, 30000);

    return () => clearInterval(pollInterval);
  }, [currentRoom, currentView, isLoaded]);

  // ビュー切替時のデータリロード
  useEffect(() => {
    if (!isLoaded) return;
    if (currentView === "memory" && isPro) {
      loadMemories();
    } else if (currentView === "diary" && isPro) {
      loadHistoryEvents();
      loadMemories();
      loadEpisodeSummaries();
    }
  }, [currentView, isPro, isLoaded]);

  // データ読み込みヘルパー群
  const loadMemories = async () => {
    try {
      const res = await fetch(`/api/memory?t=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      setMemories(Array.isArray(data) ? data : []);
    } catch {}
  };

  const loadHistoryEvents = async () => {
    try {
      const res = await fetch(`/api/diary?t=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      setHistoryEvents(Array.isArray(data) ? data : []);
    } catch {}
  };

  const loadEpisodeSummaries = async () => {
    try {
      const res = await fetch("/api/summary?all=true");
      if (!res.ok) return;
      const data = await res.json();
      setEpisodeSummaries(Array.isArray(data) ? data : []);
    } catch {}
  };

  const loadDailySummary = async () => {
    try {
      const [resToday, resRolling] = await Promise.all([
        fetch("/api/summary"),
        fetch("/api/summary?rolling=true"),
      ]);
      const dataToday = await resToday.json();
      const dataRolling = await resRolling.json();
      setDailySummary(dataToday.summary || "");
      setLastSummaryMsgId(dataToday.lastProcessedId || null);
      setRollingSummary(dataRolling.rollingText || "");
      setRollingCount(dataRolling.count || 0);
    } catch {}
  };

  const loadNotebook = async () => {
    try {
      const res = await fetch(`/api/notebook?t=${Date.now()}`);
      if (!res.ok) return;
      const data = await res.json();
      setNotebookInfo({
        content: data.content || "",
        length: data.length || 0,
        hasNote: Boolean(data.hasNote),
      });
    } catch {}
  };

  const handleClearNotebook = async () => {
    if (!confirm(`${characterName}の自由帳を白紙に戻しますか？`)) return;
    await fetch("/api/notebook", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "" }),
    });
    setIsPeekingNotebook(false);
    loadNotebook();
  };

  // ルーム操作（ディスク同期）
  const syncRoomsToDisk = async (nextActive: string[], nextArchived: string[]) => {
    await fetch("/api/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "rooms",
        rooms: { active: nextActive, archived: nextArchived },
      }),
    }).catch((err) => console.error("部屋リスト保存失敗:", err));
  };

  const switchRoom = async (targetRoom: string) => {
    setCurrentView("chat");
    setIsSidebarOpen(false);
    if (targetRoom === currentRoom || isTyping) return;
    setCurrentRoom(targetRoom);
    try {
      const res = await fetch(`/api/history?roomId=${encodeURIComponent(targetRoom)}`);
      const data = await res.json();
      setMessages(Array.isArray(data) ? data : []);
    } catch {
      setMessages([]);
    }
  };

  const handleCreateNewChat = async () => {
    if (isTyping) return;
    let newName = "新しい対話";
    let counter = 1;
    while (rooms.includes(newName) || archivedRooms.includes(newName)) {
      counter++;
      newName = `新しい対話 ${counter}`;
    }

    const nextRooms = [newName, ...rooms];
    setRooms(nextRooms);
    setCurrentRoom(newName);
    setCurrentView("chat");
    setMessages([]);
    setIsSidebarOpen(false);
    await syncRoomsToDisk(nextRooms, archivedRooms);
  };

  const handleOpenRenameModal = () => {
    setIsMenuOpen(false);
    if (isTyping) {
      alert("生成中は部屋の名前を変更できません。");
      return;
    }
    setRenameInput(currentRoom);
    setRenamingRoom(currentRoom);
  };

  const handleConfirmRename = async () => {
    if (!renamingRoom) return;
    const oldName = renamingRoom;
    const trimmed = renameInput.trim();

    if (!trimmed || trimmed === oldName) {
      setRenamingRoom(null);
      return;
    }

    if (rooms.includes(trimmed) || archivedRooms.includes(trimmed)) {
      alert("同名の部屋がすでに存在します。");
      return;
    }

    const nextRooms = rooms.map((r) => (r === oldName ? trimmed : r));
    const nextArchived = archivedRooms.map((r) => (r === oldName ? trimmed : r));

    setRooms(nextRooms);
    setArchivedRooms(nextArchived);
    setCurrentRoom(trimmed);
    setRenamingRoom(null);

    await fetch("/api/history", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ oldRoomId: oldName, newRoomId: trimmed }),
    });
    await syncRoomsToDisk(nextRooms, nextArchived);
  };

  const handleToggleArchive = async () => {
    setIsMenuOpen(false);
    if (isTyping) {
      alert("生成中は部屋をアーカイブできません。");
      return;
    }
    let nextActive = [...rooms];
    let nextArchived = [...archivedRooms];

    if (archivedRooms.includes(currentRoom)) {
      nextArchived = nextArchived.filter((r) => r !== currentRoom);
      nextActive = [currentRoom, ...nextActive];
      setArchivedRooms(nextArchived);
      setRooms(nextActive);
    } else {
      if (nextActive.length <= 1) {
        alert("表示できる最後のアクティブルームはアーカイブできません。");
        return;
      }
      nextActive = nextActive.filter((r) => r !== currentRoom);
      nextArchived = [currentRoom, ...nextArchived];
      setRooms(nextActive);
      setArchivedRooms(nextArchived);
      switchRoom(nextActive[0]);
    }

    await syncRoomsToDisk(nextActive, nextArchived);
  };

  const handleClearHistory = async () => {
    setIsMenuOpen(false);
    if (isTyping) {
      alert("生成中は履歴をクリアできません。");
      return;
    }
    if (confirm(`「${currentRoom}」の会話履歴をすべて消去しますか？`)) {
      abortPendingExtractions();
      setMessages([]);
      await saveHistoryToServer([]);
    }
  };

  const handleDeleteRoom = async () => {
    setIsMenuOpen(false);
    if (isTyping) {
      alert("生成中は部屋を削除できません。");
      return;
    }
    if (rooms.length + archivedRooms.length <= 1) {
      alert("最後の部屋は削除できません。");
      return;
    }
    if (confirm(`「${currentRoom}」を部屋ごと完全に削除しますか？`)) {
      abortPendingExtractions();
      await fetch(`/api/history?roomId=${encodeURIComponent(currentRoom)}`, { method: "DELETE" });
      const nextActive = rooms.filter((r) => r !== currentRoom);
      const nextArchived = archivedRooms.filter((r) => r !== currentRoom);
      if (nextActive.length === 0 && nextArchived.length > 0) {
        nextActive.push(nextArchived.shift()!);
      }
      setRooms(nextActive);
      setArchivedRooms(nextArchived);
      await syncRoomsToDisk(nextActive, nextArchived);
      switchRoom(nextActive[0]);
    }
  };

  const saveHistoryToServer = async (newMessages: any[]) => {
    try {
      await fetch("/api/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages, roomId: currentRoomRef.current }),
      });
    } catch (error) {
      console.error("履歴保存失敗:", error);
    }
  };

  // 範囲選択スクショ機能
  const selectStateRef = useRef({
    isSelectMode: false,
    startMsgId: null as number | string | null,
    endMsgId: null as number | string | null,
  });
  selectStateRef.current = { isSelectMode, startMsgId, endMsgId };

  const handleSelectMessage = (id: number | string) => {
    const { isSelectMode: active, startMsgId: sId, endMsgId: eId } = selectStateRef.current;
    if (!active) return;
    if (!sId || (sId && eId)) {
      setStartMsgId(id);
      setEndMsgId(null);
    } else {
      setEndMsgId(id);
    }
  };

  const getSelectedRangeMessages = () => {
    if (!startMsgId) return [];
    const startIndex = messages.findIndex((m) => String(m.id) === String(startMsgId));
    if (startIndex === -1) return [];
    if (!endMsgId) return [messages[startIndex]];
    const endIndex = messages.findIndex((m) => String(m.id) === String(endMsgId));
    if (endIndex === -1) return [];
    const min = Math.min(startIndex, endIndex);
    const max = Math.max(startIndex, endIndex);
    return messages.slice(min, max + 1);
  };

  const isMessageSelected = (id: number | string) => {
    if (!isSelectMode || !startMsgId) return false;
    return getSelectedRangeMessages().some((m) => String(m.id) === String(id));
  };

  const handleDownloadScreenshot = async () => {
    const selected = getSelectedRangeMessages();
    if (selected.length === 0 || !hiddenCaptureRef.current) return;
    setIsCapturing(true);

    try {
      await new Promise((resolve) => setTimeout(resolve, 350));
      const dataUrl = await toPng(hiddenCaptureRef.current, {
        pixelRatio: 2,
        skipFonts: true,
      });

      setScreenshotPreviewUrl(dataUrl);

      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      if (!isMobile) {
        const link = document.createElement("a");
        link.download = `Synaptide_${currentRoom}_${new Date().toISOString().slice(0, 10)}_${Date.now()}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      setIsSelectMode(false);
      setStartMsgId(null);
      setEndMsgId(null);
    } catch (error) {
      console.error("スクリーンショット生成エラー:", error);
      alert("画像の生成に失敗しました。");
    } finally {
      setIsCapturing(false);
    }
  };

  // メイン対話ストリーミングエンジン
  const fetchBotResponse = async (currentMessages: any[]) => {
    setIsTyping(true);
    const tempId = Date.now() + 1;
    setMessages([
      ...currentMessages,
      {
        id: tempId,
        sender: "bot",
        text: `${characterName} が思考中...`,
        thought: "",
        date: getFormattedDate(),
        timestamp: getFormattedTime(),
      },
    ]);

    let rawText = "";
    const historyLimit = config?.generation?.historyLimit || 20;
    const summaryInterval = config?.generation?.summaryInterval || 16;

    try {
      // Pro版のみ：記念日チェック
      const todayStr = getFormattedDate();
      const isFirstMessageToday =
        currentMessages.length <= 1 || currentMessages[currentMessages.length - 2].date !== todayStr;
      let anniversarySecretInstruction = "";
      if (isPro && isFirstMessageToday && memories.length > 0) {
        const d = new Date();
        const currentMD = `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
        const todayAnniversary = memories.find((m: any) => {
          if (m.type !== "milestone" || !m.createdAt) return false;
          const targetMD = m.createdAt.split(" ")[0].split("/").slice(1).join("/");
          return targetMD === currentMD;
        });
        if (todayAnniversary) {
          anniversarySecretInstruction = `\n\n【システム補足：今日は重要な記念日です】\n記念日の内容：${todayAnniversary.content}`;
        }
      }

      const basePrompt = config?.profile?.customInstructions?.trim() || "";

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModel || config?.generation?.model || "",
          roomId: currentRoomRef.current,
          customInstruction: basePrompt + anniversarySecretInstruction,
          userMsgId: currentMessages[currentMessages.length - 1]?.id,
          botMsgId: tempId,
          messages: currentMessages.slice(-historyLimit).map((msg, index, array) => {
            const cleanText = String(msg.text || "").trim();
            const apiMsg: any = {
              id: msg.id,
              role: msg.sender === "user" ? "user" : "assistant",
              content: msg.date && msg.timestamp ? `[${msg.date} ${msg.timestamp}] ${cleanText}` : cleanText,
            };

            const isRecent = index >= array.length - 2;
            if (isRecent) {
              if (msg.imagesBase64 && msg.imagesBase64.length > 0) {
                apiMsg.imagesBase64 = msg.imagesBase64;
              } else if (msg.imageBase64) {
                apiMsg.imagesBase64 = [msg.imageBase64];
              }
            }
            return apiMsg;
          }),
        }),
      });

      if (!res.ok) throw new Error("API通信エラー");

      const reader = res.body?.getReader();
      const decoder = new TextDecoder("utf-8");

      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            rawText += decoder.decode(value, { stream: true });

            // アクションタグ検知（Pro機能実行時のステータスバッジ）
            const pickStreamTag = (tag: string) => {
              const matches = [...rawText.matchAll(new RegExp(`<${tag}>([^<>]+)<\\/${tag}>`, "gi"))];
              return matches.length > 0 ? matches[matches.length - 1] : null;
            };
            const memoryMatch = pickStreamTag("memory");
            const webMatch = pickStreamTag("web");
            const radarMatch = pickStreamTag("radar");
            const calSearchMatch = pickStreamTag("search_calendar");
            const addEventMatch = pickStreamTag("add_event");
            const updateEventMatch = pickStreamTag("update_event");
            const deleteEventMatch = pickStreamTag("delete_event");
            const addCycleMatch = pickStreamTag("add_cycle");
            const endCycleMatch = pickStreamTag("end_cycle");

            let liveThought = "";
            const thinkMatch = rawText.match(/<think>([\s\S]*?)(?:<\/think>|$)/i);
            if (thinkMatch) liveThought = thinkMatch[1].replace(/<\/?(?:think|thought)>/gi, "").trim();

            const lastOpenThink = rawText.toLowerCase().lastIndexOf("<think>");
            const lastCloseThink = rawText.toLowerCase().lastIndexOf("</think>");
            const isThinkingNow = lastOpenThink !== -1 && lastOpenThink > lastCloseThink;

            let liveReply = "";
            const liveReplyMatches = [
              ...rawText.matchAll(
                /<reply>((?:(?!<reply>|<think>)[\s\S])*?)(?:<\/(?:reply|replay)>|(?=<think>|<reply>)|$)/gi
              ),
            ];
            const lastLiveReply =
              liveReplyMatches.length > 0 ? liveReplyMatches[liveReplyMatches.length - 1] : null;
            if (isThinkingNow) {
              // <think> がまだ閉じていない間は思考文をセリフ欄に漏らさない（2回目フェーズ含む）
              liveReply = "";
            } else if (lastLiveReply) {
              liveReply = lastLiveReply[1];
            } else {
              liveReply = rawText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "");
            }

            liveReply = cleanReplyText(liveReply, characterName, userCallName);

            const actionLogs: string[] = [];
            if (radarMatch && radarMatch[1].trim()) actionLogs.push(`雨雲レーダー: ${radarMatch[1].trim()}`);
            if (memoryMatch && memoryMatch[1].trim()) actionLogs.push(`記憶参照: ${memoryMatch[1].trim()}`);
            if (webMatch && webMatch[1].trim()) actionLogs.push(`ネット参照: ${webMatch[1].trim()}`);
            if (calSearchMatch && calSearchMatch[1].trim())
              actionLogs.push(`カレンダー検索: ${calSearchMatch[1].trim()}`);
            if (addEventMatch && addEventMatch[1].trim())
              actionLogs.push(`予定登録: ${addEventMatch[1].trim().split("|")[0]}`);
            if (updateEventMatch && updateEventMatch[1].trim())
              actionLogs.push(`予定変更: ${updateEventMatch[1].trim().split("|")[0]}`);
            if (deleteEventMatch && deleteEventMatch[1].trim())
              actionLogs.push(`予定削除: ${deleteEventMatch[1].trim()}`);
            if (addCycleMatch && addCycleMatch[1].trim())
              actionLogs.push(`体調サイクル記録: ${addCycleMatch[1].trim()}`);
            if (endCycleMatch && endCycleMatch[1].trim())
              actionLogs.push(`体調サイクル終了: ${endCycleMatch[1].trim()}`);

            const displayText = liveReply || "言葉を紡いでいます...";

            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === tempId
                  ? {
                      ...msg,
                      text: displayText,
                      thought: liveThought,
                      actionLogs,
                    }
                  : msg
              )
            );
          }
        } finally {
          reader.releaseLock();
        }
      }

      // 正常終了時の整形と保存
      const replyTagRegex =
        /<reply>((?:(?!<reply>|<think>)[\s\S])*?)(?:<\/(?:reply|replay)>|(?=<think>|<reply>)|$)/gi;
      const finalReplyMatches = [...rawText.matchAll(replyTagRegex)];
      const validFinalReply = [...finalReplyMatches]
        .reverse()
        .find((m) => cleanReplyText(m[1], characterName, userCallName));

      let cleanReply = "";
      if (validFinalReply) {
        cleanReply = validFinalReply[1].trim();
      } else if (/<think>/i.test(rawText) && !/<\/think>/i.test(rawText)) {
        // モデルが <think> を閉じずに最後まで出力した場合は、最後の段落を返答として救出する
        const withoutTag = rawText.replace(/<\/?think>/gi, "").trim();
        const paragraphs = withoutTag.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
        cleanReply = paragraphs.length > 1 ? paragraphs.slice(-2).join("\n\n") : withoutTag;
      } else {
        cleanReply = rawText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
      }

      const textWithoutReply = rawText.replace(replyTagRegex, "").trim();
      const thinkMatches = [...textWithoutReply.matchAll(/<think>([\s\S]*?)(?:<\/think>|$)/gi)];
      const thoughts: string[] = [];
      if (thinkMatches.length > 0) {
        thinkMatches.forEach((m, idx) => {
          const t = m[1].replace(/<\/?(?:think|thought)>/gi, "").trim();
          if (t) thoughts.push(thinkMatches.length > 1 ? `【思考フェーズ ${idx + 1}】\n${t}` : t);
        });
      } else {
        const beforeReply = textWithoutReply.replace(/<\/?(?:think|thought)>/gi, "").trim();
        if (beforeReply) thoughts.push(beforeReply);
      }
      const finalThought = thoughts.join("\n\n---\n\n");

      cleanReply = cleanReplyText(cleanReply, characterName, userCallName);
      if (!cleanReply) {
        cleanReply = "（応答がありませんでした）";
      }

      const pickFinalTag = (tag: string) => {
        const matches = [...rawText.matchAll(new RegExp(`<${tag}>([^<>]+)<\\/${tag}>`, "gi"))];
        return matches.length > 0 ? matches[matches.length - 1] : null;
      };
      const finalActionLogs: string[] = [];
      const fRad = pickFinalTag("radar");
      const fMem = pickFinalTag("memory");
      const fWeb = pickFinalTag("web");
      const fCal = pickFinalTag("search_calendar");
      const fAdd = pickFinalTag("add_event");
      const fUpd = pickFinalTag("update_event");
      const fDel = pickFinalTag("delete_event");
      const fCycAdd = pickFinalTag("add_cycle");
      const fCycEnd = pickFinalTag("end_cycle");

      if (fRad && fRad[1].trim()) finalActionLogs.push(`雨雲レーダー: ${fRad[1].trim()}`);
      if (fMem && fMem[1].trim()) finalActionLogs.push(`記憶参照: ${fMem[1].trim()}`);
      if (fWeb && fWeb[1].trim()) finalActionLogs.push(`ネット参照: ${fWeb[1].trim()}`);
      if (fCal && fCal[1].trim()) finalActionLogs.push(`カレンダー検索: ${fCal[1].trim()}`);
      if (fAdd && fAdd[1].trim()) finalActionLogs.push(`予定登録: ${fAdd[1].trim().split("|")[0]}`);
      if (fUpd && fUpd[1].trim()) finalActionLogs.push(`予定変更: ${fUpd[1].trim().split("|")[0]}`);
      if (fDel && fDel[1].trim()) finalActionLogs.push(`予定削除: ${fDel[1].trim()}`);
      if (fCycAdd && fCycAdd[1].trim()) finalActionLogs.push(`体調サイクル記録: ${fCycAdd[1].trim()}`);
      if (fCycEnd && fCycEnd[1].trim()) finalActionLogs.push(`体調サイクル終了: ${fCycEnd[1].trim()}`);

      const finalMessages = [
        ...currentMessages,
        {
          id: tempId,
          sender: "bot",
          text: cleanReply,
          thought: finalThought,
          actionLogs: finalActionLogs,
          date: getFormattedDate(),
          timestamp: getFormattedTime(),
        },
      ];

      setMessages(finalMessages);
      await saveHistoryToServer(finalMessages);
      loadNotebook();

      // バックグラウンドタスク（記憶抽出＆サマリー更新）
      const runBackgroundTasks = async () => {
        try {
          if (isPro && isMemoryEnabled) {
            const abortCtrl = new AbortController();
            extractAbortSetRef.current.add(abortCtrl);
            try {
              const payloadMessages = finalMessages.slice(-10).map((msg, idx, arr) => ({
                role: msg.sender === "user" ? "user" : "assistant",
                content: msg.text,
                ...(idx === arr.length - 1 && msg.thought ? { thought: msg.thought } : {}),
              }));
              const memRes = await fetch("/api/extract_memory", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: abortCtrl.signal,
                body: JSON.stringify({ messages: payloadMessages, model: selectedModel }),
              });
              if (abortCtrl.signal.aborted) return;
              if (memRes.ok) {
                const memData = await memRes.json();
                if (!abortCtrl.signal.aborted && memData.success && memData.added > 0) {
                  const addedTexts = memData.memories.map((m: any) => m.content).join(" / ");
                  setMemoryToast(`「${addedTexts}」を記憶しました`);
                  loadMemories();
                  setTimeout(() => setMemoryToast(null), 5000);
                }
              }
            } finally {
              extractAbortSetRef.current.delete(abortCtrl);
            }
          }

          // サマリー更新（未処理件数が summaryInterval 以上なら実行）
          let unprocessedCount = finalMessages.length;
          if (lastSummaryMsgId) {
            const lastIdx = finalMessages.findIndex((m) => String(m.id) === String(lastSummaryMsgId));
            if (lastIdx !== -1) {
              unprocessedCount = finalMessages.length - (lastIdx + 1);
            }
          }

          if (unprocessedCount >= summaryInterval) {
            const sumPayload = finalMessages.slice(-(summaryInterval + 4)).map((msg) => ({
              id: msg.id,
              role: msg.sender === "user" ? "user" : "assistant",
              content: msg.timestamp ? `[${msg.timestamp}] ${msg.text}` : msg.text,
            }));
            const sumRes = await fetch("/api/summary", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ messages: sumPayload, model: selectedModel }),
            });
            if (sumRes.ok) {
              const sumData = await sumRes.json();
              if (sumData.lastProcessedId) {
                setLastSummaryMsgId(String(sumData.lastProcessedId));
              } else if (sumData.updated && sumPayload.length > 0) {
                setLastSummaryMsgId(String(sumPayload[sumPayload.length - 1].id));
              }
            }
            await loadDailySummary();
          }
        } catch (e: any) {
          if (e?.name === "AbortError") return;
          console.error("バックグラウンド処理エラー:", e);
        }
      };

      runBackgroundTasks().catch(console.error);
    } catch (error) {
      console.error("通信中断またはエラー:", error);
      if (rawText.trim()) {
        const rescueReplyRegex =
          /<reply>((?:(?!<reply>|<think>)[\s\S])*?)(?:<\/(?:reply|replay)>|(?=<think>|<reply>)|$)/gi;
        const rescueReplyMatches = [...rawText.matchAll(rescueReplyRegex)];
        const validRescueReply = [...rescueReplyMatches]
          .reverse()
          .find((m) => cleanReplyText(m[1], characterName, userCallName));
        const strippedRaw = rawText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "");
        const fallbackReply = cleanReplyText(
          validRescueReply ? validRescueReply[1] : strippedRaw,
          characterName,
          userCallName
        );
        const rescuedThoughtMatches = [
          ...rawText.replace(rescueReplyRegex, "").matchAll(/<think>([\s\S]*?)(?:<\/think>|$)/gi),
        ];
        const rescuedThought = rescuedThoughtMatches
          .map((m) => m[1].replace(/<\/?(?:think|thought)>/gi, "").trim())
          .filter(Boolean)
          .join("\n\n---\n\n");

        if (fallbackReply) {
          const rescuedMessages = [
            ...currentMessages,
            {
              id: tempId,
              sender: "bot",
              text: fallbackReply,
              thought: rescuedThought
                ? `${rescuedThought}\n\n（通信が途中で中断されました）`
                : "（通信が途中で中断されたため、受信できた部分までを復元しました）",
              actionLogs: [],
              date: getFormattedDate(),
              timestamp: getFormattedTime(),
            },
          ];
          setMessages(rescuedMessages);
          await saveHistoryToServer(rescuedMessages);
        } else {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === tempId
                ? {
                    ...msg,
                    text: "（応答の途中で通信が中断されました）",
                    thought: rescuedThought,
                  }
                : msg
            )
          );
        }
      } else {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === tempId
              ? {
                  ...msg,
                  text: "（接続エラーが発生しました。LM Studioが起動しているか確認してください）",
                }
              : msg
          )
        );
      }
    } finally {
      setIsTyping(false);
    }
  };

  // 画像選択・圧縮（Pro: 複数枚OK / Lite: 1枚制限＋2枚目Proロック案内）
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (!isPro && (selectedImagesBase64.length >= 1 || files.length > 1)) {
      setProModalFeature("複数画像の同時送信・マルチアングル認識");
    }

    const targetFiles = isPro
      ? Array.from(files)
      : selectedImagesBase64.length === 0
      ? [files[0]]
      : [];

    targetFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const MAX_WIDTH = 800;
          const MAX_HEIGHT = 800;
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, width, height);

          const compressedBase64 = canvas.toDataURL("image/jpeg", 0.7);
          setSelectedImagesBase64((prev) =>
            isPro ? [...prev, compressedBase64] : [compressedBase64]
          );
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    });

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeSelectedImage = (indexToRemove: number) => {
    setSelectedImagesBase64((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSend = async (textToSend: string) => {
    if ((!textToSend.trim() && selectedImagesBase64.length === 0) || isTyping) return;

    const userMessage = {
      id: Date.now(),
      sender: "user",
      text: textToSend,
      imagesBase64: selectedImagesBase64,
      date: getFormattedDate(),
      timestamp: getFormattedTime(),
    };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setSelectedImagesBase64([]);
    await fetchBotResponse(newMessages);
  };

  const startEditing = (msgId: number | string, currentText: string) => {
    setEditingMsgId(msgId);
    setEditInput(currentText);
  };

  const cancelEditing = () => {
    setEditingMsgId(null);
    setEditInput("");
  };

  const saveEdit = async (msgId: number | string) => {
    if (!editInput.trim() || isTyping) return;
    abortPendingExtractions();
    const latestMsgs = messagesRef.current;
    const index = latestMsgs.findIndex((m) => String(m.id) === String(msgId));
    if (index === -1) return;

    const originalMsg = latestMsgs[index];
    const historyUpToEdit = latestMsgs.slice(0, index);
    const updatedUserMessage = {
      id: Date.now(),
      sender: "user",
      text: editInput,
      ...(originalMsg.imagesBase64 ? { imagesBase64: originalMsg.imagesBase64 } : {}),
      ...(originalMsg.imageBase64 ? { imageBase64: originalMsg.imageBase64 } : {}),
      date: getFormattedDate(),
      timestamp: getFormattedTime(),
    };
    const newMessages = [...historyUpToEdit, updatedUserMessage];
    setMessages(newMessages);
    setEditingMsgId(null);
    setEditInput("");
    await saveHistoryToServer(newMessages);
    await fetchBotResponse(newMessages);
  };

  const handleSaveBotEdit = async (id: number | string) => {
    if (!editContent.trim()) return;
    const newMessages = messagesRef.current.map((msg) =>
      String(msg.id) === String(id) ? { ...msg, text: editContent } : msg
    );
    setMessages(newMessages);
    setEditingId(null);
    setEditContent("");
    await saveHistoryToServer(newMessages);
  };

  const handleRegenerate = async (msgId: number | string) => {
    if (isTyping) return;
    abortPendingExtractions();
    const latestMsgs = messagesRef.current;
    const index = latestMsgs.findIndex((m) => String(m.id) === String(msgId));
    if (index === -1) return;
    const historyUpToUser = latestMsgs.slice(0, index);
    setMessages(historyUpToUser);
    await saveHistoryToServer(historyUpToUser);
    await fetchBotResponse(historyUpToUser);
  };

  // Pro版：記憶管理ハンドラ
  const handleAddMemory = async () => {
    if (!newMemoryText.trim()) return;
    try {
      await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: newMemoryType,
          content: newMemoryText,
          model: selectedModel,
          customDate: `${getFormattedDate()} ${getFormattedTime()}`,
        }),
      });
      setNewMemoryText("");
      loadMemories();
    } catch (error) {
      console.error("記憶の追加に失敗:", error);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    if (confirm("この記憶を本当に消去しますか？")) {
      await fetch(`/api/memory?id=${id}`, { method: "DELETE" });
      loadMemories();
    }
  };

  const handleSaveDataEdit = async (id: string, isHistory: boolean = false) => {
    if (!editDataContent.trim()) return;
    try {
      const diaryRes = await fetch("/api/diary", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, newContent: editDataContent }),
      });
      const diaryData = await diaryRes.json().catch(() => ({}));

      if (!diaryData.success) {
        await fetch("/api/memory", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, newContent: editDataContent }),
        });
      }

      setEditingDataId(null);
      setEditDataContent("");
      if (isHistory) {
        loadHistoryEvents();
        loadMemories();
      } else {
        loadMemories();
      }
    } catch (error) {
      console.error("編集保存失敗:", error);
    }
  };

  const handleToggleLock = async (id: string, currentLocked: boolean, isHistory: boolean = false) => {
    let nextLocked = !currentLocked;
    setMemories((prev) =>
      prev.map((m) => {
        if (String(m.id) === String(id)) {
          nextLocked = !Boolean(m.isLocked);
          return { ...m, isLocked: nextLocked };
        }
        return m;
      })
    );
    try {
      await fetch("/api/memory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isLocked: nextLocked }),
      });
      await loadMemories();
      if (isHistory) await loadHistoryEvents();
    } catch {}
  };

  const handleAdjustImportance = async (
    id: string,
    currentImp: number,
    delta: number,
    isHistory: boolean = false
  ) => {
    const baseImp = currentImp !== undefined ? currentImp : 0.5;
    let nextImp = Math.round(Math.min(1.0, Math.max(0.0, baseImp + delta)) * 10) / 10;

    setMemories((prev) =>
      prev.map((m) => {
        if (String(m.id) === String(id)) {
          const latestImp = m.importance !== undefined ? m.importance : 0.5;
          nextImp = Math.round(Math.min(1.0, Math.max(0.0, latestImp + delta)) * 10) / 10;
          return { ...m, importance: nextImp };
        }
        return m;
      })
    );

    try {
      await fetch("/api/memory", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, importance: nextImp }),
      });
      await loadMemories();
      if (isHistory) await loadHistoryEvents();
    } catch {}
  };

  const handleDeleteHistoryEvent = async (id: string) => {
    if (confirm("この記録を本当に削除しますか？")) {
      await fetch(`/api/diary?id=${id}`, { method: "DELETE" }).catch(() => {});
      await fetch(`/api/memory?id=${id}`, { method: "DELETE" }).catch(() => {});
      loadHistoryEvents();
      loadMemories();
    }
  };

  const handleSaveSummary = async () => {
    try {
      await fetch("/api/summary", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary: editSummaryText }),
      });
      setDailySummary(editSummaryText);
      setIsEditingSummary(false);
      if (isPro) loadHistoryEvents();
    } catch {}
  };

  // Pro版：歴史タイムライン整形
  const combinedHistory = [
    ...historyEvents.map((d: any) => {
      let rawDate = d.date || "";
      if (!rawDate && d.createdAt) rawDate = d.createdAt.split(" ")[0];
      else if (!rawDate && d.created_at) {
        rawDate = d.created_at.includes("T") ? d.created_at.split("T")[0] : d.created_at.split(" ")[0];
      }
      const dateStr = rawDate ? rawDate.replace(/-/g, "/") : "";

      let timeStr = d.time || "";
      if (!timeStr && d.createdAt && d.createdAt.includes(" ")) {
        timeStr = d.createdAt.split(" ")[1].slice(0, 5);
      } else if (!timeStr && d.created_at) {
        timeStr = d.created_at.includes("T")
          ? d.created_at.split("T")[1].slice(0, 5)
          : d.created_at.includes(" ")
          ? d.created_at.split(" ")[1].slice(0, 5)
          : "";
      }
      if (!timeStr) timeStr = "00:00";

      return {
        ...d,
        type: d.type || "episode",
        createdAt: dateStr ? `${dateStr} ${timeStr}` : "",
        title: d.title || "",
        category: d.category || "general",
      };
    }),
    ...memories
      .map((m: any) => {
        const rawDateStr = m.createdAt || m.created_at || m.date || "";
        const dateMatch = m.content?.match(
          /【日付】\s*(\d{4}[\/-]\d{1,2}[\/-]\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/
        );
        let dateStr = "";
        if (dateMatch) {
          dateStr = `${dateMatch[1].replace(/-/g, "/")} ${dateMatch[2] || "00:00"}`;
        } else if (rawDateStr) {
          if (rawDateStr.includes("T")) {
            const [dPart, tPart] = rawDateStr.split("T");
            dateStr = `${dPart.replace(/-/g, "/")} ${tPart.slice(0, 5)}`;
          } else if (rawDateStr.includes(" ")) {
            const [dPart, tPart] = rawDateStr.split(" ");
            dateStr = `${dPart.replace(/-/g, "/")} ${tPart.slice(0, 5)}`;
          } else {
            dateStr = `${rawDateStr.replace(/-/g, "/")} 00:00`;
          }
        } else {
          dateStr = `${getFormattedDate()} ${getFormattedTime()}`;
        }

        const cleanContent = m.content
          ? m.content.replace(/^(?:【[^】]+】|\d{4}[年/\-]\d{1,2}[月/\-]\d{1,2}[日\s]*|\d{1,2}:\d{2}\s*|\s+)+/, "")
          : "";

        return {
          ...m,
          createdAt: dateStr,
          content: cleanContent || m.content,
        };
      })
      .filter((m: any) => m.createdAt && !m.createdAt.includes("継続的確認")),
  ];

  const uniqueHistoryMap = new Map();
  combinedHistory.forEach((ev) => {
    if (ev.id) uniqueHistoryMap.set(ev.id, ev);
  });
  const uniqueHistory = Array.from(uniqueHistoryMap.values());

  const groupedHistory = uniqueHistory.reduce((acc: any, event: any) => {
    if (!event.createdAt) return acc;
    const rawDate = event.createdAt.split(" ")[0].replace(/-/g, "/");
    const parts = rawDate.split("/");
    if (parts.length === 3) {
      const dateStr = `${parts[0]}/${parts[1].padStart(2, "0")}/${parts[2].padStart(2, "0")}`;
      if (!acc[dateStr]) acc[dateStr] = [];
      acc[dateStr].push(event);
    }
    return acc;
  }, {});

  const availableDates = Object.keys(groupedHistory).sort(
    (a, b) => new Date(b).getTime() - new Date(a).getTime()
  );
  const activeDate = selectedHistoryDate || availableDates[0] || getFormattedDate();
  const allEventsOfToday = groupedHistory[activeDate] || [];

  const todayDiaries = allEventsOfToday
    .filter((e: any) => e.type === "episode")
    .sort((a: any, b: any) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return diff !== 0 ? diff : (a.id || "").localeCompare(b.id || "");
    });

  const todayMemories = allEventsOfToday
    .filter((e: any) => e.type !== "episode")
    .sort((a: any, b: any) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return diff !== 0 ? diff : (a.id || "").localeCompare(b.id || "");
    });

  const displayEvents = [...todayDiaries, ...todayMemories];

  const handleAddHistory = async () => {
    if (!newHistoryText.trim()) return;
    try {
      await fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: newHistoryText,
          type: newHistoryType,
          model: selectedModel,
          customDate: `${activeDate} ${getFormattedTime()}`,
        }),
      });
      setNewHistoryText("");
      loadMemories();
      loadHistoryEvents();
    } catch {}
  };

  const handleSaveHistorySummary = async () => {
    try {
      await fetch("/api/summary", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: activeDate,
          summary: editHistorySummaryText,
        }),
      });
      setIsEditingHistorySummary(false);
      loadEpisodeSummaries();
      loadDailySummary();
    } catch {}
  };

  const virtuosoComponents = useMemo(
    () => ({
      EmptyPlaceholder: () => (
        <div className="h-full min-h-[60vh] flex flex-col items-center justify-center text-center text-neutral-500 select-none">
          <div className="relative mb-5 flex items-center justify-center">
            <div className="absolute w-28 h-28 bg-cyan-500/10 rounded-full blur-2xl" />
            <img
              src="/logo_mark.png"
              alt="Synaptide"
              className="w-20 h-20 object-contain relative z-10 drop-shadow-[0_0_18px_rgba(56,189,248,0.35)]"
            />
          </div>
          <img
            src="/logo_word.png"
            alt="SYNAPTIDE"
            className="h-3.5 object-contain opacity-80 mb-3"
          />
          <p className="text-xs text-neutral-400 font-mono tracking-wider">
            [{currentRoom}] STANDBY
          </p>
          <p className="text-[11px] opacity-50 mt-1">
            対話を開始してください
          </p>
        </div>
      ),
      Footer: () => <div className="h-6" />,
    }),
    [currentRoom]
  );

  if (!isLoaded) {
    return <div className="bg-[#0d0d0d] h-[100dvh]" />;
  }

  return (
    <div
      className={`flex h-[100dvh] w-full overflow-hidden font-sans transition-colors ${
        isDark ? "bg-[#0d0d0d] text-neutral-200" : "bg-[#f9f9f9] text-neutral-800"
      }`}
    >
      {/* モバイル用サイドバーオーバーレイ */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* 左サイドバー */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 flex flex-col transition-transform duration-300 border-r ${
          isDark ? "bg-[#141414] border-neutral-800" : "bg-[#f0f0f0] border-neutral-300"
        } ${isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"} md:relative`}
      >
        {/* ロゴ＆新規作成ヘッダー */}
        <div
          className={`p-4 border-b flex items-center justify-between ${
            isDark ? "border-neutral-800 bg-[#171717]" : "border-neutral-300 bg-[#e8e8e8]"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <img
              src="/logo_mark.png"
              alt="Synaptide"
              className="w-6 h-6 object-contain drop-shadow-[0_0_8px_rgba(56,189,248,0.4)]"
            />
            <img
              src="/logo_word.png"
              alt="SYNAPTIDE"
              className={`h-3.5 object-contain opacity-90 ${!isDark ? "invert" : ""}`}
            />
          </div>
          <button
            onClick={handleCreateNewChat}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition font-bold text-lg ${
              isDark
                ? "text-neutral-400 hover:text-white hover:bg-neutral-800"
                : "text-neutral-600 hover:text-black hover:bg-neutral-300"
            }`}
            title="新しい対話を作成"
          >
            ＋
          </button>
        </div>

        {/* モデル選択 ＆ 記憶自動保存（Pro） */}
        <div
          className={`p-3.5 border-b space-y-3 ${
            isDark ? "border-neutral-800" : "border-neutral-300"
          }`}
        >
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider">
              Active Model
            </label>
            {availableModels.length > 0 ? (
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none cursor-pointer ${
                  isDark
                    ? "bg-[#1c1c1c] border-neutral-800 text-neutral-200"
                    : "bg-white border-neutral-300 text-neutral-900"
                }`}
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <div
                className={`w-full border rounded-lg px-2.5 py-1.5 text-[11px] font-mono truncate ${
                  isDark
                    ? "bg-[#1c1c1c] border-neutral-800 text-neutral-500"
                    : "bg-white border-neutral-300 text-neutral-500"
                }`}
              >
                LM Studio 待機中...
              </div>
            )}
          </div>

          {isPro && (
            <div className="flex items-center justify-between pt-0.5">
              <label
                className="text-[10px] font-bold text-neutral-400 cursor-pointer select-none"
                onClick={() => setIsMemoryEnabled(!isMemoryEnabled)}
              >
                記憶の自動保存
              </label>
              <button
                type="button"
                onClick={() => setIsMemoryEnabled(!isMemoryEnabled)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
                  isMemoryEnabled ? "bg-emerald-600" : isDark ? "bg-neutral-800" : "bg-neutral-300"
                }`}
                title={isMemoryEnabled ? "自動で記憶を抽出します" : "記憶抽出を停止中"}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                    isMemoryEnabled ? "translate-x-4" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          )}
        </div>

        {/* ルーム一覧＆Pro/Liteナビゲーション */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1 [&::-webkit-scrollbar]:hidden">
          <div className="text-[10px] font-bold text-neutral-500 px-2 py-1 tracking-wider uppercase">
            Active Rooms
          </div>
          {rooms.map((room) => (
            <button
              key={room}
              onClick={() => switchRoom(room)}
              className={`w-full text-left p-2.5 rounded-xl transition text-xs font-medium flex items-center justify-between ${
                currentRoom === room && currentView === "chat"
                  ? isDark
                    ? "bg-neutral-800 text-white shadow-sm"
                    : "bg-neutral-300 text-black shadow-sm"
                  : isDark
                  ? "text-neutral-400 hover:bg-neutral-800/40 hover:text-neutral-200"
                  : "text-neutral-600 hover:bg-neutral-200 hover:text-black"
              }`}
            >
              <span className="truncate"># {room}</span>
              {currentRoom === room && currentView === "chat" && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          ))}

          {/* アーカイブルーム */}
          {archivedRooms.length > 0 && (
            <div className="pt-2 mt-2 border-t border-neutral-800/40">
              <button
                onClick={() => setIsArchiveOpen(!isArchiveOpen)}
                className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-bold text-neutral-500 hover:text-neutral-400 tracking-wider uppercase"
              >
                <span>Archived ({archivedRooms.length})</span>
                <span>{isArchiveOpen ? "v" : ">"}</span>
              </button>
              {isArchiveOpen && (
                <div className="mt-1 space-y-1 pl-1">
                  {archivedRooms.map((room) => (
                    <button
                      key={room}
                      onClick={() => switchRoom(room)}
                      className={`w-full text-left p-2 rounded-lg transition text-xs opacity-75 ${
                        currentRoom === room && currentView === "chat"
                          ? isDark
                            ? "bg-neutral-800 text-neutral-200"
                            : "bg-neutral-300 text-black"
                          : isDark
                          ? "text-neutral-500 hover:bg-neutral-800/40"
                          : "text-neutral-500 hover:bg-neutral-200"
                      }`}
                    >
                      # {room}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 関心度メーター（Pro版で趣味嗜好がある場合のみ表示） */}
          {isPro && memories.some((m) => m.type === "preference") && (
            <div
              className={`mt-4 p-3 border rounded-xl ${
                isDark ? "bg-[#171717] border-neutral-800" : "bg-white border-neutral-300"
              }`}
            >
              <h2 className="font-bold text-[10px] text-cyan-400/90 mb-2.5 tracking-wider uppercase">
                Current Interests
              </h2>
              <div className="space-y-2.5">
                {memories
                  .filter((m) => m.type === "preference")
                  .sort((a, b) => (b.importance ?? 0.5) - (a.importance ?? 0.5))
                  .slice(0, 3)
                  .map((memory, index) => {
                    const currentScore = Math.round(
                      (memory.importance !== undefined ? memory.importance : 0.5) * 100
                    );
                    let cleanText = String(memory.content || "").replace(
                      /^(?:【[^】]+】|\d{4}[年/]\d{1,2}[月/]\d{1,2}[日\s]*|\d{2}:\d{2}\s*|\s+)*/,
                      ""
                    );
                    cleanText = cleanText.replace(/\buser\b/gi, userCallName);

                    return (
                      <div key={memory.id || index} title={memory.content}>
                        <div className="flex justify-between items-start text-[10px] font-medium text-neutral-400 mb-1">
                          <span className="line-clamp-2 pr-2 leading-tight flex-1">{cleanText}</span>
                          <span className="font-mono text-cyan-400/80">{currentScore}%</span>
                        </div>
                        <div className="h-1 w-full bg-neutral-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-cyan-500/80 transition-all duration-700"
                            style={{ width: `${currentScore}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>

        {/* 下部：テーマ切替 ＆ クッション付きメニュー（記憶の管理・二人の歴史・設定・パラメータ） */}
        <div
          className={`p-3 border-t space-y-2 relative ${
            isDark ? "border-neutral-800 bg-[#141414]" : "border-neutral-300 bg-[#f0f0f0]"
          }`}
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider">Theme</span>
            <button
              onClick={handleToggleTheme}
              className={`text-[10px] font-mono px-2 py-0.5 rounded border transition ${
                isDark
                  ? "bg-[#1c1c1c] border-neutral-800 text-neutral-300 hover:bg-neutral-800"
                  : "bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-100"
              }`}
            >
              {isDark ? "🌙 DARK" : "☀️ LIGHT"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition ${
              isDark
                ? "bg-[#171717] hover:bg-neutral-800 border-neutral-800 text-neutral-200"
                : "bg-white hover:bg-neutral-100 border-neutral-300 text-neutral-800"
            }`}
          >
            <div className="flex-1">
              <div className="text-xs font-bold tracking-wider">SETTINGS</div>
              <div className="text-[10px] text-neutral-500">記憶・歴史・パラメータ設定</div>
            </div>
            <span className="text-neutral-500 text-xs">{isUserMenuOpen ? "v" : "→"}</span>
          </button>

          {isUserMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setIsUserMenuOpen(false)} />
              <div
                className={`absolute bottom-[68px] left-3 w-56 border rounded-2xl shadow-2xl py-1.5 z-50 overflow-hidden text-xs ${
                  isDark
                    ? "bg-[#1a1a1a] border-neutral-800 text-neutral-200"
                    : "bg-white border-neutral-300 text-neutral-800"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setIsSidebarOpen(false);
                    if (isPro) {
                      setCurrentView("memory");
                    } else {
                      setProModalFeature("BGE-M3 認知記憶管理システム");
                    }
                  }}
                  className={`w-full text-left px-3.5 py-2.5 transition flex items-center justify-between border-b ${
                    isDark
                      ? "border-neutral-800/60 hover:bg-neutral-800"
                      : "border-neutral-200 hover:bg-neutral-100"
                  }`}
                >
                  <span>🧠 記憶の管理</span>
                  {!isPro && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-mono font-bold">
                      PRO
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setIsSidebarOpen(false);
                    if (isPro) {
                      setCurrentView("diary");
                    } else {
                      setProModalFeature("二人の歴史・自律日誌ワーカー");
                    }
                  }}
                  className={`w-full text-left px-3.5 py-2.5 transition flex items-center justify-between border-b ${
                    isDark
                      ? "border-neutral-800/60 hover:bg-neutral-800"
                      : "border-neutral-200 hover:bg-neutral-100"
                  }`}
                >
                  <span>📖 二人の歴史</span>
                  {!isPro && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-mono font-bold">
                      PRO
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleOpenMobileModal}
                  className={`w-full text-left px-3.5 py-2.5 transition flex items-center justify-between border-b ${
                    isDark
                      ? "border-neutral-800/60 hover:bg-neutral-800"
                      : "border-neutral-200 hover:bg-neutral-100"
                  }`}
                >
                  <span>📱 スマホで開く (QR)</span>
                  <span className="text-[10px] text-neutral-500">→</span>
                </button>

                <Link
                  href="/settings"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    setIsSidebarOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 transition flex items-center justify-between font-medium ${
                    isDark ? "hover:bg-neutral-800 text-cyan-400" : "hover:bg-neutral-100 text-cyan-700"
                  }`}
                >
                  <span>⚙️ 設定・パラメータ</span>
                  <span>→</span>
                </Link>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* メインエリア */}
      <main className="flex-1 flex flex-col min-w-0 w-full overflow-hidden relative">
        {memoryToast && (
          <div className="absolute top-16 left-1/2 transform -translate-x-1/2 bg-neutral-900/95 border border-emerald-500/50 text-emerald-400 px-5 py-2 rounded-2xl shadow-2xl text-xs font-mono z-50">
            {memoryToast}
          </div>
        )}

        {/* 1. Pro専用：記憶管理ビュー */}
        {currentView === "memory" && isPro && (
          <div className="flex-1 flex flex-col h-full overflow-hidden min-w-0">
            <header
              className={`px-4 md:px-6 py-4 border-b z-10 flex flex-col gap-3 ${
                isDark ? "bg-[#0d0d0d] border-neutral-800" : "bg-[#f9f9f9] border-neutral-300"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                    className="md:hidden text-neutral-400 hover:text-white text-xl p-1"
                  >
                    ≡
                  </button>
                  <div>
                    <h2 className="font-bold text-base tracking-wider">MEMORY MANAGEMENT</h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {characterName}の長期記憶データベースを管理します
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setCurrentView("chat")}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition whitespace-nowrap ${
                    isDark
                      ? "bg-[#171717] hover:bg-neutral-800 border-neutral-800 text-neutral-300"
                      : "bg-white hover:bg-neutral-100 border-neutral-300 text-neutral-700"
                  }`}
                >
                  ← チャットへ戻る
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 md:p-8 [&::-webkit-scrollbar]:hidden">
              <div className="max-w-4xl mx-auto flex flex-col gap-6 min-w-0">
                <div className="space-y-4 min-w-0 w-full">
                  <h3 className="font-bold text-sm text-neutral-400 border-b border-neutral-800/60 pb-2 tracking-wider uppercase">
                    Core Knowledge Base
                  </h3>

                  <div
                    className={`border p-4 rounded-2xl shadow-sm flex flex-col gap-3 mb-6 w-full ${
                      isDark ? "bg-[#141414] border-neutral-800" : "bg-white border-neutral-300"
                    }`}
                  >
                    <select
                      value={newMemoryType}
                      onChange={(e) => setNewMemoryType(e.target.value)}
                      className={`w-full border rounded-xl px-3 py-2 text-xs font-medium focus:outline-none cursor-pointer ${
                        isDark
                          ? "bg-[#1c1c1c] border-neutral-800 text-neutral-200"
                          : "bg-neutral-50 border-neutral-300 text-neutral-900"
                      }`}
                    >
                      <option value="profile">プロファイル (基本情報)</option>
                      <option value="preference">趣味嗜好</option>
                      <option value="trait">特性・体質</option>
                      <option value="rule">ルール・約束事</option>
                      <option value="intimacy">親密な記憶</option>
                      <option value="short_term">短期記憶 (48h)</option>
                    </select>
                    <input
                      type="text"
                      value={newMemoryText}
                      onChange={(e) => setNewMemoryText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) handleAddMemory();
                      }}
                      placeholder={`例：${userCallName}はコーヒーをブラックで飲むのが好き`}
                      className={`w-full border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none min-w-0 ${
                        isDark
                          ? "bg-[#1c1c1c] border-neutral-800 text-neutral-100 placeholder-neutral-500"
                          : "bg-neutral-50 border-neutral-300 text-neutral-900 placeholder-neutral-400"
                      }`}
                    />
                    <button
                      onClick={handleAddMemory}
                      className={`w-full py-2.5 font-semibold text-xs rounded-xl border transition ${
                        isDark
                          ? "bg-neutral-100 text-neutral-900 border-transparent hover:bg-white"
                          : "bg-neutral-200/80 text-neutral-900 border-neutral-300 hover:bg-neutral-300/80"
                      }`}
                    >
                      記憶を追加
                    </button>
                  </div>

                  {memories
                    .filter((memory) => !["episode", "milestone"].includes(memory.type))
                    .map((memory) => (
                      <div
                        key={memory.id}
                        className={`flex flex-col p-4 md:p-5 rounded-2xl border shadow-sm group mb-3 transition-colors ${
                          isDark
                            ? memory.type === "short_term"
                              ? "bg-[#141414] border-yellow-700/60"
                              : "bg-[#141414] border-neutral-800/80 hover:border-neutral-700"
                            : "bg-white border-neutral-300"
                        }`}
                      >
                        {editingDataId === memory.id ? (
                          <div className="flex flex-col gap-3 w-full">
                            <textarea
                              value={editDataContent}
                              onChange={(e) => setEditDataContent(e.target.value)}
                              className={`w-full border rounded-xl p-3 text-sm focus:outline-none resize-y min-h-[100px] ${
                                isDark
                                  ? "bg-[#1a1a1a] border-neutral-700 text-neutral-100"
                                  : "bg-neutral-50 border-neutral-300 text-neutral-900"
                              }`}
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                onClick={() => setEditingDataId(null)}
                                className="px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800 rounded-lg"
                              >
                                キャンセル
                              </button>
                              <button
                                onClick={() => handleSaveDataEdit(memory.id, false)}
                                className="px-4 py-1.5 text-xs font-semibold bg-white text-neutral-900 rounded-lg hover:bg-neutral-200"
                              >
                                保存
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3 w-full">
                            <div className="flex flex-row flex-wrap justify-between items-start md:items-center gap-3">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-semibold tracking-wider border ${
                                  isDark
                                    ? memory.type === "profile"
                                      ? "bg-neutral-800 text-neutral-300 border-neutral-700"
                                      : memory.type === "preference"
                                      ? "bg-amber-950/40 text-amber-300 border-amber-800/50"
                                      : memory.type === "trait"
                                      ? "bg-teal-950/40 text-teal-300 border-teal-800/50"
                                      : memory.type === "rule"
                                      ? "bg-emerald-950/40 text-emerald-300 border-emerald-800/50"
                                      : memory.type === "intimacy"
                                      ? "bg-rose-950/40 text-rose-300 border-rose-800/50"
                                      : memory.type === "short_term"
                                      ? "bg-yellow-950/40 text-yellow-300 border-yellow-800/50"
                                      : "bg-neutral-800 text-neutral-300 border-neutral-700"
                                    : memory.type === "profile"
                                    ? "bg-neutral-100 text-neutral-700 border-neutral-300"
                                    : memory.type === "preference"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : memory.type === "trait"
                                    ? "bg-teal-50 text-teal-800 border-teal-200"
                                    : memory.type === "rule"
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                    : memory.type === "intimacy"
                                    ? "bg-rose-50 text-rose-800 border-rose-200"
                                    : memory.type === "short_term"
                                    ? "bg-yellow-50 text-yellow-800 border-yellow-200"
                                    : "bg-neutral-100 text-neutral-700 border-neutral-300"
                                }`}
                              >
                                {memory.type === "profile"
                                  ? "プロファイル"
                                  : memory.type === "preference"
                                  ? "趣味嗜好"
                                  : memory.type === "trait"
                                  ? "特性・体質"
                                  : memory.type === "rule"
                                  ? "ルール"
                                  : memory.type === "intimacy"
                                  ? "親密な記憶"
                                  : memory.type === "short_term"
                                  ? "短期記憶"
                                  : memory.type}
                              </span>

                              <div className="flex flex-wrap items-center gap-2 opacity-100 md:opacity-70 group-hover:opacity-100 transition-opacity">
                                <div
                                  className={`flex items-center rounded-lg border overflow-hidden ${
                                    isDark
                                      ? "bg-[#1c1c1c] border-neutral-800"
                                      : "bg-neutral-100 border-neutral-300"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAdjustImportance(memory.id, memory.importance, -0.1, false)
                                    }
                                    className={`font-bold px-2.5 py-1.5 text-xs touch-manipulation select-none ${
                                      isDark
                                        ? "text-neutral-400 hover:text-white active:bg-neutral-700"
                                        : "text-neutral-600 hover:text-black active:bg-neutral-200"
                                    }`}
                                  >
                                    -
                                  </button>
                                  <span
                                    className={`text-[11px] font-mono font-medium w-9 text-center select-none ${
                                      isDark ? "text-cyan-400" : "text-cyan-700"
                                    }`}
                                  >
                                    {Math.round(
                                      (memory.importance !== undefined ? memory.importance : 0.5) * 100
                                    )}
                                    %
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAdjustImportance(memory.id, memory.importance, 0.1, false)
                                    }
                                    className={`font-bold px-2.5 py-1.5 text-xs touch-manipulation select-none ${
                                      isDark
                                        ? "text-neutral-400 hover:text-white active:bg-neutral-700"
                                        : "text-neutral-600 hover:text-black active:bg-neutral-200"
                                    }`}
                                  >
                                    +
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleToggleLock(memory.id, memory.isLocked, false)}
                                  className={`px-2 py-1.5 rounded-lg text-xs font-mono border touch-manipulation select-none ${
                                    isDark
                                      ? memory.isLocked
                                        ? "border-amber-500/50 text-amber-400 bg-amber-950/30 active:bg-neutral-800"
                                        : "border-neutral-800 text-neutral-500 hover:text-amber-400 active:bg-neutral-800"
                                      : memory.isLocked
                                      ? "border-amber-400 text-amber-700 bg-amber-50 active:bg-amber-100"
                                      : "border-neutral-300 text-neutral-500 hover:text-amber-700 bg-white active:bg-neutral-100"
                                  }`}
                                >
                                  {memory.isLocked ? "LOCKED" : "LOCK"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDataId(memory.id);
                                    setEditDataContent(memory.content);
                                  }}
                                  className={`px-2 py-1.5 text-xs touch-manipulation ${
                                    isDark
                                      ? "text-neutral-400 hover:text-white"
                                      : "text-neutral-600 hover:text-black"
                                  }`}
                                >
                                  編集
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMemory(memory.id)}
                                  className={`px-2 py-1.5 text-xs touch-manipulation ${
                                    isDark
                                      ? "text-rose-400 hover:text-rose-300"
                                      : "text-rose-600 hover:text-rose-700"
                                  }`}
                                >
                                  削除
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-col gap-2 w-full">
                              <span className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                                {memory.content}
                              </span>
                              {memory.tags && memory.tags.length > 0 && (
                                <div className="flex gap-1.5 flex-wrap mt-1">
                                  {memory.tags.map((tag: string, i: number) => (
                                    <span
                                      key={i}
                                      className={`px-2 py-0.5 border text-[10px] font-mono rounded-md ${
                                        isDark
                                          ? "bg-[#171717] text-neutral-400 border-neutral-800"
                                          : "bg-neutral-100 text-neutral-600 border-neutral-300"
                                      }`}
                                    >
                                      #{tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. Pro専用：歴史＆カレンダービュー */}
        {currentView === "diary" && isPro && (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            <header
              className={`px-4 md:px-6 py-4 border-b z-10 flex justify-between items-center ${
                isDark ? "bg-[#0d0d0d] border-neutral-800" : "bg-[#f9f9f9] border-neutral-300"
              }`}
            >
              <div className="flex items-center justify-between gap-3 w-full">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                    className="md:hidden text-neutral-400 hover:text-white text-xl p-1"
                  >
                    ≡
                  </button>
                  <div>
                    <h2 className="font-bold text-base tracking-wider">HISTORY & TIMELINE</h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      カレンダーから過去の記憶と自律日誌を振り返ります
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setCurrentView("chat")}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition whitespace-nowrap ${
                    isDark
                      ? "bg-[#171717] hover:bg-neutral-800 border-neutral-800 text-neutral-300"
                      : "bg-white hover:bg-neutral-100 border-neutral-300 text-neutral-700"
                  }`}
                >
                  ← チャットへ戻る
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 md:p-8 [&::-webkit-scrollbar]:hidden">
              <div className="max-w-4xl mx-auto flex flex-col xl:flex-row gap-6 xl:gap-8 min-w-0">
                {/* カレンダー */}
                <div className="w-full xl:w-[360px] flex-shrink-0 flex flex-col gap-4">
                  <div
                    className={`p-4 md:p-5 rounded-2xl border ${
                      isDark ? "bg-[#141414] border-neutral-800" : "bg-white border-neutral-300"
                    }`}
                  >
                    <div className="flex justify-between items-center mb-4">
                      <button
                        onClick={() =>
                          setCalendarMonth(
                            new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1)
                          )
                        }
                        className={`border w-8 h-8 rounded-lg font-bold flex items-center justify-center transition ${
                          isDark
                            ? "bg-[#1c1c1c] hover:bg-neutral-800 border-neutral-800 text-neutral-300"
                            : "bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-neutral-700"
                        }`}
                      >
                        &lt;
                      </button>
                      <h3 className="font-bold text-sm tracking-wider">
                        {calendarMonth.getFullYear()}年 {calendarMonth.getMonth() + 1}月
                      </h3>
                      <button
                        onClick={() =>
                          setCalendarMonth(
                            new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1)
                          )
                        }
                        className={`border w-8 h-8 rounded-lg font-bold flex items-center justify-center transition ${
                          isDark
                            ? "bg-[#1c1c1c] hover:bg-neutral-800 border-neutral-800 text-neutral-300"
                            : "bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-neutral-700"
                        }`}
                      >
                        &gt;
                      </button>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center">
                      {["日", "月", "火", "水", "木", "金", "土"].map((d) => (
                        <div key={d} className="text-[10px] font-bold text-neutral-500 mb-2">
                          {d}
                        </div>
                      ))}

                      {Array.from({
                        length: new Date(
                          calendarMonth.getFullYear(),
                          calendarMonth.getMonth(),
                          1
                        ).getDay(),
                      }).map((_, i) => (
                        <div key={`empty-${i}`} className="h-10" />
                      ))}

                      {Array.from({
                        length: new Date(
                          calendarMonth.getFullYear(),
                          calendarMonth.getMonth() + 1,
                          0
                        ).getDate(),
                      }).map((_, i) => {
                        const day = i + 1;
                        const dateStr = `${calendarMonth.getFullYear()}/${String(
                          calendarMonth.getMonth() + 1
                        ).padStart(2, "0")}/${String(day).padStart(2, "0")}`;
                        const hasData = groupedHistory[dateStr];
                        const hasMilestone = hasData?.some((e: any) => e.type === "milestone");
                        const isSelected = activeDate === dateStr;

                        return (
                          <button
                            key={day}
                            onClick={() => setSelectedHistoryDate(dateStr)}
                            className={`h-10 md:h-11 relative rounded-xl transition flex flex-col items-center justify-center border touch-manipulation ${
                              isSelected
                                ? isDark
                                  ? "bg-cyan-500/20 border-cyan-500 text-cyan-300 shadow-sm z-10"
                                  : "bg-cyan-50 border-cyan-500 text-cyan-800 shadow-sm z-10"
                                : isDark
                                ? "border-transparent hover:border-neutral-700 hover:bg-neutral-800/40"
                                : "border-transparent hover:border-neutral-300 hover:bg-neutral-100"
                            }`}
                          >
                            <span className="text-xs font-mono font-medium">{day}</span>
                            {hasData && (
                              <span
                                className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                                  hasMilestone ? "bg-rose-400" : "bg-cyan-500"
                                }`}
                              />
                            )}
                            {dateStr === getFormattedDate() && !isSelected && (
                              <div className="absolute top-1 right-1 w-1 h-1 bg-cyan-500 rounded-full" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 凡例 */}
                  <div
                    className={`p-3.5 rounded-xl border ${
                      isDark ? "bg-[#141414] border-neutral-800" : "bg-white border-neutral-300"
                    }`}
                  >
                    <h4 className="text-[10px] font-bold text-neutral-500 mb-1.5 uppercase tracking-wider">
                      Legend
                    </h4>
                    <div
                      className={`flex gap-4 text-xs font-medium ${
                        isDark ? "text-neutral-400" : "text-neutral-600"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-rose-400" /> 記念日
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-cyan-500" /> 思い出・記録
                      </div>
                    </div>
                  </div>
                </div>

                {/* タイムライン */}
                <div className="flex-1 w-full flex flex-col gap-6 min-w-0">
                  <div className="flex flex-col gap-4">
                    <h3
                      className={`text-base font-bold flex items-center gap-2 border-b pb-2 ${
                        isDark ? "border-neutral-800/60" : "border-neutral-300"
                      }`}
                    >
                      <span className={`font-mono ${isDark ? "text-cyan-400" : "text-cyan-700"}`}>
                        [{activeDate}]
                      </span>{" "}
                      の記録
                    </h3>

                    <div
                      className={`p-4 rounded-2xl border flex flex-col gap-3 ${
                        isDark ? "bg-[#141414] border-neutral-800" : "bg-white border-neutral-300"
                      }`}
                    >
                      <select
                        value={newHistoryType}
                        onChange={(e) => setNewHistoryType(e.target.value)}
                        className={`w-full border rounded-xl px-3 py-2 text-xs font-medium ${
                          isDark
                            ? "bg-[#1c1c1c] border-neutral-800 text-neutral-200"
                            : "bg-neutral-50 border-neutral-300 text-neutral-900"
                        }`}
                      >
                        <option value="milestone">記念日</option>
                        <option value="profile">プロファイル</option>
                      </select>
                      <input
                        type="text"
                        value={newHistoryText}
                        onChange={(e) => setNewHistoryText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) handleAddHistory();
                        }}
                        placeholder="この日の出来事や記念日を刻む..."
                        className={`w-full border rounded-xl px-3.5 py-2.5 text-sm focus:outline-none ${
                          isDark
                            ? "bg-[#1c1c1c] border-neutral-800 text-neutral-100"
                            : "bg-neutral-50 border-neutral-300 text-neutral-900"
                        }`}
                      />
                      <button
                        onClick={handleAddHistory}
                        className={`w-full py-2.5 font-semibold text-xs rounded-xl border transition ${
                          isDark
                            ? "bg-neutral-100 text-neutral-900 border-transparent hover:bg-white"
                            : "bg-neutral-200/80 text-neutral-900 border-neutral-300 hover:bg-neutral-300/80"
                        }`}
                      >
                        歴史に刻む
                      </button>
                    </div>
                  </div>

                  {/* 1日の記録サマリーカード */}
                  {(() => {
                    const currentSummaryObj = episodeSummaries.find(
                      (e: any) =>
                        e.type === "episode" &&
                        e.createdAt &&
                        e.createdAt.startsWith(activeDate) &&
                        e.content &&
                        e.content.startsWith("【1日の記録】")
                    );
                    const currentText = currentSummaryObj
                      ? currentSummaryObj.content.replace(/^【1日の記録】\s*/, "")
                      : "";

                    if (!currentText && !isEditingHistorySummary) return null;

                    return (
                      <div
                        className={`border p-4 rounded-2xl ${
                          isDark ? "bg-[#141414] border-neutral-800" : "bg-white border-neutral-300"
                        }`}
                      >
                        <div
                          className={`flex items-center justify-between mb-2 border-b pb-2 ${
                            isDark ? "border-neutral-800/60" : "border-neutral-200"
                          }`}
                        >
                          <span
                            className={`font-bold text-xs uppercase tracking-wider ${
                              isDark ? "text-cyan-400" : "text-cyan-700"
                            }`}
                          >
                            Timeline Summary [{activeDate}]
                          </span>
                          {!isEditingHistorySummary && (
                            <button
                              onClick={() => {
                                setEditHistorySummaryText(currentText);
                                setIsEditingHistorySummary(true);
                              }}
                              className={`text-xs px-2 py-1 rounded-lg ${
                                isDark
                                  ? "text-neutral-400 hover:text-white"
                                  : "text-neutral-600 hover:text-black"
                              }`}
                            >
                              編集
                            </button>
                          )}
                        </div>
                        {isEditingHistorySummary ? (
                          <div className="flex flex-col gap-2">
                            <textarea
                              value={editHistorySummaryText}
                              onChange={(e) => setEditHistorySummaryText(e.target.value)}
                              className={`w-full border rounded-xl p-3 text-xs font-mono min-h-[140px] ${
                                isDark
                                  ? "bg-[#1a1a1a] border-neutral-700 text-neutral-200"
                                  : "bg-neutral-50 border-neutral-300 text-neutral-900"
                              }`}
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                onClick={() => setIsEditingHistorySummary(false)}
                                className="px-3 py-1 text-xs text-neutral-500"
                              >
                                キャンセル
                              </button>
                              <button
                                onClick={handleSaveHistorySummary}
                                className={`px-4 py-1 text-xs font-semibold rounded-lg border ${
                                  isDark
                                    ? "bg-white text-neutral-900 border-transparent"
                                    : "bg-neutral-200 text-neutral-900 border-neutral-300"
                                }`}
                              >
                                保存
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p
                            className={`text-xs whitespace-pre-wrap leading-relaxed font-mono ${
                              isDark ? "text-neutral-300" : "text-neutral-700"
                            }`}
                          >
                            {currentText}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* 出来事リスト */}
                  <div
                    className={`relative border-l pl-5 md:pl-7 space-y-5 ml-2 md:ml-3 ${
                      isDark ? "border-neutral-800" : "border-neutral-300"
                    }`}
                  >
                    {displayEvents.filter((e: any) => !e.content?.startsWith("【1日の記録】")).length ===
                    0 ? (
                      <div
                        className={`text-center text-neutral-500 p-6 rounded-2xl border text-xs font-mono ${
                          isDark ? "border-neutral-800/60" : "border-neutral-300 bg-white"
                        }`}
                      >
                        この日の記録はまだありません。
                      </div>
                    ) : (
                      displayEvents
                        .filter((e: any) => !e.content?.startsWith("【1日の記録】"))
                        .map((event: any) => (
                          <div key={event.id} className="relative group">
                            <div
                              className={`absolute -left-[27px] md:-left-[35px] border w-5 h-5 md:w-6 md:h-6 rounded-full flex items-center justify-center text-[9px] z-10 shadow-sm ${
                                isDark
                                  ? "bg-[#141414] border-neutral-700 text-cyan-400"
                                  : "bg-white border-neutral-300 text-cyan-600"
                              }`}
                            >
                              {event.type === "milestone" ? "★" : "●"}
                            </div>

                            <div
                              className={`p-4 md:p-5 rounded-2xl border relative transition-colors ${
                                isDark
                                  ? event.type === "milestone"
                                    ? "bg-[#141414] border-rose-900/60"
                                    : "bg-[#141414] border-neutral-800/80 hover:border-neutral-700"
                                  : event.type === "milestone"
                                  ? "bg-white border-rose-300"
                                  : "bg-white border-neutral-300"
                              }`}
                            >
                              <div className="flex flex-row flex-wrap justify-between items-start md:items-center gap-3 mb-2.5">
                                <span
                                  className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-md border ${
                                    isDark
                                      ? event.type === "milestone"
                                        ? "text-rose-300 bg-rose-950/40 border-rose-800/50"
                                        : event.type === "episode" && event.category === "intimate"
                                        ? "text-fuchsia-300 bg-fuchsia-950/40 border-fuchsia-800/50"
                                        : event.type === "episode"
                                        ? "text-purple-300 bg-purple-950/40 border-purple-800/50"
                                        : event.type === "profile"
                                        ? "text-neutral-300 bg-neutral-800 border-neutral-700"
                                        : event.type === "preference"
                                        ? "text-amber-300 bg-amber-950/40 border-amber-800/50"
                                        : event.type === "trait"
                                        ? "text-teal-300 bg-teal-950/40 border-teal-800/50"
                                        : event.type === "rule"
                                        ? "text-emerald-300 bg-emerald-950/40 border-emerald-800/50"
                                        : event.type === "intimacy"
                                        ? "text-rose-300 bg-rose-950/40 border-rose-800/50"
                                        : event.type === "short_term"
                                        ? "text-yellow-300 bg-yellow-950/40 border-yellow-800/50"
                                        : "text-neutral-300 bg-neutral-800 border-neutral-700"
                                      : event.type === "milestone"
                                      ? "text-rose-700 bg-rose-50 border-rose-200"
                                      : event.type === "episode" && event.category === "intimate"
                                      ? "text-fuchsia-700 bg-fuchsia-50 border-fuchsia-200"
                                      : event.type === "episode"
                                      ? "text-purple-700 bg-purple-50 border-purple-200"
                                      : event.type === "profile"
                                      ? "text-neutral-700 bg-neutral-100 border-neutral-300"
                                      : event.type === "preference"
                                      ? "text-amber-800 bg-amber-50 border-amber-200"
                                      : event.type === "trait"
                                      ? "text-teal-800 bg-teal-50 border-teal-200"
                                      : event.type === "rule"
                                      ? "text-emerald-800 bg-emerald-50 border-emerald-200"
                                      : event.type === "intimacy"
                                      ? "text-rose-700 bg-rose-50 border-rose-200"
                                      : event.type === "short_term"
                                      ? "text-yellow-800 bg-yellow-50 border-yellow-200"
                                      : "text-neutral-700 bg-neutral-100 border-neutral-300"
                                  }`}
                                >
                                  {event.type === "milestone"
                                    ? "記念日"
                                    : event.type === "episode" && event.category === "intimate"
                                    ? "秘密の思い出"
                                    : event.type === "episode"
                                    ? "自律日誌"
                                    : event.type === "profile"
                                    ? "プロファイル"
                                    : event.type === "preference"
                                    ? "趣味嗜好"
                                    : event.type === "trait"
                                    ? "特性・体質"
                                    : event.type === "rule"
                                    ? "ルール"
                                    : event.type === "intimacy"
                                    ? "親密な記憶"
                                    : event.type === "short_term"
                                    ? "短期記憶"
                                    : "記録"}{" "}
                                  {event.createdAt?.includes(" ") ? `: ${event.createdAt.split(" ")[1]}` : ""}
                                </span>

                                {editingDataId !== event.id && (
                                  <div className="flex flex-wrap gap-2 opacity-100 md:opacity-70 group-hover:opacity-100 transition-opacity items-center">
                                    {event.type !== "episode" && (
                                      <>
                                        <div
                                          className={`flex items-center rounded-lg border overflow-hidden ${
                                            isDark
                                              ? "bg-[#1c1c1c] border-neutral-800"
                                              : "bg-neutral-100 border-neutral-300"
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleAdjustImportance(event.id, event.importance, -0.1, true)
                                            }
                                            className={`font-bold px-2.5 py-1.5 text-xs touch-manipulation select-none ${
                                              isDark
                                                ? "text-neutral-400 hover:text-white active:bg-neutral-700"
                                                : "text-neutral-600 hover:text-black active:bg-neutral-200"
                                            }`}
                                          >
                                            -
                                          </button>
                                          <span
                                            className={`text-[11px] font-mono font-medium w-9 text-center select-none ${
                                              isDark ? "text-cyan-400" : "text-cyan-700"
                                            }`}
                                          >
                                            {Math.round(
                                              (event.importance !== undefined ? event.importance : 0.5) * 100
                                            )}
                                            %
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleAdjustImportance(event.id, event.importance, 0.1, true)
                                            }
                                            className={`font-bold px-2.5 py-1.5 text-xs touch-manipulation select-none ${
                                              isDark
                                                ? "text-neutral-400 hover:text-white active:bg-neutral-700"
                                                : "text-neutral-600 hover:text-black active:bg-neutral-200"
                                            }`}
                                          >
                                            +
                                          </button>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => handleToggleLock(event.id, event.isLocked, true)}
                                          className={`px-2 py-1.5 rounded-lg text-xs font-mono border touch-manipulation select-none ${
                                            isDark
                                              ? event.isLocked
                                                ? "border-amber-500/50 text-amber-400 bg-amber-950/30 active:bg-neutral-800"
                                                : "border-neutral-800 text-neutral-500 hover:text-amber-400 active:bg-neutral-800"
                                              : event.isLocked
                                              ? "border-amber-400 text-amber-700 bg-amber-50 active:bg-amber-100"
                                              : "border-neutral-300 text-neutral-500 hover:text-amber-700 bg-white active:bg-neutral-100"
                                          }`}
                                        >
                                          {event.isLocked ? "LOCKED" : "LOCK"}
                                        </button>
                                      </>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingDataId(event.id);
                                        setEditDataContent(event.content);
                                      }}
                                      className={`px-2 py-1.5 text-xs touch-manipulation ${
                                        isDark
                                          ? "text-neutral-400 hover:text-white"
                                          : "text-neutral-600 hover:text-black"
                                      }`}
                                    >
                                      編集
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteHistoryEvent(event.id)}
                                      className={`px-2 py-1.5 text-xs touch-manipulation ${
                                        isDark
                                          ? "text-rose-400 hover:text-rose-300"
                                          : "text-rose-600 hover:text-rose-700"
                                      }`}
                                    >
                                      削除
                                    </button>
                                  </div>
                                )}
                              </div>

                              {editingDataId === event.id ? (
                                <div className="flex flex-col gap-2">
                                  <textarea
                                    value={editDataContent}
                                    onChange={(e) => setEditDataContent(e.target.value)}
                                    className={`w-full border rounded-xl p-3 text-sm min-h-[90px] ${
                                      isDark
                                        ? "bg-[#1a1a1a] border-neutral-700 text-neutral-100"
                                        : "bg-neutral-50 border-neutral-300 text-neutral-900"
                                    }`}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      onClick={() => setEditingDataId(null)}
                                      className="px-3 py-1 text-xs text-neutral-500"
                                    >
                                      キャンセル
                                    </button>
                                    <button
                                      onClick={() => handleSaveDataEdit(event.id, true)}
                                      className={`px-4 py-1 text-xs font-semibold rounded-lg border ${
                                        isDark
                                          ? "bg-white text-neutral-900 border-transparent"
                                          : "bg-neutral-200 text-neutral-900 border-neutral-300"
                                      }`}
                                    >
                                      保存
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-col gap-1.5">
                                  {event.title && (
                                    <h4 className="text-[15px] font-bold tracking-wide">
                                      【{event.title}】
                                    </h4>
                                  )}
                                  <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                                    {event.content}
                                  </p>
                                  {event.tags && event.tags.length > 0 && (
                                    <div className="flex gap-1.5 flex-wrap mt-1">
                                      {event.tags.map((tag: string, i: number) => (
                                        <span
                                          key={i}
                                          className={`px-2 py-0.5 border text-[10px] font-mono rounded-md whitespace-nowrap ${
                                            isDark
                                              ? "bg-[#171717] text-neutral-400 border-neutral-800"
                                              : "bg-neutral-100 text-neutral-600 border-neutral-300"
                                          }`}
                                        >
                                          #{tag}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. メインチャット画面 */}
        {currentView === "chat" && (
          <>
            <header
              className={`px-4 md:px-6 h-14 border-b flex justify-between items-center z-10 relative ${
                isDark ? "bg-[#0d0d0d] border-neutral-800" : "bg-[#f9f9f9] border-neutral-300"
              }`}
            >
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  className="md:hidden text-neutral-400 hover:text-white text-xl p-1"
                >
                  ≡
                </button>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-sm tracking-wide">{characterName}</h2>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded border font-mono ${
                      isDark ? "border-neutral-800 text-neutral-400" : "border-neutral-300 text-neutral-600"
                    }`}
                  >
                    #{currentRoom}
                  </span>
                </div>
              </div>

              {/* 右上アクションボタン群 */}
              <div className="relative flex-shrink-0 flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setIsSelectMode(!isSelectMode);
                    setStartMsgId(null);
                    setEndMsgId(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                    isSelectMode
                      ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                      : isDark
                      ? "border-neutral-800 bg-[#141414] hover:bg-neutral-800 text-neutral-300"
                      : "border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700"
                  }`}
                  title="範囲選択スクリーンショット"
                >
                  <span className="text-[11px] opacity-75">📷</span>
                  <span className="hidden sm:inline">{isSelectMode ? "選択中" : "スクショ"}</span>
                </button>

                <button
                  onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                    isDark
                      ? "border-neutral-800 bg-[#141414] hover:bg-neutral-800 text-neutral-300"
                      : "border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700"
                  }`}
                  title="今日の記憶索引・サマリー"
                >
                  <span className="text-[11px] opacity-75">📝</span>
                  <span className="hidden sm:inline">記憶索引</span>
                </button>

                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className={`w-8 h-8 flex items-center justify-center rounded-lg transition text-sm font-bold ${
                    isDark
                      ? "text-neutral-400 hover:text-white hover:bg-neutral-800"
                      : "text-neutral-600 hover:text-black hover:bg-neutral-200"
                  }`}
                >
                  ⋮
                </button>

                {isMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} />
                    <div
                      className={`absolute right-0 top-full mt-1 w-44 border rounded-xl shadow-2xl py-1 z-50 overflow-hidden text-xs ${
                        isDark
                          ? "bg-[#171717] border-neutral-800 text-neutral-300"
                          : "bg-white border-neutral-300 text-neutral-800"
                      }`}
                    >
                      <button
                        onClick={handleOpenRenameModal}
                        className={`w-full text-left px-3 py-2 transition ${
                          isDark ? "hover:bg-neutral-800" : "hover:bg-neutral-100"
                        }`}
                      >
                        部屋の名前を変更
                      </button>
                      <button
                        onClick={handleToggleArchive}
                        className={`w-full text-left px-3 py-2 transition ${
                          isDark ? "hover:bg-neutral-800" : "hover:bg-neutral-100"
                        }`}
                      >
                        {archivedRooms.includes(currentRoom) ? "アーカイブを解除" : "部屋をアーカイブ"}
                      </button>
                      <button
                        onClick={handleClearHistory}
                        className={`w-full text-left px-3 py-2 text-rose-400 transition ${
                          isDark ? "hover:bg-neutral-800" : "hover:bg-neutral-100"
                        }`}
                      >
                        履歴をクリア
                      </button>
                      <div className="border-t border-neutral-800/40 my-1" />
                      <button
                        onClick={handleDeleteRoom}
                        className={`w-full text-left px-3 py-2 text-rose-500 transition ${
                          isDark ? "hover:bg-neutral-800" : "hover:bg-neutral-100"
                        }`}
                      >
                        部屋を削除
                      </button>
                    </div>
                  </>
                )}
              </div>
            </header>

            <div className="flex-1 min-h-0 w-full relative overflow-hidden">
              {/* 右サイドバー（タイムラインコンテキスト＆自由帳） */}
              <aside
                className={`absolute inset-y-0 right-0 z-40 w-80 border-l flex flex-col transition-transform duration-300 shadow-2xl ${
                  isDark ? "bg-[#141414] border-neutral-800" : "bg-[#f4f4f4] border-neutral-300"
                } ${isRightSidebarOpen ? "translate-x-0" : "translate-x-full"}`}
              >
                <div
                  className={`p-4 border-b flex justify-between items-center ${
                    isDark ? "border-neutral-800 bg-[#171717]" : "border-neutral-300 bg-[#eaeaea]"
                  }`}
                >
                  <h2 className="font-bold text-xs tracking-wider uppercase">TIMELINE CONTEXT</h2>
                  <button
                    onClick={() => setIsRightSidebarOpen(false)}
                    className="text-neutral-500 hover:text-white font-bold text-lg leading-none"
                  >
                    ×
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-6 [&::-webkit-scrollbar]:hidden">
                  {/* パートナーの秘密の自由帳 */}
                  <div>
                    <div className="flex justify-between items-center border-b border-neutral-800/60 pb-1.5 mb-3">
                      <h3 className="text-[10px] font-bold text-amber-400 tracking-wider uppercase">
                        Secret Notebook ({characterName}の自由帳)
                      </h3>
                      <span className="text-[10px] font-mono text-neutral-500">
                        {notebookInfo.length} / 300 字
                      </span>
                    </div>

                    <div
                      className={`p-3.5 rounded-xl border ${
                        isDark ? "bg-[#171717] border-neutral-800/80" : "bg-white border-neutral-300"
                      }`}
                    >
                      {!notebookInfo.hasNote ? (
                        <p className="text-xs text-neutral-500 font-mono">
                          今はまだ白紙（{characterName}が書きたい時だけ自由に使うメモ）
                        </p>
                      ) : isPeekingNotebook ? (
                        <div className="flex flex-col gap-2.5">
                          <p className="text-xs text-amber-300 whitespace-pre-wrap leading-relaxed font-mono bg-[#121212] p-2.5 rounded-lg border border-amber-900/40">
                            {notebookInfo.content}
                          </p>
                          <div className="flex justify-between items-center">
                            <button
                              onClick={handleClearNotebook}
                              className="text-[10px] text-rose-400 hover:underline"
                            >
                              白紙に戻す
                            </button>
                            <button
                              onClick={() => setIsPeekingNotebook(false)}
                              className="text-[10px] text-neutral-400 hover:text-white bg-neutral-800 px-2.5 py-1 rounded-md"
                            >
                              隠す
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                            <span className="text-xs text-amber-400 font-medium">
                              何か書き込まれている（秘密）
                            </span>
                          </div>
                          <button
                            onClick={() => setIsPeekingNotebook(true)}
                            className="text-[10px] text-neutral-400 hover:text-white bg-[#1f1f1f] border border-neutral-700 px-2 py-1 rounded-lg"
                          >
                            覗く
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pro限定：最新15件ローリング記憶索引 */}
                  {isPro && (
                    <div>
                      <div className="flex justify-between items-center border-b border-neutral-800/60 pb-1.5 mb-3">
                        <h3 className="text-[10px] font-bold text-cyan-400 tracking-wider uppercase">
                          Active Memory (直近索引)
                        </h3>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/50 text-cyan-300 border border-cyan-800/50">
                          {rollingCount} / 15 件
                        </span>
                      </div>

                      <div
                        className={`p-3.5 rounded-xl border min-h-[100px] ${
                          isDark ? "bg-[#171717] border-neutral-800/80" : "bg-white border-neutral-300"
                        }`}
                      >
                        {rollingSummary ? (
                          <p className="text-xs whitespace-pre-wrap leading-relaxed font-mono opacity-85">
                            {rollingSummary}
                          </p>
                        ) : (
                          <p className="text-xs text-neutral-500 font-mono">
                            読み込まれている記憶はまだありません。
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Pro / Lite 共通：今日の記録（手動編集用） */}
                  <div>
                    <div className="flex justify-between items-end border-b border-neutral-800/60 pb-1.5 mb-3">
                      <h3 className="text-[10px] font-bold text-neutral-400 tracking-wider uppercase">
                        Today&apos;s Summary (今日の記憶索引)
                      </h3>
                      {!isEditingSummary && (
                        <button
                          onClick={() => {
                            setEditSummaryText(dailySummary);
                            setIsEditingSummary(true);
                          }}
                          className="text-[10px] font-medium text-cyan-400 hover:underline"
                        >
                          編集
                        </button>
                      )}
                    </div>

                    {isEditingSummary ? (
                      <div className="flex flex-col gap-2">
                        <textarea
                          value={editSummaryText}
                          onChange={(e) => setEditSummaryText(e.target.value)}
                          className={`w-full border rounded-xl p-3 text-xs font-mono focus:outline-none resize-y min-h-[200px] ${
                            isDark
                              ? "bg-[#111] border-neutral-800 text-neutral-200"
                              : "bg-white border-neutral-300 text-neutral-900"
                          }`}
                        />
                        <div className="flex justify-end gap-2 mt-1">
                          <button
                            onClick={() => setIsEditingSummary(false)}
                            className="px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800 rounded-lg"
                          >
                            キャンセル
                          </button>
                          <button
                            onClick={handleSaveSummary}
                            className="px-3 py-1.5 text-xs font-semibold bg-white text-neutral-900 rounded-lg"
                          >
                            保存
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`p-3.5 rounded-xl border min-h-[80px] ${
                          isDark ? "bg-[#171717] border-neutral-800/80" : "bg-white border-neutral-300"
                        }`}
                      >
                        {dailySummary ? (
                          <p className="text-xs whitespace-pre-wrap leading-relaxed font-mono opacity-80">
                            {dailySummary}
                          </p>
                        ) : (
                          <p className="text-xs text-neutral-500 font-mono">
                            今日の記録はまだありません。
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </aside>

              {/* Virtuoso 仮想スクロールタイムライン */}
              <Virtuoso
                ref={virtuosoRef}
                style={{ height: "100%", width: "100%" }}
                data={displayMessages}
                initialTopMostItemIndex={Math.max(0, Math.min(messages.length, 100) - 1)}
                followOutput="auto"
                components={virtuosoComponents}
                itemContent={(index, msg) => (
                  <ChatMessageItem
                    key={msg.id}
                    msg={msg}
                    isDark={isDark}
                    characterName={characterName}
                    userName={userName}
                    isLast={index === displayMessages.length - 1}
                    isTyping={isTyping}
                    isSelectMode={isSelectMode}
                    isSelected={isMessageSelected(msg.id)}
                    onSelectMessage={handleSelectMessage}
                    isEditingBot={editingId === msg.id}
                    editContent={editContent}
                    setEditContent={setEditContent}
                    setEditingId={setEditingId}
                    handleSaveEdit={handleSaveBotEdit}
                    handleRegenerate={handleRegenerate}
                    isEditingUser={editingMsgId === msg.id}
                    editInput={editInput}
                    setEditInput={setEditInput}
                    cancelEditing={cancelEditing}
                    saveEdit={saveEdit}
                    startEditing={startEditing}
                  />
                )}
              />
            </div>

            {/* 入力フッター */}
            <ChatInputArea
              onSendMessage={(msgText: string) => handleSend(msgText)}
              isTyping={isTyping}
              isDark={isDark}
              isPro={isPro}
              characterName={characterName}
              selectedImagesBase64={selectedImagesBase64}
              removeSelectedImage={removeSelectedImage}
              fileInputRef={fileInputRef}
              handleImageChange={handleImageChange}
              isPlusMenuOpen={isPlusMenuOpen}
              setIsPlusMenuOpen={setIsPlusMenuOpen}
              onTriggerProModal={(featureName: string) => setProModalFeature(featureName)}
            />

            {/* Zeta風 範囲選択スクショ操作バー */}
            {isSelectMode && (
              <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 w-[calc(100vw-24px)] max-w-lg sm:w-auto sm:max-w-[calc(100vw-32px)] bg-neutral-900/95 border border-neutral-700 text-white px-4 py-3 rounded-2xl shadow-2xl flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-center gap-x-3 gap-y-2.5 text-xs font-bold">
                <div className="min-w-0 flex-1 sm:flex-initial whitespace-nowrap">
                  {!startMsgId ? (
                    <span className="text-neutral-300">開始メッセージをタップ</span>
                  ) : !endMsgId ? (
                    <span className="text-amber-300">終了メッセージをタップ</span>
                  ) : (
                    <span className="text-emerald-400">
                      {getSelectedRangeMessages().length} 件を選択中
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsSelectMode(false);
                    setStartMsgId(null);
                    setEndMsgId(null);
                  }}
                  aria-label="範囲選択を閉じる"
                  className="sm:order-last shrink-0 w-7 h-7 flex items-center justify-center rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 hover:text-white text-sm leading-none transition"
                >
                  ×
                </button>

                <div className="flex items-center justify-between sm:justify-center gap-3 w-full sm:w-auto border-t sm:border-t-0 sm:border-l border-neutral-700/80 pt-2 sm:pt-0 sm:pl-3">
                  <label className="flex items-center gap-1.5 cursor-pointer text-neutral-300 hover:text-white whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeThoughtInScreenshot}
                      onChange={(e) => setIncludeThoughtInScreenshot(e.target.checked)}
                      className="accent-emerald-500 rounded"
                    />
                    思考ログ含む
                  </label>

                  <button
                    type="button"
                    onClick={handleDownloadScreenshot}
                    disabled={isCapturing || !startMsgId}
                    className="shrink-0 whitespace-nowrap bg-emerald-500 hover:bg-emerald-400 text-neutral-950 px-4 py-1.5 rounded-xl transition disabled:opacity-40"
                  >
                    {isCapturing ? "保存中..." : "画像保存"}
                  </button>
                </div>
              </div>
            )}

            {/* スクショ画像化専用の不可視レンダラー */}
            <div
              style={{
                position: "fixed",
                left: "-9999px",
                top: "0",
                width: "0",
                height: "0",
                overflow: "hidden",
                pointerEvents: "none",
                zIndex: -1,
              }}
              aria-hidden="true"
            >
              <div
                ref={hiddenCaptureRef}
                style={{
                  width: "480px",
                  backgroundColor: isDark ? "#0f0f0f" : "#f9f9f9",
                  color: isDark ? "#e5e5e5" : "#18181b",
                  padding: "28px",
                  fontFamily: "sans-serif",
                }}
                className="flex flex-col gap-4 text-xs"
              >
                <div
                  className={`flex items-center justify-between border-b pb-3 ${
                    isDark ? "border-neutral-800" : "border-neutral-300"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <img
                      src="/logo_mark.png"
                      alt="Synaptide"
                      className="w-5 h-5 object-contain"
                    />
                    <img
                      src="/logo_word.png"
                      alt="SYNAPTIDE"
                      className={`h-3 object-contain opacity-95 ${!isDark ? "invert" : ""}`}
                    />
                  </div>
                  <span className="text-[10px] text-neutral-500 font-mono">#{currentRoom}</span>
                </div>

                <div className="flex flex-col gap-3 py-1">
                  {getSelectedRangeMessages().map((msg: any) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.sender === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <span className="text-[10px] text-neutral-500 mb-1 px-1">
                        {msg.sender === "user" ? userName : characterName}
                      </span>

                      {includeThoughtInScreenshot && msg.sender === "bot" && msg.thought && (
                        <div
                          className={`mb-2 p-2.5 rounded-xl border font-mono text-[10px] leading-relaxed w-full whitespace-pre-wrap ${
                            isDark
                              ? "border-neutral-800 bg-[#141414] text-neutral-400"
                              : "border-neutral-300 bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          <div className="text-[9px] font-bold text-neutral-500 mb-1">
                            THOUGHT PROCESS
                          </div>
                          <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                            {msg.thought}
                          </ReactMarkdown>
                        </div>
                      )}

                      {msg.imagesBase64 && msg.imagesBase64.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mb-1.5">
                          {msg.imagesBase64.map((img: string, i: number) => (
                            <img
                              key={i}
                              src={img}
                              alt="添付"
                              className={`max-w-[200px] rounded-lg border ${
                                isDark ? "border-neutral-800" : "border-neutral-300"
                              }`}
                            />
                          ))}
                        </div>
                      )}

                      <div
                        className={`px-3.5 py-2 rounded-2xl max-w-[90%] leading-relaxed whitespace-pre-wrap ${
                          msg.sender === "user"
                            ? isDark
                              ? "bg-neutral-200 text-neutral-900 font-medium"
                              : "bg-[#e4e4e7] text-neutral-900 border border-neutral-300/80 font-medium"
                            : isDark
                            ? "bg-[#181818] border border-neutral-800 text-neutral-100"
                            : "bg-white border border-neutral-300 text-neutral-900"
                        }`}
                      >
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                          {String(msg.text || "").replace(/<channel>/g, "[channel]")}
                        </ReactMarkdown>
                      </div>
                      <span className="text-[9px] text-neutral-500 mt-0.5 px-1">
                        {msg.timestamp || ""}
                      </span>
                    </div>
                  ))}
                </div>

                <div
                  className={`pt-3 border-t flex items-center justify-between text-[9px] text-neutral-500 ${
                    isDark ? "border-neutral-800/80" : "border-neutral-300"
                  }`}
                >
                  <div className="flex items-center gap-1.5 opacity-60">
                    <img src="/logo_mark.png" alt="" className="w-3 h-3 object-contain" />
                    <span>Logged with Synaptide</span>
                  </div>
                  <span className="font-mono">{getFormattedDate()}</span>
                </div>
              </div>
            </div>

            {/* スクショプレビューモーダル */}
            {screenshotPreviewUrl && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
                onClick={() => setScreenshotPreviewUrl(null)}
              >
                <div
                  className="bg-[#171717] border border-neutral-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="p-3.5 bg-[#141414] border-b border-neutral-800 flex justify-between items-center gap-3">
                    <span className="font-medium text-xs text-neutral-300 min-w-0">
                      スクリーンショット完成（スマホは長押しで保存）
                    </span>
                    <button
                      type="button"
                      onClick={() => setScreenshotPreviewUrl(null)}
                      aria-label="プレビューを閉じる"
                      className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white text-sm leading-none transition"
                    >
                      ×
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto p-4 flex justify-center bg-black/40">
                    <img
                      src={screenshotPreviewUrl}
                      alt="Screenshot Preview"
                      className="max-w-full h-auto rounded-xl shadow-lg border border-neutral-800 select-auto"
                      style={{ WebkitTouchCallout: "default" }}
                    />
                  </div>

                  <div className="p-3 bg-[#141414] border-t border-neutral-800 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setScreenshotPreviewUrl(null)}
                      className="px-4 py-1.5 text-xs font-semibold bg-neutral-100 text-neutral-900 rounded-xl hover:bg-white transition"
                    >
                      閉じる
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* 部屋の名前変更モーダル */}
      {renamingRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className={`w-full max-w-sm p-5 rounded-2xl border shadow-2xl space-y-4 ${
              isDark
                ? "bg-[#171717] border-neutral-800 text-neutral-200"
                : "bg-white border-neutral-300 text-neutral-900"
            }`}
          >
            <h3 className="text-sm font-bold">部屋の名前を変更</h3>
            <input
              type="text"
              autoFocus
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") handleConfirmRename();
                if (e.key === "Escape") setRenamingRoom(null);
              }}
              className={`w-full rounded-lg px-3 py-2 text-xs focus:outline-none border ${
                isDark
                  ? "bg-[#111111] border-neutral-800 text-neutral-100"
                  : "bg-neutral-50 border-neutral-300 text-black"
              }`}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setRenamingRoom(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-neutral-400 hover:bg-neutral-800"
              >
                キャンセル
              </button>
              <button
                onClick={handleConfirmRename}
                className={`px-4 py-1.5 text-xs font-semibold rounded-lg ${
                  isDark
                    ? "bg-neutral-100 hover:bg-white text-neutral-900"
                    : "bg-neutral-900 hover:bg-black text-white"
                }`}
              >
                変更する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pro版アップセルモーダル（Lite版用） */}
      {proModalFeature && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className={`w-full max-w-md p-6 rounded-2xl border shadow-2xl space-y-4 ${
              isDark
                ? "bg-[#171717] border-neutral-800 text-neutral-200"
                : "bg-white border-neutral-300 text-neutral-900"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 tracking-wider">
                SYNAPTIDE PRO EXCLUSIVE
              </span>
              <button
                onClick={() => setProModalFeature(null)}
                className="text-neutral-500 hover:text-neutral-200 text-lg"
              >
                ×
              </button>
            </div>

            <div>
              <h3 className="text-base font-bold">「{proModalFeature}」はPro版専用機能です</h3>
              <p className="text-xs opacity-75 mt-1.5 leading-relaxed">
                Synaptide Pro では、Pythonベースの高速認知記憶エンジン（BGE-M3）、自律日誌ワーカー、忘却曲線による自動減衰、天気・Yahoo!雨雲レーダー・Googleカレンダーなどの外部ツール連携が解放されます。
              </p>
            </div>

            <div
              className={`p-3 rounded-xl border text-xs space-y-1 ${
                isDark
                  ? "bg-[#111] border-neutral-800 text-neutral-400"
                  : "bg-neutral-50 border-neutral-200 text-neutral-600"
              }`}
            >
              <div className="font-semibold text-amber-400">Pro版で追加される主な機能:</div>
              <div>- BGE-M3 フルハイブリッド記憶検索（Dense＋Sparse＋Tag IDF）</div>
              <div>- 48時間自動揮発 &amp; 忘却曲線による重要度減衰</div>
              <div>- 離席中の自律日誌執筆バックグラウンドワーカー</div>
              <div>- Googleカレンダー・天気・Yahoo!雨雲レーダー連携</div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setProModalFeature(null)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition ${
                  isDark
                    ? "bg-neutral-800 hover:bg-neutral-700 text-white"
                    : "bg-neutral-200 hover:bg-neutral-300 text-black"
                }`}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* スマホ接続QRコードモーダル */}
      {isMobileModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div
            className={`w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 rounded-2xl border shadow-2xl space-y-5 ${
              isDark
                ? "bg-[#171717] border-neutral-800 text-neutral-200"
                : "bg-white border-neutral-300 text-neutral-900"
            }`}
          >
            <div className="flex items-center justify-between border-b border-neutral-800/60 pb-3">
              <div>
                <h3 className="text-base font-bold">📱 スマートフォンから接続</h3>
                <p className="text-[11px] text-neutral-500 mt-0.5">
                  スマホのカメラでQRコードを読み取ると同じ画面が開きます
                </p>
              </div>
              <button
                onClick={() => setIsMobileModalOpen(false)}
                className="text-neutral-500 hover:text-neutral-200 text-lg px-2"
              >
                ×
              </button>
            </div>

            {/* 1. 自宅Wi-Fi（ローカルLAN） */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold text-cyan-400">
                1. 自宅の同じWi-Fiから接続（追加アプリ不要）
              </div>
              {networkInfo.lanUrls.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {networkInfo.lanUrls.map((url) => (
                    <div
                      key={url}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-2 ${
                        isDark ? "bg-[#111] border-neutral-800" : "bg-neutral-50 border-neutral-200"
                      }`}
                    >
                      {qrMap[url] && (
                        <img src={qrMap[url]} alt={url} className="w-36 h-36 rounded-lg bg-white p-1" />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(url);
                          setCopiedUrl(url);
                          setTimeout(() => setCopiedUrl(null), 2000);
                        }}
                        className="text-[11px] font-mono text-cyan-400 hover:underline break-all text-center"
                      >
                        {copiedUrl === url ? "コピーしました！" : url}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-neutral-500">ローカルWi-FiのIPが見つかりませんでした。</p>
              )}
            </div>

            {/* 2. 外出先（Tailscale） */}
            <div className="space-y-2.5 pt-2 border-t border-neutral-800/60">
              <div className="text-xs font-bold text-emerald-400">
                2. 外出先（4G/5G回線）から接続（Tailscale）
              </div>
              {networkInfo.tailscaleUrls.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {networkInfo.tailscaleUrls.map((url) => (
                    <div
                      key={url}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-2 ${
                        isDark ? "bg-[#111] border-neutral-800" : "bg-neutral-50 border-neutral-200"
                      }`}
                    >
                      {qrMap[url] && (
                        <img src={qrMap[url]} alt={url} className="w-36 h-36 rounded-lg bg-white p-1" />
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(url);
                          setCopiedUrl(url);
                          setTimeout(() => setCopiedUrl(null), 2000);
                        }}
                        className="text-[11px] font-mono text-emerald-400 hover:underline break-all text-center"
                      >
                        {copiedUrl === url ? "コピーしました！" : url}
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  className={`p-3 rounded-xl border text-xs leading-relaxed ${
                    isDark
                      ? "bg-[#111] border-neutral-800 text-neutral-400"
                      : "bg-neutral-50 border-neutral-200 text-neutral-600"
                  }`}
                >
                  外出先から自宅PCへ接続したい場合は、PCとスマホの両方に無料VPNアプリ「Tailscale」をインストールして同じアカウントでログインすると、ここに専用QRコードが自動表示されます。
                </div>
              )}
            </div>

            <div className="text-[11px] text-neutral-500 leading-relaxed">
              ※初回接続時にWindowsファイアウォールの許可画面が出た場合は「アクセスを許可する」を押してください。
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setIsMobileModalOpen(false)}
                className={`px-4 py-2 text-xs font-semibold rounded-lg transition ${
                  isDark
                    ? "bg-neutral-800 hover:bg-neutral-700 text-white"
                    : "bg-neutral-200 hover:bg-neutral-300 text-black"
                }`}
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 入力欄専用の超軽量コンポーネント（IME入力遅延を防止）
function ChatInputArea({
  onSendMessage,
  isTyping,
  isDark,
  isPro,
  characterName,
  selectedImagesBase64,
  removeSelectedImage,
  fileInputRef,
  handleImageChange,
  isPlusMenuOpen,
  setIsPlusMenuOpen,
  onTriggerProModal,
}: any) {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSendInternal = () => {
    if (!text.trim() && selectedImagesBase64.length === 0) return;
    if (isTyping) return;
    onSendMessage(text);
    setText("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  return (
    <footer className={`p-3 md:p-5 ${isDark ? "bg-[#0d0d0d]" : "bg-[#f9f9f9]"}`}>
      <div className="max-w-3xl mx-auto flex flex-col gap-2">
        {selectedImagesBase64.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 px-1">
            {selectedImagesBase64.map((imgBase64: string, idx: number) => (
              <div key={idx} className="relative inline-block flex-shrink-0">
                <img
                  src={imgBase64}
                  alt={`Preview ${idx}`}
                  className="h-20 w-auto rounded-xl border border-neutral-700 shadow-sm object-cover"
                />
                <button
                  onClick={() => removeSelectedImage(idx)}
                  className="absolute -top-1.5 -right-1.5 bg-neutral-800 text-neutral-200 rounded-full w-5 h-5 flex items-center justify-center text-xs font-bold shadow-md hover:bg-neutral-700"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}

        <div
          className={`flex items-end gap-2 border rounded-2xl p-1.5 transition ${
            isDark
              ? "bg-[#171717] border-neutral-800 focus-within:border-neutral-600"
              : "bg-white border-neutral-300 focus-within:border-neutral-500 shadow-sm"
          }`}
        >
          <div className="relative mb-0.5 flex-shrink-0">
            <button
              onClick={() => setIsPlusMenuOpen(!isPlusMenuOpen)}
              disabled={isTyping}
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg font-medium transition disabled:opacity-40 ${
                isDark
                  ? "text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800"
                  : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100"
              }`}
              title="アクションメニュー"
            >
              ＋
            </button>

            {isPlusMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setIsPlusMenuOpen(false)} />
                <div
                  className={`absolute bottom-12 left-0 w-56 rounded-2xl shadow-2xl p-1.5 z-40 flex flex-col gap-1 border ${
                    isDark
                      ? "bg-[#1a1a1a] border-neutral-800 text-neutral-200"
                      : "bg-white border-neutral-300 text-neutral-900"
                  }`}
                >
                  <button
                    onClick={() => {
                      fileInputRef.current?.click();
                      setIsPlusMenuOpen(false);
                    }}
                    className={`flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl transition ${
                      isDark ? "hover:bg-neutral-800 text-neutral-100" : "hover:bg-neutral-100 text-neutral-900"
                    }`}
                  >
                    <span>🖼️ 画像を送信する</span>
                    <span className="text-[10px] opacity-50">{isPro ? "複数可" : "1枚"}</span>
                  </button>

                  {!isPro && (
                    <>
                      <div
                        className={`border-t my-0.5 ${
                          isDark ? "border-neutral-800" : "border-neutral-200"
                        }`}
                      />
                      <button
                        onClick={() => {
                          setIsPlusMenuOpen(false);
                          onTriggerProModal("Yahoo!リアルタイム雨雲レーダー解析");
                        }}
                        className="flex items-center justify-between px-3 py-1.5 text-xs rounded-xl opacity-65 hover:opacity-100 transition hover:bg-neutral-800/60"
                      >
                        <span>🌦️ 雨雲レーダー</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 font-mono font-bold text-amber-400">
                          PRO
                        </span>
                      </button>
                      <button
                        onClick={() => {
                          setIsPlusMenuOpen(false);
                          onTriggerProModal("Googleカレンダー双方向同期・自律予定調整");
                        }}
                        className="flex items-center justify-between px-3 py-1.5 text-xs rounded-xl opacity-65 hover:opacity-100 transition hover:bg-neutral-800/60"
                      >
                        <span>📅 カレンダー同期</span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 font-mono font-bold text-amber-400">
                          PRO
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          <input
            type="file"
            accept="image/*"
            multiple
            ref={fileInputRef}
            onChange={handleImageChange}
            className="hidden"
          />

          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => {
              const val = e.target.value;
              setText(val);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 130)}px`;
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
                if (!isMobile) {
                  e.preventDefault();
                  handleSendInternal();
                }
              }
            }}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={
              isTyping ? `${characterName} が思考中...` : `${characterName} にメッセージを送信...`
            }
            disabled={isTyping}
            rows={1}
            className={`flex-1 bg-transparent px-3 py-2 text-sm focus:outline-none resize-none min-h-[40px] overflow-y-auto leading-relaxed ${
              isDark ? "text-neutral-100 placeholder-neutral-500" : "text-neutral-900 placeholder-neutral-400"
            }`}
            style={{ maxHeight: "130px" }}
          />

          <button
            onClick={handleSendInternal}
            disabled={isTyping || (!text.trim() && selectedImagesBase64.length === 0)}
            className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm transition flex-shrink-0 mb-0.5 ${
              isDark
                ? "bg-neutral-100 hover:bg-white disabled:bg-neutral-800 text-neutral-900 disabled:text-neutral-600"
                : "bg-neutral-900 hover:bg-black disabled:bg-neutral-200 text-white disabled:text-neutral-400"
            }`}
          >
            ↑
          </button>
        </div>
      </div>
    </footer>
  );
}

// メッセージ吹き出し専用のメモ化コンポーネント
const ChatMessageItem = React.memo(function ChatMessageItem({
  msg,
  isDark,
  characterName,
  userName,
  isLast,
  isTyping,
  isSelectMode,
  isSelected,
  onSelectMessage,
  isEditingBot,
  editContent,
  setEditContent,
  setEditingId,
  handleSaveEdit,
  handleRegenerate,
  isEditingUser,
  editInput,
  setEditInput,
  cancelEditing,
  saveEdit,
  startEditing,
}: any) {
  return (
    <div
      onClick={() => isSelectMode && onSelectMessage(msg.id)}
      className={`px-4 md:px-6 pt-5 flex ${
        msg.sender === "user" ? "justify-end items-end" : "justify-start items-start"
      } gap-3 group ${isSelectMode ? "cursor-pointer" : ""} ${
        isSelected
          ? "bg-emerald-500/10 ring-2 ring-emerald-500/70 rounded-3xl p-3 my-1 shadow-sm"
          : isSelectMode
          ? "opacity-50 hover:opacity-100"
          : ""
      }`}
    >
      {msg.sender === "bot" && (
        <div className="flex flex-col gap-1.5 w-full max-w-[90%] md:max-w-2xl">
          <span className="text-xs font-medium text-neutral-500 px-1">{characterName}</span>
          {isEditingBot ? (
            <div className="flex flex-col gap-2 w-full">
              <textarea
                className={`w-full border rounded-2xl p-3 text-[15px] focus:outline-none resize-y ${
                  isDark
                    ? "bg-[#171717] border-neutral-700 text-neutral-100"
                    : "bg-white border-neutral-300 text-neutral-900"
                }`}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={5}
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setEditingId(null)}
                  className="px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800 rounded-lg"
                >
                  キャンセル
                </button>
                <button
                  onClick={() => handleSaveEdit(msg.id)}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-white text-neutral-900 rounded-lg hover:bg-neutral-200"
                >
                  保存
                </button>
              </div>
            </div>
          ) : (
            <>
              {msg.thought && (
                <details
                  open={isLast && isTyping && msg.text === "言葉を紡いでいます..."}
                  className={`group/thought border rounded-xl overflow-hidden w-full max-w-xl mb-1.5 ${
                    isDark ? "bg-[#141414] border-neutral-800" : "bg-neutral-100 border-neutral-300"
                  }`}
                >
                  <summary className="cursor-pointer px-3.5 py-2 text-xs font-medium text-neutral-400 hover:bg-neutral-800/30 select-none list-none flex justify-between items-center gap-4">
                    <span className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                      思考プロセス
                    </span>
                    <span className="text-[10px] group-open/thought:rotate-180 transition-transform">
                      ▼
                    </span>
                  </summary>
                  <div
                    className={`px-4 py-3.5 text-[13px] whitespace-pre-wrap font-mono leading-relaxed border-t max-h-[500px] overflow-y-auto ${
                      isDark
                        ? "text-neutral-400 bg-[#101010] border-neutral-800/60"
                        : "text-neutral-700 bg-white border-neutral-200"
                    }`}
                  >
                    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                      {msg.thought}
                    </ReactMarkdown>
                  </div>
                </details>
              )}

              {msg.actionLogs && msg.actionLogs.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-1 px-0.5">
                  {msg.actionLogs.map((log: string, i: number) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md bg-cyan-950/40 text-cyan-400 border border-cyan-800/50"
                    >
                      <span className="w-1 h-1 rounded-full bg-cyan-400" />
                      {log}
                    </span>
                  ))}
                </div>
              )}

              <div
                className={`px-4 py-3 rounded-2xl text-[15px] md:text-base leading-relaxed whitespace-pre-wrap break-words shadow-sm ${
                  isDark
                    ? "bg-[#171717] border border-neutral-800/80 text-neutral-100"
                    : "bg-white border border-neutral-300 text-neutral-900"
                }`}
              >
                <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                  {String(msg.text || "").replace(/<channel>/g, "[channel]")}
                </ReactMarkdown>
              </div>

              <div className="flex items-center gap-2 mt-0.5 px-1">
                <span className="text-[10px] text-neutral-500 font-mono">{msg.timestamp || ""}</span>
                <button
                  onClick={() => {
                    setEditingId(msg.id);
                    setEditContent(msg.text);
                  }}
                  className="opacity-60 hover:opacity-100 text-neutral-400 text-xs px-1"
                >
                  編集
                </button>
                <button
                  onClick={() => handleRegenerate(msg.id)}
                  className="opacity-60 hover:opacity-100 text-neutral-400 text-xs px-1"
                >
                  再生成
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {msg.sender === "user" && (
        <div className="flex flex-col items-end gap-1 w-full max-w-[90%] md:max-w-2xl">
          <span className="text-xs font-medium text-neutral-500 px-1">{userName}</span>
          {isEditingUser ? (
            <div className="flex flex-col items-end gap-2 w-full">
              <textarea
                value={editInput}
                onChange={(e) => setEditInput(e.target.value)}
                className={`w-full border rounded-2xl p-3 text-[15px] focus:outline-none resize-none ${
                  isDark
                    ? "bg-[#171717] border-neutral-700 text-neutral-100"
                    : "bg-white border-neutral-300 text-neutral-900"
                }`}
                rows={3}
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={cancelEditing}
                  className="px-3 py-1.5 text-xs text-neutral-400 hover:bg-neutral-800 rounded-lg"
                >
                  キャンセル
                </button>
                <button
                  onClick={() => saveEdit(msg.id)}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-white text-neutral-900 rounded-lg"
                >
                  再送信
                </button>
              </div>
            </div>
          ) : (
            <>
              <div
                className={`px-4 py-3 rounded-2xl text-[15px] md:text-base leading-relaxed whitespace-pre-wrap break-words font-medium shadow-sm ${
                  isDark
                    ? "bg-neutral-100 text-neutral-900"
                    : "bg-[#e4e4e7] text-neutral-900 border border-neutral-300/80"
                }`}
              >
                {msg.imagesBase64 && msg.imagesBase64.length > 0 ? (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {msg.imagesBase64.map((img: string, i: number) => (
                      <img
                        key={i}
                        src={img}
                        alt={`Sent image ${i}`}
                        className="max-w-full md:max-w-[260px] h-auto rounded-xl shadow-sm border border-black/10"
                      />
                    ))}
                  </div>
                ) : msg.imageBase64 ? (
                  <img
                    src={msg.imageBase64}
                    alt="Sent image"
                    className="max-w-full h-auto rounded-xl mb-2 shadow-sm border border-black/10"
                  />
                ) : null}

                {msg.text}
              </div>
              <div className="flex items-center gap-2 mt-0.5 px-1">
                <span className="text-[10px] text-neutral-500 font-mono">{msg.timestamp || ""}</span>
                <button
                  onClick={() => startEditing(msg.id, msg.text)}
                  className="opacity-60 hover:opacity-100 text-neutral-400 text-xs px-1"
                >
                  編集
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}, (prev, next) => {
  return (
    prev.msg === next.msg &&
    prev.isDark === next.isDark &&
    prev.characterName === next.characterName &&
    prev.userName === next.userName &&
    prev.isLast === next.isLast &&
    prev.isTyping === next.isTyping &&
    prev.isSelectMode === next.isSelectMode &&
    prev.isSelected === next.isSelected &&
    prev.isEditingBot === next.isEditingBot &&
    prev.isEditingUser === next.isEditingUser &&
    (!next.isEditingBot || prev.editContent === next.editContent) &&
    (!next.isEditingUser || prev.editInput === next.editInput)
  );
});