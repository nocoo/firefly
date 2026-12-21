import { getHumanById, updateHumanAvatarVersion } from "@/data/entities/human";
import { getHumanAvatarR2Key, getHumanAvatarUrl, HUMAN_AVATAR_SIZES } from "@/lib/r2-assets";
import { buildAvatarUrlMap, createSquareImageHandlers } from "@/app/api/_lib/square-image";

export const { POST, DELETE } = createSquareImageHandlers({
  auth: "session",
  logLabel: "Human avatar",
  sizes: HUMAN_AVATAR_SIZES,
  minSize: 256,
  format: "jpeg",
  emptyDeleteMessage: "No avatar to remove",
  notFoundName: "Author",
  loadEntity: (db, { id }: { id: string }) => getHumanById(db, id),
  hasVersion: (_db, human) => !!human.avatar_version,
  getR2Key: (human, version, size) => getHumanAvatarR2Key(human.id, version, size),
  saveVersion: (db, human, version) => updateHumanAvatarVersion(db, human.id, version),
  buildPostResponse: (human, version) => ({
    version,
    urls: buildAvatarUrlMap(HUMAN_AVATAR_SIZES, (s) => getHumanAvatarUrl(human.id, version, s)),
  }),
});
