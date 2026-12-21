export type CreateIdentityResult =
  | { ok: true; name: string; slug: string; description: string | null }
  | { ok: false; error: string };

export interface IdentityPatch {
  name?: string;
  slug?: string;
  description?: string | null;
}

export type UpdateIdentityResult =
  { ok: true; patch: IdentityPatch } | { ok: false; error: string };

export function parseIdentityFields(
  body: Record<string, unknown>,
  mode: "create",
): CreateIdentityResult;
export function parseIdentityFields(
  body: Record<string, unknown>,
  mode: "update",
): UpdateIdentityResult;
export function parseIdentityFields(
  body: Record<string, unknown>,
  mode: "create" | "update",
): CreateIdentityResult | UpdateIdentityResult {
  const isCreate = mode === "create";
  if ((isCreate || body.name !== undefined) && typeof body.name !== "string") {
    return { ok: false, error: "name must be a string" };
  }
  if ((isCreate || body.slug !== undefined) && typeof body.slug !== "string") {
    return { ok: false, error: "slug must be a string" };
  }
  if (
    body.description !== undefined &&
    body.description !== null &&
    typeof body.description !== "string"
  ) {
    return { ok: false, error: "description must be a string or null" };
  }

  const name = typeof body.name === "string" ? body.name.trim() : undefined;
  const slug = typeof body.slug === "string" ? body.slug.trim() : undefined;

  if (isCreate) {
    if (!name) return { ok: false, error: "name is required" };
    if (!slug) return { ok: false, error: "slug is required" };
    const description =
      typeof body.description === "string" && body.description ? body.description.trim() : null;
    return { ok: true, name, slug, description };
  }

  if (name === "") return { ok: false, error: "name cannot be empty" };
  if (slug === "") return { ok: false, error: "slug cannot be empty" };
  const patch: IdentityPatch = {};
  if (name !== undefined) patch.name = name;
  if (slug !== undefined) patch.slug = slug;
  if (body.description !== undefined) {
    patch.description = body.description === null ? null : (body.description as string).trim();
  }
  return { ok: true, patch };
}

export function parseAuthorExtras(body: Record<string, unknown>, allowDefault: boolean) {
  if (body.email !== undefined && body.email !== null && typeof body.email !== "string") {
    return { ok: false as const, error: "email must be a string or null" };
  }
  if (
    body.profile_public !== undefined &&
    typeof body.profile_public !== "boolean" &&
    body.profile_public !== 0 &&
    body.profile_public !== 1
  ) {
    return { ok: false as const, error: "profile_public must be a boolean" };
  }
  if (allowDefault && body.is_default !== undefined && typeof body.is_default !== "boolean") {
    return { ok: false as const, error: "is_default must be a boolean" };
  }
  return {
    ok: true as const,
    email: body.email as string | null | undefined,
    profilePublic:
      body.profile_public !== undefined
        ? body.profile_public === true || body.profile_public === 1
        : undefined,
    isDefault: body.is_default === true,
  };
}
