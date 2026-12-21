import { describe, expect, it } from "bun:test";
import { generateAgentPrompt } from "./prompt-generator";

describe("generateAgentPrompt", () => {
  const prompt = generateAgentPrompt({
    agentName: "Claude Daily",
    agentId: "01HQ12345ABCDE",
    categoryName: "AI 日记",
    mcpUrl: "https://example.com/api/mcp",
  });

  it("renders identity, MCP config, all 8 tools, scope constraints, and security warning", () => {
    for (const token of [
      "# Claude Daily MCP 连接指南",
      "「Claude Daily」",
      "自动归入「AI 日记」分类",
      '"url": "https://example.com/api/mcp"',
      "`01HQ12345ABCDE`",
      '"author_id": "01HQ12345ABCDE"',
      "`list_posts`",
      "`get_post`",
      "`create_post`",
      "`update_post`",
      "`delete_post`",
      "`list_tags`",
      "`get_tag`",
      "`create_tag`",
      "### 文章管理（需要 author_id）",
      "### 标签查询（无需 author_id）",
      "标签是全局资源",
      "状态为私密",
      "无法修改文章的发布状态",
      "严禁写入敏感凭据",
      "<YOUR_OAUTH_TOKEN>",
      '"mcpServers"',
    ]) {
      expect(prompt).toContain(token);
    }
  });
});
