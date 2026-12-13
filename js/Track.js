import { Metadata } from "/js/Metadata.js";
import { getRemainingTime, formatRemainingTime, isShopLink } from "/js/Utils.js";
import { parseLyrics } from "/js/Lyrics.js";
import { Modal } from "/js/Modal.js";
import { applyAuthorStyle, createAuthorAvatar } from "/js/AuthorProfile.js";
import { page_audio_controls } from "/js/PageAudioControls.js";
import { renderAudioWaveform } from "/js/AudioWaveform.js";
import { projectCredits, createCreditsTable } from "/js/Credits.js";

const lyricsThemes = [
    ["", "Par défaut"],
    ["note", "Note"],
    ["matrix", "Matrix"],
    ["html", "HTML"],
    ["powershell", "PowerShell"],
    ["powerpoint", "PowerPoint"],
    ["message", "Message"],
    ["karaoke", "Karaoké"],
    ["screenplay", "Scénario"],
    ["crafty", "Crafty"]
];

export class Track {
    constructor(project = {}, options = {}) {
        this.data = project && typeof project === "object" ? project : {};
        this.id = this.data.id;
        this.title = this.data.title || (this.data.metadata && this.data.metadata.title) || "";
        this.authors = Array.isArray(this.data.authors) ? this.data.authors : [];
        this.type = this.data.type || "track";
        this.creation_date = this.data.creation_date;
        this.released_date = this.data.released_date;
        this.state = this.data.state || "draft";
        this.metadataData = this.data.metadata && typeof this.data.metadata === "object" ? this.data.metadata : {};
        this.thumbnail = this.metadataData.thumbnail || "/assets/placeholder.webp";
        this.albumTrackCount = Array.isArray(this.data.album_tracks) ? this.data.album_tracks.length : 0;
        this.isExplicit = this.albumTrackCount
            ? this.data.album_tracks.some(track => track?.metadata?.explicit === true || track?.explicit === true)
            : this.metadataData.explicit === true || this.data.explicit === true;
        this.albumRenderer = options.albumRenderer || null;
        this.lyricsTheme = "";
        this.links = this.normalizeLinks(this.metadataData.links);
        this.track_card = null;
        this.track_element = null;
        this.metadata = new Metadata({
            ...this.data,
            title: this.title,
            authors: this.authors,
            links: this.links
        });
        this.releaseTimer = null;
        this.waveformAbort = null;
    }

    audioUrl() {
        if (typeof this.metadataData.audioKey !== "string" || !this.metadataData.audioKey ||
            !Number.isSafeInteger(Number(this.id)) || Number(this.id) < 1) return null;
        const url = new URL(`/public/project-audio/${encodeURIComponent(this.id)}`, "https://api.melide.music");
        url.searchParams.set("v", this.metadataData.audioKey);
        return url.href;
    }

