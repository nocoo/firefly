export function getAllowedEmails(): string[] {
  return (process.env.AUTH_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isEmailAllowed(email: string): boolean {
  const allowed = getAllowedEmails();
  return allowed.length > 0 && allowed.includes(email.toLowerCase());
}

export function isE2EMode(): boolean {
  return process.env.E2E_SKIP_AUTH === "true" && process.env.E2E_TEST_RUNNER === "true";
}
