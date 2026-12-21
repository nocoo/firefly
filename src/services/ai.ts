import { isValidProvider, resolveAiConfig, type AiProvider, type SdkType } from "@nocoo/next-ai";
import { createAiModel } from "@nocoo/next-ai/server";
import { generateText } from "ai";
import { getDb } from "@/lib/db";
import { getAiSettings } from "@/data/ai-settings";

export { isValidProvider, resolveAiConfig, type AiProvider, type SdkType };

export const EXCERPT_PROMPT = `你是这篇文章的作者，用中文写一段摘要。

这段摘要会同时用于 meta description（搜索引擎结果展示）和文章页摘要区。

规则：
- 3 到 4 句话，100 到 150 字
- 第一句点出文章主题或痛点，让搜索引擎和读者一眼抓住关键词
- 接下来用第一人称（我）传递写这篇文章的缘由或态度，唤起共鸣
- 绝对不要剧透核心观点、拆解论点、罗列要点
- 不要用"本文探讨了""作者认为""笔者""这篇文章将"这类套话
- 不要用 markdown 格式，不要加引号包裹，输出纯文本`;

export const UNFURL_PROMPT = `你是一个收藏者，正在为书签写标题和描述。

规则：
- 标题：不超过 50 个字，写出项目或文章的名字，不要带网站名后缀
- 描述：不超过 150 个字，用一句话说明它是什么、有什么价值
- 如果原始内容是英文，把标题和描述翻译成中文
- 如果原始内容已经是中文，保持原样
- 用第一人称视角，像在告诉朋友「这个链接值得收藏」
- 不要用"本文""该文""笔者"这类套话
- 只输出 JSON，不要输出其他内容：{"title":"...","description":"..."}`;

async function getConfiguredModel() {
  const settings = await getAiSettings(getDb());
  if (!settings.provider || !settings.apiKey) return null;
  return createAiModel(
    resolveAiConfig({
      provider: settings.provider,
      apiKey: settings.apiKey,
      model: settings.model,
      ...(settings.baseURL ? { baseURL: settings.baseURL } : {}),
      ...(settings.sdkType ? { sdkType: settings.sdkType as SdkType } : {}),
      ...(settings.authType ? { authType: settings.authType } : {}),
    }),
  );
}

export async function generateExcerpt(title: string, content: string): Promise<string> {
  const model = await getConfiguredModel();
  if (!model) throw new Error("AI not configured");
  const { text } = await generateText({
    model,
    prompt: `${EXCERPT_PROMPT}\n\n标题：${title}\n\n正文：\n${content}`,
    maxOutputTokens: 1024,
  });
  return text.trim();
}

export async function summarizeUnfurl(
  ogTitle: string | null,
  ogDescription: string | null,
  bodyText: string,
): Promise<{ title: string; description: string } | null> {
  try {
    const model = await getConfiguredModel();
    if (!model) return null;

    const parts = [
      ogTitle && `OG Title: ${ogTitle}`,
      ogDescription && `OG Description: ${ogDescription}`,
      bodyText && `Page Content:\n${bodyText}`,
    ].filter(Boolean);
    if (parts.length === 0) return null;

    const { text } = await generateText({
      model,
      prompt: `${UNFURL_PROMPT}\n\n${parts.join("\n\n")}`,
      maxOutputTokens: 1024,
    });
    const match = text.trim().match(/\{[\s\S]*?\}/);
    if (!match) return null;

    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
    const description = typeof parsed.description === "string" ? parsed.description.trim() : "";
    return title ? { title, description } : null;
  } catch (err) {
    console.warn("[summarizeUnfurl] AI enhancement failed:", err);
    return null;
  }
}
