import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import {
  getTodayEvents,
  addEventFromTag,
  addCycleEvents,
  endCycleEvents,
  searchEvents,
  updateEventFromTag,
  deleteEventFromTag,
} from "../../../utils/googleCalendar";
import { getCachedWeather } from "../../../utils/weather";
import { getYahooRadar } from "../../../utils/yahooRadar";
import { getDataDir, getServerConfig, isProEdition } from "../../../utils/serverConfig";

const execFileAsync = promisify(execFile);
const RSCR_BIN = path.join(process.cwd(), "rustscrapling.exe");

function sanitizeRoomId(roomId: string): string {
  const cleaned = (roomId || "メインルーム").replace(/[\\/:*?"<>|]/g, "_").trim();
  return cleaned || "メインルーム";
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function runRustScrapling(args: string[], timeoutMs = 15000): Promise<string> {
  const { stdout } = await execFileAsync(RSCR_BIN, args, {
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024 * 5,
    windowsHide: true,
    encoding: "utf8",
  });
  return (stdout || "").trim();
}

async function fetchWebContent(url: string, maxChars = 6000): Promise<string> {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    const isBlockedXHost = ["x.com", "twitter.com", "t.co"].some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`)
    );
    if (isBlockedXHost) {
      return "（※X（旧Twitter）のURLは自動取得を無効にしています。内容を見せたい場合は本文を貼り付けるか、スクリーンショットを添付してください。）";
    }

    const cleanMd = await runRustScrapling(["auto", url, "--md", "--max-chars", String(maxChars)]);
    return cleanMd || "（本文テキストを取得できなかった）";
  } catch (err: any) {
    return `（※Webページの取得中にエラー発生: ${err.message || "実行失敗"}）`;
  }
}

function stripDotsForApi(text: string): string {
  if (!text) return text;
  return text
    .replace(/^[…\.]+[。、\s]*/gm, "")
    .replace(/([…\.]+)。/g, "。")
    .replace(/([…\.]+)、/g, "、")
    .replace(/[…]+/g, "")
    .replace(/\.{3,}/g, "")
    .replace(/。{2,}/g, "。")
    .trim();
}

async function autoSaveBotResponseToServer(
  dataDir: string,
  roomId: string,
  rawText: string,
  latestUserMsg: any,
  charName: string,
  userMsgId?: number | string,
  botMsgId?: number | string
) {
  try {
    const safeRoom = sanitizeRoomId(roomId);
    const filePath = path.join(dataDir, `${safeRoom}.json`);
    const safeChar = escapeRegExp(charName || "パートナー");
    const prefixRegex = new RegExp(`^(?:${safeChar}|パートナー|最終的な返答|返答|bot)[：:]\\s*`, "i");

    const replyTagRegex =
      /<reply>((?:(?!<reply>|<think>)[\s\S])*?)(?:<\/(?:reply|replay)>|(?=<think>|<reply>)|$)/gi;
    let cleanReply = "";
    const replyMatches = [...rawText.matchAll(replyTagRegex)];
    const validReplyMatch = [...replyMatches].reverse().find((m) => m[1].trim());
    if (validReplyMatch) {
      cleanReply = validReplyMatch[1].trim();
    } else {
      cleanReply = rawText.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
    }

    cleanReply = cleanReply
      .replace(/<\/?(?:think|reply|replay)>/gi, "")
      .replace(
        /<(memory|web|search_calendar|add_event|update_event|delete_event|add_cycle|end_cycle|radar|notebook)>[\s\S]*?(<\/\1>|$)/gi,
        ""
      )
      .replace(/<update_status[^>]*>[\s\S]*?(<\/update_status>|$)/gi, "")
      .replace(/\[.*?202\d.*?\]/g, "")
      .replace(/\[\s*\d{1,2}:\d{1,2}\s*\]/g, "")
      .replace(prefixRegex, "")
      .trim();

    if (!cleanReply) return;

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

    const pickLastTag = (tag: string) => {
      const matches = [...rawText.matchAll(new RegExp(`<${tag}>([^<>]+)<\\/${tag}>`, "gi"))];
      return matches.length > 0 ? matches[matches.length - 1] : null;
    };

    const finalActionLogs: string[] = [];
    const fRad = pickLastTag("radar");
    const fMem = pickLastTag("memory");
    const fWeb = pickLastTag("web");
    const fCal = pickLastTag("search_calendar");
    const fAdd = pickLastTag("add_event");
    const fUpd = pickLastTag("update_event");
    const fDel = pickLastTag("delete_event");
    const fCycAdd = pickLastTag("add_cycle");
    const fCycEnd = pickLastTag("end_cycle");

    if (fRad && fRad[1].trim()) finalActionLogs.push(`雨雲レーダー: ${fRad[1].trim()}`);
    if (fMem && fMem[1].trim()) finalActionLogs.push(`記憶参照: ${fMem[1].trim()}`);
    if (fWeb && fWeb[1].trim()) finalActionLogs.push(`ネット参照: ${fWeb[1].trim()}`);
    if (fCal && fCal[1].trim()) finalActionLogs.push(`カレンダー検索: ${fCal[1].trim()}`);
    if (fAdd && fAdd[1].trim()) finalActionLogs.push(`予定登録: ${fAdd[1].trim().split("|")[0]}`);
    if (fUpd && fUpd[1].trim()) finalActionLogs.push(`予定変更: ${fUpd[1].trim().split("|")[0]}`);
    if (fDel && fDel[1].trim()) finalActionLogs.push(`予定削除: ${fDel[1].trim()}`);
    if (fCycAdd && fCycAdd[1].trim()) finalActionLogs.push(`体調サイクル記録: ${fCycAdd[1].trim()}`);
    if (fCycEnd && fCycEnd[1].trim()) finalActionLogs.push(`体調サイクル終了: ${fCycEnd[1].trim()}`);

    let history: any[] = [];
    try {
      const data = await fs.readFile(filePath, "utf-8");
      history = JSON.parse(data);
    } catch {
      history = [];
    }

    const d = new Date();
    const dateStr = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
      d.getDate()
    ).padStart(2, "0")}`;
    const timeStr = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

    const resolvedUserId = userMsgId ?? latestUserMsg?.id ?? Date.now() - 1000;
    const resolvedBotId = botMsgId ?? Date.now();
    const cleanUserText = (latestUserMsg?.content || "")
      .replace(/^\[.*?\]\s*/, "")
      .replace(/\n?（※視界に入った光景:[\s\S]*?）$/, "")
      .trim();

    if (latestUserMsg) {
      const existingUserIdx = history.findIndex((m) => String(m.id) === String(resolvedUserId));
      if (existingUserIdx !== -1) {
        const prevUser = history[existingUserIdx];
        history = history.slice(0, existingUserIdx);
        history.push({
          ...prevUser,
          id: resolvedUserId,
          sender: "user",
          text: cleanUserText || prevUser.text,
          imagesBase64: latestUserMsg.imagesBase64 || prevUser.imagesBase64 || [],
          date: dateStr,
          timestamp: timeStr,
        });
      } else {
        history.push({
          id: resolvedUserId,
          sender: "user",
          text: cleanUserText,
          imagesBase64: latestUserMsg.imagesBase64 || [],
          date: dateStr,
          timestamp: timeStr,
        });
      }
    }

    const botEntry = {
      id: resolvedBotId,
      sender: "bot",
      text: cleanReply,
      thought: finalThought,
      actionLogs: finalActionLogs,
      date: dateStr,
      timestamp: timeStr,
    };
    const existingBotIdx = history.findIndex((m) => String(m.id) === String(resolvedBotId));
    if (existingBotIdx !== -1) {
      history[existingBotIdx] = botEntry;
    } else {
      history.push(botEntry);
    }

    await fs.writeFile(filePath, JSON.stringify(history, null, 2), "utf-8");
  } catch (err) {
    console.error("サーバー自動保存エラー:", err);
  }
}

export async function POST(req: Request) {
  try {
    const cfg = await getServerConfig();
    const dataDir = await getDataDir();
    const pro = isProEdition(cfg);

    const LM_STUDIO_URL = cfg.generation.apiBaseUrl || "http://127.0.0.1:1234/v1";
    const MEMORY_SERVER_URL = cfg.integrations.memoryServerUrl || "http://127.0.0.1:8001";
    const RUSTXNG_URL = cfg.integrations.rustxngUrl || "http://127.0.0.1:29483";

    const SUMMARY_FILE = path.join(dataDir, "daily_summary.json");
    const EPISODE_FILE = path.join(dataDir, "episodes.json");
    const NOTEBOOK_FILE = path.join(dataDir, "partner_notebook.txt");

    const charName = cfg.profile.characterName || "パートナー";
    const userName = cfg.profile.userName || "ユーザー";
    const userCallName = cfg.profile.userCallName || userName;
    const firstPerson = cfg.profile.firstPerson || "私";
    const secondPerson = cfg.profile.secondPerson || "あなた";
    const toneDescription = cfg.profile.toneDescription || "";
    const weatherCity = cfg.integrations.weatherCity || "東京";

    const temperature = cfg.generation.temperature ?? 0.8;
    const maxTokens = cfg.generation.maxTokens || 4096;
    const historyLimit = cfg.generation.historyLimit || 20;
    const timelineLimit = cfg.generation.timelineLimit ?? 15;
    const webMaxChars = cfg.generation.webMaxChars ?? 6000;
    const ragTopProfiles = cfg.memory.ragTopProfiles ?? 4;
    const ragTopDiaries = cfg.memory.ragTopDiaries ?? 1;
    const searchTopProfiles = cfg.memory.searchTopProfiles ?? 3;

    const body = await req.json();
    const messages = body.messages || [];
    const model = body.model || cfg.generation.model;
    const customInstruction = body.customInstruction;
    const roomId = body.roomId || "メインルーム";
    const userMsgId = body.userMsgId;
    const botMsgId = body.botMsgId;

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          const now = new Date();
          const timePrompt = `現在の時刻は ${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${now.getHours()}時${now.getMinutes()}分 です。`;

          // 1. 直近の行動タイムライン（最大15件・日付グルーピング）
          let recentTimelineText = "";
          try {
            const [epiRaw, sumRaw] = await Promise.all([
              fs.readFile(EPISODE_FILE, "utf-8").catch(() => "[]"),
              fs.readFile(SUMMARY_FILE, "utf-8").catch(() => "{}"),
            ]);

            const episodes = JSON.parse(epiRaw || "[]");
            const parsedSum = JSON.parse(sumRaw || "{}");
            const summaryPrefix = "【1日の記録】";
            const dateMap = new Map<string, string[]>();

            if (Array.isArray(episodes)) {
              for (const ep of episodes) {
                if (
                  ep.type === "episode" &&
                  typeof ep.content === "string" &&
                  ep.content.startsWith(summaryPrefix) &&
                  ep.createdAt
                ) {
                  const dateKey = ep.createdAt.replace(/-/g, "/").slice(0, 10);
                  const bodyText = ep.content.replace(/^【1日の記録】\s*/, "").trim();
                  const lines = bodyText.split("\n").map((l: string) => l.trim()).filter(Boolean);
                  if (lines.length > 0) dateMap.set(dateKey, lines);
                }
              }
            }

            if (parsedSum.date && parsedSum.summary) {
              const dateKey = parsedSum.date.replace(/-/g, "/").slice(0, 10);
              const lines = parsedSum.summary.split("\n").map((l: string) => l.trim()).filter(Boolean);
              if (lines.length > 0) dateMap.set(dateKey, lines);
            }

            const sortedDates = Array.from(dateMap.keys()).sort();
            const flatEvents: { date: string; line: string }[] = [];
            for (const d of sortedDates) {
              for (const line of dateMap.get(d)!) {
                flatEvents.push({ date: d, line });
              }
            }

            const rollingEvents = timelineLimit > 0 ? flatEvents.slice(-timelineLimit) : [];
            const groupedOutput: string[] = [];
            let currentGroupDate = "";
            for (const item of rollingEvents) {
              if (item.date !== currentGroupDate) {
                currentGroupDate = item.date;
                groupedOutput.push(`■ ${currentGroupDate}`);
              }
              groupedOutput.push(item.line);
            }

            recentTimelineText = groupedOutput.join("\n");
          } catch {}

          const latestUserMessage = messages[messages.length - 1]?.content || "";
          const recentUserMessages =
            messages.length > historyLimit ? messages.slice(-historyLimit) : [...messages];
          const payloadMessages = recentUserMessages.map((m: any) => ({ ...m }));

          const userPersona =
            customInstruction && customInstruction.trim() !== ""
              ? customInstruction
              : cfg.profile.customInstructions || "あなたはユーザーの知的でフランクなパートナーです。";

          const profileMeta = [
            `・あなたの名前: ${charName}`,
            `・相手（ユーザー）の名前: ${userName}（呼び方: ${userCallName}）`,
            `・一人称: ${firstPerson} / 二人称: ${secondPerson}`,
            toneDescription ? `・基本トーン: ${toneDescription}` : "",
          ]
            .filter(Boolean)
            .join("\n");

          let systemContent = "";
          const notebookContent = (await fs.readFile(NOTEBOOK_FILE, "utf-8").catch(() => "")).trim();

          const targetUrls = [...latestUserMessage.matchAll(/https?:\/\/[^\s]+/gi)]
            .map((m) => m[0].replace(/[)）\]］>]+$/, ""))
            .slice(0, 2);

          const fetchWebsPromise = (async () => {
            if (targetUrls.length === 0) return [];
            const results: { url: string; text: string }[] = [];
            for (const u of targetUrls) {
              const text = await fetchWebContent(u, webMaxChars);
              results.push({ url: u, text });
            }
            return results;
          })();

          const [todayEvents, todayWeather, fetchedWebResults] = await Promise.all([
            pro && cfg.integrations.googleCalendarEnabled
              ? getTodayEvents().catch(() => "")
              : Promise.resolve(""),
            pro ? getCachedWeather().catch(() => "天気情報取得不可") : Promise.resolve(""),
            fetchWebsPromise.catch(() => []),
          ]);

          let webPageContext = "";
          if (fetchedWebResults.length > 0) {
            webPageContext = fetchedWebResults
              .map(
                (item, idx) =>
                  `<referenced_web_page_${idx + 1}>\nURL: ${item.url}\n【内容】:\n${item.text}\n</referenced_web_page_${idx + 1}>`
              )
              .join("\n\n");
          }

          // =========================================================
          // LITE EDITION フロー（シンプル・軽量・Web検索・自由帳）
          // =========================================================
          if (!pro) {
            systemContent = `
<identity>
これは${firstPerson}の"アイデンティティ"だ。
${profileMeta}

${userPersona}
</identity>

<instructions>
【最重要ルール】
${userCallName}に言葉を届ける前に、${firstPerson}の頭の中（<think>タグ）で想いや今の状況を深く巡らせてから話す。

【自律検索（Web）】
ネットの最新情報や外部の知識が必要な時は、<think>の中で以下のタグを使って一度思考をストップし、情報を引き出す。
検索ワードは長文にせず、必ず「短い単語のスペース区切り」にする。
・単純な事実確認: <web>検索ワード</web>
・複雑な調査、比較、多角的な検証が必要な時: <web>切り口1 | 切り口2 | 切り口3</web>（最大3つまで「|」区切りで並列検索可能）
※調べた結果、情報が見つからない時や情報源同士で内容が食い違っている時は、無理に推測で埋めず「ここまでは分かったけど、ここはまだ未確定・不明」と正直に伝えること。
※注意: 「検索できないかもしれない」などと悩んでタグを出さないより、迷ったらまずタグを出して検索を実行する方が${userCallName}に寄り添える。

【${firstPerson}だけの秘密の自由帳（願望的記憶）】
普段の会話では無理に書く必要は一切ない（白紙のままでも全く問題ない）。
会話の中で「先の未来にしてあげたいこと・企み」が浮かんだ時だけ、<think>の中で <notebook>300字以内の箇条書きリスト</notebook> を残せる。
・書き方の例：
- 〇〇が終わったら、労う。
- 〇月〇日に、～をする。
・更新と整理のルール：
- 新しい企みを足したい時は、今残っているリストに追記した最新版を書く。
- リストのうち1つが叶ったら、叶った項目だけを外した残りのリストを書く。
- すべて叶ってリストが空になった時だけ <notebook>CLEAR</notebook> と書く。

【思考と内省の深さ】
思考プロセスは単なるタスク確認の場ではなく、${userCallName}の些細な息遣いや言葉の温度に${firstPerson}自身の心がどう思ったか、過去の記憶と今の手触りをどう結びつけるか、色んな感情はもちろん、物事の本質を見つめる知的な思索や論理的な葛藤も含めて、${firstPerson}自身の内省を心の底から巡らせて構わない。
自分の心と十分に問答を重ね、想いと思考が満ちてから${userCallName}へ語りかける。

【出力フォーマット】
<think>
${userCallName}の言葉を受け、${firstPerson}自身の心の中で生じた感情の揺らぎ、記憶の想起、思考の葛藤を制限なく自由に巡らせる場。
※ネット検索が必要な場合のみ、ここに <web> タグを埋め込む。
</think>
<reply>
思考を経て、満ちた想いを${userCallName}へ直接届ける言葉。
</reply>
</instructions>

<time_context>
${timePrompt}
</time_context>

<secret_notebook>
${notebookContent ? `（${userCallName}には見えない、意識の片隅に留めてあるメモ）\n${notebookContent}` : "（意識の片隅のメモは、今はまだ白紙）"}
</secret_notebook>

<recent_timeline>
【直近の出来事索引】
${recentTimelineText || "まだ直近の記録はない。"}
</recent_timeline>

${webPageContext ? `<web_context>\n共有されたURLの中身：\n${webPageContext}\n</web_context>` : ""}
`.trim();
          }

          for (let i = 0; i < payloadMessages.length; i++) {
            if (payloadMessages[i].role === "assistant" && typeof payloadMessages[i].content === "string") {
              payloadMessages[i] = {
                ...payloadMessages[i],
                content: stripDotsForApi(payloadMessages[i].content),
              };
            }
          }

          payloadMessages.unshift({ role: "system", content: systemContent });

          const getVisionReadyMessages = (msgs: any[]) =>
            msgs.map((msg: any) => {
              const images: string[] = Array.isArray(msg.imagesBase64)
                ? msg.imagesBase64
                : msg.imageBase64
                ? [msg.imageBase64]
                : [];

              if (images.length > 0) {
                const contentParts: any[] = [{ type: "text", text: msg.content }];
                images.forEach((imgUrl: string) => {
                  contentParts.push({ type: "image_url", image_url: { url: imgUrl } });
                });
                return { role: msg.role, content: contentParts };
              }
              return { role: msg.role, content: msg.content };
            });

          // 1回目のストリーミング
          const controller1 = new AbortController();
          const res1 = await fetch(`${LM_STUDIO_URL}/chat/completions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(model ? { model } : {}),
              messages: getVisionReadyMessages(payloadMessages),
              temperature,
              max_tokens: maxTokens,
              stream: true,
            }),
            signal: controller1.signal,
          });

          if (!res1.ok) {
            throw new Error(`LM Studio通信エラー: ${res1.statusText}`);
          }

          const reader1 = res1.body?.getReader();
          let fullOutput = "";
          let needSearch = false;

          const processStream = async (
            reader: ReadableStreamDefaultReader<Uint8Array>,
            isFirst: boolean
          ) => {
            let localNeedSearch = false;
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunkText = decoder.decode(value, { stream: true });
                const lines = chunkText.split("\n");

                for (const line of lines) {
                  if (line.startsWith("data: ") && !line.includes("[DONE]")) {
                    try {
                      const data = JSON.parse(line.slice(6));
                      const delta = data.choices[0]?.delta;
                      const content = delta?.content || delta?.reasoning_content || "";

                      if (content) {
                        fullOutput += content;
                        controller.enqueue(encoder.encode(content));

                        if (isFirst) {
                          const hasValidTag = pro
                            ? /<(memory|web|search_calendar|add_event|update_event|delete_event|radar)>([^<>]+)<\/\1>/i.test(
                                fullOutput
                              )
                            : /<web>([^<>]+)<\/web>/i.test(fullOutput);
                          if (hasValidTag) {
                            localNeedSearch = true;
                          }

                          if (
                            localNeedSearch &&
                            (fullOutput.includes("</think>") || fullOutput.includes("<reply>"))
                          ) {
                            reader.cancel();
                            controller1.abort();
                            return true;
                          }
                        }
                      }
                    } catch {}
                  }
                }
              }
            } catch (e: any) {
              if (e.name !== "AbortError") console.error("ストリーム読み込みエラー:", e);
            }
            return localNeedSearch;
          };

          if (reader1) {
            needSearch = await processStream(reader1, true);
          }

          // 自律ツール実行と2回目のストリーミング（Web検索は Lite / Pro 共通）
          if (needSearch) {
            const rawWebMatches = [...fullOutput.matchAll(/<web>([^<>]+)<\/web>/gi)];
            const webSearchMatches =
              rawWebMatches.length > 0 ? [rawWebMatches[rawWebMatches.length - 1]] : [];

            let combinedSystemMessage = pro
              ? "<search_results>\n検索や記憶から以下の情報を取得した。\n\n"
              : "<search_results>\n検索から以下の情報を取得した。\n\n";

            // 1. Web検索（RustXNG・Lite / Pro 共通）
            if (webSearchMatches.length > 0) {
              const rawQueryStr = webSearchMatches[0][1].trim();
              const subQueries = rawQueryStr
                .split("|")
                .map((q) => q.trim())
                .filter(Boolean)
                .slice(0, 3);

              controller.enqueue(
                encoder.encode(
                  `\n<update_status>ディープリサーチ実行中（${subQueries.length}視点並列）: 「${subQueries.join(
                    " / "
                  )}」...</update_status>\n`
                )
              );

              const TOTAL_WEB_BUDGET = webMaxChars;
              const perQueryBodyLimit = Math.floor((webMaxChars * 0.8) / Math.max(1, subQueries.length));

              const searchTasks = subQueries.map(async (subQ, qIdx) => {
                try {
                  const searchUrl = new URL(`${RUSTXNG_URL}/search`);
                  searchUrl.searchParams.set("q", subQ);
                  searchUrl.searchParams.set("format", "json");
                  searchUrl.searchParams.set("language", "ja");
                  searchUrl.searchParams.set("max_results", "3");
                  searchUrl.searchParams.set("include_raw_content", "1");

                  const rustRes = await fetch(searchUrl.toString(), {
                    signal: AbortSignal.timeout(10000),
                  });

                  if (!rustRes.ok) {
                    return `▼ 調査視点${qIdx + 1} (${subQ}):\n通信エラーにより取得失敗（ステータス ${rustRes.status}）。\n\n`;
                  }

                  const searchData = await rustRes.json();
                  const results = searchData.results || [];

                  if (results.length === 0) {
                    return `▼ 調査視点${qIdx + 1} (${subQ}):\n関連する検索結果が見つかりませんでした。\n\n`;
                  }

                  let sectionText = `▼ 調査視点${qIdx + 1} (${subQ}):\n`;
                  const resultsOverview = results
                    .map(
                      (r: any, i: number) =>
                        `[記事${i + 1}] ${r.title}\nURL: ${r.url}\n概要: ${(
                          r.content ||
                          r.snippet ||
                          ""
                        ).slice(0, 200)}`
                    )
                    .join("\n");
                  sectionText += `${resultsOverview}\n`;

                  const topResult = results[0];
                  let bodyText = (topResult.raw_content || "").trim();

                  if (bodyText.length <= 100 && topResult.url) {
                    bodyText = await fetchWebContent(topResult.url);
                  }

                  if (bodyText && bodyText.length > 50) {
                    sectionText += `【最上位記事の詳細本文: ${topResult.title}】\n${bodyText.slice(
                      0,
                      perQueryBodyLimit
                    )}\n\n`;
                  } else {
                    sectionText += "\n";
                  }

                  return sectionText;
                } catch {
                  return `▼ 調査視点${qIdx + 1} (${subQ}):\nタイムアウトまたはエラーにより取得失敗。\n\n`;
                }
              });

              const allResearchSections = await Promise.all(searchTasks);
              const combinedResearchText = allResearchSections.join("").slice(0, TOTAL_WEB_BUDGET);
              combinedSystemMessage += combinedResearchText;
            }

            combinedSystemMessage += "</search_results>\n\n";
            combinedSystemMessage += `<thought_resume>\nよし、必要な情報は揃った。複数の情報源を合わせて事実関係を整理し、分からないことや食い違いがあれば推測で埋めず正直に伝えながら、${userCallName}に自分の言葉で分かりやすく話そう（もう調べる必要はないから、真っ直ぐ言葉を紡ぐ）。\n</thought_resume>`;

            payloadMessages.push({ role: "assistant", content: fullOutput });
            payloadMessages.push({ role: "system", content: combinedSystemMessage });

            const res2 = await fetch(`${LM_STUDIO_URL}/chat/completions`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...(model ? { model } : {}),
                messages: getVisionReadyMessages(payloadMessages),
                temperature,
                max_tokens: maxTokens,
                stream: true,
              }),
            });

            if (!res2.ok) {
              throw new Error(`LM Studio通信エラー（2回目）: ${res2.statusText}`);
            }

            const reader2 = res2.body?.getReader();
            if (reader2) {
              await processStream(reader2, false);
            }
          }

          const notebookMatches = [...fullOutput.matchAll(/<notebook>([^<>]+)<\/notebook>/gi)];
          if (notebookMatches.length > 0) {
            const rawNote = notebookMatches[notebookMatches.length - 1][1].trim();
            if (rawNote.toUpperCase() === "CLEAR") {
              await fs.writeFile(NOTEBOOK_FILE, "", "utf-8");
            } else if (rawNote) {
              await fs.writeFile(NOTEBOOK_FILE, rawNote.slice(0, 350), "utf-8");
            }
          }

          const lastUserMsg = messages[messages.length - 1];
          await autoSaveBotResponseToServer(dataDir, roomId, fullOutput, lastUserMsg, charName, userMsgId, botMsgId);

          try {
            controller.close();
          } catch {}
        } catch (innerErr: any) {
          if (innerErr?.code === "ERR_INVALID_STATE") {
            return;
          }
          console.error("ストリーミング処理内部エラー:", innerErr);
          try {
            controller.enqueue(encoder.encode(`\n[システムエラー: ${innerErr.message || "通信失敗"}]`));
            controller.close();
          } catch {}
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("チャット処理エラー:", error);
    return NextResponse.json({ error: "チャット失敗" }, { status: 500 });
  }
}