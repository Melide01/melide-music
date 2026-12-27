import { ProjectContainer } from '/js/ProjectContainer.js';
import { Cart, createCheckout, getOrderStatus, getUserOrders } from '/js/Cart.js';
import { Pages } from '/js/Pages.js';
import { Notification } from '/js/Notification.js';
import { createAuthorProjectEditor, translateAuthorError } from '/js/AuthorProjectEditor.js';
import { createProjectWorkspace } from '/js/ProjectWorkspace.js';
import { createAuthorNewsEditor } from '/js/AuthorNewsEditor.js';
import { NewsContainer, renderNewsArticle, createFeaturedCarousel, formattedDate } from '/js/News.js?v=2';
import { initializeCustomIcons } from '/js/Icons.js';
import { Modal } from '/js/Modal.js';
import { orderStatusLabel } from '/js/Utils.js';
import { applyAuthorStyle, authorFonts } from '/js/AuthorProfile.js';
import { createReleaseCountdown } from '/js/ReleaseCountdown.js';

const API_URL = "https://api.melide.music";

const projectContainerElement = document.getElementById("projectContainer");
const homeElement = document.getElementById("home");
const homeContent = homeElement?.innerHTML || "";
const pages = new Pages(homeElement);
const homeButton = document.getElementById("home_button");
const projectsButton = document.getElementById("projects_button");
const merchButtons = document.querySelectorAll("#merch_button, #footer_merch_button");
const cartButton = document.getElementById("cart_button");
const authorButton = document.getElementById("author_button");
const connectButton = document.getElementById("connect_button");
const accessButton = document.getElementById("access_button");
const footerElement = document.querySelector("footer");
const cart = new Cart();
const notification = new Notification();
const logoutButton = document.getElementById("logout_button");
let projectContainer;
let merchContainer;
let projectsLoading;
let merchLoading;
let cartPage;
let authorPage;
let authorPaletteCleanup;
let newsContainer;
let newsArticles = null;
let newsLoading = null;
let loggedOut = false;
let authRequestId = 0;
let viewRequestId = 0;
let cartAddInProgress = false;
let authorBindingInProgress = false;
let linkedAuthors = [];
let homeCountdown = null;
let releaseCalendarTimer = null;

