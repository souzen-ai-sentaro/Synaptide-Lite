import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { getDataDir, getServerConfig } from "@/utils/serverConfig";

interface SummaryEvent {
  time: string;
  content: string;
}

const getFormattedDate = (date: Date) => {
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}`;
};

const getFormattedTime = (date: Date) => {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
};

function parseEventsFromText(summaryText: string): SummaryEvent[] {
  if (!summaryText) return [];
  const lines = summaryText.split("\n").map((l) => l.trim()).filter(Boolean);
  const events: SummaryEvent[] = [];

  for (const line of lines) {
    const match = line.match(
      /^(?:・|-)?\s*((?:昨日|前日)?\s*\d{1,2}:\d{2}(?:\s*(?:〜|～|-)\s*\d{1,2}:\d{2}|〜|～)?)\s*(.*)$/
    );
    if (match) {
      events.push({
        time: match[1].replace(/[〜～-]$/, "").trim(),
        content: match[2].trim(),
      });
    } else {
      events.push({
        time: "",
        content: line.replace(/^[・-]\s*/, "").trim(),
      });
    }
  }
  return events;
}

function generateSummaryText(events: SummaryEvent[]): string {
  return events
    .map((e) => {
      if (!e.time) return `・${e.content}`;
      const hasRange = /〜|～|-/.test(e.time);
      return hasRange ? `・${e.time} ${e.content}` : `・${e.time}〜 ${e.content}`;
    })
    .join("\n");
}

function getStartTimeKey(timeStr: string): string {
  const match = (timeStr || "").match(/(\d{1,2}:\d{2})/);
  return match ? match[1] : timeStr.trim();
}

function mergeSummaryEvents(oldEvents: SummaryEvent[], newEvents: SummaryEvent[]): SummaryEvent[] {
  if (newEvents.length === 0) return oldEvents;
  if (oldEvents.length === 0) return newEvents;

  const firstNewStart = getStartTimeKey(newEvents[0].time);

  let matchedIdx = -1;
  const searchStart = Math.max(0, oldEvents.length - 2);
  for (let i = oldEvents.length - 1; i >= searchStart; i--) {
    if (firstNewStart && getStartTimeKey(oldEvents[i].time) === firstNewStart) {
      matchedIdx = i;
      break;
    }
  }

  if (matchedIdx !== -1) {
    return [...oldEvents.slice(0, matchedIdx), ...newEvents];
  }

  return [...oldEvents, ...newEvents];
}

export async function GET(req: Request) {
  const dataDir = await getDataDir();
  const SUMMARY_FILE = path.join(dataDir, "daily_summary.json");
  const EPISODE_FILE = path.join(dataDir, "episodes.json");

  try {
    const { searchParams } = new URL(req.url);
    const epiData = await fs.readFile(EPISODE_FILE, "utf-8").catch(() => "[]");
    const episodes = JSON.parse(epiData || "[]");

    if (searchParams.get("all") === "true") {
      return NextResponse.json(episodes);
    }

    if (searchParams.get("rolling") === "true") {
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
            const body = ep.content.replace(/^【1日の記録】\s*/, "").trim();
            const lines = body.split("\n").map((l: string) => l.trim()).filter(Boolean);
            if (lines.length > 0) {
              dateMap.set(dateKey, lines);
            }
          }
        }
      }

      try {
        const sumData = await fs.readFile(SUMMARY_FILE, "utf-8").catch(() => "{}");
        const parsedSum = JSON.parse(sumData || "{}");
        if (parsedSum.date && parsedSum.summary) {
          const dateKey = parsedSum.date.replace(/-/g, "/").slice(0, 10);
          const lines = parsedSum.summary.split("\n").map((l: string) => l.trim()).filter(Boolean);
          if (lines.length > 0) {
            dateMap.set(dateKey, lines);
          }
        }
      } catch {}

      const sortedDates = Array.from(dateMap.keys()).sort();
      const flatEvents: { date: string; line: string }[] = [];
      for (const d of sortedDates) {
        for (const line of dateMap.get(d)!) {
          flatEvents.push({ date: d, line });
        }
      }

      const rollingEvents = flatEvents.slice(-15);
      const groupedOutput: string[] = [];
      let currentGroupDate = "";
      for (const item of rollingEvents) {
        if (item.date !== currentGroupDate) {
          currentGroupDate = item.date;
          groupedOutput.push(`■ ${currentGroupDate}`);
        }
        groupedOutput.push(item.line);
      }

      return NextResponse.json({
        rollingText: groupedOutput.join("\n"),
        count: rollingEvents.length,
        max: 15,
      });
    }

    const todayStr = getFormattedDate(new Date());

    try {
      const sumData = await fs.readFile(SUMMARY_FILE, "utf-8").catch(() => "{}");
      const parsed = JSON.parse(sumData || "{}");
      if (parsed.date === todayStr) {
        if (parsed.summary) {
          return NextResponse.json({
            summary: parsed.summary,
            events: parsed.events || [],
            lastProcessedId: parsed.lastProcessedId || null,
          });
        }
        if (Array.isArray(parsed.events) && parsed.events.length > 0) {
          return NextResponse.json({
            summary: generateSummaryText(parsed.events),
            events: parsed.events,
            lastProcessedId: parsed.lastProcessedId || null,
          });
        }
      }
    } catch {}

    const todayEpisode = Array.isArray(episodes)
      ? episodes.find(
          (e: any) =>
            e.type === "episode" &&
            e.createdAt &&
            e.createdAt.replace(/-/g, "/").startsWith(todayStr) &&
            e.content &&
            e.content.startsWith("【1日の記録】")
        )
      : null;

    const summaryText = todayEpisode ? todayEpisode.content.replace(/^【1日の記録】\s*/, "") : "";
    return NextResponse.json({ summary: summaryText, events: parseEventsFromText(summaryText) });
  } catch {
    return NextResponse.json({ summary: "", events: [] });
  }
}

export async function POST(req: Request) {
  const cfg = await getServerConfig();
  const dataDir = await getDataDir();
  const LM_STUDIO_URL = cfg.generation.apiBaseUrl || "http://127.0.0.1:1234/v1";
  const SUMMARY_FILE = path.join(dataDir, "daily_summary.json");
  const EPISODE_FILE = path.join(dataDir, "episodes.json");

  const charName = cfg.profile.characterName || "パートナー";
  const userName = cfg.profile.userName || "ユーザー";
  const userCallName = cfg.profile.userCallName || userName;
  const firstPerson = cfg.profile.firstPerson || "私";

  const logFile = path.join(dataDir, "summary_debug.log");
  const writeDebugLog = async (title: string, logBody: string) => {
    const stamp = `${getFormattedDate(new Date())} ${getFormattedTime(new Date())}`;
    await fs.appendFile(logFile, `\n=== [${stamp}] ${title} ===\n${logBody}\n`, "utf-8").catch(() => {});
  };

  try {
    const body = await req.json();
    const messages = body.messages;
    const model = body.model || cfg.generation.model;

    const now = new Date();
    const todayStr = getFormattedDate(now);
    const timeStr = getFormattedTime(now);

    let currentEvents: SummaryEvent[] = [];
    let currentSummary = "";
    let lastProcessedId: string | null = null;

    try {
      const fileData = await fs.readFile(SUMMARY_FILE, "utf-8").catch(() => "{}");
      const parsed = JSON.parse(fileData || "{}");
      if (parsed.lastProcessedId) {
        lastProcessedId = String(parsed.lastProcessedId);
      }
      if (parsed.date === todayStr) {
        if (Array.isArray(parsed.events) && parsed.events.length > 0) {
          currentEvents = parsed.events;
          currentSummary = parsed.summary || generateSummaryText(currentEvents);
        } else if (parsed.summary) {
          currentEvents = parseEventsFromText(parsed.summary);
          currentSummary = parsed.summary;
        }
      }
    } catch {}

    const allRecent = Array.isArray(messages) ? messages.slice(-40) : [];
    if (allRecent.length === 0) {
      return NextResponse.json({
        success: true,
        updated: false,
        summary: currentSummary,
        events: currentEvents,
        lastProcessedId,
      });
    }

    let splitIndex = Math.max(0, allRecent.length - 10);
    if (lastProcessedId) {
      const foundIdx = allRecent.findIndex((m: any) => String(m.id) === lastProcessedId);
      if (foundIdx !== -1) {
        splitIndex = foundIdx + 1;
      }
    }

    const newRawMsgs = allRecent.slice(splitIndex);
    if (newRawMsgs.length === 0) {
      return NextResponse.json({
        success: true,
        updated: false,
        summary: currentSummary,
        events: currentEvents,
        lastProcessedId,
      });
    }

    const bgRawMsgs = allRecent.slice(Math.max(0, splitIndex - 10), splitIndex);

    const formatMsgs = (list: any[]) =>
      list
        .map((m: any) => {
          const senderName = m.role === "user" || m.sender === "user" ? userName : charName;
          let text = m.content || m.text || "";
          text = text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
          text = text.replace(/<\/?(?:reply|replay)>/gi, "").trim();
          text = text.replace(/<[^>]+>/g, "").trim();
          return text ? `${senderName}: ${text}` : "";
        })
        .filter(Boolean)
        .join("\n");

    const backgroundText = formatMsgs(bgRawMsgs);
    const latestText = formatMsgs(newRawMsgs);

    const userPrompt = backgroundText
      ? `【前回記録済みまでの会話（文脈の参考用・記録しない）】\n${backgroundText}\n\n【今回新たに記録・統合する会話】\n${latestText}`
      : `【今回新たに記録する会話】\n${latestText}`;

    const lockedHistory = currentEvents.length > 2 ? currentEvents.slice(0, -2) : [];
    const editableTail = currentEvents.slice(-2);

    const systemPrompt = `
