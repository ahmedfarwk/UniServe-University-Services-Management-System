import { describe, expect, test } from "vitest";

import { COMMENT_MAX, validateComment } from "@/features/comments/comment-input";

describe("comment text (design §5: 1 to 1,000 characters)", () => {
  test("keeps the student's words and line breaks, trimming only the ends of lines", () => {
    expect(validateComment("  First line   \r\n\r\nSecond line\n")).toEqual({
      ok: true,
      value: "First line\n\nSecond line",
    });
  });

  test("an empty or blank comment is refused", () => {
    for (const blank of ["", "   ", "\n\n\t", "\u200b\u200b"]) {
      expect(validateComment(blank)).toEqual({
        ok: false,
        error: "Write a comment before posting it.",
      });
    }
  });

  test("allows exactly 1,000 characters, counting emoji and accents as one each", () => {
    expect(validateComment("é".repeat(COMMENT_MAX)).ok).toBe(true);
    expect(validateComment("👍".repeat(COMMENT_MAX)).ok).toBe(true);
    expect(validateComment("a".repeat(COMMENT_MAX + 1))).toEqual({
      ok: false,
      error: "Keep the comment to 1,000 characters or fewer.",
    });
  });

  test("removes invisible and direction-changing characters that could disguise text", () => {
    expect(validateComment("pay\u202eattention\u200b here")).toEqual({
      ok: true,
      value: "payattention here",
    });
  });

  test("a single character is a comment", () => {
    expect(validateComment("?")).toEqual({ ok: true, value: "?" });
  });
});
