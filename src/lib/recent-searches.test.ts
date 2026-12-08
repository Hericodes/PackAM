import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_RECENT_SEARCHES, addRecentSearch, parseRecentSearches } from "./recent-searches";

test("recent searches: newest first, no repeats in any case, capped", () => {
  assert.deepEqual(addRecentSearch(["pen", "rice"], "  Rice "), ["Rice", "pen"]);
  assert.deepEqual(addRecentSearch(["pen"], "a"), ["pen"], "one letter is not a search");
  const many = Array.from({ length: 10 }, (_, i) => `item ${i}`).reduce((list, query) => addRecentSearch(list, query), [] as string[]);
  assert.equal(many.length, MAX_RECENT_SEARCHES);
  assert.equal(many[0], "item 9");
});

test("stored data that is missing, broken or the wrong shape reads as empty", () => {
  assert.deepEqual(parseRecentSearches(null), []);
  assert.deepEqual(parseRecentSearches("{oops"), []);
  assert.deepEqual(parseRecentSearches('{"a":1}'), []);
  assert.deepEqual(parseRecentSearches('["pen", 3, "", "biro"]'), ["pen", "biro"]);
});
