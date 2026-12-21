import { api } from "./client";

describe("GET /api/authors/profile", () => {
  it("returns empty payload for unknown email and non-public default human", async () => {
    const unknown = await api.get("/api/authors/profile?email=nobody@example.com");
    expect(unknown.res.status).toBe(200);
    expect(unknown.data).toEqual({ name: null, avatar: null });

    const { data: list } = await api.get("/api/admin/authors");
    const def = list.authors.find((a: { is_default: number }) => a.is_default === 1);
    expect(def).toBeTruthy();
    expect(def.profile_public).toBe(0);

    const email = encodeURIComponent(def.email ?? "missing@example.com");
    const res = await api.get(`/api/authors/profile?email=${email}`);
    expect(res.res.status).toBe(200);
    expect(res.data).toEqual({ name: null, avatar: null });
  });
});
