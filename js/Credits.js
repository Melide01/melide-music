import { applyAuthorStyle } from "/js/AuthorProfile.js";

export function projectCredits(data, authors) {
    return authors
        .map(author => ({ author, type: data.authorCollaboratorTypes?.[author.id] || "" }))
        .filter(credit => credit.type);
}

export function createCreditsTable(credits) {
    const table = document.createElement("table");
    table.className = "track_credits";
    const head = table.createTHead().insertRow();
    ["Auteur", "Rôles"].forEach(label => {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = label;
        head.appendChild(cell);
    });
    const body = table.createTBody();
    credits.forEach(credit => {
        const row = body.insertRow();
        const link = document.createElement("a");
        link.href = `?author=${encodeURIComponent(credit.author.slug || credit.author.id)}`;
        link.textContent = credit.author.name || "Auteur";
        applyAuthorStyle(link, { profileFont: credit.author.profileFont });
        row.insertCell().appendChild(link);
        row.insertCell().textContent = credit.type;
    });
    return table;
}

export function createCreditsSection(data, authors) {
    const credits = projectCredits(data, authors);
    if (!credits.length) return null;
    const section = document.createElement("section");
    section.className = "project_credits ver";
    const heading = document.createElement("h3");
    heading.textContent = "Crédits";
    section.append(heading, createCreditsTable(credits));
    return section;
}
