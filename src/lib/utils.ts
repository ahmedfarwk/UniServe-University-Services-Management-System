import { createCn } from "cn/config";

/**
 * Class merging that knows UniServe's type scale. Without this, `text-body` is
 * mistaken for a colour and silently removes `text-white` from the same element.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        { text: ["caption", "small", "body", "section", "title", "title-lg", "display", "micro"] },
      ],
      rounded: [{ rounded: ["control", "button", "panel", "feature"] }],
      shadow: [{ shadow: ["float"] }],
    },
  },
});
