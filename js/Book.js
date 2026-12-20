import { isShopLink } from "/js/Utils.js";
import { createReleaseCountdown } from "/js/ReleaseCountdown.js";
import { createAuthorAvatar } from "/js/AuthorProfile.js";
import { createCreditsSection } from "/js/Credits.js";

export class Book {
    constructor(project = {}) {
        this.data = project && typeof project === "object" ? project : {};
        this.id = this.data.id;
        this.title = this.data.title || (this.data.metadata && this.data.metadata.title) || "";
        this.authors = Array.isArray(this.data.authors) ? this.data.authors : [];
        this.type = this.data.type || "book";
        this.creation_date = this.data.creation_date;
        this.released_date = this.data.released_date;
        this.state = this.data.state || "draft";
        this.metadataData = this.data.metadata && typeof this.data.metadata === "object" ? this.data.metadata : {};
        this.thumbnail = this.metadataData.thumbnail || "/assets/placeholder.webp";
        this.description = this.metadataData.description || "";
        this.links = this.normalizeLinks(this.metadataData.links);
        this.book_card = null;
        this.book_element = null;
        this.releaseCountdown = null;
    }

    normalizeLinks(links) {
        if (!Array.isArray(links)) return [];
        return links.map(link => {
            const value = typeof link === "string" ? { url: link } : { ...link };
            const markdown = String(value.url || "").match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            return markdown ? { ...value, label: value.label || markdown[1], url: markdown[2] } : value;
        }).filter(link => link && typeof link.url === "string" && link.url.trim());
    }

    authorProfiles() {
        const availableAuthors = Array.isArray(window.authors) ? window.authors : [];
        const visibleAuthorIds = this.authors.filter(id =>
            !this.data.authorRoles || !this.data.authorRoles[id] || this.data.authorRoles[id] === "main"
        );
        return visibleAuthorIds.map(id => availableAuthors.find(author => String(author.id) === String(id))).filter(Boolean);
    }

    load(alert = "", from = null) {
        this.unload();
        const section = document.createElement("section");
        section.className = "ver";
        if (from) section.appendChild(this.createNavigation());
        if (alert) { const pill = document.createElement("span"); pill.className = "pill"; pill.textContent = alert; section.appendChild(pill); }

        const book = document.createElement("div"); book.className = "book ver";
        const wrapper = document.createElement("div"); wrapper.className = "ver";
        const image = document.createElement("img"); image.src = this.thumbnail; image.alt = this.title;
        const content = document.createElement("div"); content.className = "ver";
        const title = document.createElement("h2"); title.textContent = this.title;
        const description = document.createElement("span"); description.textContent = this.description;
        this.releaseCountdown = createReleaseCountdown(this.data);
        if (this.releaseCountdown) content.appendChild(this.releaseCountdown.element);
        content.append(title, this.createAuthorDisplay(), description);
        content.appendChild(this.createLinkDisplay());
        wrapper.append(image, content);
        book.appendChild(wrapper);
        section.appendChild(book);
        const credits = createCreditsSection(this.data, this.authorProfiles());
        if (credits) section.appendChild(credits);
        this.book_element = section;
        document.querySelector("header")?.after(section);
        return section;
    }

    createNavigation() { const button = document.createElement("button"); button.className = "nav back"; button.type = "button"; button.textContent = "Retour"; button.addEventListener("click", () => button.dispatchEvent(new CustomEvent("project:back", { bubbles: true, detail: { renderer: this } }))); return button; }

    createAuthorDisplay() {
        const display = document.createElement("div"); display.className = "hor pfp_display";
        this.authorProfiles().forEach(author => display.appendChild(createAuthorAvatar(author)));
        return display;
    }

    createLinkDisplay() {
        const actions = document.createElement("div"); actions.className = "call_action project_links";
        this.links.forEach(link => { const shop = isShopLink(link.url); const service = this.linkService(link.url); const anchor = document.createElement("a"); anchor.href = link.url; if (!shop) { anchor.target = "_blank"; anchor.rel = "noreferrer"; } const icon = document.createElement("i"); icon.className = shop ? "fa-solid fa-bag-shopping" : service.icon; const label = document.createElement("p"); label.textContent = shop ? "Acheter" : link.label || service.label || "Lien"; anchor.append(icon, label); actions.appendChild(anchor); });
        return actions;
    }

    linkService(url) {
        if (/books\.google|google\.com\/books/i.test(url)) return { icon: "fa-brands fa-google", label: "Google Books" };
        if (/amazon\./i.test(url)) return { icon: "fa-brands fa-amazon", label: "Amazon" };
        if (/apple\.com|books\.apple/i.test(url)) return { icon: "fa-brands fa-apple", label: "Apple Books" };
        return { icon: "fa-solid fa-arrow-up-right-from-square", label: "" };
    }

    create(onSelect = null, element = "div") {
        const card = document.createElement(element); card.className = "book hor";
        const image = document.createElement("img"); image.src = this.thumbnail; image.alt = this.title;
        image.loading = "lazy";
        const content = document.createElement("div"); content.className = "ver";
        const title = document.createElement("h2"); title.textContent = this.title;
        const description = document.createElement("span"); description.textContent = this.description;
        content.append(title, description, this.createAuthorDisplay());
        card.append(image, content);
        this.book_card = card;
        card.addEventListener("click", () => {
            card.dispatchEvent(new CustomEvent("project:select", { bubbles: true, detail: { project: this.data, renderer: this } }));
            if (typeof onSelect === "function") onSelect(this.data, this);
        });
        return card;
    }

    unload() {
        this.editorCleanup?.();
        this.editorCleanup = null;
        this.releaseCountdown?.destroy();
        this.releaseCountdown = null;
        if (this.book_element) this.book_element.remove();
        this.book_element = null;
    }
}
