import { describe, expect, it } from "vitest";
import { fillFontSize, labelBoxes, textWidthMm } from "./labelRender";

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
  });

  it("keeps a short socket title from crowding out the hardware icon", () => {
    const boxes = labelBoxes({
      title: "M3",
      subtitle: "DIN 912",
      icon: "socket",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.title.size).toBeGreaterThan(4);
    expect(boxes.icon!.width).toBeGreaterThan(8);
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

  it("puts the note on a line below the subtitle", () => {
    const boxes = labelBoxes({
      title: "4.7 kΩ",
      subtitle: "1/4W · ±5%",
      note: "Metal film",
      icon: "axial",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.detail).toBeDefined();
    expect(boxes.note).toBeDefined();
    expect(boxes.note!.y).toBeGreaterThan(boxes.detail!.y);
    expect(boxes.note!.x).toBe(boxes.title.x);
  });

  it("enlarges title and subtitle to fill the label height when there is no note", () => {
    const twoLine = labelBoxes({
      title: "4.7 kΩ",
      subtitle: "1/4W · ±5%",
      icon: "axial",
      widthMm: 35,
      heightMm: 12,
    });
    const threeLine = labelBoxes({
      title: "4.7 kΩ",
      subtitle: "1/4W · ±5%",
      note: "Metal film",
      icon: "axial",
      widthMm: 35,
      heightMm: 12,
    });
    expect(twoLine.note).toBeUndefined();
    expect(twoLine.title.size).toBeGreaterThan(threeLine.title.size);
    expect(twoLine.detail!.size).toBeGreaterThan(threeLine.detail!.size);
    expect(twoLine.detail!.y).toBeGreaterThan(twoLine.title.y);
    expect(twoLine.detail!.y).toBeGreaterThan(12 * 0.7);
  });

  it("sizes the icon to one third of a 1u label when there is no QR", () => {
    const boxes = labelBoxes({
      title: "M3",
      subtitle: "DIN 912",
      icon: "socket",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.icon!.width).toBeCloseTo(35 / 3, 1);
  });

  it("sizes the icon to a quarter of a 1u label when a QR is present", () => {
    const boxes = labelBoxes({
      title: "M3",
      subtitle: "DIN 912",
      icon: "socket",
      qr: "https://example.com",
      widthMm: 35,
      heightMm: 12,
    });
    expect(boxes.icon!.width).toBeCloseTo(35 * 0.25, 1);
  });

  it("grows the icon on a wider label while keeping the same share", () => {
    const oneU = labelBoxes({
      title: "M3",
      subtitle: "DIN 912",
      icon: "socket",
      widthMm: 35,
      heightMm: 12,
    });
    const twoU = labelBoxes({
      title: "M3",
      subtitle: "DIN 912",
      icon: "socket",
      widthMm: 77,
      heightMm: 12,
    });
    expect(twoU.icon!.width).toBeGreaterThan(oneU.icon!.width);
    expect(twoU.icon!.width).toBeLessThanOrEqual(77 / 3 + 0.05);
  });

  it("keeps the icon share and shrinks type when a long subtitle overflows", () => {
    const subtitle = "0603 · 1/10W · ±0.1%";
    const long = labelBoxes({
      title: "10 kΩ",
      subtitle,
      icon: "0603",
      widthMm: 35,
      heightMm: 12,
    });
    expect(long.icon!.width).toBeCloseTo(35 / 3, 1);
    expect(textWidthMm(subtitle, long.detail!.size)).toBeLessThanOrEqual(
      long.detail!.width + 0.15,
    );
    const squeezed = fillFontSize(subtitle, long.detail!.width * 0.55, 12, 1.2);
    expect(long.detail!.size).toBeGreaterThan(squeezed + 0.05);
  });
});
