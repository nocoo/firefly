"use client";

import { LoginBadge, LoginProviderButton, LoginScreen } from "@nocoo/basalt/components/login-badge";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Github } from "@/components/icons/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { resolveCallbackUrl } from "@/lib/safe-callback";
import { APP_VERSION } from "@/lib/version";
import { HeaderTooltip, HexlyLink } from "../header-links";

function LoginContent({ logoUrl }: { logoUrl: string | null }) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const callbackUrl = resolveCallbackUrl(searchParams.get("callbackUrl"));

  const errorMessage = error
    ? error === "AccessDenied"
      ? "您的账户未被授权访问此应用程序。"
      : "登录失败，请重试。"
    : undefined;

  const handleGoogleLogin = () => {
    signIn("google", { callbackUrl });
  };

  return (
    <LoginScreen
      actions={
        <>
          <HeaderTooltip label="GitHub 仓库">
            <a
              href="https://github.com/nocoo/firefly"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub repository"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-basalt-muted-foreground hover:text-basalt-foreground hover:bg-basalt-accent transition-colors"
            >
              <Github className="h-[18px] w-[18px]" aria-hidden="true" strokeWidth={1.5} />
            </a>
          </HeaderTooltip>
          <HexlyLink />
          <ThemeToggle />
        </>
      }
      footer={
        <p>
          由{" "}
          <a
            href="https://github.com/nocoo/firefly"
            target="_blank"
            rel="noopener noreferrer"
            className="text-basalt-primary hover:text-basalt-primary/80 transition-colors"
          >
            Firefly
          </a>
        </p>
      }
    >
      <LoginBadge
        brandName="Firefly"
        brandLogo={
          <img src="/logo-24.png" alt="" width={20} height={20} className="size-5 shrink-0" />
        }
        roleLabel="BLOG"
        badgeId={`ID v${APP_VERSION}`}
        mark={
          <img
            src={logoUrl ?? "/logo-80.png"}
            alt="Firefly"
            width={80}
            height={80}
            className="size-20 object-cover"
          />
        }
        title="欢迎回来"
        subtitle="登录以管理您的博客"
        error={errorMessage}
        status="安全认证"
      >
        <LoginProviderButton provider="google" variant="secondary" onClick={handleGoogleLogin}>
          使用 Google 登录
        </LoginProviderButton>
        <p className="text-center text-basalt-xs text-basalt-muted-foreground">
          仅限管理员 · 授权邮箱
        </p>
      </LoginBadge>
    </LoginScreen>
  );
}

// ── Exported component with Suspense for useSearchParams ──

export function LoginCard({ logoUrl }: { logoUrl: string | null }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-basalt-muted-foreground">加载中...</p>
        </div>
      }
    >
      <LoginContent logoUrl={logoUrl} />
    </Suspense>
  );
}
