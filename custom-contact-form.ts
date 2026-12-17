import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { QuartzTransformerPlugin } from "./quartz/plugins/types"

export const CustomContactForm: QuartzTransformerPlugin = () => ({
  name: "CustomContactForm",
  externalResources({ argv }) {
    const settings = JSON.parse(readFileSync(join(argv.directory, "..", "contact-form.json"), "utf8"))
    const endpoint = typeof settings.endpoint === "string" ? settings.endpoint.trim() : ""
    if (endpoint && !/^https:\/\/formspree\.io\/f\/[a-zA-Z0-9]+$/.test(endpoint)) {
      throw new Error("contact-form.json: FormspreeのフォームURLを指定してください")
    }
    return {
      css: [{ inline: true, content: `
        body[data-slug="contact"] .content-meta { display: none; }
        .article-comments { margin: 2rem 0; border-top: 1px solid var(--lightgray); padding-top: 1rem; }
        .center .article-comments p.comment-body, .center .article-comments blockquote { font-size: inherit; }
        .article-comments summary { cursor: pointer; color: var(--secondary); }
        .article-comments .contact-form { margin-top: 1rem; }
        .article-comments .contact-field textarea { min-height: 6rem; }
        .center .contact-form { margin-top: 2rem; max-width: 100%; }
        .center .contact-form fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
        .center .contact-field { margin-bottom: 1.5rem; }
        .center .contact-field label { display: block; margin-bottom: 0.5rem; font-size: 1rem; color: var(--darkgray); }
        .center .contact-field label span { margin-left: 0.5rem; font-size: 0.75rem; color: var(--gray); }
        .center .contact-form input:not([type="hidden"]), .center .contact-form textarea {
          box-sizing: border-box; display: block; width: 100%; padding: 0.8rem 1rem;
          border: 1px solid var(--lightgray); border-radius: 6px; background: var(--light);
          color: var(--dark); font: inherit; line-height: 1.6;
        }
        .center .contact-form textarea { resize: vertical; min-height: 10rem; }
        .center .contact-form :focus-visible { outline: 2px solid var(--secondary); outline-offset: 3px; }
        .center .contact-form button {
          padding: 0.7rem 1.5rem; border: 1px solid var(--darkgray); border-radius: 6px;
          color: var(--light); background: var(--darkgray); font: inherit; cursor: pointer;
        }
        .center .contact-form fieldset:disabled { opacity: 0.5; }
        .center .contact-form button:disabled, .center .contact-form fieldset:disabled button { cursor: default; }
        .center .contact-form input.contact-honeypot { display: none !important; }
        .center .contact-form .contact-status { font-size: 1rem; line-height: 1.7; text-align: start; }
        .center .contact-form .contact-note { font-size: 0.85rem; line-height: 1.7; text-align: start; }
      ` }],
      js: [{ contentType: "inline", loadTime: "afterDOMReady", spaPreserve: true, script: `(() => {
        const endpoint = ${JSON.stringify(endpoint)};
        function setupContactForm() {
          const commentsURL = "https://mtateno-comments.mitsuhiro-tateno.workers.dev/comments";
          const slug = document.body.dataset.slug || "";
          const article = document.querySelector(".center article");
          function hasArticleText(article) {
            const content = article?.querySelector(".markdown-preview-view");
            if (!content) return false;
            const body = content.cloneNode(true);
            for (const node of body.querySelectorAll(
              ".mandala-index, .mandala-band, .mandala-trail, .mandala-article-title, .content-meta, script, style, template, [hidden]"
            )) node.remove();
            return Boolean(body.textContent.trim());
          }
          if (endpoint && slug && slug !== "index" && slug !== "404" && !slug.startsWith("tags/")
              && article && !article.parentElement.querySelector(".article-comments")
              && !document.getElementById("contact-form") && hasArticleText(article)) {
            const section = document.createElement("section");
            section.className = "article-comments";
            section.innerHTML = \`
              <details>
                <summary>コメントを書く</summary>
                <form id="contact-form" class="contact-form">
                  <fieldset disabled>
                    <p class="contact-note">内容を確認のうえ、お名前とコメントをこの記事に掲載することがあります。</p>
                    <input type="hidden" name="article">
                    <input type="hidden" name="subject">
                    <input hidden class="contact-honeypot" name="_gotcha" tabindex="-1" autocomplete="off" aria-hidden="true">
                    <div class="contact-field">
                      <label for="comment-name">お名前<span>ニックネーム可</span></label>
                      <input id="comment-name" name="name" required maxlength="40" autocomplete="nickname">
                    </div>
                    <div class="contact-field">
                      <label for="comment-body">コメント</label>
                      <textarea id="comment-body" name="message" rows="4" maxlength="1500" required></textarea>
                    </div>
                    <button type="submit">送信する</button>
                  </fieldset>
                  <p class="contact-status" role="status"></p>
                </form>
              </details>\`;
            section.querySelector('[name="article"]').defaultValue = location.origin + location.pathname;
            section.querySelector('[name="subject"]').defaultValue = "記事コメント｜" + document.title;
            for (const input of section.querySelectorAll("[required]")) {
              input.addEventListener("input", () => {
                input.setCustomValidity(input.value.trim() ? "" : "入力してください。");
              });
            }
            article.after(section);
            const list = document.createElement("div");
            section.prepend(list);
            const articleURL = location.origin + location.pathname;
            async function refreshComments() {
              try {
                const response = await fetch(commentsURL + "?article=" + encodeURIComponent(articleURL));
                if (!response.ok) throw Error();
                const items = await response.json();
                const fragment = document.createDocumentFragment();
                for (const item of items) {
                  const block = document.createElement("div");
                  block.style.cssText = "margin-bottom:1.5rem;overflow-wrap:anywhere;white-space:pre-wrap";
                  const author = document.createElement("strong");
                  author.textContent = item.name;
                  const message = document.createElement("p");
                  message.className = "comment-body";
                  message.textContent = item.message;
                  block.append(author, message);
                  if (item.reply) {
                    const reply = document.createElement("blockquote");
                    reply.textContent = "mTatenoより　" + item.reply;
                    block.append(reply);
                  }
                  fragment.append(block);
                }
                list.replaceChildren(fragment);
              } catch {
                if (!list.children.length) list.textContent = "コメントを読み込めませんでした。";
              }
            }
            refreshComments();
            const timer = setInterval(() => {
              if (!section.isConnected) clearInterval(timer);
              else if (!document.hidden) refreshComments();
            }, 60000);
          }
          const form = document.getElementById("contact-form");
          if (!form || form.dataset.initialized) return;
          const isComment = !!form.closest(".article-comments");
          const target = isComment ? commentsURL : endpoint;
          form.dataset.initialized = "true";
          const fieldset = form.querySelector("fieldset");
          const status = form.querySelector(".contact-status");
          const button = form.querySelector('button[type="submit"]');
          form.addEventListener("submit", async (event) => {
            event.preventDefault();
            if (!endpoint || form.dataset.sending === "true" || !form.reportValidity()) return;
            const data = new FormData(form);
            form.dataset.sending = "true";
            fieldset.disabled = true;
            form.setAttribute("aria-busy", "true");
            button.textContent = "送信中…";
            status.textContent = "メッセージを送信しています。";
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 30000);
            try {
              const response = await fetch(target, { method: "POST", body: data, headers: { Accept: "application/json" }, signal: controller.signal });
              if (!response.ok) throw new Error("send failed");
              form.reset();
              status.textContent = isComment ? "コメントを受け付けました。承認後に掲載されます。" : "メッセージを送信しました。ありがとうございます。";
            } catch {
              status.textContent = "送信できませんでした。通信環境を確認し、少し時間をおいてもう一度お試しください。入力内容は残っています。";
            } finally {
              clearTimeout(timeout);
              fieldset.disabled = false;
              button.textContent = "送信する";
              delete form.dataset.sending;
              form.removeAttribute("aria-busy");
            }
          });
          if (endpoint) {
            form.action = target;
            fieldset.disabled = false;
            status.textContent = "";
          }
        }
        setupContactForm(); document.addEventListener("nav", setupContactForm);
      })();` }],
    }
  },
})
