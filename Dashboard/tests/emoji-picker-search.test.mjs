import assert from "node:assert/strict";
import test from "node:test";
import { bare, isEmojiBareMatch, searchEmojis } from "../components/reui/emoji-picker-search.ts";

const emoji = (id, label, tags = [], shortcodes = [], value = "") => ({
  id,
  label,
  tags,
  shortcodes,
  emoji: value,
  category: "smileys",
  version: 1,
});

test("emoji search ranks exact names first and keeps source order for ties", () => {
  const data = [
    emoji("prefix", "smile broadly"),
    emoji("exact-first", "smile"),
    emoji("exact-second", "smile"),
    emoji("keyword", "face", ["smile"]),
  ];

  assert.deepEqual(
    searchEmojis(data, "smile").map(({ id }) => id),
    ["exact-first", "exact-second", "prefix", "keyword"],
  );
});

test("emoji search reuses extended-query candidates without changing stable tie order", () => {
  const data = [
    emoji("broad", "face broadly", [], ["cat"]),
    emoji("exact", "cat person", [], ["face"]),
  ];

  searchEmojis(data, "face");
  const incremental = searchEmojis(data, "face cat").map(({ id }) => id);
  const fullScan = searchEmojis(data.slice(), "face cat").map(({ id }) => id);

  assert.deepEqual(incremental, ["broad", "exact"]);
  assert.deepEqual(incremental, fullScan);
});

test("emoji search requires every query term and ignores shortcode colons", () => {
  const data = [
    emoji("red-heart", "red heart", [], ["heart"], "❤️"),
    emoji("red-face", "red face"),
    emoji("blue-heart", "blue heart"),
  ];

  assert.deepEqual(
    searchEmojis(data, "red heart").map(({ id }) => id),
    ["red-heart"],
  );
  assert.deepEqual(
    searchEmojis(data, ":heart:").map(({ id }) => id),
    ["red-heart", "blue-heart"],
  );
});

test("emoji search matches exact Unicode and toned variants without VS16", () => {
  const thumbsUp = {
    ...emoji("thumbsup", "thumbs up", [], ["+1"], "👍️"),
    skins: ["👍🏻️", "👍🏼️", "👍🏽️", "👍🏾️", "👍🏿️"],
  };

  assert.equal(bare("👍️"), "👍");
  assert.equal(isEmojiBareMatch(thumbsUp, "👍🏽"), true);
  assert.deepEqual(
    searchEmojis([thumbsUp], "👍🏽").map(({ id }) => id),
    ["thumbsup"],
  );
});

test("emoji search honors a result limit after stable ranking", () => {
  const data = [
    emoji("prefix", "smile broadly"),
    emoji("first", "smile"),
    emoji("second", "smile"),
  ];

  assert.deepEqual(
    searchEmojis(data, "smile", { limit: 2 }).map(({ id }) => id),
    ["first", "second"],
  );
  assert.deepEqual(searchEmojis(data, "smile", { limit: 0 }), []);
});
