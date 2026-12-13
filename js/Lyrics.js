function parseTimecode(value) {
    const match = String(value || "").match(/^(\d+):([0-5]\d)$/);
    return match ? `${match[1]}:${match[2]}` : "";
}

export function parseLyrics(value) {
    const sections = [];
    let current = { title: "", timecode: "", lines: [] };

    for (const rawLine of String(value || "").split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        const heading = line.match(/^#\s+(.+?)(?:\s+\{(\d+):([0-5]\d)\})?$/);
        if (heading) {
            if (current.title || current.lines.length) sections.push(current);
            current = { title: heading[1].trim(), timecode: heading[2] ? `${heading[2]}:${heading[3]}` : "", lines: [] };
            continue;
        }

        const timed = line.match(/^\{(\d+):([0-5]\d)(?::(\d{1,3}))?\}\s*/);
        const timecode = timed ? `${timed[1]}:${timed[2]}${timed[3] ? `:${timed[3]}` : ""}` : "";
        const afterTime = timed ? line.slice(timed[0].length) : line;
        const bound = afterTime.match(/^\(@(\d+)\)\s*/);
        const content = bound ? afterTime.slice(bound[0].length) : afterTime;
        const explanationMatch = content.match(/\s+\[([^\]]*)\]\s*$/);
        const lyric = explanationMatch ? content.slice(0, explanationMatch.index).trimEnd() : content;
        current.lines.push({
            timecode,
            author: bound ? bound[1] : "",
            text: lyric,
            explanation: explanationMatch ? explanationMatch[1] : ""
        });
    }

    if (current.title || current.lines.length) sections.push(current);
    return sections;
}

export function serializeLyrics(sections) {
    return sections.map(section => {
        const lines = section.lines.map(line => {
            const timecode = line.timecode.trim();
            const prefix = timecode ? `{${timecode}} ` : "";
            const text = line.text.trim().replace(/\s*\r?\n\s*/g, " ");
            const explanation = line.explanation.trim().replace(/\s*\r?\n\s*/g, " ");
            const author = /^\d+$/.test(String(line.author || "")) ? `(@${line.author}) ` : "";
            return `${prefix}${author}${text}${explanation ? ` [${explanation}]` : ""}`;
        });
        const title = section.title.trim();
        const timecode = parseTimecode(section.timecode);
        const heading = title ? `# ${title}${timecode ? ` {${timecode}}` : ""}` : "";
        return [heading, ...lines].filter(Boolean).join("\n");
    }).filter(Boolean).join("\n\n");
}
