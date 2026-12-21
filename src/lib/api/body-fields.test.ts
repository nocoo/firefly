import { describe, expect, it } from "bun:test";
import { BodyFieldTypeError, readOptionalBodyString } from "./body-fields";

describe("readOptionalBodyString", () => {
  it.each([
    [{ podcastUrl: null }, null],
    [{ podcast_url: null }, null],
    [{}, undefined],
    [{ podcastUrl: "https://his.fm/episodes/a/b" }, "https://his.fm/episodes/a/b"],
    [{ podcast_url: "https://his.fm/episodes/a/b" }, "https://his.fm/episodes/a/b"],
  ])("reads %j -> %j", (body, expected) => {
    expect(readOptionalBodyString(body, "podcastUrl", "podcast_url")).toBe(expected);
  });

  it.each([{ podcastUrl: 1 }, { podcast_url: false }, { podcast_url: [] }])(
    "throws BodyFieldTypeError for %j",
    (body) => {
      expect(() => readOptionalBodyString(body, "podcastUrl", "podcast_url")).toThrow(
        BodyFieldTypeError,
      );
    },
  );
});