    normalizeLinks(links) {
        if (!Array.isArray(links)) return [];
        return links
            .map(link => {
                const value = typeof link === "string" ? { url: link } : { ...link };
                const markdown = String(value.url || "").match(/^\[([^\]]+)\]\(([^)]+)\)$/);
                if (markdown) return { ...value, label: value.label || markdown[1], url: markdown[2] };
                return value;
            })
            .filter(link => link && typeof link.url === "string" && link.url.trim());
    }

    authorProfiles() {
        const availableAuthors = Array.isArray(window.authors) ? window.authors : [];
        const visibleAuthorIds = this.authors.filter(authorId =>
            !this.data.authorRoles || !this.data.authorRoles[authorId] || this.data.authorRoles[authorId] === "main"
        );
        return visibleAuthorIds
            .map(authorId => availableAuthors.find(author => String(author.id) === String(authorId)))
            .filter(Boolean);
    }

    load(alert = "", from = null) {
        this.unload();
        const section = document.createElement("section");
        section.className = "ver";
        if (from) section.appendChild(this.createNavigation());

        if (alert) {
            const pill = document.createElement("span");
            pill.className = "pill";
            pill.textContent = alert;
            section.appendChild(pill);
        }

        const track = document.createElement("div");
        track.className = "track ver";
        const wrapper = document.createElement("div");
        wrapper.className = "ver";

        const image = document.createElement("img");
        image.src = this.thumbnail;
        image.alt = this.title;

        const content = document.createElement("div");
        content.className = "ver";
        const release = this.createReleaseDisplay();
        if (release) content.appendChild(release.element);

        const title = document.createElement("h2");
        title.textContent = this.title;
        content.appendChild(title);
        content.appendChild(this.createAuthorDisplay());
        content.appendChild(this.createLinkDisplay());

        wrapper.append(image, content);
        track.appendChild(wrapper);
        section.appendChild(track);
        const audioUrl = this.audioUrl();
        if (audioUrl) {
            const waveform = document.createElement("div");
            waveform.className = "track_waveform";
            waveform.setAttribute("role", "status");
            for (const [key, property] of [["barLowColor", "--bar-low-color"], ["barHighColor", "--bar-high-color"]]) {
                if (/^#[0-9a-f]{6}$/i.test(this.metadataData[key] || "")) waveform.style.setProperty(property, this.metadataData[key]);
            }
            section.appendChild(waveform);
            this.waveformAbort = new AbortController();
            void renderAudioWaveform(waveform, audioUrl, this.waveformAbort.signal);
        }
        const contentController = this.createContentController();
        if (contentController) section.appendChild(contentController);

        this.track_element = section;
        document.querySelector("header")?.after(section);
        return section;
    }

    createContentController() {
        const lyrics = this.metadataData.lyrics ?? this.data.lyrics;
        const contents = [];
        if (this.albumTrackCount) {
            contents.push({ label: "Morceaux", render: panel => this.renderAlbumTracks(panel) });
        }
        if (typeof lyrics === "string" && lyrics.trim()) {
            contents.push({ label: "Paroles", render: panel => this.renderLyrics(panel, lyrics) });
        }
        const credits = projectCredits(this.data, this.authorProfiles());
        if (credits.length) {
            contents.push({ label: "Crédits", render: panel => this.renderCredits(panel, credits) });
        }
        if (!contents.length && !this.albumRenderer) return null;

        const controller = document.createElement("section");
        controller.className = "content_controller ver";
        if (this.albumRenderer) {
            const albumLink = document.createElement("a");
            albumLink.className = "content_album_link";
            albumLink.href = "#";
            albumLink.textContent = `Depuis "${this.albumRenderer.title}"`;
            albumLink.addEventListener("click", event => {
                event.preventDefault();
                albumLink.dispatchEvent(new CustomEvent("project:open-content", {
                    bubbles: true,
                    detail: { renderer: this.albumRenderer }
                }));
            });
            controller.appendChild(albumLink);
        }

        if (!contents.length) return controller;
        const tabs = document.createElement("div");
        tabs.className = "content_tabs hor";
        tabs.setAttribute("role", "tablist");
        const panel = document.createElement("div");
        panel.className = "content_panel";

        contents.forEach((content, index) => {
            const tab = document.createElement("button");
            tab.type = "button";
            tab.className = "content_tab";
            tab.textContent = content.label;
            tab.setAttribute("role", "tab");
            tab.setAttribute("aria-selected", String(index === 0));
            tab.addEventListener("click", () => {
                tabs.querySelectorAll("[role='tab']").forEach(item => item.setAttribute("aria-selected", "false"));
                tab.setAttribute("aria-selected", "true");
                content.render(panel);
            });
            tabs.appendChild(tab);
        });

        controller.append(tabs, panel);
        contents[0].render(panel);
        return controller;
    }

    renderCredits(panel, credits) {
        panel.replaceChildren(createCreditsTable(credits));
    }

    renderLyrics(panel, lyrics) {
        this.lyricsUnwatch?.();
        this.lyricsUnwatch = null;
        const wrapper = document.createElement("div");
        wrapper.className = "track_lyrics_view ver";
        const themeLabel = document.createElement("label");
        themeLabel.className = "track_lyrics_theme";
        const themeSelect = document.createElement("select");
        themeSelect.setAttribute("aria-label", "Changer le thème");
        lyricsThemes.forEach(([value, label]) => themeSelect.add(new Option(label, value)));
        themeSelect.value = this.lyricsTheme;
        themeLabel.appendChild(themeSelect);
        const content = document.createElement("div");
        content.className = "lyrics track_lyrics ver";
        if (this.lyricsTheme) content.classList.add(this.lyricsTheme);
        themeSelect.addEventListener("change", () => {
            if (this.lyricsTheme) content.classList.remove(this.lyricsTheme);
            this.lyricsTheme = themeSelect.value;
            if (this.lyricsTheme) content.classList.add(this.lyricsTheme);
        });
        const secondsOf = timecode => {
            const [minutes, seconds, millis = "0"] = String(timecode || "").split(":");
            const total = Number(minutes) * 60 + Number(seconds) + Number(millis.padEnd(3, "0")) / 1000;
            return timecode && Number.isFinite(total) ? total : null;
        };
        const addChars = (element, text) => {
            const chars = Array.from(text);
            element.style.setProperty("--chars", String(chars.length));
            element.replaceChildren(...chars.map((char, index) => {
                const span = document.createElement("span");
                span.className = "lyrics_char";
                span.style.setProperty("--i", String(index));
                span.textContent = char;
                return span;
            }));
        };
        const sections = parseLyrics(lyrics);
        // Message theme: one bound author is randomly "us" (right side); every other author is a sender on the left.
        const lyricAuthors = [...new Set(sections.flatMap(section => section.lines.map(line => line.author)).filter(Boolean))];
        const selfAuthor = lyricAuthors.length ? lyricAuthors[Math.floor(Math.random() * lyricAuthors.length)] : "";
        const authorName = id => (Array.isArray(window.authors) ? window.authors : []).find(author => String(author.id) === String(id))?.name || "";
        const timedItems = [];
        const sectionElements = [];
        const stampers = [];
        const sectionTimes = sections.map(section => secondsOf(section.timecode) ?? secondsOf(section.lines.find(line => line.timecode)?.timecode));
        sections.forEach((section, sectionIndex) => {
            const sectionElement = document.createElement("section");
            sectionElement.className = "track_lyrics_section ver";
            const sectionTime = sectionTimes[sectionIndex];
            if (sectionTime !== null) {
                const nextTime = sectionTimes.slice(sectionIndex + 1).find(time => time !== null);
                sectionElement.classList.add("has_time");
                sectionElements.push({ element: sectionElement, time: sectionTime, end: nextTime ?? 86400 });
            }
            if (section.title) {
                const heading = document.createElement("h3");
                addChars(heading, section.title);
                heading.dataset.trackTitle = this.title;
                if (sectionTime !== null) timedItems.push([heading, sectionTime]);
                sectionElement.appendChild(heading);
            }
            if (section.timecode) {
                const timecode = document.createElement("time");
                timecode.className = "track_lyrics_section_timecode";
                timecode.textContent = section.timecode;
                sectionElement.appendChild(timecode);
            }
            const stamp = document.createElement("time");
            stamp.className = "lyrics_message_time";
            const formatNow = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            stamp.textContent = formatNow();
            sectionElement.appendChild(stamp);
            if (sectionTime !== null) stampers.push([sectionElement, stamp]);
            let previousAuthor = "";
            section.lines.forEach(line => {
                const row = document.createElement("div");
                row.className = "track_lyrics_line";
                if (line.author) {
                    const profile = (Array.isArray(window.authors) ? window.authors : []).find(author => String(author.id) === String(line.author));
                    row.dataset.author = line.author;
                    row.dataset.side = line.author === selfAuthor ? "self" : "other";
                    row.style.setProperty("--author-hue", String((lyricAuthors.indexOf(line.author) * 137 + 20) % 360));
                    if (profile) applyAuthorStyle(row, profile);
                    // Themes decide which of these are visible; the first line of a run also carries the avatar.
                    const sender = document.createElement("span");
                    sender.className = "lyrics_message_sender";
                    sender.textContent = profile?.name || authorName(line.author);
                    row.appendChild(sender);
                    if (line.author !== previousAuthor) {
                        const avatar = document.createElement("img");
                        avatar.className = "lyrics_message_avatar";
                        avatar.src = profile?.thumbnail || "/assets/mld_logo_all_white.png";
                        avatar.alt = "";
                        avatar.loading = "lazy";
                        row.appendChild(avatar);
                        row.dataset.avatar = "";
                    }
                }
                previousAuthor = line.author || "";
                const lineTime = secondsOf(line.timecode);
                if (lineTime !== null) {
                    row.classList.add("has_time");
                    timedItems.push([row, lineTime]);
                }
                const lyric = document.createElement(line.explanation ? "button" : "p");
                lyric.className = line.explanation ? "track_lyrics_text has_explanation" : "track_lyrics_text";
                addChars(lyric, line.text);
                if (line.explanation) {
                    lyric.type = "button";
                    lyric.setAttribute("aria-label", `Afficher l’explication de : ${line.text}`);
                    lyric.addEventListener("click", () => {
                        new Modal({ title: "Explication", content: line.explanation, showInfoIcon: true }).open();
                    });
                    row.appendChild(lyric);
                } else {
                    row.appendChild(lyric);
                }
                sectionElement.appendChild(row);
            });
            content.appendChild(sectionElement);
        });
        const tracked = [];
        timedItems.forEach(([element, time], index) => {
            const next = timedItems[index + 1]?.[1] ?? 86400;
            const typing = Math.min(3, .6 + (element.querySelector?.(".track_lyrics_text")?.textContent.length || 0) * .04);
            tracked.push({ element, time, end: next > time ? next : time + 2, lead: element.tagName === "H3" ? 0 : 0.8, typing, state: "" });
            // Karaoke fills a line over the time it stays on screen.
            if (element.tagName !== "H3") element.style.setProperty("--dur", String(Math.min(6, Math.max(1, next - time))));
        });
        sectionElements.forEach(({ element, time, end }) => tracked.push({ element, time, end, lead: 0, state: "" }));
        wrapper.append(themeLabel, content);
        panel.replaceChildren(wrapper);
        const audioUrl = this.audioUrl();
        if (audioUrl) {
            // Only elements whose state changes are touched; CSS animations then run natively instead of being rescrubbed every frame.
            let lastTime = -1;
            let lastPlaying = false;
            const clear = () => tracked.forEach(item => {
                item.state = "";
                delete item.element.dataset.state;
                item.element.style.removeProperty("--elapsed");
            });
            this.lyricsUnwatch = page_audio_controls.watch(({ url, time, playing }) => {
                const synced = url === audioUrl;
                content.classList.toggle("synced", synced);
                content.classList.toggle("playing", synced && playing);
                if (!synced) { if (lastTime !== -1) clear(); lastTime = -1; return; }
                const jumped = lastTime < 0 || time < lastTime || time - lastTime > 0.5 || (!playing && time !== lastTime) || playing !== lastPlaying;
                lastTime = time;
                lastPlaying = playing;
                const messaging = content.classList.contains("message");
                tracked.forEach(item => {
                    // Message theme: a longer line is "typed" for longer before it is sent.
                    const lead = messaging && item.typing && item.lead ? item.typing : item.lead;
                    const state = time < item.time - lead ? "future" : time < item.time ? "pre" : time < item.end ? "active" : "past";
                    const changed = state !== item.state;
                    if (changed) {
                        item.state = state;
                        item.element.dataset.state = state;
                        // Message theme: a section's timestamp is the viewer's local time at the moment the section starts.
                        if (state === "active") stampers.find(([section]) => section === item.element)?.[1].replaceChildren(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
                    }
                    if (state === "active" && (changed || jumped)) item.element.style.setProperty("--elapsed", (time - item.time).toFixed(3));
                });
            });
        }
    }

    renderAlbumTracks(panel) {
        const list = document.createElement("ol");
        list.className = "album_tracks_list ver";
        this.data.album_tracks.forEach(track => {
            const item = document.createElement("li");
            const link = document.createElement("a");
            link.className = "album_track hor";
            const url = new URL(window.location.href);
            url.search = "";
            url.searchParams.set("project", String(track.id));
            link.href = url;
            link.textContent = track.title || track.metadata?.title || "Morceau sans titre";
            link.addEventListener("click", event => {
                event.preventDefault();
                const renderer = new Track(track, { albumRenderer: this });
                link.dispatchEvent(new CustomEvent("project:select", {
                    bubbles: true,
                    detail: { project: track, renderer }
                }));
            });
            item.appendChild(link);
            list.appendChild(item);
        });
        panel.replaceChildren(list);
    }

    createReleaseDisplay() {
        const releasedAt = new Date(this.released_date).getTime();
        if (!Number.isFinite(releasedAt) || releasedAt <= Date.now()) return null;

        const row = document.createElement("div");
        row.className = "hor align fill";
        const progress = document.createElement("div");
        progress.className = "progress";
        const remaining = document.createElement("span");
        remaining.className = "except";
        row.append(progress, remaining);

        const creationAt = new Date(this.creation_date).getTime();
        const update = () => {
            const time = getRemainingTime(this.released_date);
            if (!time) {
                row.remove();
                this.releaseTimer = null;
                return;
            }

            const total = Number.isFinite(creationAt) && releasedAt > creationAt ? releasedAt - creationAt : releasedAt - Date.now();
            const elapsed = Number.isFinite(creationAt) ? Date.now() - creationAt : 0;
            const percentage = Math.max(0, Math.min(100, (elapsed / total) * 100));
            progress.style.setProperty("--progress", `${percentage}%`);
            remaining.textContent = formatRemainingTime(time);
            this.releaseTimer = window.setTimeout(update, Math.min(time.milliseconds, 60000));
        };

        update();
        return { element: row };
    }

    createAuthorDisplay() {
        const display = document.createElement("div");
        display.className = "hor pfp_display";
        this.authorProfiles().forEach(author => {
            display.appendChild(createAuthorAvatar(author));
        });
        return display;
    }

    createLinkDisplay() {
        const actions = document.createElement("div");
        actions.className = "ver call_action align";
        const audioUrl = this.audioUrl();
        if (audioUrl) {
            const play = document.createElement("button");
            play.type = "button";
            play.className = "track_audio_play";
            play.setAttribute("aria-label", "Écouter");
            play.title = "Écouter";
            const icon = document.createElement("i");
            icon.className = "fa-solid fa-play";
            icon.setAttribute("aria-hidden", "true");
            play.appendChild(icon);
            play.addEventListener("click", () => { void page_audio_controls.play({ url: audioUrl, title: this.title, cover: this.metadataData.thumbnail || null }); });
            actions.appendChild(play);
        }
        this.links.forEach(link => {
            const shop = isShopLink(link.url);
            const service = this.linkService(link.url);
            const anchor = document.createElement("a");
            anchor.href = link.url;
            if (!shop) {
                anchor.target = "_blank";
                anchor.rel = "noreferrer";
            }
            const icon = document.createElement("i");
            icon.className = shop ? "fa-solid fa-bag-shopping" : service.icon;
            const label = document.createElement("p");
            label.textContent = shop ? "Acheter" : service.label || link.label || this.linkLabel(link.url) || "Lien";
            anchor.append(icon, label);
            actions.appendChild(anchor);
        });
        return actions;
    }

    linkService(url) {
        if (/youtube\.com|youtu\.be/i.test(url)) return { icon: "fa-brands fa-youtube", label: "YouTube" };
        if (/spotify\.com/i.test(url)) return { icon: "fa-brands fa-spotify", label: "Spotify" };
        if (/deezer\.com/i.test(url)) return { icon: "fa-brands fa-deezer", label: "Deezer" };
        if (/soundcloud\.com/i.test(url)) return { icon: "fa-brands fa-soundcloud", label: "SoundCloud" };
        return { icon: "fa-solid fa-arrow-up-right-from-square", label: "" };
    }

    linkLabel(url) {
        const match = String(url).match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        return match ? match[1] : "";
    }

    createNavigation() {
        const button = document.createElement("button");
        button.className = "nav back";
        button.type = "button";
        button.textContent = "Retour";
        button.addEventListener("click", () => button.dispatchEvent(new CustomEvent("project:back", { bubbles: true, detail: { renderer: this } })));
        return button;
    }

    unload() {
        this.lyricsUnwatch?.();
        this.lyricsUnwatch = null;
        this.waveformAbort?.abort();
        this.waveformAbort = null;
        if (this.releaseTimer) window.clearTimeout(this.releaseTimer);
        this.releaseTimer = null;
        if (this.metadata) this.metadata.unload();
        if (this.track_element) this.track_element.remove();
        this.track_element = null;
    }

    processContents(child, map) {
        var arr = [];
        for (const text of map) {
            const child_element = document.createElement(child);

            if (text && text.endsWith(".webp")) {

                const img = document.createElement('img');
                img.src = text;
                child_element.appendChild(img);

            } else if (text && text.startsWith("https://")) {

                const icon_map = {
                    "open.spotify": "fa-brands fa-spotify",
                    "soundcloud": "fa-brands fa-soundcloud"
                }

                const a = document.createElement('a');
                const i = document.createElement('i');
                for (const icon of Object.keys(icon_map)) if (text.startsWith("https://" + icon)) i.classList = icon_map[icon];
                a.appendChild(i);
                a.href = text;
                child_element.appendChild(a);

            } else if (/^\d{4}-\d{2}-\d{2}/.test(text)) {

                const d = new Date(text);
                const parse_date = (date) => `${d.getDate()}/${String(d.getMonth() + 1).padStart(2, 0)}/${d.getFullYear()}`
                child_element.textContent = parse_date(d);

            } else {

                child_element.textContent = text;
                
            }
            arr.push(child_element);
        }
        return arr;
    }


    create(onSelect = null, element = "div") {
        
        const parent_element = document.createElement(element);
        parent_element.classList.add(this.albumTrackCount ? "album" : "track", "hor");

        const thumbnail = document.createElement("div");
        thumbnail.className = "track_thumbnail";
        thumbnail.setAttribute("role", "img");
        thumbnail.setAttribute("aria-label", this.title);
        thumbnail.style.backgroundImage = `url(${JSON.stringify(this.thumbnail)})`;
        parent_element.appendChild(thumbnail);

        const metadata = document.createElement("div");
        metadata.classList.add("ver");
        const title = document.createElement("div");
        title.classList = "hor align";
        const pfpDisplay = document.createElement("div");
        
        metadata.appendChild(title);
        if (this.albumTrackCount) {
            const trackCount = document.createElement("p");
            trackCount.textContent = `${this.albumTrackCount} ${this.albumTrackCount === 1 ? "morceau" : "morceaux"}`;
            metadata.appendChild(trackCount);
        }
        metadata.appendChild(pfpDisplay);
        
        if (this.isExplicit) {
            const explicitTag = document.createElement("span");
            explicitTag.className = "explicit_tag";
            explicitTag.textContent = "E";
            title.appendChild(explicitTag);
        }
        const title_text = document.createElement('h2');
        title_text.textContent = this.title;
        title.appendChild(title_text);
        
        pfpDisplay.classList = "pfp_display hor";

        if (this.authors.length) {
            const pfps = this.authorProfiles().map(author => {
                return createAuthorAvatar(author);
            });
            pfpDisplay.append(...pfps);
        };
        
        parent_element.appendChild(metadata);
        this.track_card = parent_element;
        parent_element.addEventListener("click", () => {
            parent_element.dispatchEvent(new CustomEvent("project:select", { bubbles: true, detail: { project: this.data, renderer: this } }));
            if (typeof onSelect === "function") onSelect(this.data, this);
        });

        return parent_element;

    }
}
