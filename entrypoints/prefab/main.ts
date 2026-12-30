import rendererHtml from "./renderer.html?raw";

/** Replace this sandbox page with the official bundled Prefab renderer. */
function bootPrefabRenderer(): void {
  document.open();
  document.write(rendererHtml);
  document.close();
}

bootPrefabRenderer();
