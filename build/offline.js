import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Generate a cache manifest from this build's actual output, including lazy chunks.
export function offlineShell() {
  return {
    name: "lifeos-offline-shell",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const assets = Object.keys(bundle).filter(
          (path) => !path.endsWith(".map"),
        );
        const publicFiles = ["icon.svg", "manifest.json"];
        const urls = [...assets, ...publicFiles].map((path) => "/" + path);
        const hash = createHash("sha256");
        for (const file of assets) {
          const entry = bundle[file];
          hash
            .update(file)
            .update(entry.type === "chunk" ? entry.code : entry.source);
        }
        for (const file of publicFiles)
          hash.update(
            readFileSync(new URL("../public/" + file, import.meta.url)),
          );
        const template = readFileSync(
          new URL("./service-worker.template.js", import.meta.url),
          "utf8",
        );
        const version = hash.update(template).digest("hex").slice(0, 16);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: template
            .replace("__LIFEOS_VERSION__", version)
            .replace('"__LIFEOS_ASSETS__"', JSON.stringify(urls)),
        });
      },
    },
  };
}