function relativeLuminance(channels) {
    const linear = channels.map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

function contentColorFromBackground(background) {
    const luminance = relativeLuminance(background);
    const contrast = color => {
        const textLuminance = relativeLuminance(color);
        return (Math.max(luminance, textLuminance) + 0.05) / (Math.min(luminance, textLuminance) + 0.05);
    };
    const value = Math.max(...background);
    const inverted = value === 0
        ? [255, 255, 255]
        : background.map(channel => Math.round(channel * (255 - value) / value));
    if (contrast(inverted) >= 4.5) return `rgb(${inverted.join(", ")})`;
    const target = luminance > 0.179 ? 0 : 255;
    const start = target === 255 && inverted.every(channel => channel === 0) ? background : inverted;
    let low = 0;
    let high = 1;
    const mix = amount => start.map(channel => Math.round(channel + (target - channel) * amount));
    for (let i = 0; i < 16; i++) {
        const middle = (low + high) / 2;
        if (contrast(mix(middle)) >= 4.5) high = middle;
        else low = middle;
    }
    return `rgb(${mix(high).join(", ")})`;
}

function applyPublicAuthorPalette(element) {
    const style = getComputedStyle(element);
    const background = style.backgroundColor;
    const foreground = style.color;
    const channels = color => {
        const match = color.match(/^rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
        if (!match) throw new Error("Impossible de calculer les couleurs du profil.");
        return match.slice(1, 4).map(Number);
    };
    const backgroundChannels = channels(background);
    const backgroundLuminance = relativeLuminance(backgroundChannels);
    const foregroundLuminance = relativeLuminance(channels(foreground));
    const contrast = (Math.max(backgroundLuminance, foregroundLuminance) + 0.05)
        / (Math.min(backgroundLuminance, foregroundLuminance) + 0.05);
    element.style.setProperty("--profile-surface", background);
    element.style.setProperty("--profile-ink", contrast >= 4.5
        ? foreground : backgroundLuminance > 0.179 ? "#000000" : "#ffffff");
    element.style.setProperty("--profile-content-ink", contentColorFromBackground(backgroundChannels));
}

function socialIcon(hostname) {
    const brands = [
        ["instagram", ["instagram.com"]],
        ["tiktok", ["tiktok.com"]],
        ["youtube", ["youtube.com", "youtu.be"]],
        ["spotify", ["spotify.com"]],
        ["soundcloud", ["soundcloud.com"]],
        ["deezer", ["deezer.com"]],
        ["bandcamp", ["bandcamp.com"]],
        ["twitch", ["twitch.tv"]],
        ["facebook", ["facebook.com", "fb.com"]],
        ["twitter", ["twitter.com", "x.com"]],
        ["patreon", ["patreon.com"]],
        ["discord", ["discord.com", "discord.gg"]],
        ["github", ["github.com"]],
        ["linkedin", ["linkedin.com"]],
        ["whatsapp", ["whatsapp.com", "wa.me"]],
        ["telegram", ["telegram.org", "t.me"]],
        ["reddit", ["reddit.com", "redd.it"]],
        ["pinterest", ["pinterest.com", "pin.it"]],
        ["apple", ["music.apple.com", "podcasts.apple.com"]],
        ["steam", ["steampowered.com", "steamcommunity.com"]]
    ];
    const brand = brands.find(([, domains]) => domains.some(domain => hostname === domain || hostname.endsWith(`.${domain}`)));
    return brand ? `fa-brands fa-${brand[0]}` : "fa-solid fa-arrow-up-right-from-square";
}

function redirectToConnect() {
    const returnUrl = new URL(window.location.href);
    window.location.assign(`${API_URL}/user/whoami?redirect_url=${encodeURIComponent(returnUrl.href)}`);
}

document.addEventListener('DOMContentLoaded', async () => {
    setDocumentTitle("Accueil");
    initializeCustomIcons();
    homeButton?.addEventListener("click", event => {
        event.preventDefault();
        showHome();
    });
    projectsButton?.addEventListener("click", async event => {
        event.preventDefault();
        await showProjects();
    });
    merchButtons.forEach(button => {
        button.addEventListener("click", async event => {
            event.preventDefault();
            await showMerch();
        });
    });
    document.getElementById("footer_news_button")?.addEventListener("click", event => {
        event.preventDefault();
        showNews();
    });
    cartButton?.addEventListener("click", async event => {
        event.preventDefault();
        await showCartPage();
    });
    authorButton?.addEventListener("click", async event => {
        event.preventDefault();
        await showAuthorPanel();
    });
    document.querySelectorAll("#footer_apps a[data-app]").forEach(link => {
        link.addEventListener("click", async event => {
            event.preventDefault();
            await showAuthorPanel();
            const subsection = link.dataset.app;
            const author = linkedAuthors[0];
            if (author && (subsection === "projects" || (subsection === "articles" && author.newsWriter))) {
                await showAuthorSubsection(author, subsection);
            }
        });
    });
    connectButton?.addEventListener("click", event => {
        event.preventDefault();
        redirectToConnect();
    });
    accessButton?.addEventListener("click", async () => {
        if (authorBindingInProgress) return;
        authorBindingInProgress = true;
        accessButton.disabled = true;
        try {
            const response = await fetch(`${API_URL}/user/authors/bind`, {
                method: "POST",
                credentials: "include",
                cache: "no-store",
                redirect: "manual"
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Impossible d’associer votre compte à un auteur.");
            if (!Array.isArray(result.authors)) throw new Error("Réponse invalide du serveur.");
            if (result.authors.length === 0) {
                notification.show("Aucun auteur ne correspond à l’adresse de votre compte connecté.", "validation");
                return;
            }
            notification.show("Accès auteur activé.", "success");
            await updateAuthButtons();
        } catch (error) {
            notification.show(error.message || "Impossible d’associer votre compte à un auteur.", "error");
        } finally {
            authorBindingInProgress = false;
            accessButton.disabled = false;
        }
    });
    logoutButton?.addEventListener("click", () => {
        loggedOut = true;
        footerElement?.classList.add("load");
        clearCachedViews();
        showHome(false);
        window.history.replaceState({ view: "home" }, "", navigationUrl("home"));

        const logoutFrame = document.createElement("iframe");
        logoutFrame.hidden = true;
        logoutFrame.title = "Cloudflare Access logout";
        let logoutFinished = false;
        const finishLogout = async () => {
            if (logoutFinished) return;
            logoutFinished = true;
            logoutFrame.remove();
            await updateAuthButtons();
            footerElement?.classList.remove("load");
        };
        logoutFrame.addEventListener("load", finishLogout, { once: true });
        logoutFrame.addEventListener("error", finishLogout, { once: true });
        logoutFrame.src = `${API_URL}/cdn-cgi/access/logout`;
        document.body.appendChild(logoutFrame);
    });
    document.addEventListener("click", event => {
        const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const destination = new URL(link.href, window.location.href);
        if (destination.origin !== window.location.origin || !destination.searchParams.has("page")) return;
        event.preventDefault();
        showPage(destination.searchParams.get("page"));
    });
    window.addEventListener("cart:add", async event => {
        if (cartAddInProgress) return;
        cartAddInProgress = true;
        try {
            const response = await fetch(`${API_URL}/user/whoami`, {
                credentials: "include",
                cache: "no-store",
                redirect: "manual"
            });
            if (!response.ok) {
                redirectToConnect();
                return;
            }
            const variantId = Number(event.detail?.variantId);
            const product = merchAllDatas.find(item =>
                item.variants?.some(variant => Number(variant.id) === variantId)
            );
            if (product?.metadata?.allow_multiple !== true) {
                const sameProduct = cart.items.find(item => merchAllDatas.some(candidate =>
                    candidate.id === product?.id &&
                    candidate.variants?.some(variant => Number(variant.id) === item.variantId)
                ));
                if (sameProduct) {
                    notification.show("Cet article est limité à un exemplaire par commande.", "validation");
                    return;
                }
            }
            cart.add(variantId, product?.metadata?.allow_multiple === true ? event.detail?.quantity : 1);
            connectButton.hidden = true;
            logoutButton.hidden = false;
            cartButton.hidden = false;
            notification.show("Article ajouté au panier.", "success");
        } catch (error) {
            notification.show(error.message || "Impossible de vérifier votre connexion ou d'ajouter cet article.", "fatal");
        } finally {
            cartAddInProgress = false;
        }
    });
    window.addEventListener("merch:free-download", async event => {
        if (cartAddInProgress) return;
        cartAddInProgress = true;
        try {
            const response = await fetch(`${API_URL}/user/whoami`, {
                credentials: "include",
                cache: "no-store",
                redirect: "manual"
            });
            if (!response.ok) {
                redirectToConnect();
                return;
            }
            connectButton.hidden = true;
            logoutButton.hidden = false;
            cartButton.hidden = false;
            if (cart.count() > 0) {
                const content = document.createElement("p");
                content.textContent = "Le panier va être réinitialisé, voulez-vous continuer ?";
                const modal = new Modal({ title: "Téléchargement", content });
                modal.dialog.querySelector(".site_modal_close")?.remove();
                let confirmed = false;
                const result = new Promise(resolve => {
                    modal.dialog.addEventListener("close", () => resolve(confirmed), { once: true });
                });
                const actions = document.createElement("div");
                actions.className = "hor";
                const ok = document.createElement("button");
                ok.type = "button";
                ok.textContent = "Ok";
                ok.addEventListener("click", () => {
                    confirmed = true;
                    modal.close();
                });
                const cancel = document.createElement("button");
                cancel.type = "button";
                cancel.textContent = "Annuler";
                cancel.addEventListener("click", () => modal.close());
                actions.append(ok, cancel);
                modal.dialog.querySelector(".site_modal_content")?.append(actions);
                modal.open();
                if (!await result) return;
                cart.clear();
            }
            await createCheckout([{
                merch_variant_id: Number(event.detail?.variantId),
                quantity: 1
            }]);
        } catch (error) {
            notification.show(error.message || "Impossible de démarrer le téléchargement gratuit.", "error");
        } finally {
            cartAddInProgress = false;
        }
    });
    window.addEventListener("notification", event => {
        const { message, status = "success" } = event.detail || {};
        if (message) notification.show(message, status);
    });
    window.addEventListener("cart:change", updateCartCount);
    window.addEventListener("merch:orders", event => showMyOrdersPage(true, event.detail?.merchId));
    updateCartCount();
    updateAuthButtons();

    const params = new URLSearchParams(window.location.search);
    if (params.has("page")) {
        await showPage(params.get("page"), false);
    } else if (params.has("article_edit")) {
        const articleId = params.get("article_edit");
        if (/^\d+$/.test(articleId)) await showArticleEditor(articleId, false);
        else await showNews(false);
    } else if (params.has("article")) {
        const articleSlug = params.get("article");
        if (!articleSlug) await showNews(false);
        else await showNewsArticle(articleSlug, false);
    } else if (params.has("news")) {
        await showNews(false);
    } else if (params.has("order_success")) {
        await showOrderStatus(params.get("order_success"), { addHistory: false, fromOrders: false });
    } else if (params.has("order")) {
        await showOrderStatus(params.get("order"), { addHistory: false, fromOrders: true });
    } else if (params.has("author")) {
        if (params.get("author")) await showPublicAuthor(params.get("author"), false);
        else await showAuthorPanel(false);
    } else if (params.has("orders")) {
        const orderId = params.get("orders");
        if (orderId && /^\d+$/.test(orderId)) {
            await showOrderStatus(orderId, { addHistory: false, fromOrders: true });
        } else {
            await showMyOrdersPage(false);
        }
    } else if (params.has("cart") || params.has("order_cancel")) {
        await showCartPage(false, params.has("order_cancel") ? "Le paiement a été annulé. Votre panier est conservé." : "");
    } else if (params.has("merch")) {
        await showMerch(false);
    } else if (hasProjectRoute() || params.has("search")) {
        await showProjects(false);
    } else {
        void loadFeaturedProject();
    }
});

function eventDateLabel(event) {
    const format = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });
    const start = new Date(event.starts_at);
    if (!event.ends_at) return format.format(start);
    const end = new Date(event.ends_at);
    const day = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const days = Math.round((day(end) - day(start)) / 86400000) + 1;
    return `Du ${format.format(start)} au ${format.format(end)}${days > 1 ? ` (${days} jours)` : ""}`;
}

function openCalendarEvent() {
    const match = window.location.hash.match(/^#evenement-(\d+)$/);
    if (!match) return;
    const details = document.getElementById(`evenement-${match[1]}`);
    if (details) {
        details.open = true;
        details.scrollIntoView({ block: "center" });
    }
}

window.addEventListener("hashchange", openCalendarEvent);

function renderReleaseCalendar(projects, events) {
    const section = homeElement?.querySelector(".home_release_calendar");
    const calendar = section?.querySelector(".release_calendar");
    if (!section || !calendar) return;

    window.clearTimeout(releaseCalendarTimer);
    releaseCalendarTimer = null;
    const now = Date.now();
    const openEvents = new Set([...calendar.querySelectorAll("details[open]")].map(item => item.id));
    const upcoming = [
        ...projects.filter(project => new Date(project.release_date).getTime() > now)
            .map(project => ({ kind: "project", date: new Date(project.release_date), data: project })),
        ...events.filter(event => new Date(event.ends_at || event.starts_at).getTime() > now)
            .map(event => ({ kind: "event", date: new Date(event.starts_at), data: event }))
    ].sort((a, b) => a.date - b.date);
    if (!upcoming.length) {
        section.hidden = true;
        calendar.replaceChildren();
        return;
    }

    const monthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
    const dayFormatter = new Intl.DateTimeFormat("fr-FR", { day: "2-digit" });
    const timeFormatter = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const grouped = new Map();

    upcoming.forEach(entry => {
        const date = entry.date;
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        if (!grouped.has(key)) grouped.set(key, { date, entries: [] });
        grouped.get(key).entries.push(entry);
    });

    const fragment = document.createDocumentFragment();
    grouped.forEach(({ date, entries }) => {
        const month = document.createElement("section");
        month.className = "release_calendar_month";

        const heading = document.createElement("h3");
        heading.textContent = monthFormatter.format(date);
        month.appendChild(heading);

        const list = document.createElement("div");
        list.className = "release_calendar_list";
        entries.forEach(entry => {
            const releaseDate = entry.date;
            const data = entry.data;
            const dateBlock = document.createElement("time");
            dateBlock.className = "release_calendar_date";
            dateBlock.dateTime = releaseDate.toISOString();
            const day = document.createElement("strong");
            day.textContent = dayFormatter.format(releaseDate);
            const time = document.createElement("span");
            time.textContent = timeFormatter.format(releaseDate);
            dateBlock.append(day, time);

            const details = document.createElement("div");
            details.className = "release_calendar_details";
            const title = document.createElement("strong");
            title.textContent = data.title || data.metadata?.title || "Projet sans titre";
            const type = document.createElement("span");
            const projectType = String(data.type || "").toLowerCase();
            type.textContent = entry.kind === "event" ? `Événement · ${data.venue}`
                : projectType === "track" ? "Musique"
                : projectType === "book" ? "Livre"
                : ["game", "videogame", "video_game"].includes(projectType) ? "Jeu vidéo" : "Projet";
            details.append(title, type);
            if (entry.kind === "project") {
                const url = new URL("/", window.location.origin);
                url.searchParams.set("project", String(data.id));
                const item = document.createElement("a");
                item.className = "release_calendar_item";
                item.href = url.href;
                const image = document.createElement("img");
                image.src = data.metadata?.thumbnail || "/assets/placeholder.webp";
                image.alt = "";
                image.loading = "lazy";
                item.append(dateBlock, image, details);
                list.appendChild(item);
            } else {
                const event = document.createElement("details");
                event.className = "release_calendar_event";
                event.id = `evenement-${data.id}`;
                event.open = openEvents.has(event.id);
                const summary = document.createElement("summary");
                summary.className = "release_calendar_item";
                const icon = document.createElement("span");
                icon.className = "release_calendar_event_icon";
                icon.textContent = "♪";
                icon.setAttribute("aria-hidden", "true");
                summary.append(dateBlock, icon, details);
                const content = document.createElement("div");
                content.className = "release_calendar_event_content";
                const when = document.createElement("p");
                when.textContent = `${eventDateLabel(data)} (heure locale)`;
                const where = document.createElement("p");
                where.textContent = [data.venue, data.address].filter(Boolean).join(" · ");
                content.append(when, where);
                if (data.address) {
                    const map = document.createElement("a");
                    map.href = `https://www.openstreetmap.org/search?query=${encodeURIComponent(`${data.venue}, ${data.address}`)}`;
                    map.target = "_blank";
                    map.rel = "noopener noreferrer";
                    map.textContent = "Voir sur la carte";
                    content.appendChild(map);
                }
                if (data.description) {
                    const description = document.createElement("p");
                    description.className = "release_calendar_description";
                    description.textContent = data.description;
                    content.appendChild(description);
                }
                if (data.authors.length) {
                    const artists = document.createElement("p");
                    artists.append("Artistes : ");
                    data.authors.forEach((author, index) => {
                        if (index) artists.append(", ");
                        const link = document.createElement("a");
                        link.href = `?author=${encodeURIComponent(author.slug || author.id)}`;
                        link.textContent = author.name;
                        artists.appendChild(link);
                    });
                    content.appendChild(artists);
                }
                if (data.projects.length) {
                    const heading = document.createElement("strong");
                    heading.textContent = "Setlist";
                    const tracks = document.createElement("ol");
                    data.projects.forEach(project => {
                        const item = document.createElement("li");
                        const link = document.createElement("a");
                        link.href = `?project=${encodeURIComponent(project.id)}`;
                        link.textContent = project.title || "Projet sans titre";
                        item.appendChild(link);
                        tracks.appendChild(item);
                    });
                    content.append(heading, tracks);
                }
                if (data.ticket_url) {
                    const ticket = document.createElement("a");
                    ticket.href = data.ticket_url;
                    ticket.target = "_blank";
                    ticket.rel = "noopener noreferrer";
                    ticket.textContent = "Billetterie";
                    content.appendChild(ticket);
                }
                event.append(summary, content);
                list.appendChild(event);
            }
        });
        month.appendChild(list);
        fragment.appendChild(month);
    });

    calendar.replaceChildren(fragment);
    section.hidden = false;

    const nextChange = Math.min(...upcoming.map(entry => entry.kind === "project"
        ? entry.date.getTime() : new Date(entry.data.ends_at || entry.data.starts_at).getTime()));
    const delay = Math.min(Math.max(nextChange - Date.now(), 1000), 2147483647);
    releaseCalendarTimer = window.setTimeout(() => renderReleaseCalendar(projects, events), delay);
}

async function loadFeaturedProject() {
    const section = homeElement?.querySelector(".home_featured");
    if (!section) return;
    const calendarSection = homeElement?.querySelector(".home_release_calendar");
    const projectsRequest = fetch(`${API_URL}/public/projects`, { cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const projects = await response.json();
        if (!Array.isArray(projects)) throw new Error("Réponse invalide du serveur.");
        return projects;
    });
    const eventsRequest = fetch(`${API_URL}/public/events`, { cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const events = await response.json();
        if (!Array.isArray(events)) throw new Error("Réponse invalide du serveur.");
        return events;
    });
    void Promise.allSettled([projectsRequest, eventsRequest]).then(([projectsResult, eventsResult]) => {
        if (!calendarSection?.isConnected) return;
        if (projectsResult.status === "rejected") {
            console.error("Impossible de charger les sorties du calendrier.", projectsResult.reason);
        }
        if (eventsResult.status === "rejected") {
            console.error("Impossible de charger les événements du calendrier.", eventsResult.reason);
        }
        const projects = projectsResult.status === "fulfilled" ? projectsResult.value.filter(project =>
            project.state === "published" && project.release_date && Number.isFinite(new Date(project.release_date).getTime())
        ) : [];
        renderReleaseCalendar(projects, eventsResult.status === "fulfilled" ? eventsResult.value : []);
        openCalendarEvent();
    });
    try {
        const authorsRequest = fetch(`${API_URL}/public/authors`, { cache: "no-store" })
            .then(async response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const authors = await response.json();
                if (!Array.isArray(authors)) throw new Error("Réponse invalide du serveur.");
                return authors;
            })
            .catch(error => {
                console.error("Impossible de charger les auteurs du projet à la une.", error);
                return null;
            });
        const [projects, authors] = await Promise.all([projectsRequest, authorsRequest]);
        if (!section.isConnected) return;
        const datedProjects = projects.filter(project =>
            project.state === "published" && project.release_date &&
            Number.isFinite(new Date(project.release_date).getTime())
        ).sort((a, b) => new Date(a.release_date) - new Date(b.release_date));
        const renderers = new ProjectContainer(null, datedProjects);

        const render = () => {
            if (!section.isConnected) return;
            const now = Date.now();
            const upcoming = datedProjects.find(project => new Date(project.release_date).getTime() > now);
            const project = upcoming || [...datedProjects].reverse().find(item => new Date(item.release_date).getTime() <= now);
            if (!project) {
                section.replaceChildren();
                section.hidden = true;
                return;
            }
            const card = document.createElement("div");
            card.className = "home_featured_card";
            const url = new URL("/", window.location.origin);
            url.searchParams.set("project", String(project.id));
            const projectTitle = project.title || project.metadata?.title || "Projet sans titre";
            const cover = document.createElement("a");
            cover.className = "home_featured_cover";
            cover.href = url.href;
            cover.setAttribute("aria-label", `Voir le projet ${projectTitle}`);
            const image = document.createElement("img");
            image.src = project.metadata?.thumbnail || "/assets/placeholder.webp";
            image.alt = "";
            image.loading = "lazy";
            cover.appendChild(image);
            const details = document.createElement("div");
            details.className = "home_featured_details";
            const kicker = document.createElement("p");
            kicker.className = "home_kicker";
            kicker.textContent = upcoming ? "BIENTÔT" : "DERNIÈRE SORTIE";
            const title = document.createElement("h2");
            const titleLink = document.createElement("a");
            titleLink.href = url.href;
            titleLink.textContent = projectTitle;
            title.appendChild(titleLink);
            const authorIds = Array.isArray(project.authors) ? project.authors : [];
            if (upcoming) {
                homeCountdown = createReleaseCountdown(project, render);
                if (!homeCountdown) {
                    render();
                    return;
                }
                homeCountdown.element.querySelector(".progression_bar")?.classList.add("progress_bar", "fancy");
                details.appendChild(homeCountdown.element);
            } else {
                homeCountdown = null;
            }
            details.append(kicker, title);
            if (authorIds.length) {
                const authorList = document.createElement("div");
                authorList.className = "home_featured_authors";
                authorIds.forEach(id => {
                    if (project.authorRoles?.[id] && project.authorRoles[id] !== "main") return;
                    const author = authors?.find(item => String(item.id) === String(id));
                    if (!author) {
                        const missing = document.createElement("span");
                        missing.textContent = "Auteur indisponible";
                        authorList.appendChild(missing);
                        return;
                    }
                    const link = document.createElement("a");
                    link.href = `?author=${encodeURIComponent(author.slug || author.id)}`;
                    const avatar = document.createElement("img");
                    avatar.src = author.thumbnail || "/assets/mld_logo_all_white.png";
                    avatar.alt = "";
                    const name = document.createElement("span");
                    name.textContent = author.name || "Auteur";
                    link.append(avatar, name);
                    authorList.appendChild(link);
                });
                if (authorList.childElementCount) details.appendChild(authorList);
            }
            if (!upcoming) {
                const date = document.createElement("p");
                date.textContent = `Sorti le ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(project.release_date))}`;
                details.appendChild(date);
            }
            const actions = renderers.createRenderer(project)?.createLinkDisplay?.();
            if (actions?.childElementCount) {
                actions.classList.add("home_featured_links");
                details.appendChild(actions);
            }
            card.append(cover, details);
            section.replaceChildren(card);
            section.hidden = false;
        };
        render();
    } catch (error) {
        console.error("Impossible de charger le projet à la une.", error);
        if (!section.isConnected) return;
        section.replaceChildren();
        section.hidden = true;
    }
}

async function ensureProjectContainer() {
    if (projectsLoading) return projectsLoading;
    if (projectContainer) return projectContainer;

    projectsLoading = (async () => {
        merchContainer?.renderers.forEach(renderer => renderer.unload?.());
        projectContainer = new ProjectContainer(
            projectContainerElement,
            [],
            {}
        );
        projectContainer.create();

        const [projectResponse, authorResponse] = await Promise.all([
            fetch(API_URL + "/public/projects"),
            fetch(API_URL + "/public/authors")
        ]);
        const projectData = await projectResponse.json();
        window.projects = projectData;
        window.authors = await authorResponse.json();
        projectContainer.datas = Array.isArray(projectData) ? projectData : [];
        projectContainer.filteredDatas = [...projectContainer.datas];
        return projectContainer;
    })();

    try {
        return await projectsLoading;
    } finally {
        projectsLoading = null;
    }
}

async function ensureMerchContainer(refresh = false) {
    if (merchContainer && !refresh) return merchContainer;
    if (merchLoading) return merchLoading;

    merchLoading = (async () => {
        projectContainer?.renderers.forEach(renderer => renderer.unload?.());
        if (!merchContainer) {
            merchContainer = new ProjectContainer(projectContainerElement, [], { type: "merch" });
        } else {
            merchContainer.renderers.forEach(renderer => renderer.unload?.());
            merchContainer.datas = [];
            merchContainer.filteredDatas = [];
        }
        merchContainer.create();
        addMerchFeaturedSkeleton();
        const response = await fetch(`${API_URL}/public/merch`, { cache: "no-store" });
        if (!response.ok) throw new Error(`Merch API returned ${response.status}`);
        const merchData = await response.json();
        if (!Array.isArray(merchData)) throw new Error("Merch API returned an invalid product list.");
        merchAllDatas = merchData;
        applyMerchSection();
        return merchContainer;
    })();

    try {
        return await merchLoading;
    } finally {
        merchLoading = null;
    }
}

let activeRenderer = null;

function hasProjectRoute() {
    return ["project", "book", "track", "game"].some(name => new URLSearchParams(window.location.search).has(name));
}

function hasMerchRoute() {
    return new URLSearchParams(window.location.search).has("merch");
}

function setDocumentTitle(title, branded = true) {
    const value = String(title || "").trim();
    document.title = value ? branded ? `Melide - ${value}` : value : "Melide";
}

function navigationUrl(view = "home") {
    const url = new URL(window.location);
    ["project", "book", "track", "game", "merch", "cart", "orders", "author", "exclusif", "page", "article", "article_edit", "news", "article_search", "article_category", "article_tag", "article_order", "news_search", "news_category", "news_tag", "news_order", "order_success", "order_cancel", "from", "search", "type", "order"].forEach(name => url.searchParams.delete(name));
    if (view === "projects") url.searchParams.set("search", "");
    if (view === "merch") url.searchParams.set("merch", "");
    if (view === "cart") url.searchParams.set("cart", "");
    if (view === "orders") url.searchParams.set("orders", "");
    if (view === "author") url.searchParams.set("author", "");
    if (view === "news") url.searchParams.set("article", "");
    return url;
}

function clearAuthorPage() {
    authorPaletteCleanup?.();
    authorPaletteCleanup = null;
    authorPage?.remove();
    authorPage = null;
    document.body.classList.remove("author_exclusive");
}

async function showAuthorPanel(addHistory = true) {
    const requestId = ++viewRequestId;
    setDocumentTitle("Espace auteur");
    if (addHistory) {
        window.history.pushState({ view: "author" }, "", navigationUrl("author"));
    }
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.add("closed");
    cartPage?.remove();
    cartPage = null;
    clearAuthorPage();
    pages.unload();
    authorPage = document.createElement("main");
    authorPage.className = "author_space ver";
    authorPage.setAttribute("aria-labelledby", "author_panel_title");
    const heading = document.createElement("h2");
    heading.id = "author_panel_title";
    heading.textContent = "Espace auteur";
    authorPage.appendChild(heading);
    const loading = document.createElement("p");
    loading.textContent = "Chargement…";
    authorPage.appendChild(loading);
    document.querySelector("header")?.after(authorPage);

    try {
        const response = await fetch(`${API_URL}/user/authors`, {
            credentials: "include",
            cache: "no-store",
            redirect: "manual"
        });
        if (!response.ok) throw new Error("Impossible de charger les auteurs associés à votre compte.");
        const authors = await response.json();
        if (!Array.isArray(authors)) throw new Error("Réponse invalide du serveur.");
        if (requestId !== viewRequestId) return;
        if (authors.length === 0) {
            if (authorButton) authorButton.hidden = true;
            throw new Error("Aucun accès auteur n’est associé à ce compte.");
        }

        linkedAuthors = authors;
        if (!Array.isArray(window.authors)) window.authors = [];
        authors.forEach(author => {
            const index = window.authors.findIndex(item => String(item.id) === String(author.id));
            if (index >= 0) window.authors[index] = author;
            else window.authors.push(author);
        });
        authorPage.replaceChildren(heading);
        for (const author of authors) {
            const panel = await createAuthorPanel(author, requestId);
            if (requestId !== viewRequestId) return;
            authorPage.appendChild(panel);
        }
    } catch (error) {
        if (requestId !== viewRequestId) return;
        authorPage.replaceChildren(heading);
        const message = document.createElement("p");
        message.textContent = translateAuthorError(error.message, "Impossible de charger l’espace auteur.");
        authorPage.appendChild(message);
    }
}

async function createAuthorPanel(author, requestId) {
    const panel = document.createElement("section");
    panel.className = "author_profile ver";
    applyAuthorStyle(panel, author);
    const profile = document.createElement("div");
    profile.className = "author_profile_header";
    const portrait = document.createElement("div");
    portrait.className = "author_profile_portrait";
    const image = document.createElement("img");
    image.className = "author_profile_thumbnail";
    image.src = author.thumbnail || "/assets/mld_logo_all_white.png";
    image.alt = "";
    image.loading = "lazy";
    const editThumbnail = document.createElement("button");
    editThumbnail.type = "button";
    editThumbnail.className = "author_profile_photo_edit";
    editThumbnail.setAttribute("aria-label", "Modifier la photo de profil");
    editThumbnail.title = "Modifier la photo";
    editThumbnail.innerHTML = '<i class="fa-solid fa-pen" aria-hidden="true"></i>';
    portrait.append(image, editThumbnail);
    const identity = document.createElement("div");
    identity.className = "author_profile_identity ver";
    const name = document.createElement("h2");
    name.className = "author_profile_name";
    name.textContent = author.name || "Auteur";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "author_profile_edit";
    edit.setAttribute("aria-label", "Modifier le nom");
    edit.title = "Modifier le nom";
    edit.innerHTML = '<i class="fa-solid fa-pen" aria-hidden="true"></i>';
    identity.append(name, edit);
    profile.append(portrait, identity);
    panel.appendChild(profile);
    const publicProfileLink = document.createElement("a");
    publicProfileLink.className = "author_direction_toggle";
    publicProfileLink.href = `?author=${encodeURIComponent(author.slug || author.id)}`;
    publicProfileLink.textContent = "Voir mon profil public";
    panel.appendChild(publicProfileLink);

    const profileForm = document.createElement("form");
    profileForm.className = "author_profile_form";
    profileForm.hidden = true;
    const nameLabel = document.createElement("label");
    nameLabel.textContent = "Nom";
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.required = true;
    nameInput.maxLength = 100;
    nameInput.value = author.name || "";
    nameLabel.appendChild(nameInput);
    const profileActions = document.createElement("div");
    profileActions.className = "author_profile_actions";
    const saveProfile = document.createElement("button");
    saveProfile.type = "submit";
    saveProfile.textContent = "Enregistrer";
    const cancelProfile = document.createElement("button");
    cancelProfile.type = "button";
    cancelProfile.className = "author_profile_cancel";
    cancelProfile.textContent = "Annuler";
    profileActions.append(saveProfile, cancelProfile);
    const profileStatus = document.createElement("p");
    profileStatus.setAttribute("role", "status");
    profileStatus.setAttribute("aria-live", "polite");
    profileForm.append(nameLabel, profileActions, profileStatus);
    const openProfileForm = () => {
        profileForm.hidden = false;
        nameInput.focus();
    };
    edit.addEventListener("click", openProfileForm);
    editThumbnail.addEventListener("click", () => {
        updatePhotoAvailability();
        photoForm.hidden = false;
        if (!photoInput.disabled) photoInput.focus();
    });
    cancelProfile.addEventListener("click", () => {
        profileForm.hidden = true;
        profileStatus.textContent = "";
    });
    profileForm.addEventListener("submit", async event => {
        event.preventDefault();
        saveProfile.disabled = true;
        profileStatus.textContent = "Enregistrement…";
        try {
            const response = await fetch(`${API_URL}/user/authors/${encodeURIComponent(author.id)}`, {
                method: "POST",
                credentials: "include",
                cache: "no-store",
                headers: { "Content-Type": "text/plain;charset=UTF-8" },
                body: JSON.stringify({ name: nameInput.value.trim() })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Impossible d’enregistrer le profil.");
            author.name = result.name;
            name.textContent = author.name;
            profileForm.hidden = true;
            profileStatus.textContent = "Profil enregistré.";
        } catch (error) {
            profileStatus.textContent = translateAuthorError(error.message, "Impossible d’enregistrer le profil. Vérifiez les informations puis réessayez.");
        } finally {
            saveProfile.disabled = false;
        }
    });
    panel.appendChild(profileForm);

    const linksToggle = document.createElement("button");
    linksToggle.type = "button";
    linksToggle.className = "author_direction_toggle";
    linksToggle.textContent = "Modifier mes liens";
    const linksForm = document.createElement("form");
    linksForm.className = "author_profile_form author_links_form";
    linksForm.hidden = true;
    const linksRows = document.createElement("div");
    linksRows.className = "author_links_rows";
    const addLink = document.createElement("button");
    addLink.type = "button";
    addLink.textContent = "Ajouter un lien";
    const linksActions = document.createElement("div");
    linksActions.className = "author_profile_actions";
    const saveLinks = document.createElement("button");
    saveLinks.type = "submit";
    saveLinks.textContent = "Enregistrer";
    const cancelLinks = document.createElement("button");
    cancelLinks.type = "button";
    cancelLinks.className = "author_profile_cancel";
    cancelLinks.textContent = "Annuler";
    const linksStatus = document.createElement("p");
    linksStatus.setAttribute("role", "status");
    linksStatus.setAttribute("aria-live", "polite");
    linksActions.append(saveLinks, cancelLinks);
    linksForm.append(linksRows, addLink, linksActions, linksStatus);
    const addLinkRow = (link = {}) => {
        const row = document.createElement("div");
        row.className = "author_link_row";
        const label = document.createElement("input");
        label.type = "text";
        label.placeholder = "Nom du lien";
        label.setAttribute("aria-label", "Nom du lien");
        label.maxLength = 80;
        label.required = true;
        label.value = link.label || "";
        const url = document.createElement("input");
        url.type = "url";
        url.placeholder = "https://...";
        url.setAttribute("aria-label", "Adresse HTTPS du lien");
        url.required = true;
        url.value = link.url || "";
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "author_profile_cancel";
        remove.textContent = "Supprimer";
        remove.addEventListener("click", () => { row.remove(); addLink.disabled = false; });
        row.append(label, url, remove);
        linksRows.appendChild(row);
        addLink.disabled = linksRows.children.length >= 12;
    };
    addLink.addEventListener("click", () => addLinkRow());
    linksToggle.addEventListener("click", () => {
        linksRows.replaceChildren();
        const links = Array.isArray(author.links) ? author.links : Object.entries(author.links || {}).map(([label, url]) => ({ label, url }));
        links.forEach(addLinkRow);
        addLink.disabled = linksRows.children.length >= 12;
        linksStatus.textContent = "";
        linksForm.hidden = false;
        (linksRows.querySelector("input") || addLink).focus();
    });
    cancelLinks.addEventListener("click", () => { linksForm.hidden = true; });
    linksForm.addEventListener("submit", async event => {
        event.preventDefault();
        saveLinks.disabled = true;
        linksStatus.textContent = "Enregistrement…";
        try {
            const links = [...linksRows.children].map(row => {
                const [label, url] = row.querySelectorAll("input");
                return { label: label.value.trim(), url: url.value.trim() };
            });
            const response = await fetch(`${API_URL}/user/authors/${encodeURIComponent(author.id)}`, {
                method: "POST", credentials: "include", cache: "no-store",
                headers: { "Content-Type": "text/plain;charset=UTF-8" },
                body: JSON.stringify({ links })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Impossible d’enregistrer les liens.");
            author.links = result.links;
            linksForm.hidden = true;
            notification.show("Liens enregistrés.", "success");
        } catch (error) {
            linksStatus.textContent = translateAuthorError(error.message, "Impossible d’enregistrer les liens. Utilisez des adresses HTTPS valides.");
        } finally {
            saveLinks.disabled = false;
        }
    });
    panel.append(linksToggle, linksForm);

    const directionToggle = document.createElement("button");
    directionToggle.type = "button";
    directionToggle.className = "author_direction_toggle";
    directionToggle.textContent = "Direction artistique";
    const directionForm = document.createElement("form");
    directionForm.className = "author_profile_form author_direction_form";
    directionForm.hidden = true;
    const makeColor = (labelText, value) => {
        const field = document.createElement("div");
        field.className = "author_color_field";
        const label = document.createElement("span");
        label.textContent = labelText;
        const swatch = document.createElement("button");
        swatch.type = "button";
        swatch.className = "author_color_button";
        const input = document.createElement("input");
        input.type = "color";
        input.value = value;
        input.className = "author_color_input";
        input.tabIndex = -1;
        input.setAttribute("aria-hidden", "true");
        swatch.addEventListener("click", () => input.click());
        field.append(label, swatch, input);
        directionForm.appendChild(field);
        return { input, swatch, labelText };
    };
    const foregroundField = makeColor("Couleur du texte", author.foregroundColor || "#ffffff");
    const backgroundField = makeColor("Couleur du fond", author.backgroundColor || "#222222");
    const foreground = foregroundField.input;
    const background = backgroundField.input;
    const fontLabel = document.createElement("label");
    fontLabel.textContent = "Police";
    const font = document.createElement("select");
    authorFonts.forEach(([value, label]) => font.add(new Option(label, value)));
    font.value = author.profileFont || "sans";
    fontLabel.appendChild(font);
    const preview = document.createElement("div");
    preview.className = "public_author_header author_direction_preview";
    preview.setAttribute("role", "group");
    preview.setAttribute("aria-label", "Aperçu du profil public");
    const previewImage = document.createElement("img");
    previewImage.src = author.thumbnail || "/assets/mld_logo_all_white.png";
    previewImage.alt = "";
    const previewName = document.createElement("strong");
    previewName.className = "author_direction_preview_name";
    previewName.textContent = author.name || "Auteur";
    preview.append(previewImage, previewName);
    const updatePreview = () => {
        [foregroundField, backgroundField].forEach(({ input, swatch, labelText }) => {
            const luminance = relativeLuminance([1, 3, 5].map(index => parseInt(input.value.slice(index, index + 2), 16)));
            swatch.textContent = input.value.toUpperCase();
            swatch.style.backgroundColor = input.value;
            swatch.style.color = luminance > 0.179 ? "#000000" : "#ffffff";
            swatch.setAttribute("aria-label", `${labelText} : ${input.value.toUpperCase()}`);
        });
        applyAuthorStyle(preview, {
            foregroundColor: foreground.value, backgroundColor: background.value, profileFont: font.value
        });
    };
    directionForm.addEventListener("input", updatePreview);
    updatePreview();
    const directionActions = document.createElement("div");
    directionActions.className = "author_profile_actions";
    const saveDirection = document.createElement("button");
    saveDirection.type = "submit";
    saveDirection.textContent = "Enregistrer";
    const cancelDirection = document.createElement("button");
    cancelDirection.type = "button";
    cancelDirection.textContent = "Annuler";
    cancelDirection.addEventListener("click", () => { directionForm.hidden = true; });
    directionActions.append(saveDirection, cancelDirection);
    const directionStatus = document.createElement("p");
    directionStatus.setAttribute("role", "status");
    directionStatus.setAttribute("aria-live", "polite");
    directionForm.append(fontLabel, preview, directionActions, directionStatus);
    directionToggle.addEventListener("click", () => {
        foreground.value = author.foregroundColor || "#ffffff";
        background.value = author.backgroundColor || "#222222";
        font.value = author.profileFont || "sans";
        previewName.textContent = author.name || "Auteur";
        previewImage.src = author.thumbnail || "/assets/mld_logo_all_white.png";
        updatePreview();
        directionStatus.textContent = "";
        directionForm.hidden = false;
        foregroundField.swatch.focus();
    });
    directionForm.addEventListener("submit", async event => {
        event.preventDefault();
        saveDirection.disabled = true;
        directionStatus.textContent = "Enregistrement…";
        try {
            const response = await fetch(`${API_URL}/user/authors/${encodeURIComponent(author.id)}`, {
                method: "POST", credentials: "include", cache: "no-store",
                headers: { "Content-Type": "text/plain;charset=UTF-8" },
                body: JSON.stringify({ foregroundColor: foreground.value, backgroundColor: background.value, profileFont: font.value })
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Impossible d’enregistrer la direction artistique.");
            Object.assign(author, result);
            applyAuthorStyle(panel, author);
            directionForm.hidden = true;
            notification.show("Direction artistique enregistrée.", "success");
        } catch (error) {
            console.error("Could not save artistic direction.", error);
            directionStatus.textContent = translateAuthorError(error.message, "Impossible d’enregistrer la direction artistique.");
        } finally {
            saveDirection.disabled = false;
        }
    });
    panel.append(directionToggle, directionForm);

    const photoForm = document.createElement("form");
    photoForm.className = "author_profile_form author_profile_photo_form";
    photoForm.hidden = true;
    const photoLabel = document.createElement("label");
    photoLabel.textContent = "Photo de profil (PNG, JPEG, WebP ou GIF · 5 Mo max.)";
    const photoInput = document.createElement("input");
    photoInput.type = "file";
    photoInput.accept = "image/png,image/jpeg,image/webp,image/gif";
    photoInput.required = true;
    photoLabel.appendChild(photoInput);
    const photoLimit = document.createElement("p");
    photoLimit.className = "author_profile_photo_limit";
    const updatePhotoAvailability = () => {
        const availableAt = author.profilePictureNextUploadAt ? new Date(author.profilePictureNextUploadAt) : null;
        if (availableAt && availableAt > new Date()) {
            photoLimit.textContent = `Prochain envoi possible le ${availableAt.toLocaleDateString("fr-FR")}.`;
            photoInput.disabled = true;
        } else {
            photoLimit.textContent = "Une photo par mois calendaire (UTC).";
            photoInput.disabled = false;
        }
        uploadPhoto.disabled = photoInput.disabled;
    };
    const photoActions = document.createElement("div");
    photoActions.className = "author_profile_actions";
    const uploadPhoto = document.createElement("button");
    uploadPhoto.type = "submit";
    uploadPhoto.textContent = "Envoyer la photo";
    const cancelPhoto = document.createElement("button");
    cancelPhoto.type = "button";
    cancelPhoto.textContent = "Annuler";
    cancelPhoto.addEventListener("click", () => {
        photoForm.hidden = true;
        photoInput.value = "";
        photoStatus.textContent = "";
    });
    photoActions.append(uploadPhoto, cancelPhoto);
    const photoStatus = document.createElement("p");
    photoStatus.setAttribute("role", "status");
    photoStatus.setAttribute("aria-live", "polite");
    photoForm.append(photoLabel, photoLimit, photoActions, photoStatus);
    photoForm.addEventListener("submit", async event => {
        event.preventDefault();
        const file = photoInput.files?.[0];
        if (!file) return;
        uploadPhoto.disabled = true;
        photoStatus.textContent = "Envoi et traitement de la photo…";
        try {
            const response = await fetch(`${API_URL}/user/authors/${encodeURIComponent(author.id)}/thumbnail`, {
                method: "POST",
                credentials: "include",
                cache: "no-store",
                headers: { "Content-Type": "text/plain;charset=UTF-8" },
                body: file
            });
            const result = await response.json();
            if (!response.ok) {
                const error = new Error(result.error || "Impossible d’envoyer la photo.");
                error.nextUploadAvailableAt = result.nextUploadAvailableAt;
                throw error;
            }
            author.thumbnail = result.thumbnail;
            author.profilePictureNextUploadAt = result.nextUploadAvailableAt;
            image.src = author.thumbnail;
            updatePhotoAvailability();
            photoForm.hidden = true;
            photoInput.value = "";
            photoStatus.textContent = result.previousThumbnailCleanupFailed
                ? "Photo enregistrée, mais l’ancienne image n’a pas pu être supprimée. Contactez l’administrateur."
                : "Photo de profil enregistrée.";
        } catch (error) {
            photoStatus.textContent = translateAuthorError(error.message, "Impossible d’envoyer la photo. Vérifiez le fichier puis réessayez.");
            if (error.nextUploadAvailableAt) {
                author.profilePictureNextUploadAt = error.nextUploadAvailableAt;
                const availableAt = new Date(error.nextUploadAvailableAt);
                photoStatus.textContent += ` Vous pourrez en envoyer une autre à partir du ${availableAt.toLocaleDateString("fr-FR")}.`;
            }
        } finally {
            updatePhotoAvailability();
        }
    });
    panel.appendChild(photoForm);

    const navigation = document.createElement("nav");
    navigation.className = "author_space_nav author_apps";
    navigation.setAttribute("aria-label", `Applications de ${author.name || "l’auteur"}`);
    const appsGrid = document.createElement("div");
    appsGrid.className = "author_apps_grid";
    const makeApp = (icon, label, onClick) => {
        const app = document.createElement("button");
        app.type = "button";
        app.className = "author_app_card";
        const iconEl = document.createElement("i");
        iconEl.className = icon;
        iconEl.setAttribute("aria-hidden", "true");
        const text = document.createElement("span");
        text.textContent = label;
        app.append(iconEl, text);
        app.addEventListener("click", onClick);
        return app;
    };
    appsGrid.appendChild(makeApp("fa-solid fa-folder-open", "Projets", () => showAuthorSubsection(author, "projects")));
    if (author.newsWriter) {
        appsGrid.appendChild(makeApp("fa-solid fa-newspaper", "Articles", () => showAuthorSubsection(author, "articles")));
    }
    // CV access temporarily disabled until rework.
    // appsGrid.appendChild(makeApp("fa-solid fa-id-card", "Curriculum vitae", () => { window.location.href = "/cv/"; }));
    navigation.append(appsGrid);
    panel.append(navigation);
    return panel;
}

async function showPublicAuthor(id, addHistory = true) {
    const requestId = ++viewRequestId;
    if (addHistory) {
        const url = navigationUrl();
        url.searchParams.set("author", id);
        window.history.pushState({ view: "public-author", authorId: id }, "", url);
    }
    setDocumentTitle("Auteur");
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.add("closed");
    cartPage?.remove();
    cartPage = null;
    pages.unload();
    clearAuthorPage();
    document.body.classList.toggle("author_exclusive", new URLSearchParams(window.location.search).get("exclusif") === "true");
    authorPage = document.createElement("main");
    authorPage.className = "public_author ver";
    if (!document.body.classList.contains("author_exclusive")) authorPage.textContent = "Chargement…";
    document.querySelector("header")?.after(authorPage);
    try {
        const [authorResponse, projectResponse, articles] = await Promise.all([
            fetch(`${API_URL}/public/authors`, { cache: "no-store" }),
            fetch(`${API_URL}/public/projects`, { cache: "no-store" }),
            loadNewsArticles()
        ]);
        if (!authorResponse.ok || !projectResponse.ok) throw new Error("Impossible de charger le profil auteur.");
        const [authors, projects] = await Promise.all([authorResponse.json(), projectResponse.json()]);
        if (!Array.isArray(authors) || !Array.isArray(projects)) throw new Error("Réponse invalide du serveur.");
        if (requestId !== viewRequestId) return;
        const author = authors.find(item => String(item.id) === id || item.slug === id);
        if (!author) throw new Error("Auteur introuvable.");
        window.authors = authors;
        const authorId = String(author.id);
        setDocumentTitle(author.name);
        applyAuthorStyle(authorPage, author);
        applyPublicAuthorPalette(authorPage);
        const colorScheme = window.matchMedia("(prefers-color-scheme: dark)");
        const updatePalette = () => applyPublicAuthorPalette(authorPage);
        colorScheme.addEventListener("change", updatePalette);
        authorPaletteCleanup = () => colorScheme.removeEventListener("change", updatePalette);
        const header = document.createElement("div");
        header.className = "public_author_header";
        const image = document.createElement("img");
        image.src = author.thumbnail || "/assets/mld_logo_all_white.png";
        image.alt = "";
        const name = document.createElement("h1");
        name.textContent = author.name || "Auteur";
        const identity = document.createElement("div");
        const eyebrow = document.createElement("p");
        eyebrow.className = "public_author_eyebrow";
        eyebrow.textContent = "ARTISTE";
        identity.append(eyebrow, name);
        const linkList = document.createElement("nav");
        linkList.className = "public_author_links";
        linkList.setAttribute("aria-label", "Liens de l’auteur");
        const links = Array.isArray(author.links) ? author.links : Object.entries(author.links || {}).map(([label, url]) => ({ label, url }));
        links.forEach(link => {
            if (!link || typeof link.label !== "string" || typeof link.url !== "string") return;
            let url;
            try { url = new URL(link.url); } catch { return; }
            if (url.protocol !== "https:" || url.username || url.password) return;
            const anchor = document.createElement("a");
            anchor.href = url.href;
            anchor.target = "_blank";
            anchor.rel = "noopener noreferrer";
            anchor.title = link.label.trim() || url.hostname;
            anchor.setAttribute("aria-label", anchor.title);
            const icon = document.createElement("i");
            icon.className = socialIcon(url.hostname);
            icon.setAttribute("aria-hidden", "true");
            anchor.appendChild(icon);
            linkList.appendChild(anchor);
        });
        if (linkList.children.length) identity.appendChild(linkList);
        header.append(image, identity);
        const makeList = (title, items, type) => {
            if (!items.length) return null;
            const section = document.createElement("section");
            section.className = "public_author_section";
            const heading = document.createElement("h2");
            heading.textContent = title;
            section.appendChild(heading);
            const list = document.createElement("div");
            list.className = `public_author_cards ${type === "article" ? "news_container" : "project_container"}`;
            if (type === "article") {
                const news = new NewsContainer(items);
                news.search = "";
                news.category = "";
                news.renderCards(list);
            } else {
                const container = ensureRendererContainer();
                items.forEach(item => {
                    const renderer = container.createRenderer(item);
                    if (renderer) {
                        const card = renderer.create();
                        card.tabIndex = 0;
                        card.setAttribute("role", "link");
                        card.setAttribute("aria-label", item.title);
                        card.addEventListener("keydown", event => {
                            if (event.target === card && event.key === "Enter") {
                                event.preventDefault();
                                card.click();
                            }
                        });
                        list.appendChild(card);
                    }
                });
            }
            if (!list.children.length) return null;
            section.appendChild(list);
            return section;
        };
        const authorProjects = projects.filter(project => Array.isArray(project.authors) && project.authors.some(item => String(item) === authorId));
        const authorArticles = articles.filter(article => Array.isArray(article.authors) && article.authors.some(item => String(item.id) === authorId));
        const now = Date.now();
        const timestamp = value => { const date = Date.parse(value); return Number.isFinite(date) ? date : 0; };
        const projectDate = item => timestamp(item.release_date || item.creation_date);
        const articleDate = item => timestamp(item.published_at || item.updated_at || item.created_at);
        const recent = (items, date) => items.filter(item => date(item) <= now).sort((a, b) => date(b) - date(a)).slice(0, 1);
        const upcoming = (items, date) => items.filter(item => date(item) > now).sort((a, b) => date(a) - date(b)).slice(0, 1);
        const featured = [
            { label: "Dernier projet en lien", item: recent(authorProjects, projectDate)[0], type: "project" },
            { label: "Projet à venir", item: upcoming(authorProjects, projectDate)[0], type: "project" },
            { label: "Dernier article en lien", item: recent(authorArticles, articleDate)[0], type: "article" },
            { label: "Article à venir", item: upcoming(authorArticles, articleDate)[0], type: "article" }
        ].filter(entry => entry.item).map(({ label, item, type }) => {
            const renderer = type === "project" ? ensureRendererContainer().createRenderer(item) : null;
            if (type === "project" && !renderer) return null;
            const date = type === "project" ? item.release_date || item.creation_date : item.published_at || item.updated_at || item.created_at;
            return {
                label,
                title: item.title,
                image: type === "project" ? item.metadata?.thumbnail || "/assets/placeholder.webp" : item.banner_url,
                meta: [label, formattedDate(date)].filter(Boolean).join(" · "),
                summary: type === "project" ? item.metadata?.description : item.summary,
                tags: type === "article" ? item.tags : [],
                onSelect: card => card.dispatchEvent(new CustomEvent(type === "article" ? "news:select" : "project:select", {
                    bubbles: true,
                    detail: type === "article" ? { article: item } : { project: item, renderer }
                }))
            };
        }).filter(Boolean);
        const carousel = createFeaturedCarousel(featured, "À la une de l’auteur");
        const sections = [
            makeList("Projets", authorProjects, "project"),
            makeList("Articles", authorArticles, "article")
        ].filter(Boolean);
        authorPage.replaceChildren(header, ...(carousel ? [carousel] : []), ...sections);
    } catch (error) {
        if (requestId === viewRequestId) authorPage.textContent = error.message || "Impossible de charger le profil auteur.";
    }
}

async function showAuthorSubsection(author, subsection) {
    const requestId = ++viewRequestId;
    const url = navigationUrl("author");
    window.history.pushState({ view: "author-section", subsection, authorId: author.id }, "", url);
    authorPage.replaceChildren();
    const back = document.createElement("button");
    back.type = "button";
    back.className = "nav back";
    back.textContent = "Retour";
    back.addEventListener("click", () => showAuthorPanel());
    const heading = document.createElement("h2");
    heading.className = "author_section_title";
    heading.textContent = subsection === "projects" ? "MES PROJETS" : "MES ARTICLES";
    authorPage.append(back, heading);
    if (subsection === "projects") {
        await loadAuthorProjects(author, requestId);
        return;
    }
    const editor = await createAuthorNewsEditor(author, { showHeading: false });
    if (requestId === viewRequestId) authorPage.appendChild(editor);
}

async function loadAuthorProjects(author, requestId) {
    const projectTools = document.createElement("div");
    projectTools.className = "author_projects_tools";
    const searchLabel = document.createElement("label");
    searchLabel.className = "author_projects_search";
    searchLabel.textContent = "Rechercher";
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Nom, album, description…";
    searchLabel.appendChild(search);
    const filterLabel = document.createElement("label");
    filterLabel.textContent = "Afficher";
    const filter = document.createElement("select");
    [["all", "Tous les projets"], ["track", "Morceaux"], ["book", "Livres"], ["videogame", "Jeux vidéo"], ["draft", "Brouillons"], ["published", "Publiés"]]
        .forEach(([value, label]) => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            filter.appendChild(option);
        });
    filterLabel.appendChild(filter);
    const sortLabel = document.createElement("label");
    sortLabel.textContent = "Trier par";
    const sort = document.createElement("select");
    [["date", "Date"], ["album", "Album"], ["album_order", "Ordre dans l’album"], ["name", "Nom"]]
        .forEach(([value, label]) => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            sort.appendChild(option);
        });
    sortLabel.appendChild(sort);
    projectTools.append(searchLabel, filterLabel, sortLabel);
    const projectsContainer = document.createElement("div");
    projectsContainer.className = "author_projects_grid";
    const loading = document.createElement("p");
    loading.textContent = "Chargement des projets…";
    projectsContainer.appendChild(loading);
    authorPage.append(projectTools, projectsContainer);

    let projects;
    try {
        const response = await fetch(`${API_URL}/user/authors/${encodeURIComponent(author.id)}/projects`, {
            credentials: "include",
            cache: "no-store",
            redirect: "manual"
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Impossible de charger les projets de cet auteur.");
        if (!Array.isArray(result)) throw new Error("Réponse invalide du serveur.");
        projects = result;
    } catch (error) {
        if (requestId === viewRequestId) loading.textContent = translateAuthorError(error.message, "Impossible de charger les projets de cet auteur.");
        return;
    }
    if (requestId !== viewRequestId) return;
    const renderProjects = () => {
        const query = search.value.trim().toLocaleLowerCase("fr");
        const filteredProjects = projects.filter(project => {
            const matchesFilter = filter.value === "all" ||
                filter.value === project.type ||
                filter.value === project.state;
            const searchable = [project.title, project.metadata?.album, project.metadata?.description]
                .filter(Boolean).join(" ").toLocaleLowerCase("fr");
            return matchesFilter && (!query || searchable.includes(query));
        });
        const dateValue = project => Date.parse(project.release_date || project.creation_date || "") || 0;
        const albumOrder = project => {
            const value = Number(project.metadata?.album_order);
            return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
        };
        filteredProjects.sort((a, b) => {
            if (sort.value === "name") return String(a.title || "").localeCompare(String(b.title || ""), "fr");
            if (sort.value === "album") {
                return String(a.metadata?.album || "").localeCompare(String(b.metadata?.album || ""), "fr") ||
                    albumOrder(a) - albumOrder(b) ||
                    String(a.title || "").localeCompare(String(b.title || ""), "fr");
            }
            if (sort.value === "album_order") {
                return albumOrder(a) - albumOrder(b) ||
                    String(a.metadata?.album || "").localeCompare(String(b.metadata?.album || ""), "fr") ||
                    String(a.title || "").localeCompare(String(b.title || ""), "fr");
            }
            return dateValue(b) - dateValue(a) ||
                String(a.metadata?.album || "").localeCompare(String(b.metadata?.album || ""), "fr") ||
                albumOrder(a) - albumOrder(b) ||
                String(a.title || "").localeCompare(String(b.title || ""), "fr");
        });
        projectsContainer.replaceChildren();
        if (!filteredProjects.length) {
            const empty = document.createElement("p");
            empty.className = "author_projects_empty";
            empty.textContent = projects.length ? "Aucun projet ne correspond à votre recherche." : "Aucun projet n’est encore associé à cet auteur.";
            projectsContainer.appendChild(empty);
            return;
        }

        const typeLabels = { track: "Morceau", book: "Livre", videogame: "Jeu vidéo" };
        for (const project of filteredProjects) {
            const link = document.createElement("a");
            link.className = "author_project_card";
            link.href = `?project=${encodeURIComponent(project.id)}&from=author`;
            const thumbnail = document.createElement("img");
            thumbnail.src = project.metadata?.thumbnail || "/assets/placeholder.webp";
            thumbnail.alt = "";
            thumbnail.loading = "lazy";
            const content = document.createElement("div");
            content.className = "author_project_card_content";
            const title = document.createElement("h4");
            title.textContent = project.title || "Projet sans titre";
            const description = document.createElement("p");
            const album = project.metadata?.album;
            const date = project.release_date || project.creation_date;
            const formattedDate = date && Number.isFinite(Date.parse(date))
                ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(date))
                : "";
            description.textContent = [typeLabels[project.type] || project.type, album, formattedDate].filter(Boolean).join(" · ");
            const state = document.createElement("span");
            state.className = `author_project_state${project.state === "draft" ? " is_draft" : ""}`;
            state.textContent = project.canEdit === false
                ? `${project.state === "draft" ? "Brouillon" : "Publié"} · Consultant (lecture seule)`
                : project.state === "draft" ? "Brouillon" : "Publié";
            content.append(title, description, state);
            link.append(thumbnail, content);
            link.addEventListener("click", event => {
                event.preventDefault();
                const container = ensureRendererContainer();
                container.datas = projects;
                container.filteredDatas = [...projects];
                window.history.pushState({ view: "project", projectId: project.id, fromAuthor: true }, "", link.href);
                const renderer = container.createRenderer(project);
                showProject(renderer, false, true);
            });
            projectsContainer.appendChild(link);
        }
    };
    search.addEventListener("input", renderProjects);
    filter.addEventListener("change", renderProjects);
    sort.addEventListener("change", renderProjects);
    renderProjects();
    return;
}

function ensureRendererContainer() {
    if (!projectContainer) projectContainer = new ProjectContainer(projectContainerElement, [], {});
    return projectContainer;
}

async function showProjects(addHistory = true) {
    const requestId = ++viewRequestId;
    clearAuthorPage();
    if (addHistory) {
        window.history.pushState({ view: "container" }, "", navigationUrl("projects"));
    }
    setDocumentTitle("Projets");
    activeRenderer?.unload?.();
    activeRenderer = null;
    merchContainer?.renderers.forEach(renderer => renderer.unload?.());
    cartPage?.remove();
    cartPage = null;
    homeElement?.classList.add("closed");
    projectContainerElement.classList.remove("closed");
    projectContainerElement.classList.remove("news_container");
    await ensureProjectContainer();
    if (requestId !== viewRequestId) return;
    projectContainer.create();
    await showUrlProject();
}

async function showPage(identifier, addHistory = true) {
    ++viewRequestId;
    clearAuthorPage();
    const pageName = String(identifier || "").trim();
    if (addHistory) {
        const url = navigationUrl();
        url.searchParams.set("page", pageName);
        window.history.pushState({ view: "page", page: pageName }, "", url);
    }
    activeRenderer?.unload?.();
    activeRenderer = null;
    cartPage?.remove();
    cartPage = null;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.remove("closed");
    await pages.load(pageName);
}

async function loadNewsArticles() {
    if (newsArticles) return newsArticles;
    if (!newsLoading) {
        newsLoading = (async () => {
            const response = await fetch(`${API_URL}/public/news`, { cache: "no-store" });
            if (!response.ok) throw new Error("Impossible de charger les articles.");
            const result = await response.json();
            if (!Array.isArray(result)) throw new Error("Réponse invalide du serveur.");
            newsArticles = result;
            return result;
        })();
    }
    try {
        return await newsLoading;
    } finally {
        newsLoading = null;
    }
}

function prepareNewsView(addHistory, slug = null) {
    ++viewRequestId;
    clearAuthorPage();
    activeRenderer?.unload?.();
    activeRenderer = null;
    cartPage?.remove();
    cartPage = null;
    pages.unload();
    if (addHistory) {
        const url = navigationUrl("news");
        url.searchParams.set("article", slug || "");
        window.history.pushState({ view: slug ? "article" : "news", slug }, "", url);
    }
    homeElement?.classList.add("closed");
    projectContainerElement.classList.remove("closed", "merch_container");
    projectContainerElement.classList.add("news_container");
    projectContainerElement.replaceChildren();
    return viewRequestId;
}

async function showNews(addHistory = true) {
    const requestId = prepareNewsView(addHistory);
    setDocumentTitle("Articles");
    const loading = document.createElement("p");
    loading.textContent = "Chargement des articles…";
    projectContainerElement.appendChild(loading);
    try {
        const articles = await loadNewsArticles();
        if (requestId !== viewRequestId) return;
        newsContainer = new NewsContainer(articles);
        newsContainer.render(projectContainerElement);
    } catch (error) {
        if (requestId !== viewRequestId) return;
        const message = document.createElement("p");
        message.textContent = error.message || "Les articles sont momentanément indisponibles.";
        projectContainerElement.replaceChildren(message);
    }
}

async function showNewsArticle(slug, addHistory = true) {
    const requestId = prepareNewsView(addHistory, slug);
    try {
        const articles = await loadNewsArticles();
        if (requestId !== viewRequestId) return;
        let article = articles.find(item => item.slug === slug);
        if (!article) {
            const response = await fetch(`${API_URL}/public/news/${encodeURIComponent(slug)}`, { cache: "no-store" });
            if (!response.ok) throw new Error("Article introuvable.");
            article = await response.json();
        }
        if (requestId !== viewRequestId) return;
        renderNewsArticle(projectContainerElement, article);
        setDocumentTitle(article.title);
    } catch (error) {
        if (requestId !== viewRequestId) return;
        setDocumentTitle("Articles");
        const message = document.createElement("p");
        message.textContent = error.message || "Article introuvable.";
        projectContainerElement.replaceChildren(message);
    }
}

async function showArticleEditor(articleId, addHistory = true) {
    const requestId = ++viewRequestId;
    clearAuthorPage();
    activeRenderer?.unload?.();
    activeRenderer = null;
    cartPage?.remove();
    cartPage = null;
    pages.unload();
    if (addHistory) {
        const url = navigationUrl("news");
        url.searchParams.set("article_edit", String(articleId));
        window.history.pushState({ view: "article-editor", articleId }, "", url);
    }
    homeElement?.classList.add("closed");
    projectContainerElement.classList.remove("closed", "merch_container");
    projectContainerElement.classList.add("news_container");
    projectContainerElement.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Chargement de l’article…";
    projectContainerElement.appendChild(loading);
    try {
        const response = await fetch(`${API_URL}/user/news/${encodeURIComponent(articleId)}`, {
            credentials: "include",
            cache: "no-store",
            redirect: "manual"
        });
        const article = await response.json();
        if (!response.ok) throw new Error(article.error || "Article introuvable ou accès refusé.");
        if (requestId !== viewRequestId) return;
        const author = {
            id: article.author_id,
            name: article.author_name,
            thumbnail: article.author_thumbnail,
            newsWriter: true
        };
        const editorPage = document.createElement("section");
        editorPage.className = "article_editor_page";
        const back = document.createElement("button");
        back.type = "button";
        back.className = "nav back";
        back.textContent = "Retour";
        back.addEventListener("click", () => showAuthorPanel());
        const heading = document.createElement("h1");
        heading.textContent = "ÉDITION DE L’ARTICLE";
        const editor = await createAuthorNewsEditor(author, { initialArticle: article, editorOnly: true, showHeading: false });
        if (requestId !== viewRequestId) return;
        editorPage.append(back, heading, editor);
        projectContainerElement.replaceChildren(editorPage);
        setDocumentTitle(article.title);
    } catch (error) {
        if (requestId !== viewRequestId) return;
        setDocumentTitle("Articles");
        const message = document.createElement("p");
        message.textContent = error.message || "Impossible de charger l’éditeur de l’article.";
        projectContainerElement.replaceChildren(message);
    }
}

async function showArticlePreview(articleId) {
    const requestId = ++viewRequestId;
    clearAuthorPage();
    activeRenderer?.unload?.();
    activeRenderer = null;
    cartPage?.remove();
    cartPage = null;
    pages.unload();
    homeElement?.classList.add("closed");
    projectContainerElement.classList.remove("closed", "merch_container");
    projectContainerElement.classList.add("news_container");
    projectContainerElement.replaceChildren();
    const loading = document.createElement("p");
    loading.textContent = "Chargement de l’article…";
    projectContainerElement.appendChild(loading);
    try {
        const response = await fetch(`${API_URL}/user/news/${encodeURIComponent(articleId)}`, {
            credentials: "include",
            cache: "no-store",
            redirect: "manual"
        });
        const article = await response.json();
        if (!response.ok) throw new Error(article.error || "Article introuvable ou accès refusé.");
        if (requestId !== viewRequestId) return;
        renderNewsArticle(projectContainerElement, article, {
            backLabel: "Retour à l’édition",
            onBack: () => showArticleEditor(articleId, false)
        });
        setDocumentTitle(article.title);
    } catch (error) {
        if (requestId !== viewRequestId) return;
        const message = document.createElement("p");
        message.textContent = error.message || "Impossible de charger l’aperçu de l’article.";
        projectContainerElement.replaceChildren(message);
    }
}

async function showMerch(addHistory = true) {
    const requestId = ++viewRequestId;
    clearAuthorPage();
    if (addHistory) {
        window.history.pushState({ view: "merch" }, "", navigationUrl("merch"));
    }
    setDocumentTitle("Boutique");
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainer?.clearUpcomingTags();
    merchContainer?.clearUpcomingTags();
    projectContainer?.renderers.forEach(renderer => renderer.unload?.());
    cartPage?.remove();
    cartPage = null;
    homeElement?.classList.add("closed");
    projectContainerElement.classList.remove("closed");
    projectContainerElement.classList.remove("news_container");
    try {
        await ensureMerchContainer(true);
        if (requestId !== viewRequestId) return;
        let orderData;
        try {
            orderData = await getUserOrders();
        } catch (error) {
            console.warn("Could not load digital merch ownership.", error);
            orderData = { ownedDigitalMerchIds: [] };
        }
        if (requestId !== viewRequestId) return;
        merchContainer.setOwnedDigitalMerchIds(orderData.ownedDigitalMerchIds);
        const merchId = new URLSearchParams(window.location.search).get("merch");
        if (merchId === null || merchId === "") {
            document.getElementById("merchFeaturedSkeleton")?.remove();
            addMerchSectionControls();
            addMerchFeaturedCarousel();
        } else {
            document.getElementById("merchFeaturedSkeleton")?.remove();
        }
        showUrlMerch();
    } catch (error) {
        if (requestId !== viewRequestId) return;
        showMerchError(error);
    }
}

function merchDate(item, key) {
    const value = item?.[key] ?? item?.metadata?.[key];
    const timestamp = value ? new Date(value).getTime() : NaN;
    return Number.isFinite(timestamp) ? timestamp : null;
}

function isPublishedMerch(item) {
    return String(item?.state || "").toLowerCase() === "published" || (item?.state == null && item?.active === true);
}

function getMerchType(item) {
    if (item?.metadata?.digital_product === true) return "digital";
    const explicit = item?.metadata?.product_type;
    if (["clothe", "digital", "physical"].includes(explicit)) return explicit;
    return "clothe";
}

function isClothingMerch(item) {
    return getMerchType(item) === "clothe";
}

// Clothes selected by default; the other section includes digital and physical products.
let merchSection = "clothes";
let merchAllDatas = [];

function applyMerchSection() {
    if (!merchContainer) return;
    const filtered = merchAllDatas.filter(item => merchSection === "clothes" ? isClothingMerch(item) : !isClothingMerch(item));
    merchContainer.setDatas(filtered);
}

function addMerchSectionControls() {
    document.getElementById("merchSectionControls")?.remove();
    const controls = document.createElement("div");
    controls.id = "merchSectionControls";
    controls.className = "hor align merch_section_controls";
    const makeButton = (section, icon, label) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "merch_section_button";
        button.classList.toggle("selected", merchSection === section);
        button.setAttribute("aria-pressed", String(merchSection === section));
        button.setAttribute("aria-label", label);
        button.title = label;
        const iconEl = document.createElement("i");
        iconEl.className = icon;
        iconEl.setAttribute("aria-hidden", "true");
        button.appendChild(iconEl);
        const text = document.createElement("span");
        text.textContent = label;
        button.appendChild(text);
        button.addEventListener("click", () => {
            merchSection = section;
            controls.querySelectorAll(".merch_section_button").forEach(item => {
                const active = item === button;
                item.classList.toggle("selected", active);
                item.setAttribute("aria-pressed", String(active));
            });
            applyMerchSection();
            document.getElementById("merchFeaturedSkeleton")?.remove();
            projectContainerElement.querySelector(".merch_featured")?.remove();
            addMerchFeaturedCarousel();
        });
        return button;
    };
    controls.append(
        makeButton("clothes", "fa-solid fa-shirt", "Vêtements"),
        makeButton("other", "fa-solid fa-box-open", "Autres produits")
    );
    projectContainerElement.insertBefore(controls, projectContainerElement.querySelector("#search_controls"));
}

function addMerchFeaturedSkeleton() {
    document.getElementById("merchFeaturedSkeleton")?.remove();
    const skeleton = document.createElement("section");
    skeleton.id = "merchFeaturedSkeleton";
    skeleton.className = "merch_featured merch_featured_skeleton load";
    skeleton.setAttribute("aria-hidden", "true");
    const viewport = document.createElement("div");
    viewport.className = "merch_featured_viewport";
    const hero = document.createElement("div");
    hero.className = "merch_skeleton_hero";
    const details = document.createElement("div");
    details.className = "merch_skeleton_details";
    details.append(document.createElement("span"), document.createElement("span"));
    const controls = document.createElement("div");
    controls.className = "merch_skeleton_controls";
    controls.append(document.createElement("span"), document.createElement("span"), document.createElement("span"));
    viewport.appendChild(hero);
    skeleton.append(viewport, details, controls);
    projectContainerElement.insertBefore(skeleton, projectContainerElement.querySelector("#search_controls"));
}

function addMerchFeaturedCarousel() {
    const products = merchContainer.datas.filter(isPublishedMerch);
    if (!products.length) return;

    const byNewest = [...products].sort((first, second) => {
        const firstId = Number(first.id);
        const secondId = Number(second.id);
        if (Number.isFinite(firstId) && Number.isFinite(secondId) && firstId !== secondId) return secondId - firstId;
        return (merchDate(second, "creation_date") ?? 0) - (merchDate(first, "creation_date") ?? 0);
    });
    const latest = byNewest[0];
    const featured = [{ item: latest, label: "Dernier ajout" }];

    // Latest merch item belonging to a pinned collection.
    const latestInPins = byNewest.find(item => item.collection && item.collection.pinned);
    if (latestInPins && String(latestInPins.id) !== String(latest.id)) {
        featured.push({ item: latestInPins, label: latestInPins.collection.name, collection: latestInPins.collection });
    }
    const latestId = String(latest.id);
    const upcoming = products
        .filter(item => {
            const creationDate = merchDate(item, "creation_date");
            const releaseDate = merchDate(item, "release_date");
            return creationDate !== null && releaseDate !== null && releaseDate > creationDate;
        })
        .sort((first, second) =>
            Number(String(first.id) === latestId) - Number(String(second.id) === latestId)
            || merchDate(first, "release_date") - merchDate(second, "release_date")
        )[0];

    if (upcoming) featured.push({ item: upcoming, label: "Prochainement" });
    const featuredIds = new Set(featured.map(entry => String(entry.item.id)));
    const randomPool = products.filter(item => !featuredIds.has(String(item.id)));
    if (randomPool.length) {
        const randomItem = randomPool[Math.floor(Math.random() * randomPool.length)];
        featured.push({ item: randomItem, label: "À découvrir" });
    }

    const carousel = document.createElement("section");
    carousel.className = "merch_featured";
    carousel.setAttribute("aria-label", "Sélection de la boutique");
    const viewport = document.createElement("div");
    viewport.className = "merch_featured_viewport";
    const track = document.createElement("div");
    track.className = "merch_featured_track";
    const slides = featured.map(({ item, label, collection }) => {
        const slide = document.createElement("div");
        slide.className = "merch_featured_slide";
        slide.setAttribute("role", "group");
        slide.setAttribute("aria-label", label);
        const renderer = merchContainer.createRenderer(item);
        if (!renderer) return null;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "merch_featured_item";
        card.setAttribute("aria-label", `${label} : ${renderer.title}`);
        const hero = document.createElement("span");
        hero.className = "merch_featured_hero";
        const image = document.createElement("img");
        image.src = renderer.thumbnail;
        image.alt = "";
        image.loading = "lazy";
        hero.appendChild(image);
        const itemCollection = collection || (item.collection || null);
        if (itemCollection) {
            const badge = document.createElement("span");
            badge.className = "merch_featured_collection_badge";
            badge.textContent = itemCollection.name;
            if (itemCollection.back_color) badge.style.background = itemCollection.back_color;
            if (itemCollection.front_color) badge.style.color = itemCollection.front_color;
            hero.appendChild(badge);
        }
        const details = document.createElement("span");
        details.className = "merch_featured_details";
        const title = document.createElement("strong");
        title.textContent = renderer.title;
        const price = document.createElement("span");
        price.textContent = renderer.formatPrice();
        details.append(title, price);
        card.append(hero, details);
        card.addEventListener("click", () => {
            card.dispatchEvent(new CustomEvent("project:select", {
                bubbles: true,
                detail: { project: item, renderer }
            }));
        });
        slide.appendChild(card);
        track.appendChild(slide);
        return { slide, label };
    }).filter(Boolean);
    if (!slides.length) return;

    let activeSlide = 0;
    const updateSlide = () => {
        track.style.transform = `translateX(-${activeSlide * 100}%)`;
        slides.forEach(({ slide }, index) => {
            slide.inert = index !== activeSlide;
            slide.setAttribute("aria-hidden", String(index !== activeSlide));
            indicators[index].classList.toggle("selected", index === activeSlide);
            indicators[index].setAttribute("aria-current", String(index === activeSlide));
        });
    };
    viewport.appendChild(track);

    const controls = document.createElement("div");
    controls.className = "merch_featured_controls";
    const indicators = slides.map(({ label }, index) => {
        const indicator = document.createElement("button");
        indicator.type = "button";
        indicator.className = "merch_featured_indicator";
        indicator.setAttribute("aria-label", `Afficher ${label.toLocaleLowerCase()}`);
        indicator.addEventListener("click", () => {
            activeSlide = index;
            updateSlide();
        });
        controls.appendChild(indicator);
        return indicator;
    });
    carousel.append(viewport, controls);
    projectContainerElement.insertBefore(carousel, projectContainerElement.querySelector("#search_controls"));
    updateSlide();
}

function showHome(addHistory = true) {
    ++viewRequestId;
    clearAuthorPage();
    if (addHistory) {
        window.history.pushState({ view: "home" }, "", navigationUrl("home"));
    }
    setDocumentTitle("Accueil");
    activeRenderer?.unload?.();
    activeRenderer = null;
    cartPage?.remove();
    cartPage = null;
    pages.unload();
    homeCountdown?.destroy();
    homeCountdown = null;
    window.clearTimeout(releaseCalendarTimer);
    releaseCalendarTimer = null;
    if (homeElement) homeElement.innerHTML = homeContent;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.remove("closed");
    void loadFeaturedProject();
}

async function showCartPage(addHistory = true, message = "") {
    const requestId = ++viewRequestId;
    clearAuthorPage();
    if (addHistory) window.history.pushState({ view: "cart" }, "", navigationUrl("cart"));
    setDocumentTitle("Panier");
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.add("closed");
    cartPage?.remove();
    cartPage = document.createElement("main");
    cartPage.id = "cartPage";
    cartPage.className = "ver align";
    cartPage.appendChild(createCartSkeleton());
    document.querySelector("header")?.after(cartPage);
    if (message) notification.show(message, "validation");
    try {
        const loadingMerch = ensureMerchContainer(true);
        projectContainerElement.classList.add("closed");
        await loadingMerch;
        if (requestId !== viewRequestId) return;
        cart.render(cartPage, merchAllDatas, {
            message,
            onSubmit: (items, shipping, code) => createCheckout(items, shipping, code),
            onOrders: showMyOrdersPage
        });
    } catch (error) {
        if (requestId !== viewRequestId) return;
        showMerchError(error, cartPage);
    }
}

function createCartSkeleton() {
    const section = document.createElement("section");
    section.className = "cart_page ver cart_loading";
    const title = document.createElement("h2");
    title.textContent = "Panier et commande";
    const line = document.createElement("span");
    const lineTwo = document.createElement("span");
    line.className = lineTwo.className = "cart_skeleton_line";
    section.append(title, line, lineTwo);
    return section;
}

async function showMyOrdersPage(addHistory = true, merchId = null) {
    const requestId = ++viewRequestId;
    setDocumentTitle("Mes commandes");
    clearAuthorPage();
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.add("closed");
    cartPage?.remove();
    cartPage = document.createElement("main");
    cartPage.id = "cartPage";
    cartPage.className = "ver align";
    const section = document.createElement("section");
    section.className = "cart_page ver";
    const heading = document.createElement("h2");
    heading.textContent = "Mes commandes";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "nav back";
    back.textContent = "Retour";
    back.addEventListener("click", () => showCartPage());
    const content = document.createElement("p");
    content.textContent = "Chargement de vos commandes…";
    section.append(heading, back, content);
    cartPage.appendChild(section);
    document.querySelector("header")?.after(cartPage);

    try {
        const { orders, authenticated } = await getUserOrders();
        if (requestId !== viewRequestId) return;
        if (!authenticated) {
            content.textContent = "Connectez-vous pour consulter vos commandes.";
            const connect = document.createElement("button");
            connect.type = "button";
            connect.textContent = "Se connecter";
            connect.addEventListener("click", () => {
                const returnUrl = new URL(window.location.href);
                window.location.assign(`${API_URL}/user/whoami?redirect_url=${encodeURIComponent(returnUrl.href)}`);
            });
            section.appendChild(connect);
            return;
        }
        if (merchId !== null && merchId !== undefined) {
            const matchingOrder = orders.find(order =>
                order.items.some(item => String(item.merch_id) === String(merchId))
            );
            if (matchingOrder) {
                if (addHistory) {
                    const url = navigationUrl("orders");
                    url.searchParams.set("orders", String(matchingOrder.id));
                    window.history.pushState({ view: "order", orderId: String(matchingOrder.id), fromOrders: true }, "", url);
                }
                await showOrderStatus(matchingOrder.id, { addHistory: false, fromOrders: true });
                return;
            }
        }
        if (addHistory) {
            const url = navigationUrl("orders");
            window.history.pushState({ view: "orders" }, "", url);
        }
        if (!orders.length) {
            content.textContent = "Vous n’avez pas encore de commande.";
            return;
        }
        const orderList = document.createElement("div");
        orderList.className = "ver cart_orders_list";
        orders.forEach(order => {
            const row = document.createElement("article");
            row.className = "hor align cart_order";
            const thumbnails = document.createElement("div");
            thumbnails.className = "hor cart_order_thumbnails";
            order.items.forEach(item => {
                if (!item.thumbnail) return;
                const image = document.createElement("img");
                image.src = item.thumbnail;
                image.alt = item.name;
                image.loading = "lazy";
                thumbnails.appendChild(image);
            });
            const summary = document.createElement("div");
            summary.className = "ver fill";
            const itemNames = order.items.map(item => item.name);
            const label = document.createElement("strong");
            label.textContent = itemNames.length > 1
                ? `${itemNames[0]} + ${itemNames.length - 1} autre${itemNames.length > 2 ? "s" : ""}`
                : itemNames[0] || "Commande";
            const details = document.createElement("span");
            const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(order.created_at));
            const total = new Intl.NumberFormat("fr-FR", { style: "currency", currency: order.currency }).format(Number(order.total));
            details.textContent = `${date} · ${total} · ${orderStatusLabel(order.payment_status)} (${orderStatusLabel(order.status)})`;
            summary.append(label, details);
            const view = document.createElement("button");
            view.type = "button";
            view.className = "cart_action_button";
            view.textContent = "Voir le suivi";
            view.addEventListener("click", () => showOrderStatus(order.id, { fromOrders: true }));
            row.append(thumbnails, summary, view);
            orderList.appendChild(row);
        });
        content.remove();
        section.appendChild(orderList);
    } catch (error) {
        content.textContent = error.message || "Impossible de charger vos commandes.";
    }
}

async function showOrderStatus(orderId, { addHistory = true, fromOrders = false } = {}) {
    const requestId = ++viewRequestId;
    setDocumentTitle("Statut de la commande");
    clearAuthorPage();
    if (addHistory) {
        const url = navigationUrl(fromOrders ? "orders" : "home");
        if (fromOrders) url.searchParams.set("orders", String(orderId));
        else url.searchParams.set("order_success", String(orderId));
        window.history.pushState({ view: "order", orderId: String(orderId), fromOrders }, "", url);
    }
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainerElement.classList.add("closed");
    homeElement?.classList.add("closed");
    cartPage?.remove();
    cartPage = document.createElement("main");
    cartPage.id = "cartPage";
    cartPage.className = "ver align";
    const statusPage = document.createElement("section");
    statusPage.className = "cart_page ver";
    const heading = document.createElement("h2");
    heading.textContent = "Statut de la commande";
    statusPage.appendChild(heading);
    const statusMessage = document.createElement("p");
    statusMessage.textContent = "Vérification du paiement…";
    statusPage.appendChild(statusMessage);
    let orderSuccessNotified = false;
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.textContent = "Actualiser le statut";
    const refreshStatus = async () => {
        refresh.disabled = true;
        statusMessage.textContent = "Vérification du paiement…";
        try {
            const order = await getOrderStatus(orderId);
            if (requestId !== viewRequestId) return;
            statusMessage.textContent = `Commande ${order.id} : ${orderStatusLabel(order.payment_status)} (${orderStatusLabel(order.status)}).`;
            if (order.payment_status === "paid" || order.payment_status === "free") {
                cart.clear();
                if (!orderSuccessNotified) {
                    notification.show(
                        order.payment_status === "free" ? "Commande gratuite enregistrée." : "Paiement de la commande confirmé.",
                        "success"
                    );
                    orderSuccessNotified = true;
                }
            }
        } catch (error) {
            if (requestId !== viewRequestId) return;
            statusMessage.textContent = error.message;
            notification.show(error.message, "error");
        } finally {
            refresh.disabled = false;
        }
    };
    refresh.addEventListener("click", refreshStatus);
    const back = document.createElement("button");
    back.type = "button";
    back.className = "nav back";
    back.textContent = "Retour";
    back.addEventListener("click", () => fromOrders ? showMyOrdersPage() : showCartPage());
    statusPage.append(refresh, back);
    cartPage.appendChild(statusPage);
    document.querySelector("header")?.after(cartPage);
    await refreshStatus();
}

function showMerchError(error, container = projectContainerElement) {
    console.error("Could not load the merch store.", error);
    notification.show("La boutique est momentanément indisponible. Veuillez réessayer.", "fatal");
    container.classList.remove("load");
    document.getElementById("merchFeaturedSkeleton")?.remove();
    container.classList.remove("closed");
    const section = document.createElement("section");
    section.className = "ver align";
    const message = document.createElement("p");
    message.textContent = "La boutique est momentanément indisponible. Veuillez réessayer plus tard.";
    section.appendChild(message);
    container.replaceChildren(section);
}

function updateCartCount() {
    cartButton?.style.setProperty("--count", `"${cart.count()}"`);
}

async function updateAuthButtons() {
    if (!connectButton || !accessButton || !logoutButton || !cartButton) return;
    const requestId = ++authRequestId;
    let authenticated = false;
    connectButton.hidden = false;
    accessButton.hidden = true;
    if (authorButton) authorButton.hidden = true;
    logoutButton.hidden = true;
    cartButton.hidden = true;
    updateFooterAide(false);
    try {
        const response = await fetch(`${API_URL}/user/whoami`, {
            credentials: "include",
            cache: "no-store",
            redirect: "manual"
        });
        if (requestId !== authRequestId) return;
        authenticated = response.ok;
        window.dispatchEvent(new CustomEvent("auth:change", { detail: { authenticated } }));
        if (!authenticated) return;
        loggedOut = false;
        connectButton.hidden = true;
        accessButton.hidden = false;
        logoutButton.hidden = false;
        cartButton.hidden = false;
        updateFooterAide(true);

        const authorsResponse = await fetch(`${API_URL}/user/authors`, {
            credentials: "include",
            cache: "no-store",
            redirect: "manual"
        });
        if (!authorsResponse.ok) throw new Error("Impossible de vérifier les auteurs associés à votre compte.");
        const authors = await authorsResponse.json();
        if (!Array.isArray(authors)) throw new Error("Réponse invalide du serveur.");
        if (requestId !== authRequestId) return;
        accessButton.hidden = authors.length > 0;
        if (authorButton) authorButton.hidden = authors.length === 0;
        updateFooterApps(authors);
    } catch {
        if (requestId !== authRequestId) return;
        if (authenticated) {
            connectButton.hidden = true;
            accessButton.hidden = false;
            if (authorButton) authorButton.hidden = true;
            logoutButton.hidden = false;
            cartButton.hidden = false;
            updateFooterApps(null);
            updateFooterAide(true);
            notification.show("Impossible de vérifier les auteurs associés à votre compte.", "error");
        } else {
            window.dispatchEvent(new CustomEvent("auth:change", { detail: { authenticated: false } }));
            connectButton.hidden = false;
            accessButton.hidden = true;
            if (authorButton) authorButton.hidden = true;
            logoutButton.hidden = true;
            cartButton.hidden = true;
            updateFooterApps(null);
            updateFooterAide(false);
        }
    }
}

function updateFooterApps(authors) {
    const footerApps = document.getElementById("footer_apps");
    if (!footerApps) return;
    const list = Array.isArray(authors) ? authors : [];
    footerApps.hidden = list.length === 0;
    const articlesItem = document.getElementById("footer_app_articles")?.closest("li");
    if (articlesItem) articlesItem.hidden = !list.some(author => author.newsWriter);
}

function updateFooterAide(authenticated) {
    const footerAide = document.getElementById("footer_aide");
    if (footerAide) footerAide.hidden = !authenticated;
}

function projectUrl(renderer, fromSearch = false) {
    const url = new URL(window.location);
    url.search = "";
    url.searchParams.set("project", renderer.id);
    if (fromSearch) {
        const current = new URLSearchParams(window.location.search);
        ["search", "type", "order"].forEach(name => {
            const value = current.get(name);
            if (value !== null) url.searchParams.set(name, value);
        });
        url.searchParams.set("from", "search");
    }
    return url;
}

function showProject(renderer, addHistory = true, fromSearch = false, authorizedProject = null, editorStatus = "", editorTab = "informations") {
    if (!renderer) return;
    const requestId = ++viewRequestId;
    clearAuthorPage();
    activeRenderer?.unload?.();
    activeRenderer = renderer;
    if (renderer.type === "merch" || renderer.type === "merchandise") {
        setDocumentTitle(renderer.title);
    } else {
        const authors = (Array.isArray(renderer.authors) ? renderer.authors : [])
            .filter(authorId => !renderer.data.authorRoles?.[authorId] || renderer.data.authorRoles[authorId] === "main")
            .map(authorId => window.authors?.find(author => String(author.id) === String(authorId))?.name)
            .filter(Boolean);
        setDocumentTitle(`${authors.length ? `${authors.join(", ")} - ` : ""}${renderer.title || "Projet"}`, false);
    }
    if (addHistory) {
        window.history.pushState({
            view: "project",
            projectId: renderer.id,
            projectIndex: projectContainer?.datas.indexOf(renderer.data),
            fromSearch
        }, "", projectUrl(renderer, fromSearch));
    }
    projectContainerElement.classList.add("closed");
    const root = renderer.load("", fromSearch ? projectContainerElement : null);
    const isMerch = renderer.type === "merch" || renderer.type === "merchandise";
    if (root && !isMerch && renderer.releaseCountdown) {
        const tag = document.createElement("span");
        tag.className = "project_upcoming_tag";
        tag.textContent = "PROCHAINEMENT";
        renderer.releaseCountdown.element.addEventListener("release", () => tag.remove(), { once: true });
        const navigation = root.querySelector(".nav.back");
        root.insertBefore(tag, navigation ? navigation.nextSibling : root.firstChild);
    }
    if (root && !isMerch) void loadProjectPerformances(renderer, root, requestId);
    if (root && !isMerch) void loadAuthorProjectEditor(renderer, root, requestId, authorizedProject, editorStatus, editorTab);
}

async function loadProjectPerformances(renderer, root, requestId) {
    try {
        const response = await fetch(`${API_URL}/public/events`, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const events = await response.json();
        if (!Array.isArray(events)) throw new Error("Réponse invalide du serveur.");
        if (requestId !== viewRequestId || activeRenderer !== renderer || !root.isConnected) return;
        const upcoming = events.filter(event => new Date(event.starts_at).getTime() > Date.now()
            && event.projects.some(project => String(project.id) === String(renderer.id)));
        if (!upcoming.length) return;
        const list = document.createElement("section");
        list.className = "project_performances";
        const format = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });
        upcoming.forEach(event => {
            const link = document.createElement("a");
            link.href = `/#evenement-${encodeURIComponent(event.id)}`;
            link.textContent = `Assister à cette performance en live le ${format.format(new Date(event.starts_at))} à ${event.venue}`;
            list.appendChild(link);
        });
        root.appendChild(list);
    } catch (error) {
        console.error("Impossible de charger les performances du projet.", error);
    }
}

async function loadAuthorProjectEditor(renderer, root, requestId, authorizedProject = null, editorStatus = "", editorTab = "informations") {
    try {
        let project = authorizedProject;
        if (!project) {
            const response = await fetch(`${API_URL}/user/project/${encodeURIComponent(renderer.id)}`, {
                credentials: "include",
                cache: "no-store",
                redirect: "manual"
            });
            if (!response.ok) return;
            project = await response.json();
        }
        if (requestId !== viewRequestId || activeRenderer !== renderer) return;
        if (project.canEdit === false) return;
        renderer.data = project;
        const container = ensureRendererContainer();
        const index = container.datas.findIndex(item => String(item.id) === String(project.id));
        if (index === -1) container.datas.push(project);
        else container.datas[index] = project;

        const workspace = createProjectWorkspace(`${API_URL}/user/project/${encodeURIComponent(project.id)}/workspace`);
        const editor = createAuthorProjectEditor(project, root, async changes => {
            const saveResponse = await fetch(`${API_URL}/user/project/${encodeURIComponent(project.id)}`, {
                method: "POST",
                credentials: "include",
                cache: "no-store",
                headers: { "Content-Type": "text/plain;charset=UTF-8" },
                body: JSON.stringify(changes)
            });
            const responseText = await saveResponse.text();
            let result;
            try {
                result = responseText ? JSON.parse(responseText) : null;
            } catch {
                const detail = saveResponse.ok
                    ? "Le serveur a renvoyé une réponse invalide."
                    : `Le serveur a répondu avec le statut ${saveResponse.status} sans message exploitable.`;
                throw new Error(detail);
            }
            if (!saveResponse.ok) throw new Error(result?.error || "Impossible d’enregistrer le projet.");
            if (!result || typeof result !== "object" || Array.isArray(result)) {
                throw new Error("Le serveur a renvoyé une réponse invalide.");
            }
            const projectIndex = container.datas.findIndex(item => String(item.id) === String(result.id));
            if (projectIndex === -1) container.datas.push(result);
            else container.datas[projectIndex] = result;
            const updatedRenderer = container.createRenderer(result);
            showProject(updatedRenderer, false, new URLSearchParams(window.location.search).get("from") !== "author", result, "Projet enregistré.", editor.activeTab);
        }, workspace, editorStatus);
        const preceding = root.querySelector(".project_upcoming_tag") || root.querySelector(".nav.back");
        root.insertBefore(editor, preceding ? preceding.nextSibling : root.firstChild);
        renderer.editorCleanup = editor.cleanup;
        if (editorStatus) editor.open(editorTab);
    } catch (error) {
        console.error("Could not load the author project editor.", error);
    }
}

function showProjectContainer(addHistory = true) {
    ++viewRequestId;
    const url = new URL(window.location);
    ["project", "book", "track", "game", "merch", "from"].forEach(name => url.searchParams.delete(name));
    if (addHistory) {
        window.history.pushState({ view: "container" }, "", url);
    }
    setDocumentTitle("Projets");
    activeRenderer?.unload?.();
    activeRenderer = null;
    homeElement?.classList.add("closed");
    projectContainerElement.classList.remove("closed");
    projectContainerElement.classList.remove("news_container");
}

function findProjectFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const selectors = [["project", null], ["book", "book"], ["track", "track"], ["game", "game"]];
    for (const [name, type] of selectors) {
        const id = params.get(name);
        if (id === null) continue;
        return projectContainer.datas.find(project => {
            if (String(project?.id) !== String(id)) return false;
            if (!type) return true;
            const projectType = String(project?.type || "").toLowerCase();
            return type === "game" ? ["game", "videogame", "video_game"].includes(projectType) : projectType === type;
        }) || null;
    }
    return undefined;
}

async function showUrlProject() {
    const params = new URLSearchParams(window.location.search);
    if (!["project", "book", "track", "game"].some(name => params.has(name))) return;

    let project = findProjectFromUrl();
    if (!project) {
        const projectId = params.get("project") || params.get("book") || params.get("track") || params.get("game");
        try {
            const response = await fetch(`${API_URL}/user/project/${encodeURIComponent(projectId)}`, {
                credentials: "include",
                cache: "no-store",
                redirect: "manual"
            });
            if (response.ok) {
                project = await response.json();
                projectContainer.datas.push(project);
            }
        } catch (error) {
            console.warn("Could not check author access for this project.", error);
        }
    }
    if (!project) {
        projectContainerElement.classList.add("closed");
        const error = document.createElement("section");
        error.className = "ver align";
        error.innerHTML = "<h2>Projet introuvable</h2>";
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "Retour à l'accueil";
        button.addEventListener("click", () => {
            window.history.pushState({ view: "container" }, "", "/");
            error.remove();
            showProjectContainer(false);
        });
        error.appendChild(button);
        projectContainerElement.after(error);
        return;
    }

    const renderer = ensureRendererContainer().createRenderer(project);
    showProject(renderer, false, ["search", "author"].includes(params.get("from")));
}

function findMerchFromUrl() {
    const id = new URLSearchParams(window.location.search).get("merch");
    return merchAllDatas.find(item => String(item.id) === String(id)) || null;
}

function showUrlMerch() {
    if (!hasMerchRoute()) return;
    const merch = findMerchFromUrl();
    if (!merch) return;
    merchSection = isClothingMerch(merch) ? "clothes" : "other";
    showProject(merchContainer.createRenderer(merch), false, true);
}

document.addEventListener("project:select", event => {
    const renderer = event.detail?.renderer;
    if (renderer?.type === "merch") {
        const url = new URL(window.location);
        url.search = "";
        url.searchParams.set("merch", String(renderer.id));
        window.history.pushState({ view: "merch", merchId: String(renderer.id) }, "", url);
        showProject(renderer, false, true);
        return;
    }
    showProject(renderer, true, true);
});

document.addEventListener("news:select", event => {
    const article = event.detail?.article;
    if (article?.slug) showNewsArticle(article.slug);
});
window.addEventListener("news:edit", event => {
    const articleId = event.detail?.articleId;
    if (Number.isSafeInteger(Number(articleId)) && Number(articleId) > 0) showArticleEditor(articleId);
});
window.addEventListener("news:view", event => {
    const articleId = event.detail?.articleId;
    if (Number.isSafeInteger(Number(articleId)) && Number(articleId) > 0) showArticlePreview(articleId);
});
document.addEventListener("news:back", () => showNews());
window.addEventListener("news:updated", () => {
    newsArticles = null;
    newsContainer = null;
});

document.addEventListener("project:open-content", event => {
    showProject(event.detail?.renderer, false, true);
});

document.addEventListener("project:back", event => {
    if (activeRenderer?.type === "merch") {
        showMerch();
        return;
    }
    if (new URLSearchParams(window.location.search).get("from") === "author") {
        showAuthorPanel();
        return;
    }
    showProjectContainer();
});

window.addEventListener("popstate", event => {
    if (loggedOut) {
        clearCachedViews();
        showHome(false);
        window.history.replaceState({ view: "home" }, "", navigationUrl("home"));
        updateAuthButtons();
        return;
    }
    const params = new URLSearchParams(window.location.search);
    if (params.has("page")) {
        showPage(params.get("page"), false);
        return;
    }
    if (params.has("article_edit")) {
        const articleId = params.get("article_edit");
        if (/^\d+$/.test(articleId)) showArticleEditor(articleId, false);
        else showNews(false);
        return;
    }
    if (params.has("article")) {
        const articleSlug = params.get("article");
        if (!articleSlug) showNews(false);
        else showNewsArticle(articleSlug, false);
        return;
    }
    if (params.has("news")) {
        showNews(false);
        return;
    }
    if (params.has("author")) {
        if (params.get("author")) showPublicAuthor(params.get("author"), false);
        else showAuthorPanel(false);
        return;
    }
    pages.unload();
    if (params.has("order")) {
        showOrderStatus(params.get("order"), { addHistory: false, fromOrders: true });
        return;
    }
    if (params.has("order_success")) {
        showOrderStatus(params.get("order_success"), { addHistory: false, fromOrders: false });
        return;
    }
    if (params.has("orders")) {
        const orderId = params.get("orders");
        if (orderId && /^\d+$/.test(orderId)) {
            showOrderStatus(orderId, { addHistory: false, fromOrders: true });
        } else {
            showMyOrdersPage(false);
        }
        return;
    }
    if (params.has("cart") || params.has("order_cancel")) {
        showCartPage(false, params.has("order_cancel") ? "Le paiement a été annulé. Votre panier est conservé." : "");
        return;
    }
    if (hasMerchRoute()) {
        showMerch(false);
        return;
    }
    if (hasProjectRoute() || params.has("search")) {
        showProjects(false);
        return;
    }
    showHome(false);
});

window.addEventListener("pageshow", event => {
    if (!event.persisted || !loggedOut) return;
    clearCachedViews();
    showHome(false);
    window.history.replaceState({ view: "home" }, "", navigationUrl("home"));
    updateAuthButtons();
});

function clearCachedViews() {
    clearAuthorPage();
    activeRenderer?.unload?.();
    activeRenderer = null;
    projectContainer?.renderers.forEach(renderer => renderer.unload?.());
    merchContainer?.renderers.forEach(renderer => renderer.unload?.());
    window.projects = [];
    window.authors = [];
    linkedAuthors = [];
    projectContainer = null;
    merchContainer = null;
    projectsLoading = null;
    merchLoading = null;
    newsContainer = null;
    newsArticles = null;
    newsLoading = null;
    projectContainerElement.replaceChildren();
    cartPage?.remove();
    cartPage = null;
}

var userLang = "";
var localFile;
window.userLang = userLang;
window.localFile = localFile;

const TRACKS_FETCH = "https://tracks.melide-s-account.workers.dev/tracks";
const IMG_URL_FETCH = "https://img.melide.music/";

window.TRACKS_FETCH = TRACKS_FETCH;
window.IMG_URL_FETCH = IMG_URL_FETCH;
