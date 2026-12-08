// CUSTOM(btw): turn encoded clipboard images into the existing file upload input.
import type { AttachmentMetadata } from "@/attachments/types";
import type { SelectedFile } from "@/attachments/selected-file";

export function pastedImagesToFiles(
  metadata: readonly AttachmentMetadata[],
  images: readonly { data: string; mimeType: string }[],
): SelectedFile[] {
  if (metadata.length !== images.length) throw new Error("Failed to encode pasted images.");
  return images.map((image, index) => {
    const extension =
      image.mimeType === "image/jpeg" ? "jpg" : image.mimeType.split("/")[1] || "png";
    const fileName = metadata[index]?.fileName || `pasted-image-${index + 1}.${extension}`;
    return {
      fileName,
      mimeType: image.mimeType,
      async readBytes() {
        return Uint8Array.from(atob(image.data), (character) => character.charCodeAt(0));
      },
    };
  });
}
