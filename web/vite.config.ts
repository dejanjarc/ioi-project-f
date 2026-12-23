import { defineConfig } from 'vite'

export default defineConfig({
  // Only assets referenced by application modules belong in the static site.
  publicDir: false,
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        assetFileNames(asset) {
          const source = asset.originalFileNames.find((path) => path.startsWith('../data/'))
          return source ? source.slice(3) : 'assets/[name]-[hash][extname]'
        },
      },
    },
  },
})
