import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'


export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: "auth-ui",
              test: /@neondatabase[\\/]auth-ui[\\/]/,
              priority: 10,
            },
            {
              name: "neon-auth-react",
              test: /@neondatabase[\\/](?:auth[\\/]dist[\\/](?:react[\\/]|ui-)|neon-js[\\/]dist[\\/]auth[\\/]react[\\/])/,
              priority: 8,
            },
            {
              name: "neon-auth",
              test: /node_modules[\\/]@neondatabase[\\/]/,
              priority: 5,
            },
            {
              name: "vendor",
              test: /node_modules[\\/]/,
              priority: 0,
            },
          ],
        },
      },
    },
  },
})
