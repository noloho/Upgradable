import { defineConfig } from 'vite';

export default defineConfig({
  // relative asset paths: the build works under any sub-path
  // (GitHub Pages /Upgradable/, a portfolio sub-folder, itch.io zip upload)
  base: './',
});
