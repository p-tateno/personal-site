import type { QuartzTransformerPlugin } from "./quartz/plugins/types"
import type { Element } from "hast"
import { readFileSync, readdirSync } from "node:fs"
import { parse } from "yaml"
import { slugifyFilePath } from "@quartz-community/utils"
import type { FilePath } from "./quartz/util/path"
const order = [4, 5, 6, 3, 0, 7, 2, 1, 8]
function backgroundRules(color: string): string {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const ink = (luminance + 0.05) ** 2 >= 0.0525 ? "#000" : "#fff"
  return `body:has(.center > article > .markdown-preview-view > .mandala-frame > nav.mandala-index[data-mandala-bg="${color}"]) {
    --background-primary:${color}; --light:${color};
    --text-normal:${ink}; --text-muted:${ink}; --text-faint:${ink};
    --link-color:${ink}; --link-external-color:${ink};
    background-color:${color}; color:${ink};
    --dark:${ink}; --darkgray:${ink}; --gray:${ink};
    --secondary:${ink}; --tertiary:${ink};
    --highlight:transparent;
    --textHighlight:${ink === "#fff" ? "#604900" : "#ffea99"};
  }`
}

export const MandalaIndex: QuartzTransformerPlugin = () => {
  const notes = new Map<string, { mandala_title: string; [key: string]: unknown } & { TopDesign?: boolean }>()
  const backgrounds = new Map<string, string>()
  const filenames = new Map<string, string>()
  const ids = new Map<string, string>()
  for (const f of readdirSync("content", { recursive: true, encoding: "utf8" })) {
    if (!f.endsWith(".md")) continue
    const src = readFileSync("content/" + f, "utf8")
    const raw = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(src)
    const slug = slugifyFilePath(f as FilePath)
    ids.set(("[[mTateno/" + f.slice(0, -3) + "]]").normalize("NFC"), slug)
    filenames.set(slug, f.split("/").pop()!.slice(0, -3))
    if (!raw || !/^mandala_title:/m.test(raw[1])) continue
    const meta = parse(raw[1])
    notes.set(slug, meta)
    const color = meta.mandala_background_color
    if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) backgrounds.set(slug, color.toLowerCase())
  }
  // A placement can override the destination's own center photo.
  // Legacy placements keep the previous center-first precedence.
  function placement(source: Record<string, unknown>, key: string, target: string) {
    const path = source[key + "_image"]
    if (typeof path !== "string" || !/^attachments\/mandala-[0-9a-f]{64}\.jpg$/.test(path)) return ""
    if (notes.get(target)?.mandala_0_image && typeof source[key + "_full"] !== "boolean" && !source[key + "_hidden"]) return ""
    return (source[key + "_full"] === true ? "full:" : "center:") + path
  }
  // Resolve only published references. A unique image also works on direct entry.
  const incoming = new Map<string, Set<string>>()
  for (const source of notes.values()) {
    for (let slot = 1; slot <= 8; slot++) {
      const key = "mandala_" + slot
      if (source[key + "_type"] !== "reference") continue
      const target = ids.get(String(source[key]).normalize("NFC"))
      if (!target || target === "index") continue
      const images = incoming.get(target) ?? new Set<string>()
      images.add(placement(source, key, target))
      incoming.set(target, images)
    }
  }
  return {
    name: "MandalaIndex",
    externalResources: () => ({
      js: [
        {
          contentType: "inline",
          loadTime: "beforeDOMReady",
          spaPreserve: true,
          // Start before first paint on cross-document navigations. The
          // DOMContentLoaded path also covers browsers without pagereveal.
          script: `(() => {
     let initialized = false
     const ua = window.navigator?.userAgent || ''
     const safari = /Version[/][0-9.]+.*Safari[/]/.test(ua) &&
       !/(Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android)/.test(ua)
     let simpleMotion = false
     function capture(event, phase) {
       const vt = event.viewTransition
       if (!vt) return
       if (simpleMotion) { vt.skipTransition(); return }
       const target = document.querySelector('nav.mandala-index[data-window-motion], nav.mandala-index > [data-window-motion]')
       if (!target || target.dataset.windowMotion !== phase ||
           matchMedia('(prefers-reduced-motion: reduce)').matches) {
         vt.skipTransition()
         return
       }
       const stage = target.dataset.mosaicStage
       // Land the departing tile on a transparent stand-in outside the grid.
       // All nine real tiles stay in one stationary incoming snapshot.
       let landing = target
       const root = document.documentElement
       if (stage === 'fade') {
         const rect = target.getBoundingClientRect()
         landing = document.createElement('div')
         Object.assign(landing.style, {
           position:'fixed', pointerEvents:'none', background:'transparent',
           left:rect.left+'px', top:rect.top+'px', width:rect.width+'px', height:rect.height+'px'
         })
         document.body.append(landing)
       }
       if (landing) landing.style.viewTransitionName = 'mandala-window'
       delete target.dataset.windowMotion
       const fading = stage === 'fade' || stage === 'fade-gather'
       const surround = fading || stage === 'spread' || stage === 'gather' ? target.parentElement : null
       if (surround) surround.style.viewTransitionName = fading ? 'mandala-dissolve' : 'mandala-surround'
       if (phase === 'enter' && stage) root.dataset.mosaicStage = stage
       delete target.dataset.mosaicStage
       const clear = () => {
         landing?.style.removeProperty('view-transition-name')
         if (landing && landing !== target) landing.remove()
         if (surround) surround.style.removeProperty('view-transition-name')
         delete root.dataset.mosaicStage
       }
       vt.finished.then(clear,clear)
     }
     window.addEventListener('pageswap', event => capture(event,'exit'))
     let revealed = false
     window.addEventListener('pagereveal', event => {
       revealed = true
       setup(!!event.viewTransition)
       capture(event,'enter')
     })
     document.addEventListener('DOMContentLoaded', () => setup(false), {once:true})
     function setup(native) {
       if (initialized) return
       const grid = document.querySelector('nav.mandala-index')
       if (!grid || grid.children.length !== 9) return
       initialized = true
       const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches
       const cellAt = slot => grid.querySelector('[data-slot="' + slot + '"]')
       // Compare motion modes in separate tabs without changing the public layout.
       const modes = ['direct','center','fade']
       const requested = new URL(location.href).searchParams.get('motion')
       let mode = modes.includes(requested) ? requested : null
       try {
         if (mode) sessionStorage.setItem('mandala:motion',mode)
         else mode = sessionStorage.getItem('mandala:motion')
       } catch {}
       const effect = modes.includes(mode) ? mode : 'fade'
       function comparisonLink(link) {
         if (!modes.includes(mode)) return
         const url = new URL(link.href, location.href)
         url.searchParams.set('motion',effect)
         link.href = url.href
       }
       const staged = effect !== 'direct'
       const fade = effect === 'fade'
       simpleMotion = safari && fade
       const mosaic = () => grid.dataset.mosaic === 'true'
       const focus = () => mosaic() && !staged ? grid : cellAt('0')
       let arrival
       const frame = grid.closest('.mandala-frame') || grid
       const band = grid.closest('.mandala-band')
       if (band) grid.closest('.center')?.querySelector(':scope > .page-header')?.prepend(band)
       const meta = grid.closest('.center')?.querySelector(':scope > .page-header .content-meta')
       const titleCell = grid.querySelector('a[data-slot="0"]')
       if (meta && titleCell) {
         const heading = document.createElement('h1')
         heading.className = 'mandala-article-title'
         heading.textContent = titleCell.firstChild.textContent
         ;(band || frame).after(heading, meta)
       }
       const key = 'mandala:next'
       const canonical = href => new URL(href,location.href).pathname.replace(/[/]$/, '') || '/'
       try {
         const next = JSON.parse(sessionStorage.getItem(key) || 'null')
         sessionStorage.removeItem(key)
         if (next && canonical(next.to) === canonical(location.href) && next.from === document.referrer &&
             new URL(next.from).origin === location.origin &&
             history.length > 1 && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
           arrival = next.motion
           history.replaceState({...history.state, mandalaPhoto:next.photo, mandalaTrail:next.trail,
             mandalaSlot:next.slot}, '')
         }
       } catch {}
       const home = {path:'/', title:grid.dataset.homeTitle || 'mTateno'}
       const local = path => typeof path === 'string' && path.startsWith('/') &&
         !path.startsWith('//') && new URL(path,location.href).origin === location.origin
       let trail = [home]
       try {
         const saved = history.state?.mandalaTrail
         if (Array.isArray(saved) && saved.every(step => local(step.path) && typeof step.title === 'string'))
           trail = saved.slice()
       } catch {}
       const current = {path:location.pathname, title:grid.querySelector('[data-slot="0"] .mandala-label').textContent,
                        photo:history.state?.mandalaPhoto, slot:history.state?.mandalaSlot}
       const seen = trail.findIndex(step => canonical(step.path) === canonical(current.path))
       if (seen >= 0) trail.length = seen
       trail.push(current)
       if (!titleCell) trail = [home]
       try { history.replaceState({...history.state, mandalaTrail:trail}, '') } catch {}
       function remember(a, steps, photo, slot, motion) {
         try {
           sessionStorage.setItem(key, JSON.stringify({from:location.href,to:a.href,photo,trail:steps,slot,motion}))
         } catch {}
       }
       if (titleCell) {
         const nav = document.createElement('nav')
         nav.className = 'mandala-trail'
         nav.setAttribute('aria-label','マンダラのパンくず')
         const visible = trail.length > 4 ? [0,-1,trail.length-2,trail.length-1] : trail.map((_,i)=>i)
         for (const index of visible) {
           if (nav.childElementCount) {
             const divider = document.createElement('span')
             divider.textContent = '›'
             divider.setAttribute('aria-hidden','true')
             nav.append(divider)
           }
           const link = index >= 0 && index < trail.length-1
           const item = document.createElement(link ? 'a' : 'span')
           item.textContent = index < 0 ? '…' : trail[index].title
           if (link) {
             item.href = trail[index].path
             comparisonLink(item)
             item.addEventListener('click', event => {
               if (!event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                 remember(item,trail.slice(0,index),trail[index].photo,trail[index].slot)
             })
           } else if (index >= 0) item.setAttribute('aria-current','page')
           nav.append(item)
         }
         ;(band || frame).before(nav)
       }
       const center = titleCell
       const parentStep = trail[trail.length - 2] || home
       if (center) {
         const token = current.photo && center.dataset.incoming?.split(' ').includes(current.photo)
           ? current.photo : center.dataset.defaultFull ? 'full:' + center.dataset.defaultFull : ''
         if (token &&
             /^(full|center):attachments[/]mandala-[a-f0-9]{64}[.]jpg$/.test(token)) {
           const [mode, path] = token.split(':')
           grid.dataset.mosaic = String(mode === 'full')
           Array.from(grid.children).forEach((cell, tile) => {
             if (mode === 'center' && cell !== center) return
             cell.dataset.photo = 'true'
             cell.style.setProperty('--cell-photo', 'url(/' + path + ')')
             cell.style.backgroundSize = mode === 'full' ? '300% 300%' : 'cover'
             cell.style.backgroundPosition = mode === 'full' ? (tile % 3 * 50) + '% ' + (Math.floor(tile / 3) * 50) + '%' : 'center'
           })
         }
         center.href = parentStep.path
         center.title = parentStep.title + 'へ戻る'
         center.setAttribute('aria-label', center.firstChild.textContent + '、' + center.title)
       }
       for (const link of grid.children) {
         if (link === center || link.dataset.mandalaLink) comparisonLink(link)
       }
       // Safari: recreate only the outgoing tiles, never the page or its HTML.
       function saveTiles(source) {
         return Array.from(grid.children, cell => {
           const {left,top,width,height} = cell.getBoundingClientRect()
           const photo = cell.style.getPropertyValue('--cell-photo')
           const summary = cell.querySelector('.mandala-summary')
           const style = getComputedStyle(cell)
           return {left,top,width,height,fontSize:style.fontSize,padding:style.padding,
             clearShade:style.getPropertyValue('--mandala-shade').trim() === 'transparent',
             summarySize:summary && getComputedStyle(summary).fontSize, moving:cell === source, slot:cell.dataset.slot,
             link:cell.tagName === 'A', label:cell.querySelector('.mandala-label')?.textContent,
             summary:cell.querySelector('.mandala-summary')?.textContent,
             image:photo.match(/attachments[/]mandala-[a-f0-9]{64}[.]jpg/)?.[0],
             size:cell.style.backgroundSize, position:cell.style.backgroundPosition}
         })
       }
       function playTiles(target, spread) {
         const tiles = arrival.tiles
         if (!Array.isArray(tiles) || tiles.length !== 9 || !tiles.some(t => t.moving)) return
         const dest = target.getBoundingClientRect()
         if (!dest.width) return
         const overlay = document.createElement('nav')
         overlay.className = 'mandala-index mandala-top'
         overlay.setAttribute('aria-hidden','true')
         overlay.inert = true
         Object.assign(overlay.style,{position:'fixed',inset:'0',height:'100%',width:'100%',
           display:'block',aspectRatio:'auto',pointerEvents:'none',zIndex:'1000',containerType:'normal'})
         const ease = 'cubic-bezier(.25,.7,.25,1)'
         const fadeIn = {delay:spread ? 380 : 0,duration:spread ? 340 : 500,
           easing:'ease-in-out',fill:'backwards'}
         let moving
         for (const tile of tiles) {
           const el = document.createElement(tile.link ? 'a' : 'span')
           el.dataset.slot = tile.slot
           if (tile.link && tile.slot !== '0') el.className = 'internal'
           Object.assign(el.style,{position:'absolute',left:tile.left+'px',top:tile.top+'px',
             width:tile.width+'px',height:tile.height+'px',padding:tile.padding,
             fontSize:tile.fontSize,backgroundSize:tile.size,backgroundPosition:tile.position})
           if (/^attachments[/]mandala-[a-f0-9]{64}[.]jpg$/.test(tile.image)) {
             el.dataset.photo = 'true'
             if (tile.clearShade) el.style.setProperty('--mandala-shade','transparent')
             el.style.setProperty('--cell-photo','url(/'+tile.image+')')
           }
           for (const key of ['label','summary']) if (tile[key]) {
             const text = document.createElement(key === 'label' ? 'span' : 'small')
             text.className = 'mandala-'+key
             text.textContent = tile[key]
             if (key === 'summary') text.style.fontSize = tile.summarySize
             el.append(text)
           }
           overlay.append(el)
           if (tile.moving) moving = el
         }
         document.body.append(overlay)
         const old = tiles.find(t => t.moving)
         const dx = dest.left + dest.width/2 - old.left - old.width/2
         const dy = dest.top + dest.height/2 - old.top - old.height/2
         moving.style.zIndex = '1'
         moving.animate([{transform:'translate3d(0,0,0)'},{transform:'translate3d('+dx+'px,'+dy+'px,0)'}],
           {duration:spread ? 440 : 500,easing:ease,fill:'forwards'})
         for (const el of overlay.children) {
           el.animate([{opacity:1},{opacity:0}],{duration:380,easing:'ease-in-out',fill:'forwards',
             ...(el === moving ? {delay:spread ? 380 : 160,duration:340} : {})})
         }
         const reveal = grid.animate([{opacity:0},{opacity:1}],fadeIn)
         const clear = () => {
           overlay.remove()
           window.removeEventListener('pagehide',clear)
         }
         reveal.onfinish = reveal.oncancel = clear
         window.addEventListener('pagehide',clear)
       }
       // Keep the exact entrance for repeated links to the same destination.
       if (arrival && /^[1-8]$/.test(arrival.slot) && !reduce()) {
         const target = arrival.back ? cellAt(arrival.slot) : focus()
         if (target) {
           const spread = !arrival.back && staged && mosaic()
           target.dataset.windowMotion = 'enter'
           if (spread) target.dataset.mosaicStage = fade ? 'fade' : 'spread'
           else if (arrival.gather) target.dataset.mosaicStage = fade ? 'fade-return' : 'return'
           // On older browsers, animate the incoming surface from the saved bounds.
           if (simpleMotion && target.animate) {
             playTiles(target,spread)
           } else if (!native && (revealed || !('onpagereveal' in window)) && target.animate) {
             const rect = target.getBoundingClientRect()
             const {x,y,width} = arrival
             if (rect.width && width > 0 && [x,y,width].every(Number.isFinite)) {
               const dx = x - rect.left - rect.width/2
               const dy = y - rect.top - rect.height/2
               const scale = width/rect.width
               const start = 'translate('+dx+'px,'+dy+'px) scale('+scale+')'
               const end = 'translate(0,0) scale(1)'
               const timing = {duration:spread ? 380 : 500,easing:'cubic-bezier(.25,.7,.25,1)'}
               if (spread && fade) {
                 const label = document.createElement('div')
                 label.textContent = target.firstChild.textContent
                 Object.assign(label.style, {
                   position:'fixed',pointerEvents:'none',display:'grid',placeItems:'center',
                   left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',
                   background:'var(--lightgray)',color:'var(--dark)',borderRadius:'5px'
                 })
                 document.body.append(label)
                 const flight = label.animate([
                   {transform:start,easing:'cubic-bezier(.25,.7,.25,1)'},
                   {transform:end,offset:440/720},
                   {transform:end}
                 ],{duration:720})
                 label.animate([{opacity:1},{opacity:0}],
                   {delay:380,duration:340,fill:'both',easing:'ease-in-out'})
                 flight.onfinish = flight.oncancel = () => label.remove()
                 grid.animate([{opacity:0},{opacity:1}],
                   {delay:380,duration:340,fill:'backwards',easing:'ease-in-out'})
               } else {
                 target.animate([
                   {transform:start,opacity:.35},
                   {transform:end,opacity:1}
                 ],timing)
                 if (target !== grid) for (const cell of grid.children) {
                   if (cell === target) continue
                   if (spread) {
                     const bounds = cell.getBoundingClientRect()
                     const cx = rect.left + rect.width/2 - bounds.left
                     const cy = rect.top + rect.height/2 - bounds.top
                     const circle = r => 'circle('+r+'px at '+cx+'px '+cy+'px)'
                     cell.animate([{clipPath:circle(rect.width/2),opacity:0},
                       {clipPath:circle(grid.clientWidth),opacity:1}],
                       {delay:380,duration:340,fill:'backwards',easing:'ease-out'})
                   } else cell.animate([{opacity:0},{opacity:1}],timing)
                 }
               }
             }
           }
         }
       }
       // Start decoding the chosen photo before navigation, without blocking the click.
       if (fade && typeof Image !== 'undefined') {
         let pending
         const warm = event => {
           const token = event.target.closest('a[data-slot]')?.dataset.photoPath
           if (!token || !/^full:attachments[/]mandala-[a-f0-9]{64}[.]jpg$/.test(token) ||
               pending?.token === token || reduce()) return
           const image = new Image()
           pending = {token,image}
           image.decoding = 'async'
           image.src = '/' + token.slice(5)
           image.decode?.().catch(() => {
             if (pending?.image === image) pending = null
           })
         }
         for (const event of ['pointerover','pointerdown','focusin']) grid.addEventListener(event,warm)
         window.addEventListener('pagehide', () => {pending = null})
       }
       grid.addEventListener('click', event => {
         const a = event.target.closest('a[data-slot]')
         if (!a || event.defaultPrevented || event.button !== 0 || event.metaKey ||
             event.ctrlKey || event.shiftKey || event.altKey) return
         const back = a === center
         const slot = back ? current.slot : a.dataset.slot
         let motion
         if ((back || a.dataset.mandalaLink) && /^[1-8]$/.test(slot) && !reduce()) {
           const source = back ? focus() : a
           const rect = source.getBoundingClientRect()
           motion = {slot,back,x:rect.left+rect.width/2,y:rect.top+rect.height/2,width:rect.width}
           if (simpleMotion) motion.tiles = saveTiles(source)
           grid.querySelector('[data-window-motion]')?.removeAttribute('data-window-motion')
           grid.removeAttribute('data-window-motion')
           source.dataset.windowMotion = 'exit'
           delete source.dataset.mosaicStage
           if (back && staged && mosaic()) {
             motion.gather = true
             source.dataset.mosaicStage = fade ? 'fade-gather' : 'gather'
           }
         }
         if (back) remember(center,trail.slice(0,-2),parentStep.photo,parentStep.slot,motion)
         else remember(a,trail,a.dataset.photoPath,slot,motion)
       })
     }
   })()`,
        },
      ],
      css: [
        {
          inline: true,
          content: `
 ${[...new Set(backgrounds.values())].map(backgroundRules).join("\n")}
 html[saved-theme] body[data-slug] #quartz-root.page > #quartz-body:has(.center > article > .markdown-preview-view > .mandala-frame > nav[data-mandala-bg]) {
   background-color:var(--background-primary) !important;
 }
 body:has(.center > article > .markdown-preview-view > .mandala-frame > nav[data-mandala-bg]) :is(article,footer) a:not([data-slot]) {
   text-decoration:underline;text-underline-offset:.15em;
 }
 @view-transition {navigation:auto}
 @media (prefers-reduced-motion:no-preference) {
   ::view-transition-group(root), ::view-transition-group(mandala-window) {
     animation-duration:500ms;
     animation-timing-function:cubic-bezier(.25,.7,.25,1);
   }
   ::view-transition-old(root), ::view-transition-new(root),
   ::view-transition-old(mandala-window), ::view-transition-new(mandala-window) {
     animation-duration:500ms;
   }
   ::view-transition-image-pair(mandala-window) {
     animation:mandala-lift 500ms ease-in-out;
   }
   /* Let the center land first. Reverse the sequence on the way back. */
   :root[data-mosaic-stage]::view-transition-group(mandala-window),
   :root[data-mosaic-stage]::view-transition-image-pair(mandala-window),
   :root[data-mosaic-stage]::view-transition-old(mandala-window),
   :root[data-mosaic-stage]::view-transition-new(mandala-window) {
     animation-duration:380ms;
     animation-fill-mode:both;
   }
   :root:is([data-mosaic-stage="return"],[data-mosaic-stage="fade-return"])::view-transition-group(mandala-window),
   :root:is([data-mosaic-stage="return"],[data-mosaic-stage="fade-return"])::view-transition-image-pair(mandala-window),
   :root:is([data-mosaic-stage="return"],[data-mosaic-stage="fade-return"])::view-transition-old(mandala-window),
   :root:is([data-mosaic-stage="return"],[data-mosaic-stage="fade-return"])::view-transition-new(mandala-window) {
     animation-delay:340ms;
   }
   ::view-transition-group(mandala-window) {z-index:2}
   ::view-transition-group(mandala-surround), ::view-transition-group(mandala-dissolve) {z-index:1}
   ::view-transition-new(mandala-surround) {
     animation:mandala-spread 340ms 380ms cubic-bezier(.2,.65,.3,1) both;
   }
   ::view-transition-old(mandala-surround) {
     animation:mandala-spread 340ms cubic-bezier(.2,.65,.3,1) reverse both;
   }
   /* The old grid stays still while the chosen cell travels. Hold the
      outgoing label until it lands, then blend all nine photo tiles together. */
   :root[data-mosaic-stage="fade"]::view-transition-old(root),
   :root[data-mosaic-stage="fade"]::view-transition-new(root) {
     animation-duration:380ms;
   }
   /* Settle the scale before landing. The last 60ms of travel overlap
      the photo reveal so the moving tile never stops on a separate frame. */
   :root[data-mosaic-stage="fade"]::view-transition-group(mandala-window) {
     animation-duration:440ms;
   }
   :root[data-mosaic-stage="fade"]::view-transition-image-pair(mandala-window) {
     animation:mandala-soft-lift 440ms ease-in-out both;
   }
   @keyframes mandala-soft-lift {
     0%,85%,100% {transform:scale(1)}
     38% {transform:scale(1.035)}
   }
   :root[data-mosaic-stage="fade"]::view-transition-old(mandala-window) {
     animation:mandala-fade 340ms ease-in-out 380ms reverse both;
     mix-blend-mode:normal;
   }
   :root[data-mosaic-stage="fade"]::view-transition-new(mandala-window) {
     animation:none;
     opacity:0;
   }
   :root[data-mosaic-stage="fade"]::view-transition-group(mandala-dissolve) {
     animation:none;
   }
   ::view-transition-new(mandala-dissolve) {
     clip-path:none;
     animation:mandala-fade 340ms ease-in-out 380ms both;
   }
   ::view-transition-old(mandala-dissolve) {
     clip-path:none;
     animation:mandala-fade 340ms ease-in-out reverse both;
   }
   :root[data-mosaic-stage="fade-return"]::view-transition-old(root),
   :root[data-mosaic-stage="fade-return"]::view-transition-new(root) {
     animation-duration:380ms;
     animation-delay:340ms;
     animation-fill-mode:both;
   }
   @keyframes mandala-fade {
     from {opacity:0}
     to {opacity:1}
   }
   @keyframes mandala-spread {
     from {clip-path:circle(16% at center);opacity:0}
     40% {opacity:1}
     to {clip-path:circle(72% at center);opacity:1}
   }
   @keyframes mandala-lift {
     0%,100% {transform:scale(1)}
     45% {transform:scale(1.09)}
   }
 }
 .center nav.mandala-trail {
   display:flex;align-items:center;flex-wrap:wrap;gap:0 .5rem;
   margin:0 0 .65rem;font-size:.8rem;line-height:1.45;color:var(--gray);
 }
 .center nav.mandala-trail > :is(a,span) {
   font-size:inherit;overflow-wrap:anywhere;min-width:0;
 }
 .center nav.mandala-trail a {padding:.3rem 0;font-weight:500;text-decoration:none;color:var(--secondary)}
 .center nav.mandala-trail a:is(:hover,:focus-visible) {text-decoration:underline}
 .center nav.mandala-trail [aria-current] {color:var(--dark);font-weight:600}
 @media(max-width:520px){.center nav.mandala-trail{font-size:.75rem;gap:0 .35rem}}
 .mandala-index{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;max-width:510px;margin:1.25rem auto;container-type:inline-size}
 .mandala-index>*{aspect-ratio:1;display:grid;place-items:center;box-sizing:border-box;border-radius:5px;padding:5%;text-align:center;font-size:clamp(13px,4cqw,19px);line-height:1.55;background:var(--lightgray);min-width:0}
 .mandala-index a.internal{padding:5%;border:1px solid var(--secondary);color:var(--secondary);background:var(--light);text-decoration:none}
 .mandala-index a.internal:is(:hover,:focus-visible){background:var(--highlight)}
 .mandala-index [data-slot="0"]{text-decoration:none;font-weight:700;background:var(--light);border:1px solid var(--lightgray);color:var(--dark);text-wrap:balance}
 .mandala-index a[data-slot="0"]:is(:hover,:focus-visible){background:var(--highlight);border-color:var(--secondary)}
 .mandala-index > span{opacity:.35}
 .mandala-index.mandala-top > [data-slot][data-photo] {
   background-image:var(--cell-photo);background-position:center;background-size:cover;opacity:1;
 }
 .mandala-index.mandala-top > [data-slot="0"][data-photo],
 .mandala-index.mandala-top > a[data-slot="0"][data-photo]:is(:hover,:focus-visible),
 .mandala-index.mandala-top > a.internal[data-photo],
 .mandala-index.mandala-top > a.internal[data-photo]:is(:hover,:focus-visible) {
   background:linear-gradient(var(--mandala-shade,#0009),var(--mandala-shade,#0009)),var(--cell-photo) center/cover;
   color:white!important;text-shadow:0 1px 3px #000;
 }
 @media (hover:hover) and (pointer:fine) {
   .mandala-index.mandala-top > [data-photo]:hover {--mandala-shade:transparent}
 }
 .mandala-index [data-photo] .mandala-summary {color:white}
 .center h1.mandala-article-title {font-family:var(--font-interface,ui-sans-serif, -apple-system, BlinkMacSystemFont, system-ui, sans-serif) !important;letter-spacing:normal;margin:1.5rem 0 .4rem;line-height:1.35;overflow-wrap:anywhere}
 .mandala-article-title + .content-meta {margin:0 0 1rem}
 .mandala-index > [data-slot]:has(.mandala-summary) {
   align-content:center;row-gap:.35em;overflow:hidden;grid-template-columns:minmax(0,1fr);
 }
 .mandala-index .mandala-summary {
   color:var(--darkgray);font-weight:400;font-size:clamp(10px,2.9cqw,14px);
   line-height:1.35;display:-webkit-box;-webkit-box-orient:vertical;
   -webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere;
 }
 @container (max-width:400px) {
   .mandala-index .mandala-summary {-webkit-line-clamp:2}
 }
 .mandala-index{max-width:450px;gap:7px}
 .mandala-index a.internal{color:var(--dark);border-color:var(--lightgray);font-weight:500}
 .mandala-index a.internal:hover{border-color:var(--secondary)}
 .mandala-index [data-slot="0"]{font-size:clamp(13px,4cqw,19px);line-height:1.6}
 .mandala-band {
   width:100%;
   box-sizing:border-box;
   padding-block:2%;
   margin:0 0 1.1rem;
   background:transparent;
 }
 .mandala-band > .mandala-index {
   box-sizing:border-box;
   width:clamp(min(92%, 320px),43%,100%);
   max-width:none;
   margin:0 auto;
   aspect-ratio:1;
   grid-template-rows:repeat(3,minmax(0,1fr));
   gap:1.9%;
   padding:0.55%;
   background:var(--light);
 }
 .mandala-band > .mandala-index > * {
   width:100%;height:100%;min-height:0;overflow-wrap:anywhere;
 }
 .mandala-band > .mandala-index > [data-slot="0"] {color:var(--dark)}
 @media(max-width:540px){
   .mandala-band{padding-block:4%}
   .mandala-band > .mandala-index{padding:1.2%}
 }
 .mandala-index a[data-slot="0"]{display:grid;place-items:center;padding:5%;border-radius:5px}
 body:has(nav.mandala-index) #site-topbar .site-section,
 .center:has(nav.mandala-top) .page-header :is(.breadcrumb-container,.article-title) {display:none}
 /* Only the nine cells participate in the shared transition. */
 .mandala-frame {
   box-sizing:border-box;
   width:100%;
   padding:10.8%;
   margin:0 auto 1rem;
 }
 .mandala-index.mandala-top {
   box-sizing:border-box;
   width:100%;
   max-width:none;
   aspect-ratio:1;
   grid-template-rows:repeat(3,minmax(0,1fr));
   gap:1.82%;
   padding:0;
   margin:0;
   background:transparent;
 }
 .mandala-index.mandala-top > * {
   width:100%;
   height:100%;
   min-height:0;
   overflow-wrap:anywhere;
 }
 .mandala-index.mandala-top > [data-slot] {
   border:0;opacity:1;
   background-color:var(--lightgray);
 }
 .mandala-index.mandala-top > a:not([data-photo]):is(:hover,:focus-visible) {
   background-color:var(--highlight);
 }
 html:not([saved-theme="dark"]) .mandala-index.mandala-top > [data-slot]:not([data-photo]) {
   background-color:#f5f5f5;
   box-shadow:0 1px 5px rgb(0 0 0 / 5%);
 }
 html:not([saved-theme="dark"]) .mandala-index.mandala-top > [data-slot]:not([data-photo]) .mandala-label {
   color:#101010;font-weight:700;
 }
 html:not([saved-theme="dark"]) .mandala-index.mandala-top > [data-slot]:not([data-photo]) .mandala-summary {
   color:#737373;
 }
 html:not([saved-theme="dark"]) .mandala-index.mandala-top > a[data-slot]:not([data-photo]):is(:hover,:focus-visible) {
   background-color:#ebebeb;
 }
 .mandala-index.mandala-top > a[data-slot]:focus-visible {
   outline:2px solid var(--secondary);outline-offset:2px;
 }
 html[saved-theme="dark"] .mandala-index[data-mandala-bg] > [data-slot]:not([data-photo]) {
   --dark:#fff;--darkgray:#ddd;--secondary:#c5afff;--highlight:#393939;
   background-color:#282828;
 }
 html[saved-theme="dark"] .mandala-index[data-mandala-bg] > a[data-slot]:not([data-photo]):hover {background-color:#393939}
 .center article:has(.markdown-preview-view > .mandala-frame:last-child) + hr {visibility:hidden}
 @media(max-width:520px) {
   .mandala-frame {padding:5.4%}
   .mandala-index.mandala-top {gap:1.6%}
   .mandala-index.mandala-top > * {font-size:clamp(11px,4.4cqw,17px);line-height:1.32}
 }
 @media (max-width:520px) and (orientation:portrait) {
   .mandala-frame {padding:0}
   .mandala-index.mandala-top {width:100.5%;margin-inline:-.25%;gap:1.67%}
   .mandala-index.mandala-top > [data-slot] {
     grid-template-columns:minmax(0,1fr);align-content:center;overflow:hidden;
     padding:4%;line-height:1.25;font-size:clamp(11px,3.8cqw,17px);
     row-gap:.24em;-webkit-text-size-adjust:100%;
   }
   .mandala-index.mandala-top .mandala-label,
   .mandala-index.mandala-top .mandala-summary {
     display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;
     width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere;
     word-break:normal;line-break:normal;text-wrap:wrap;
   }
   .mandala-index.mandala-top .mandala-label {-webkit-line-clamp:5}
   .mandala-index.mandala-top .mandala-label:has(+small) {
     -webkit-line-clamp:4;font-size:clamp(10px,3.55cqw,16px)
   }
   .mandala-index.mandala-top .mandala-summary {
     -webkit-line-clamp:2;font-size:clamp(9px,2.8cqw,13px);line-height:1.2
   }
 }
 `,
        },
      ],
    }),
    htmlPlugins: () => [
      () => (tree, file) => {
        const note = notes.get(String(file.data.slug))
        if (!note) return
        const options = incoming.get(String(file.data.slug))
        const entry = options?.size === 1 ? [...options][0] : ""
        const centerImage = entry ? entry.split(":")[1] : note.mandala_0_image
        const mosaic = typeof centerImage === "string" && (entry ? entry.startsWith("full:") : note.mandala_0_full === true)
        // With multiple entrances defer the destination's own mosaic until
        // the incoming placement is known, so center-only entries keep their outer photos.
        const deferred = options && options.size > 1 && mosaic
        const children = order.map((p, tile): Element => {
          const key = "mandala_" + p
          const id =
            note[key + "_type"] === "reference"
              ? ids.get(String(note[key] || "").normalize("NFC"))
              : undefined
          const dest = id ? notes.get(id) : undefined
          const localTitle = note[key + "_title"]
          const localSummary = note[key + "_summary"]
          const label = p === 0 ? note.mandala_title : !id ? "" :
            typeof localTitle === "string" && localTitle.trim() ? localTitle.trim() :
            dest?.mandala_title ?? filenames.get(id) ?? ""
          const individual = p === 0 ? centerImage : note[key + "_hidden"] ? undefined : note[key + "_image"]
          const image = mosaic && !deferred ? centerImage : individual
          const crop = mosaic && !deferred
            ? ";background-size:300% 300%;background-position:" + (tile % 3 * 50) + "% " + (Math.floor(tile / 3) * 50) + "%"
            : ""
          const photo = typeof image === "string" && /^attachments\/mandala-[0-9a-f]{64}\.jpg$/.test(image)
            ? { "data-photo": "true", style: "--cell-photo:url(/" + image + ")" + crop } : {}
          const summary = p === 0 ? note.mandala_summary :
            id && typeof localSummary === "string" ? localSummary : dest?.mandala_summary
          const cellContent: Element["children"] = label ? [{
            type: "element",
            tagName: "span",
            properties: { className: ["mandala-label"] },
            children: [{ type: "text", value: label }],
          }] : []
          if (typeof summary === "string" && summary.trim()) {
            cellContent.push({
              type: "element",
              tagName: "small",
              properties: { className: ["mandala-summary"], title: summary },
              children: [{ type: "text", value: summary }],
            })
          }
          if (p === 0 && file.data.slug !== "index")
            return {
              type: "element",
              tagName: "a",
              properties: {
                "data-slot": "0",
                ...(deferred ? { "data-default-full": String(centerImage) } : {}),
                ...(options && options.size > 1 ? { "data-incoming": [...options].join(" ") } : {}),
                ...photo,
                href: "/",
                title: "トップページへ戻る",
                "aria-label": label + "、トップページへ戻る",
              },
              children: cellContent,
            }
          return {
            type: "element",
            tagName: p === 0 ? "strong" : id ? "a" : "span",
            properties: {
              "data-slot": String(p),
              "data-mandala-link": dest ? "true" : undefined,
              "data-photo-path": id ? placement(note, key, id) : undefined,
              ...photo,
              ...(id
                ? {
                    href:
                      "/" +
                      String(id).replace(/index$/, (m) =>
                        id === "index" || id?.endsWith("/index") ? "" : m,
                      ),
                    className: ["internal"],
                  }
                : p
                  ? { "aria-hidden": "true" }
                  : {}),
            },
            children: cellContent,
          }
        })
        // Keep the compact layout available while trying one design at every depth.
        const top = true
        const grid: Element = {
          type: "element",
          tagName: "nav",
          properties: {
            className: top ? ["mandala-index", "mandala-top"] : ["mandala-index"],
            "aria-label": "Mandala Index",
            "data-mosaic": mosaic && !deferred ? "true" : undefined,
            "data-mandala-bg": backgrounds.get(String(file.data.slug)),
            "data-home-title": notes.get("index")?.mandala_title || "mTateno",
          },
          children,
        }
        tree.children.unshift({
          type: "element",
          tagName: "div",
          properties: { className: [top ? "mandala-frame" : "mandala-band"] },
          children: [grid],
        })
      },
    ],
  }
}
