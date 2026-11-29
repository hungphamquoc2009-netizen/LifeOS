import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import { offlineShell } from "./build/offline.js";

export default defineConfig({
  plugins: [react(), offlineShell()],
});
