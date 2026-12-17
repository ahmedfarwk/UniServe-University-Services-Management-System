import { describe, expect, test } from "vitest";

import { validateRequestInput } from "@/features/requests/request-input";
import { parseRequestListParams } from "@/features/requests/my-requests-params";

const valid = {
  title: "Projector not turning on",
  description: "The projector in Hall C2 shows no picture at all.",
  location: "",
};

describe("checking a new request", () => {
  test("a complete request passes, trimmed, with its title on one line", () => {
    const result = validateRequestInput(
      {
        ...valid,
        title: "  Projector \n  not   turning on  ",
        description: "  Line one.\nLine two here.  ",
      },
      false,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        title: "Projector not turning on",
        description: "Line one.\nLine two here.",
        location: null,
      },
    });
  });

  test("empty, short and long fields each get their own message", () => {
    const empty = validateRequestInput({ title: " ", description: "", location: "" }, true);
    expect(empty).toEqual({
      ok: false,
      fieldErrors: {
        title: "Enter a title for your request.",
        description: "Describe what you need.",
        location: "Say where the problem is, for example the building and room.",
      },
    });
    const short = validateRequestInput(
      { title: "Hi", description: "Too short", location: "" },
      false,
    );
    expect(short).toEqual({
      ok: false,
      fieldErrors: {
        title: "Write a title of at least 3 characters.",
        description: "Add a little more detail: at least 10 characters.",
      },
    });
    const long = validateRequestInput(
      { title: "t".repeat(121), description: "d".repeat(2001), location: "l".repeat(121) },
      true,
    );
    expect(long).toEqual({
      ok: false,
      fieldErrors: {
        title: "Keep the title to 120 characters or fewer.",
        description: "Keep the description to 2,000 characters or fewer.",
        location: "Keep the location to 120 characters or fewer.",
      },
    });
  });

  test("the limits themselves are allowed", () => {
    expect(
      validateRequestInput({ title: "abc", description: "d".repeat(10), location: "x" }, true).ok,
    ).toBe(true);
    expect(
      validateRequestInput(
        { title: "t".repeat(120), description: "d".repeat(2000), location: "l".repeat(120) },
        true,
      ).ok,
    ).toBe(true);
  });

  test("a location is kept only for services that ask for one", () => {
    const withLocation = validateRequestInput({ ...valid, location: "  Hall C2 " }, true);
    expect(withLocation.ok && withLocation.value.location).toBe("Hall C2");
    const ignored = validateRequestInput({ ...valid, location: "Hall C2" }, false);
    expect(ignored.ok && ignored.value.location).toBeNull();
  });

  test("direction marks and isolates that could reorder text for staff are removed", () => {
    const result = validateRequestInput(
      {
        title: "Lab\u2066 printer\u2069 jam\u061c\u180e",
        description: "\u2067Paper jams\u2068 every page.",
        location: "",
      },
      false,
    );
    expect(result.ok && result.value).toEqual({
      title: "Lab printer jam",
      description: "Paper jams every page.",
      location: null,
    });
  });

  test("invisible control characters are removed, line breaks in the description kept", () => {
    const result = validateRequestInput(
      {
        title: "Lab\u0000 printer\u200b jam",
        description: "Paper jams\r\nevery page\u0007 now.",
        location: "",
      },
      false,
    );
    expect(result.ok && result.value).toEqual({
      title: "Lab printer jam",
      description: "Paper jams\nevery page now.",
      location: null,
    });
  });
});

describe("reading the My Requests address", () => {
  test("defaults: everything, newest first, page 1", () => {
    expect(parseRequestListParams({})).toEqual({
      query: "",
      status: null,
      sort: "newest",
      page: 1,
    });
  });

  test("known values are kept, the first of repeated ones used", () => {
    expect(
      parseRequestListParams({
        q: [" wifi ", "x"],
        status: "IN_PROGRESS",
        sort: "updated",
        page: "3",
      }),
    ).toEqual({ query: "wifi", status: "IN_PROGRESS", sort: "updated", page: 3 });
  });

  test("anything unknown falls back to the default instead of failing", () => {
    expect(
      parseRequestListParams({ status: "DELETED", sort: "price", page: "-2", q: "q".repeat(300) }),
    ).toEqual({ query: "q".repeat(100), status: null, sort: "newest", page: 1 });
    for (const page of ["0", "1.5", "abc", "1e3", "99999999"]) {
      expect(parseRequestListParams({ page }).page).toBe(1);
    }
  });
});
