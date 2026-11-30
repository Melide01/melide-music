export async function loadPrivatePortrait(image, apiUrl, authorId) {
    const response = await fetch(`${apiUrl}/user/cv/${encodeURIComponent(authorId)}/image`, {
        credentials: "include",
        cache: "no-store",
        redirect: "manual"
    });
    if (!response.ok) throw new Error("Impossible de charger la photo privée du CV.");
    const objectUrl = URL.createObjectURL(await response.blob());
    const release = () => URL.revokeObjectURL(objectUrl);
    image.addEventListener("load", release, { once: true });
    image.addEventListener("error", release, { once: true });
    image.src = objectUrl;
}
