function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

export class PageAudioControls {
    constructor() {
        this.audio = null;
        this.element = null;
        this.revision = 0;
        this.listeners = new Set();
        this.frame = 0;
    }

    state() {
        const active = Boolean(this.audio && this.element && !this.element.hidden && this.audio.getAttribute("src"));
        return { url: active ? this.audio.src : "", time: active ? this.audio.currentTime : 0, playing: active && !this.audio.paused };
    }

    notify() {
        const state = this.state();
        this.listeners.forEach(listener => listener(state));
    }

    watch(listener) {
        this.listeners.add(listener);
        listener(this.state());
        return () => this.listeners.delete(listener);
    }

    tick() {
        this.frame = 0;
        this.notify();
        if (this.audio && !this.audio.paused && this.listeners.size) this.frame = requestAnimationFrame(() => this.tick());
    }

    create() {
        if (this.element) return;
        this.audio = new Audio();
        this.audio.preload = "metadata";
        const element = document.createElement("section");
        element.className = "page_audio_controls";
        element.setAttribute("aria-label", "Lecteur audio");
        const title = document.createElement("strong");
        title.className = "page_audio_title";
        const cover = document.createElement("img");
        cover.className = "page_audio_cover";
        cover.alt = "";
        cover.hidden = true;
        const inner = document.createElement("div");
        inner.className = "page_audio_inner";
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "page_audio_toggle";
        const toggleIcon = document.createElement("i");
        toggleIcon.setAttribute("aria-hidden", "true");
        toggle.appendChild(toggleIcon);
        const close = document.createElement("button");
        close.type = "button";
        close.className = "page_audio_close";
        close.setAttribute("aria-label", "Fermer le lecteur");
        close.title = "Fermer";
        const closeIcon = document.createElement("i");
        closeIcon.className = "fa-solid fa-xmark";
        closeIcon.setAttribute("aria-hidden", "true");
        close.appendChild(closeIcon);
        const timeline = document.createElement("div");
        timeline.className = "page_audio_timeline";
        const elapsed = document.createElement("span");
        const seek = document.createElement("input");
        seek.type = "range";
        seek.min = "0";
        seek.max = "0";
        seek.step = "0.1";
        seek.value = "0";
        seek.disabled = true;
        seek.setAttribute("aria-label", "Position de lecture");
        const duration = document.createElement("span");
        const status = document.createElement("span");
        status.className = "page_audio_status";
        status.setAttribute("role", "status");
        timeline.append(elapsed, seek, duration);
        inner.append(title, toggle, timeline, close, status);
        element.append(cover, inner);
        document.body.appendChild(element);
        this.element = element;
        this.title = title;
        this.cover = cover;
        this.status = status;
        const update = () => {
            const length = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
            const current = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
            const paused = this.audio.paused;
            toggleIcon.className = `fa-solid ${paused ? "fa-play" : "fa-pause"}`;
            toggle.setAttribute("aria-label", paused ? (current > 0 ? "Reprendre" : "Lecture") : "Pause");
            toggle.title = toggle.getAttribute("aria-label");
            seek.disabled = !length;
            seek.max = String(length);
            seek.value = String(Math.min(current, length));
            seek.setAttribute("aria-valuetext", `${formatTime(current)} / ${formatTime(length)}`);
            elapsed.textContent = formatTime(current);
            duration.textContent = formatTime(length);
        };
        ["play", "pause", "ended", "timeupdate", "durationchange", "loadedmetadata", "emptied"].forEach(event =>
            this.audio.addEventListener(event, update));
        ["play", "playing"].forEach(event => this.audio.addEventListener(event, () => { if (!this.frame) this.tick(); }));
        ["pause", "ended", "seeked", "emptied", "loadedmetadata"].forEach(event => this.audio.addEventListener(event, () => this.notify()));
        this.audio.addEventListener("error", () => { status.textContent = "Impossible de lire ce fichier audio."; });
        toggle.addEventListener("click", () => {
            if (this.audio.paused) void this.playCurrent();
            else this.audio.pause();
        });
        seek.addEventListener("input", () => { this.audio.currentTime = Number(seek.value); });
        close.addEventListener("click", () => {
            this.revision++;
            this.audio.pause();
            this.audio.removeAttribute("src");
            this.audio.load();
            element.hidden = true;
            document.body.classList.remove("has_page_audio_controls");
            this.notify();
        });
        update();
    }

    async playCurrent() {
        const revision = ++this.revision;
        this.status.textContent = "";
        try {
            await this.audio.play();
        } catch (error) {
            if (revision !== this.revision) return;
            console.error("Could not play audio.", error);
            this.status.textContent = "Impossible de lire ce fichier audio.";
        }
    }

    mount(parent = document.body) {
        this.create();
        if (this.element.parentNode !== parent) parent.appendChild(this.element);
    }

    play(track) {
        this.load(track);
        return this.playCurrent();
    }

    load({ url, title, cover }) {
        this.create();
        if (this.audio.src !== new URL(url, window.location.href).href) {
            this.revision++;
            this.audio.pause();
            this.audio.src = url;
            this.audio.load();
        }
        this.title.textContent = title || "Morceau";
        if (cover) {
            this.cover.src = cover;
            this.cover.hidden = false;
            this.element.style.setProperty("--page-audio-cover", `url(${JSON.stringify(new URL(cover, window.location.href).href)})`);
        } else {
            this.cover.removeAttribute("src");
            this.cover.hidden = true;
            this.element.style.removeProperty("--page-audio-cover");
        }
        this.element.hidden = false;
        document.body.classList.add("has_page_audio_controls");
        this.notify();
    }
}

export const page_audio_controls = new PageAudioControls();
