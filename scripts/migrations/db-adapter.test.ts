import { describe, expect, it } from "bun:test";
import { splitSqlStatements } from "./db-adapter";

describe("splitSqlStatements", () => {
  it.each([
    [
      "simple statements",
      "CREATE TABLE a (id INT); CREATE TABLE b (id INT);",
      ["CREATE TABLE a (id INT)", "CREATE TABLE b (id INT)"],
    ],
    [
      "trailing statement without semicolon",
      "INSERT INTO a VALUES (1)",
      ["INSERT INTO a VALUES (1)"],
    ],
    [
      "semicolons inside single quotes",
      "INSERT INTO a (name) VALUES ('hello; world'); SELECT 1;",
      ["INSERT INTO a (name) VALUES ('hello; world')", "SELECT 1"],
    ],
    [
      "escaped single quotes",
      "INSERT INTO a (val) VALUES ('it''s; fine'); SELECT 2;",
      ["INSERT INTO a (val) VALUES ('it''s; fine')", "SELECT 2"],
    ],
    [
      "semicolons inside double-quoted identifiers",
      'SELECT "col;name" FROM t; SELECT 1;',
      ['SELECT "col;name" FROM t', "SELECT 1"],
    ],
    [
      "-- line comments",
      "-- comment; not a split\nCREATE TABLE a (id INT);\n-- another;\nSELECT 1;",
      ["CREATE TABLE a (id INT)", "SELECT 1"],
    ],
    [
      "/* block comments */",
      "/* semi; in comment */ CREATE TABLE a (id INT); /* more; */ SELECT 1;",
      ["CREATE TABLE a (id INT)", "SELECT 1"],
    ],
    [
      "mixed quotes, comments, and statements",
      "\n-- Migration 017\nINSERT INTO config (key, val) VALUES ('delim', ';'); /* note: semicolons */\nCREATE TABLE \"test;table\" (id TEXT);\n",
      [
        "INSERT INTO config (key, val) VALUES ('delim', ';')",
        'CREATE TABLE "test;table" (id TEXT)',
      ],
    ],
    ["empty input", "", []],
    ["whitespace input", "   \n  ", []],
    ["comment-only input", "-- just a comment\n/* and a block */", []],
  ])("handles %s", (_label, sql, expected) => {
    expect(splitSqlStatements(sql)).toEqual(expected);
  });
});
