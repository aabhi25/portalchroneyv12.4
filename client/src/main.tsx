import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import 'katex/dist/katex.min.css';
import { reloadForNewVersion } from "./lib/lazyPage";

// A page's supporting file was removed by a deploy: reload once to get the new version.
window.addEventListener("vite:preloadError", (event) => {
  if (reloadForNewVersion()) event.preventDefault();
});

createRoot(document.getElementById("root")!).render(<App />);