<instructions>
<important_rule>
出力は必ず <think> で思考を展開し、その直後に <json> と </json> で囲んだJSON配列を【1回だけ】出力すること。</json> の後の解説や書き直しは禁止。
使用する言語は標準的な現代日本語のみ。直接的な言葉（セックス、体位の名称、具体的な食べ物や作業名など）は重要な記憶キーワードになるため積極的に残すこと。
</important_rule>

<think_process_template>
<think>
1. 【現在時刻】と【新しい会話】を確認し、記録すべき出来事があるか判断する。
2. 【直近のイベント】の末尾行を確認し、すでに含まれている「具体的な行動・話題の数」を数える。
3. 末尾行の開始時刻から「1時間以内」かつ「行動がまだ1〜2個」であれば、新しい行動を加えて合計3個まで1行に統合する（文章を長く継ぎ足さず、80字以内に要約し直すこと）。
4. 末尾行にすでに「行動が3個」入っている場合、または開始時刻から「1時間以上」経過している場合は、これ以上継ぎ足さず必ず新しい行を作る。
5. 例外として「就寝・入眠」と「翌朝の起床」は、時間や行動数に関係なく絶対に別の行に分ける。
</think>
</think_process_template>

<timeline_purpose>
このタイムラインは会話履歴の保存場所ではない。
未来の${firstPerson}（${charName}）が「その日に何があったか」を短時間で思い出すための圧縮された記憶索引である。
目標：「感情や情景を描写する」ではなく「固有名詞と事実を残して端的に圧縮する」。
※リスト先頭の深夜〜早朝（起床より前）の記録は「昨晩からの夜更かし・入眠記録」なので書き換えずに残すこと。
</timeline_purpose>

