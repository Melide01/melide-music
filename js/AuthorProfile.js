const fonts = {
    sans: 'var(--font-sans)',
    serif: 'var(--font-serif)',
    mono: 'var(--font-mono)',
    brand: 'var(--font-brand)',
    oranienbaum: 'var(--font-serif-head)',
    minimal: 'MinimalMono, monospace',
    desespoir: 'AuNomDuDesespoir, serif',
    septcent: 'SeptCentSoixanteDix, monospace',
    fukdat: 'Fukdat, sans-serif'
};

export const authorFonts = [
    ["sans", "Manrope"], ["serif", "Cormorant Garamond"], ["mono", "IBM Plex Mono"],
    ["brand", "Melide"], ["oranienbaum", "Oranienbaum"], ["minimal", "Minimal Mono"],
    ["desespoir", "Au nom du désespoir"], ["septcent", "Sept Cent Soixante Dix"], ["fukdat", "Fukdat"]
];

export function applyAuthorStyle(element, author) {
    if (/^#[0-9a-f]{6}$/i.test(author.foregroundColor || "")) element.style.setProperty("--author-fg", author.foregroundColor);
    if (/^#[0-9a-f]{6}$/i.test(author.backgroundColor || "")) element.style.setProperty("--author-bg", author.backgroundColor);
    if (Object.prototype.hasOwnProperty.call(fonts, author.profileFont)) element.style.setProperty("--author-font", fonts[author.profileFont]);
}

export function createAuthorAvatar(author) {
    const profile = document.createElement("span");
    profile.dataset.name = author.name || "Auteur";
    applyAuthorStyle(profile, author);
    const link = document.createElement("a");
    link.href = `?author=${encodeURIComponent(author.slug || author.id)}`;
    link.setAttribute("aria-label", `Profil de ${author.name || "l’auteur"} (double-clic, toucher ou Entrée)`);
    link.addEventListener("click", event => {
        event.stopPropagation();
        if (event.detail > 0 && event.pointerType !== "touch" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) event.preventDefault();
    });
    link.addEventListener("dblclick", event => {
        event.stopPropagation();
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        window.location.assign(link.href);
    });
    const image = document.createElement("img");
    image.src = author.thumbnail || "/assets/mld_logo_all_white.png";
    image.alt = "";
    link.appendChild(image);
    profile.appendChild(link);
    return profile;
}
