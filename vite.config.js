import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    fs: {
      allow: [
        process.cwd(),
        'C:/Users/Admin/Documents/Codex/outputs/wya3s-refractometer',
        'F:/Documents/Codex/outputs/wya3s-refractometer',
        'D:/work/wya3s-refractometer',
      ],
    },
  },
});
