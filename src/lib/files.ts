/** Shared by the browser and the server. Vercel refuses requests over 4.5 MB, so files stay below that. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
export const FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.docx";
export const FILE_HINT = "PDF, Word (.docx), JPG, PNG or WebP, up to 4 MB.";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Reads the type from the content, because the name and type a browser sends can be anything. */
export function detectType(bytes: Uint8Array, fileName: string): string | null {
    const starts = (signature: number[], from = 0) => signature.every((byte, index) => bytes[from + index] === byte);
    if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
    if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
    if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
    if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
    if (starts([0x50, 0x4b, 0x03, 0x04]) && /\.docx$/i.test(fileName)) return DOCX;
    return null;
}

/** Keeps the original name, whatever language it is in, without letting it break the header. */
export const downloadHeader = (fileName: string) => {
    const encoded = encodeURIComponent(fileName.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return `attachment; filename="${fileName.replace(/[^\x20-\x7e]|["\\%]/g, "_")}"; filename*=UTF-8''${encoded}`;
};

const endings: Record<string, RegExp> = { "application/pdf": /\.pdf$/i, "image/jpeg": /\.jpe?g$/i, "image/png": /\.png$/i, "image/webp": /\.webp$/i, [DOCX]: /\.docx$/i };
const ending: Record<string, string> = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", [DOCX]: ".docx" };

/**
 * A name that is safe to open after downloading. The ending always matches what the file is, or a "PDF" called
 * report.html would run as a web page. Characters that reverse text are removed, because they can disguise the ending.
 */
export const safeFileName = (name: string, mimeType: string) => {
    const plain = name.replace(/\p{Cc}|[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "").trim() || "document";
    return endings[mimeType].test(plain) ? plain.slice(-200) : plain.slice(0, 190) + ending[mimeType];
};

export const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
