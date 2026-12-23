interface ZipWriter {
  utils: {
    cfb_new: (options: { root: string }) => unknown;
    cfb_add: (zip: unknown, path: string, content: Uint8Array) => void;
  };
  write: (zip: unknown, options: { fileType: "zip"; type: "base64"; compression: boolean }) => string;
}

/** Zips files keyed by their path inside the archive. Paths must be ASCII, the writer drops other bits. */
export function buildZipBase64(files: Record<string, Uint8Array>, compression = true): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- xlsx is ~1 MB; load it only when exporting
  const { CFB } = require("xlsx") as { CFB: ZipWriter };
  const zip = CFB.utils.cfb_new({ root: "R" });
  for (const [path, content] of Object.entries(files)) {
    CFB.utils.cfb_add(zip, `/${path}`, content);
  }
  return CFB.write(zip, { fileType: "zip", type: "base64", compression });
}
