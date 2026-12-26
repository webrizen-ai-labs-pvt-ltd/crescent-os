// Runs before the first paint, so the page is laid out once: with 3D if the browser can draw it, without if not.
try {
    if (document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true })) document.documentElement.classList.add("live");
} catch {}
