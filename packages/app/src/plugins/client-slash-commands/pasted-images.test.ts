import { describe, expect, it } from "vitest";
import { pastedImagesToFiles } from "./pasted-images";

describe("pastedImagesToFiles", () => {
  it("decodes bytes and names images without a filename", async () => {
    const metadata = [
      {
        id: "1",
        mimeType: "image/png",
        storageType: "native-file" as const,
        storageKey: "x",
        createdAt: 0,
      },
    ];
    const [file] = pastedImagesToFiles(metadata, [{ data: "AAH//w==", mimeType: "image/png" }]);
    expect(file?.fileName).toBe("pasted-image-1.png");
    expect(file?.mimeType).toBe("image/png");
    expect(await file?.readBytes()).toEqual(new Uint8Array([0, 1, 255, 255]));
    expect(() => pastedImagesToFiles(metadata, [])).toThrow();
  });
});
