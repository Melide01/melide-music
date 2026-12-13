const MAX_BYTES = 10 * 1024 * 1024;
const MAX_DURATION = 10 * 60;
const BAR_COUNT = 24;

function audioDuration(url, signal) {
    return new Promise((resolve, reject) => {
        const audio = new Audio();
        const finish = (error, duration) => {
            audio.removeEventListener("loadedmetadata", loaded);
            audio.removeEventListener("error", failed);
            signal.removeEventListener("abort", aborted);
            audio.removeAttribute("src");
            audio.load();
            if (error) reject(error);
            else resolve(duration);
        };
        const loaded = () => finish(null, audio.duration);
        const failed = () => finish(new Error("Impossible de lire la durée du fichier audio."));
        const aborted = () => finish(new DOMException("Aborted", "AbortError"));
        if (signal.aborted) { aborted(); return; }
        audio.addEventListener("loadedmetadata", loaded, { once: true });
        audio.addEventListener("error", failed, { once: true });
        signal.addEventListener("abort", aborted, { once: true });
        audio.preload = "metadata";
        audio.src = url;
    });
}

async function readAudio(response, signal) {
    const length = Number(response.headers.get("Content-Length"));
    if (length > MAX_BYTES) throw new Error("Le fichier audio est trop volumineux pour la visualisation.");
    if (!response.body) throw new Error("Le fichier audio est vide.");
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BYTES) {
                await reader.cancel();
                throw new Error("Le fichier audio est trop volumineux pour la visualisation.");
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    const bytes = new Uint8Array(size);
    let offset = 0;
    chunks.forEach(chunk => { bytes.set(chunk, offset); offset += chunk.byteLength; });
    return bytes.buffer;
}

export async function renderAudioWaveform(container, url, signal) {
    container.replaceChildren();
    try {
        let response;
        try {
            response = await fetch(url, { signal, cache: "no-store" });
        } catch (error) {
            if (signal.aborted) throw error;
            throw new Error("Impossible de charger le fichier audio (réseau ou CORS).", { cause: error });
        }
        if (!response.ok) {
            if (response.status === 404) throw new Error("Fichier audio introuvable ou morceau non publié (HTTP 404).");
            throw new Error(`Impossible de charger le fichier audio (HTTP ${response.status}).`);
        }
        const bytes = await readAudio(response, signal);
        const objectUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
        let duration;
        try {
            duration = await audioDuration(objectUrl, signal);
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
        if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION) {
            throw new Error("Visualisation disponible pour les morceaux de 10 minutes maximum.");
        }
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) throw new Error("La visualisation audio n’est pas prise en charge par ce navigateur.");
        const context = new AudioContext();
        let decoded;
        try {
            decoded = await context.decodeAudioData(bytes);
        } finally {
            await context.close();
        }
        if (signal.aborted) return;
        const values = Array.from({ length: BAR_COUNT }, (_, index) => {
            const start = Math.floor(index * decoded.length / BAR_COUNT);
            const end = Math.floor((index + 1) * decoded.length / BAR_COUNT);
            const step = Math.max(1, Math.floor((end - start) / 512));
            let sum = 0;
            let samples = 0;
            for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
                const data = decoded.getChannelData(channel);
                for (let i = start; i < end; i += step) {
                    sum += data[i] * data[i];
                    samples++;
                }
            }
            return samples ? Math.sqrt(sum / samples) : 0;
        });
        const peak = Math.max(...values);
        const bars = document.createElement("div");
        bars.className = "track_waveform_bars";
        bars.setAttribute("role", "img");
        bars.setAttribute("aria-label", "Visualisation du volume du morceau");
        values.forEach((value, index) => {
            const bar = document.createElement("span");
            bar.style.setProperty("--volume", String(peak ? value / peak : 0));
            bar.style.setProperty("--idx", String(index));
            bars.appendChild(bar);
        });
        container.replaceChildren(bars);
    } catch (error) {
        if (signal.aborted) return;
        console.error("Could not render audio waveform.", error);
        container.textContent = error.message || "Impossible de créer la visualisation audio.";
    }
}
