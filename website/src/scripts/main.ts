const root = document.documentElement;
const canvas = document.querySelector<HTMLCanvasElement>("#sky");
if (canvas && root.classList.contains("live")) import("./scene").then(({ start }) => start(canvas)).catch((error) => { console.error(error); root.classList.remove("live"); });

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
    button.hidden = !navigator.clipboard;
    button.addEventListener("click", async () => {
        const text = document.getElementById(button.dataset.copy!)!.innerText;
        const label = button.textContent;
        try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; } catch { button.textContent = "Select the text and copy it"; }
        setTimeout(() => (button.textContent = label), 2200);
    });
}
