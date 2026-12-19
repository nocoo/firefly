import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "bun:test";

let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
}));

vi.mock("next-auth/react", () => ({
  signIn: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));

import { APP_VERSION } from "@/lib/version";
import { LoginCard } from "./login-card";

describe("LoginCard", () => {
  beforeEach(() => {
    mockSearchParams = new URLSearchParams();
  });

  it("renders Basalt LoginScreen and LoginBadge with Firefly branding and default logo", () => {
    const html = renderToStaticMarkup(createElement(LoginCard, { logoUrl: null }));

    expect(html).toContain('data-slot="login-screen"');
    expect(html).toContain('data-slot="login-badge"');
    expect(html).toContain("Firefly");
    expect(html).toContain("BLOG");
    expect(html).toContain(`ID v${APP_VERSION}`);
    expect(html).toContain('src="/logo-24.png"');
    expect(html).toContain('src="/logo-80.png"');
    expect(html).toContain("欢迎回来");
    expect(html).toContain("登录以管理您的博客");
    expect(html).toContain("使用 Google 登录");
    expect(html).not.toContain("仅限管理员 · 授权邮箱");
    expect(html).not.toContain("安全认证");
    expect(html).not.toContain("login-screen-footer");
    expect(html).toContain("Google OAuth");
    expect(html).toContain("https://github.com/nocoo/firefly");
    expect(html).toContain("https://hexly.ai/projects/firefly");
    expect(html).not.toContain('role="alert"');
  });

  it("renders custom logoUrl when provided", () => {
    const html = renderToStaticMarkup(
      createElement(LoginCard, { logoUrl: "https://cdn.example.com/logo-80.png" }),
    );

    expect(html).toContain('src="https://cdn.example.com/logo-80.png"');
  });

  it("renders access denied error when error=AccessDenied", () => {
    mockSearchParams = new URLSearchParams("error=AccessDenied");
    const html = renderToStaticMarkup(createElement(LoginCard, { logoUrl: null }));

    expect(html).toContain('role="alert"');
    expect(html).toContain("您的账户未被授权访问此应用程序。");
  });

  it("renders generic error for other error codes", () => {
    mockSearchParams = new URLSearchParams("error=OAuthCallback");
    const html = renderToStaticMarkup(createElement(LoginCard, { logoUrl: null }));

    expect(html).toContain('role="alert"');
    expect(html).toContain("登录失败，请重试。");
  });
});
