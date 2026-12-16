import { MandalaIndex } from "./custom-mandala-index"
import { CustomPageTitle } from "./custom-page-title"
import { JapaneseOgImages } from "./custom-japanese-og"
import { CustomArticleTags } from "./custom-article-tags"
import { CustomSiteFooter } from "./custom-site-footer"
import { CustomContactForm } from "./custom-contact-form"
import { CustomSiteLinks } from "./custom-site-links"
import { CustomSiteHeader } from "./custom-site-header"
import { CustomSidebarMenu } from "./custom-sidebar-menu"
import { CustomFolderIcons } from "./custom-folder-icons"
import { CustomSidebarPhoto } from "./custom-sidebar-photo"
import { CustomDateFormat } from "./custom-date-format"
import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"

const config = await loadQuartzConfig()
config.plugins.emitters = config.plugins.emitters.map(plugin =>
  plugin.name === "CustomOgImages" ? JapaneseOgImages() : plugin,
)
config.plugins.transformers.push(CustomPageTitle(), CustomDateFormat(), CustomSidebarPhoto(), CustomFolderIcons(), CustomSidebarMenu(), CustomSiteHeader(), CustomSiteLinks(), MandalaIndex(), CustomContactForm(), CustomSiteFooter(), CustomArticleTags())
export default config
export const layout = await loadQuartzLayout()
