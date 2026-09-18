import { describe, expect, it } from "vitest";
import { labelBoxes, textWidthMm } from "./labelRender";

describe("labelBoxes", () => {
  it("reserves space for the icon and QR code", () => {
    const boxes = labelBoxes({
      title: "M3 × 20",
      subtitle: "ISO 4762",
      icon: "socket",
      qr: "https://example.com",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.icon).toBeDefined();
    expect(boxes.qr).toBeDefined();
    expect(boxes.title.x).toBeGreaterThan(boxes.icon!.x);
    expect(boxes.qr!.x).toBeGreaterThan(boxes.title.x);
    expect(boxes.detail?.x).toBe(boxes.title.x);
  });

  it("shrinks type so a tapping-screw title including length stays on the label", () => {
    const title = "ST4.8 × 20";
    const boxes = labelBoxes({
      title,
      subtitle: "DIN 7976",
      icon: "tapping",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.title.x + boxes.title.width).toBeLessThanOrEqual(35);
    expect(textWidthMm(title, boxes.title.size, true)).toBeLessThanOrEqual(
      boxes.title.width + 0.15,
    );
    expect(boxes.title.size).toBeGreaterThan(3.5);
    expect(boxes.title.size).toBeLessThanOrEqual(12 * 0.38 + 0.05);
  });

  it("keeps a short socket title from crowding out the hardware icon", () => {
    const boxes = labelBoxes({
      title: "M3 × 20mm",
      subtitle: "DIN 912",
      icon: "socket",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.title.size).toBeGreaterThan(4);
    expect(boxes.title.size).toBeLessThanOrEqual(12 * 0.38 + 0.05);
    expect(boxes.icon!.width).toBeGreaterThanOrEqual(10);
  });

  it("uses leftover width so a tapping title still fills the label", () => {
    const title = "ST4.8 × 20";
    const boxes = labelBoxes({
      title,
      subtitle: "DIN 7976",
      icon: "tapping",
      widthMm: 35,
      heightMm: 12,
    });
    const usedRight = boxes.title.x + textWidthMm(title, boxes.title.size, true);
    expect(usedRight).toBeGreaterThan(35 - boxes.pad - 0.8);
    expect(usedRight).toBeLessThanOrEqual(35 - boxes.pad + 0.25);
  });
});
