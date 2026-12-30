/** Resolve the authenticated organization's signed image for a local PDF download. */
export async function documentLogo(url: string | null | undefined): Promise<string | undefined> {
  if (!url) return undefined;
  const response = await fetch(url, { credentials: "omit" });
  if (!response.ok) throw new Error("Company logo could not be loaded. Retry before downloading.");
  const blob = await response.blob();
  if (!blob.type.startsWith("image/") || blob.size > 2 * 1024 * 1024) throw new Error("Invalid company logo.");
  const image = new Image();
  const objectUrl = URL.createObjectURL(blob);
  try {
    image.src = objectUrl;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Invalid company logo dimensions.");
    const scale = Math.min(1, 700 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Logo rendering unavailable.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally { URL.revokeObjectURL(objectUrl); }
}
