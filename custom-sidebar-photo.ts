import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import type { QuartzTransformerPlugin } from "./quartz/plugins/types"

import { slugifyFilePath } from "@quartz-community/utils"
import type { FilePath } from "./quartz/util/path"

// Keep the original portrait after a rename. An explicit sidebar.jpg wins.
const portrait = "fdbe2976a7b3da4b7fd985c4b8b4443a40a70a2158e6a05718c3edd8598a9584"
export const CustomSidebarPhoto: QuartzTransformerPlugin = () => ({
  name: "CustomSidebarPhoto",
  externalResources({ argv, cfg }) {
    const dir = join(argv.directory, "p-images")
    if (!existsSync(dir)) return {}
    const name = existsSync(join(dir, "sidebar.jpg")) ? "sidebar.jpg" :
      readdirSync(dir).sort().find(file => /\.jpe?g$/i.test(file) &&
        createHash("sha256").update(readFileSync(join(dir, file))).digest("hex") === portrait)
    if (!name) return {}
    const imagePath = "p-images/" + name
    const version = createHash("sha256")
      .update(readFileSync(join(argv.directory, imagePath)))
      .digest("hex").slice(0, 12)
    const basePath = new URL(`https://${cfg.configuration.baseUrl}`).pathname.replace(/\/$/, "")
    const src = `${basePath}/${slugifyFilePath(imagePath as FilePath)}?v=${version}`
    return {
      css: [{ inline: true, content: `
        .sidebar.left .sidebar-photo {
          width: 100%;
          max-width: 100%;
          margin: 0;
          flex: 0 0 auto;
        }
        .sidebar.left .sidebar-photo img {
          display: block;
          width: 100%;
          height: auto;
          aspect-ratio: 1;
          object-fit: cover;
        }
        @media (max-width: 800px) {
          .sidebar.left .sidebar-photo { display: none; }
        }
      ` }],
      js: [{
        contentType: "inline",
        loadTime: "afterDOMReady",
        spaPreserve: true,
        script: `(() => {
          function showSidebarPhoto() {
            const explorer = document.querySelector(".sidebar.left .explorer");
            if (!explorer || document.querySelector(".sidebar.left .sidebar-photo")) return;
            const frame = document.createElement("figure");
            frame.className = "sidebar-photo";
            const image = document.createElement("img");
            image.src = ${JSON.stringify(src)};
            image.alt = "舘野光洋の写真";
            image.width = 180;
            image.height = 180;
            image.loading = "lazy";
            frame.appendChild(image);
            const anchor = document.querySelector(".sidebar.left .graph") || explorer;
            anchor.insertAdjacentElement("afterend", frame);
          }
          showSidebarPhoto();
          document.addEventListener("nav", showSidebarPhoto);
        })();`,
      }],
    }
  },
})
