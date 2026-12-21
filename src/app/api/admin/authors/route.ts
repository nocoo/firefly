import { getDb } from "@/lib/db";
import { jsonResponse, errorResponse, withApi } from "@/lib/api";
import { createHuman, getHumanByEmail, getHumanBySlug, listHumans } from "@/data/entities/human";
import { parseIdentityFields, parseAuthorExtras } from "@/app/api/_lib/identity";

export const GET = withApi(async () => jsonResponse({ authors: await listHumans(getDb()) }), {
  auth: "session",
});

export const POST = withApi(
  async (request) => {
    const body = (await request.json()) as Record<string, unknown>;
    const identity = parseIdentityFields(body, "create");
    if (!identity.ok) return errorResponse(identity.error, 400);
    const extras = parseAuthorExtras(body, false);
    if (!extras.ok) return errorResponse(extras.error, 400);

    const db = getDb();
    const email = extras.email ?? null;
    if (await getHumanBySlug(db, identity.slug)) {
      return errorResponse("An author with this slug already exists", 400);
    }
    if (email && (await getHumanByEmail(db, email))) {
      return errorResponse("An author with this email already exists", 400);
    }

    const author = await createHuman(db, {
      name: identity.name,
      slug: identity.slug,
      description: identity.description,
      email,
      profilePublic: extras.profilePublic ?? false,
    });
    return jsonResponse({ author }, 201);
  },
  {
    auth: "session",
    onError: (err) =>
      err instanceof Error && err.message.includes("UNIQUE constraint")
        ? errorResponse("Author slug or email already in use", 400)
        : null,
  },
);
