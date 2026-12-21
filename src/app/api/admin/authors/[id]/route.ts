import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, notFoundResponse, withApi } from "@/lib/api";
import {
  deleteHuman,
  getHumanByEmail,
  getHumanById,
  getHumanBySlug,
  updateHuman,
  type UpdateHumanInput,
} from "@/data/entities/human";
import { updateDefaultHumanId } from "@/data/settings";
import { parseIdentityFields, parseAuthorExtras } from "@/app/api/_lib/identity";

type Params = { id: string };

export const GET = withApi<Params>(
  async (_req, { params }) => {
    const author = await getHumanById(getDb(), (await params).id);
    return author ? jsonResponse({ author }) : notFoundResponse("Author");
  },
  { auth: "session" },
);

export const PATCH = withApi<Params>(
  async (request, { params }) => {
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    const db = getDb();
    const existing = await getHumanById(db, id);
    if (!existing) return notFoundResponse("Author");

    const identity = parseIdentityFields(body, "update");
    if (!identity.ok) return errorResponse(identity.error, 400);
    const extras = parseAuthorExtras(body, true);
    if (!extras.ok) return errorResponse(extras.error, 400);

    if (identity.patch.slug !== undefined && identity.patch.slug !== existing.slug) {
      if (await getHumanBySlug(db, identity.patch.slug)) {
        return errorResponse("An author with this slug already exists", 400);
      }
    }
    if (extras.email) {
      const conflicting = await getHumanByEmail(db, extras.email);
      if (conflicting && conflicting.id !== id) {
        return errorResponse("An author with this email already exists", 400);
      }
    }

    const input: UpdateHumanInput = {
      ...identity.patch,
      ...(extras.email !== undefined && { email: extras.email }),
      ...(extras.profilePublic !== undefined && { profilePublic: extras.profilePublic }),
    };
    const updated = await updateHuman(db, id, input);
    if (!updated) return notFoundResponse("Author");
    if (extras.isDefault) await updateDefaultHumanId(db, id);
    return jsonResponse({ author: updated });
  },
  {
    auth: "session",
    onError: (err) => {
      if (!(err instanceof Error)) return null;
      if (err.message.includes("UNIQUE constraint")) {
        return errorResponse("Author slug or email already in use", 400);
      }
      return err.message === "Default human not found" ? errorResponse(err.message, 400) : null;
    },
  },
);

export const DELETE = withApi<Params>(
  async (_req, { params }) => {
    const result = await deleteHuman(getDb(), (await params).id);
    if (!result.success) {
      if (result.reason === "has_posts") {
        return errorResponse(
          `Cannot delete author: ${result.postCount} post(s) still reference this author.`,
          409,
        );
      }
      if (result.reason === "is_default")
        return errorResponse("Cannot delete the default author", 409);
      if (result.reason === "last_human")
        return errorResponse("Cannot delete the last author", 409);
      return notFoundResponse("Author");
    }
    return jsonResponse({ success: true });
  },
  { auth: "session" },
);
