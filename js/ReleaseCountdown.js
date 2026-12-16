import { getRemainingTime, formatRemainingTime } from "/js/Utils.js";

export function projectReleaseTime(project) {
    const releaseDate = project.release_date || project.released_date;
    return releaseDate ? new Date(releaseDate).getTime() : NaN;
}

export function createReleaseCountdown(project, onRelease = null) {
    const releaseDate = project.release_date || project.released_date;
    const releasedAt = projectReleaseTime(project);
    const initialNow = Date.now();
    if (!Number.isFinite(releasedAt) || releasedAt <= initialNow) return null;

    const creationAt = project.creation_date ? new Date(project.creation_date).getTime() : NaN;
    const hasProgress = Number.isFinite(creationAt) && creationAt < releasedAt;
    const element = document.createElement("div");
    element.className = "release_countdown";
    let progress;
    if (hasProgress) {
        progress = document.createElement("div");
        progress.className = "progression_bar";
        progress.setAttribute("role", "progressbar");
        progress.setAttribute("aria-label", "Progression jusqu'à la sortie");
        progress.setAttribute("aria-valuemin", "0");
        progress.setAttribute("aria-valuemax", "100");
        element.appendChild(progress);
    }
    const remaining = document.createElement("span");
    element.appendChild(remaining);
    let timer;
    const update = (now = Date.now()) => {
        const time = getRemainingTime(releaseDate, now);
        if (!time) {
            element.dispatchEvent(new Event("release"));
            element.remove();
            if (onRelease) onRelease();
            return;
        }
        if (progress) {
            const percentage = Math.max(0, Math.min(100, (now - creationAt) / (releasedAt - creationAt) * 100));
            progress.style.setProperty("--percentage", percentage);
            progress.setAttribute("aria-valuenow", String(Math.round(percentage)));
        }
        remaining.textContent = `Dans ${formatRemainingTime(time)}`;
        timer = window.setTimeout(update, Math.min(time.milliseconds, time.unit === "second" ? 1000 : 60000));
    };
    update(initialNow);
    return { element, destroy: () => window.clearTimeout(timer) };
}