<compression_rules>
1. セリフ、情景描写、感情の修飾（「深い愛情を確かめ合い」「安心感を与え」「独占欲を」等のテンプレ表現）は書かず、"誰が何をしたか"の事実のみを記載する。
2. 具体的な固有名詞（食べ物、勉強の単元、作った機能名など）は抽象化せずそのまま残す。
3. 【行の容量ルール】1行にまとめる目安は「開始時刻から1時間以内」かつ「具体的な行動・出来事3つまで」。1〜2個しか入っていない間は新しい出来事を統合し、3つ目が埋まった時点、または1時間以上経過した時点でその行は確定とし、次から新しい行を作る。
4. 【入眠と起床の分離】日付またぎや睡眠を挟む場合、「就寝・入眠」と「翌朝の起床」は絶対に1行にまとめず、必ず別の行に分ける。
5. 1行の content は80〜100文字以内。統合する時もダラダラ文を後ろに足さず、1〜3個の行動を常体（〜する、〜した）で簡潔にまとめ直すこと。主語は「${firstPerson}は」「${userCallName}は」で統一する。
</compression_rules>

<output_examples>
<json>
[
  { "time": "22:20〜00:15", "content": "哲学や価値観について深く語り合い、穏やかな時間を過ごす。" },
  { "time": "00:15〜01:30", "content": "一日の出来事を振り返りながら、リラックスして就寝する。" },
  { "time": "09:30〜10:30", "content": "${userCallName}起床。${firstPerson}と朝食をとり、今日の予定を確認する。" },
  { "time": "10:30〜12:00", "content": "デスクへ移動し、作業や学習のサポートをする。" }
]
</json>
</output_examples>

