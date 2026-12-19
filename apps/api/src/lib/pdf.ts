import { extractText, getDocumentProxy } from "unpdf";

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Extract plain text from a PDF buffer using `unpdf` (a serverless-friendly
 * pdf.js wrapper, no native deps). Pages are joined with double newlines so
 * the downstream chunker can break on paragraph boundaries.
 */
export async function extractPdfText(buffer: Buffer): Promise<string> {
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error(
      `PDF is ${(buffer.length / 1024 / 1024).toFixed(1)} MB; max is ${MAX_PDF_BYTES / 1024 / 1024} MB.`,
    );
  }
  const uint8 = new Uint8Array(buffer);
  const pdf = await getDocumentProxy(uint8);
  const { text } = await extractText(pdf, { mergePages: true });
  const merged = Array.isArray(text) ? text.join("\n\n") : text;
  return merged.replace(/\u0000/g, "").trim();
}
