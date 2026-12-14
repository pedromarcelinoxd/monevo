import type { MetadataRoute } from "next";

/** Permite instalar o Monevo na tela inicial e abrir sem a barra do navegador. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Monevo",
    short_name: "Monevo",
    description: "Finanças e organização pessoal.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#08090a",
    theme_color: "#08090a",
    lang: "pt-BR",
    icons: [
      { src: "/app-icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
