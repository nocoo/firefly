import { getAiAgentById, updateAvatarVersion } from "@/data/entities/ai-agent";
import { getAgentAvatarR2Key, getAgentAvatarUrl, AVATAR_SIZES } from "@/lib/r2-assets";
import { buildAvatarUrlMap, createSquareImageHandlers } from "@/app/api/_lib/square-image";

export const { POST, DELETE } = createSquareImageHandlers({
  auth: "session",
  logLabel: "Avatar",
  sizes: AVATAR_SIZES,
  minSize: 256,
  format: "jpeg",
  emptyDeleteMessage: "No avatar to remove",
  notFoundName: "Agent",
  loadEntity: (db, { id }: { id: string }) => getAiAgentById(db, id),
  hasVersion: (_db, agent) => !!agent.avatar_version,
  getR2Key: (agent, version, size) => getAgentAvatarR2Key(agent.id, version, size),
  saveVersion: (db, agent, version) => updateAvatarVersion(db, agent.id, version),
  buildPostResponse: (agent, version) => ({
    version,
    urls: buildAvatarUrlMap(AVATAR_SIZES, (s) => getAgentAvatarUrl(agent.id, version, s)),
  }),
});
