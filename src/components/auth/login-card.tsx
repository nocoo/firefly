"use client";

import { ThemeToggle } from "@nocoo/basalt";
import { ProjectLinks } from "@nocoo/basalt/components/app-header";
import { LoadingScreen } from "@nocoo/basalt/components/loading-screen";
import { LoginBadge, LoginProviderButton, LoginScreen } from "@nocoo/basalt/components/login-badge";
import { ThemeProvider as BasaltThemeProvider } from "@nocoo/basalt/providers/theme";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { resolveCallbackUrl } from "@/lib/safe-callback";
import { APP_VERSION } from "@/lib/version";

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
          <ProjectLinks github="nocoo/firefly" hexly="firefly" name="Firefly" />
          <ThemeToggle />
        </>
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
        status="Google OAuth"
      >
        <LoginProviderButton provider="google" variant="secondary" onClick={handleGoogleLogin}>
          使用 Google 登录
        </LoginProviderButton>
      </LoginBadge>
    </LoginScreen>
  );
}

// ── Exported component with Suspense for useSearchParams ──

export function LoginCard({ logoUrl }: { logoUrl: string | null }) {
  return (
    <BasaltThemeProvider defaultTheme="system">
      <Suspense
        fallback={
          <LoadingScreen
            label="加载中"
            mark={<img src="/logo-24.png" alt="" width={24} height={24} />}
          />
        }
      >
        <LoginContent logoUrl={logoUrl} />
      </Suspense>
    </BasaltThemeProvider>
  );
}
