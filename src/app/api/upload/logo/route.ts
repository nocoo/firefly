import { getLogoR2Key, LOGO_SIZES } from "@/lib/r2-assets";
import { getSiteSettings, updateSiteLogoVersion } from "@/data/settings";
import { createSquareImageHandlers } from "@/app/api/_lib/square-image";

export const { POST, DELETE } = createSquareImageHandlers({
  logLabel: "Logo",
  sizes: LOGO_SIZES,
  format: "png",
  emptyDeleteMessage: "No logo to remove",
  hasVersion: async (db) => !!(await getSiteSettings(db)).siteLogoVersion,
  getR2Key: (_e, version, size) => getLogoR2Key(version, size),
  saveVersion: (db, _e, version) => updateSiteLogoVersion(db, version),
  buildPostResponse: (_e, version, uploads) => ({ version, sizes: uploads }),
});