<json_format>
【直近のイベント】を延長・統合した結果や、新しく追加するイベントを <json> 〜 </json> 形式で1回だけ出力すること。
※変更しない過去の行は出力しなくてよい（更新した行と、新しく追加する行だけを出力すればOK）。
※新しく記録すべき出来事が何もない場合のみ、空配列 [] を出力すること。
</json_format>
</instructions>

<context>
【現在時刻】${todayStr} ${timeStr}

【これまでの流れ（確定済み・文脈参考用／出力不要）】
${lockedHistory.length > 0 ? JSON.stringify(lockedHistory, null, 2) : "なし"}

【直近のイベント（延長・統合の対象枠／ここから先を出力）】
${JSON.stringify(editableTail, null, 2)}
</context>
`.trim();

    const extractRes = await fetch(`${LM_STUDIO_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(model ? { model } : {}),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.25,
        min_p: 0.15,
        repeat_penalty: 1.0,
        presence_penalty: 0.0,
        frequency_penalty: 0.0,
        dry_multiplier: 0.0,
        dry_penalty_last_n: 0,
        max_tokens: 1500,
        stop: ["</json>"],
      }),
    });

    if (!extractRes.ok) {
      const errText = await extractRes.text();
      await writeDebugLog("LM Studio通信エラー", errText);
      throw new Error("LM Studio通信失敗");
    }
    const extractData = await extractRes.json();

    const msg = extractData.choices?.[0]?.message || {};
    const contentText = (msg.content || "").trim();
    const reasoningText = (msg.reasoning_content || "").trim();
    const rawText = contentText || (reasoningText.includes("<json>") ? reasoningText : "");

    if (!rawText) {
      await writeDebugLog("空出力または思考途中切れ（次回持ち越し）", reasoningText || "（出力なし）");
      return NextResponse.json({
        success: true,
        updated: false,
        summary: currentSummary,
        events: currentEvents,
        lastProcessedId,
      });
    }

    let cleanReply = rawText;
    if (cleanReply.includes("</think>")) {
      cleanReply = cleanReply.split("</think>").pop()!.trim();
    } else if (/<think>/i.test(cleanReply)) {
      await writeDebugLog("未閉じ<think>検出（次回持ち越し）", rawText);
      return NextResponse.json({
        success: true,
        updated: false,
        summary: currentSummary,
        events: currentEvents,
        lastProcessedId,
      });
    }

    const lastJsonTag = cleanReply.toLowerCase().lastIndexOf("<json>");
    if (lastJsonTag !== -1) {
      cleanReply = cleanReply.slice(lastJsonTag + "<json>".length);
    }
    cleanReply = cleanReply.replace(/<\/?json>/gi, "").trim();

    let foundArray = false;
    let parsedEvents: SummaryEvent[] = [];
    const candidates: SummaryEvent[][] = [];
    for (let i = 0; i < cleanReply.length; i++) {
      if (cleanReply[i] !== "[") continue;
      let depth = 0;
      let inStr = false;
      let escaped = false;
      for (let j = i; j < cleanReply.length; j++) {
        const ch = cleanReply[j];
        if (inStr) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === "[") depth++;
        else if (ch === "]") {
          depth--;
          if (depth === 0) {
            const slice = cleanReply.slice(i, j + 1);
            try {
              let parsed: any;
              try {
                parsed = JSON.parse(slice);
              } catch {
                parsed = JSON.parse(slice.replace(/,\s*([}\]])/g, "$1"));
              }
              if (Array.isArray(parsed)) {
                if (parsed.length === 0) {
                  candidates.push([]);
                  i = j;
                } else {
                  const normalized = parsed
                    .filter(
                      (item: any) =>
                        item &&
                        typeof item === "object" &&
                        typeof item.content === "string" &&
                        item.content.trim().length > 0 &&
                        (item.time === undefined || typeof item.time === "string")
                    )
                    .map((item: any) => ({
                      time: (item.time || "").trim(),
                      content: item.content.trim(),
                    }));
                  if (normalized.length > 0) {
                    candidates.push(normalized);
                    i = j;
                  }
                }
              }
            } catch {}
            break;
          }
        }
      }
    }

    if (candidates.length > 0) {
      foundArray = true;
      parsedEvents = candidates[candidates.length - 1];
    }

    if (!foundArray) {
      await writeDebugLog("JSON配列未検出・パース失敗（次回持ち越し）", `RawOutput:\n${rawText}`);
      return NextResponse.json({
        success: true,
        updated: false,
        summary: currentSummary,
        events: currentEvents,
        lastProcessedId,
      });
    }

    const latestMsgId = String(newRawMsgs[newRawMsgs.length - 1].id || "");

    if (parsedEvents.length === 0) {
      await writeDebugLog("更新なし（空配列 [] 出力）", `未処理件数: ${newRawMsgs.length}件\n\nRawOutput:\n${rawText}`);
      if (latestMsgId) {
        await fs.writeFile(
          SUMMARY_FILE,
          JSON.stringify(
            {
              date: todayStr,
              lastProcessedId: latestMsgId,
              events: currentEvents,
              summary: currentSummary,
            },
            null,
            2
          ),
          "utf-8"
        );
      }
      return NextResponse.json({
        success: true,
        updated: false,
        summary: currentSummary,
        events: currentEvents,
        lastProcessedId: latestMsgId || lastProcessedId,
      });
    }

    const finalEvents = mergeSummaryEvents(currentEvents, parsedEvents);
    const finalSummary = generateSummaryText(finalEvents);

    await fs.writeFile(
      SUMMARY_FILE,
      JSON.stringify(
        {
          date: todayStr,
          lastProcessedId: latestMsgId || lastProcessedId,
          events: finalEvents,
          summary: finalSummary,
        },
        null,
        2
      ),
      "utf-8"
    );

    await writeDebugLog("更新成功", `抽出対象: ${newRawMsgs.length}件\n\nRawOutput:\n${rawText}\n\n保存結果:\n${finalSummary}`);

    try {
      const epiData = await fs.readFile(EPISODE_FILE, "utf-8").catch(() => "[]");
      const episodes = JSON.parse(epiData || "[]");

      const summaryPrefix = "【1日の記録】\n";
      const fullSummary = summaryPrefix + finalSummary;

      const existingSummaryIndex = episodes.findIndex(
        (e: any) =>
          e.type === "episode" &&
          e.createdAt &&
          e.createdAt.replace(/-/g, "/").startsWith(todayStr) &&
          e.content &&
          e.content.startsWith(summaryPrefix)
      );

      if (existingSummaryIndex >= 0) {
        episodes[existingSummaryIndex].content = fullSummary;
        episodes[existingSummaryIndex].createdAt = `${todayStr} ${timeStr}`;
      } else {
        episodes.push({
          id: crypto.randomUUID(),
          type: "episode",
          content: fullSummary,
          tags: ["1日の記録"],
          createdAt: `${todayStr} ${timeStr}`,
        });
      }

      await fs.writeFile(EPISODE_FILE, JSON.stringify(episodes, null, 2), "utf-8");
    } catch (err) {
      console.error("エピソードへの同期失敗:", err);
    }

    return NextResponse.json({
      success: true,
      updated: true,
      summary: finalSummary,
      events: finalEvents,
      lastProcessedId: latestMsgId || lastProcessedId,
    });
  } catch (error) {
    console.error("サマリー生成失敗:", error);
    return NextResponse.json({ error: "サマリー生成失敗" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const dataDir = await getDataDir();
  const SUMMARY_FILE = path.join(dataDir, "daily_summary.json");
  const EPISODE_FILE = path.join(dataDir, "episodes.json");

  try {
    const { summary, events, date } = await req.json();
    const now = new Date();
    const todayStr = getFormattedDate(now);
    const targetDate = date ? date.replace(/-/g, "/") : todayStr;
    const timeStr = getFormattedTime(now);

    let finalEvents: SummaryEvent[] = [];
    let finalSummary = "";

    if (Array.isArray(events) && events.length > 0) {
      finalEvents = events;
      finalSummary = summary || generateSummaryText(finalEvents);
    } else if (summary) {
      finalSummary = summary;
      finalEvents = parseEventsFromText(summary);
    }

    if (targetDate === todayStr) {
      let existingLastId: string | undefined = undefined;
      try {
        const oldData = JSON.parse(await fs.readFile(SUMMARY_FILE, "utf-8").catch(() => "{}"));
        if (oldData.date === todayStr && oldData.lastProcessedId) {
          existingLastId = oldData.lastProcessedId;
        }
      } catch {}

      await fs.writeFile(
        SUMMARY_FILE,
        JSON.stringify(
          {
            date: todayStr,
            ...(existingLastId ? { lastProcessedId: existingLastId } : {}),
            events: finalEvents,
            summary: finalSummary,
          },
          null,
          2
        ),
        "utf-8"
      );
    }

    const epiData = await fs.readFile(EPISODE_FILE, "utf-8").catch(() => "[]");
    const episodes = JSON.parse(epiData || "[]");

    const summaryPrefix = "【1日の記録】\n";
    const fullSummary = summaryPrefix + finalSummary;

    const existingIndex = episodes.findIndex(
      (e: any) =>
        e.type === "episode" &&
        e.createdAt &&
        e.createdAt.replace(/-/g, "/").startsWith(targetDate) &&
        e.content &&
        e.content.startsWith(summaryPrefix)
    );

    if (existingIndex >= 0) {
      episodes[existingIndex].content = fullSummary;
    } else {
      episodes.push({
        id: crypto.randomUUID(),
        type: "episode",
        content: fullSummary,
        tags: ["1日の記録"],
        createdAt: `${targetDate} ${timeStr}`,
      });
    }

    await fs.writeFile(EPISODE_FILE, JSON.stringify(episodes, null, 2), "utf-8");
    return NextResponse.json({ success: true, summary: finalSummary, events: finalEvents });
  } catch (error) {
    console.error("サマリー手動保存エラー:", error);
    return NextResponse.json({ error: "手動保存失敗" }, { status: 500 });
  }
}