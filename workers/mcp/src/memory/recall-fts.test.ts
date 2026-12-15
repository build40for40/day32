import { describe, expect, it } from "vitest";
import { withSql } from "../testing";
import type { RecallDocument } from "./documents";
import { indexDocument, matchExpression, queryTerms, replaceIndex, searchFts, syncDocument } from "./recall-fts";

const page = (key: string, text: string, ref = key): RecallDocument => ({ source: "page", key, ref, text });
const keys = (sql: SqlStorage) => sql.exec<{ key: string }>("SELECT key FROM recall_index ORDER BY key").toArray().map((row) => row.key);

describe("queryTerms", () => {
  it("keeps distinct lowercased words of three or more characters, at most eight", () => {
    expect(queryTerms("Fake fake a to ÉTÉ 42 123 x?y")).toEqual(["fake", "été", "123"]);
    expect(queryTerms("one two three four five six seven eight nine ten")).toHaveLength(8);
  });
});

describe("syncDocument and replaceIndex", () => {
  it("replaces a row's document, removes it with null and can swap the whole index", async () => {
    const result = await withSql((sql) => {
      replaceIndex(sql, []);
      indexDocument(sql, page("fake-a.md", "Fake walrus"));
      indexDocument(sql, page("fake-a.md", "Fake otter"));
      indexDocument(sql, page("fake-b.md", "Fake heron"));
      const afterWrites = { keys: keys(sql), walrus: searchFts(sql, "walrus", 6).length, otter: searchFts(sql, "otter", 6).length };
      syncDocument(sql, "page", "fake-b.md", null);
      const afterDelete = keys(sql);
      replaceIndex(sql, [page("fake-c.md", "Fake badger")]);
      return { afterWrites, afterDelete, afterReplace: keys(sql) };
    });
    expect(result).toEqual({ afterWrites: { keys: ["fake-a.md", "fake-b.md"], walrus: 0, otter: 1 }, afterDelete: ["fake-a.md"], afterReplace: ["fake-c.md"] });
  });
});

describe("searchFts", () => {
  it("finds stemmed and accented forms of a word", async () => {
    const refs = await withSql((sql) => {
      replaceIndex(sql, [page("fake-walk.md", "Fake walking felt slow."), page("fake-cafe.md", "Fake notes from the café.")]);
      return ["walk", "walks", "cafe"].map((query) => searchFts(sql, query, 6).map((hit) => hit.ref));
    });
    expect(refs).toEqual([["fake-walk.md"], ["fake-walk.md"], ["fake-cafe.md"]]);
  });

  it("needs only one of the words, ranks a match in the ref above one in the text and says where the text matched", async () => {
    const hits = await withSql((sql) => {
      replaceIndex(sql, [page("fake-body.md", "Some fake words first, then the lantern."), page("fake-ref.md", "Fake text.", "Fake lantern")]);
      return searchFts(sql, "lantern submarine", 6);
    });
    expect(hits.map((hit) => [hit.ref, hit.at])).toEqual([
      ["Fake lantern", undefined],
      ["fake-body.md", "Some fake words first, then the ".length],
    ]);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it("reads anything typed as plain words, never as FTS5 syntax", async () => {
    const results = await withSql((sql) => {
      replaceIndex(sql, [page("fake.md", "Fake kettle and fake title notes")]);
      return ['"', "AND (", 'kettle" OR "x', "NEAR(kettle", "title:kettle*", "-kettle ^and", "a ?? to"].map((query) => searchFts(sql, query, 6).length);
    });
    expect(results).toEqual([0, 1, 1, 1, 1, 1, 0]);
    expect(matchExpression(["kettle", 'fake"quote'])).toBe('"kettle" OR "fake""quote"');
  });

  it("returns at most the limit asked for", async () => {
    const count = await withSql((sql) => {
      replaceIndex(sql, Array.from({ length: 9 }, (_, i) => page(`fake-${i}.md`, "Fake run")));
      return searchFts(sql, "run", 8).length;
    });
    expect(count).toBe(8);
  });
});
