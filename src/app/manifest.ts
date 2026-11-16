import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/?pwa=wattwatch-plug-v2",
    name: "WattWatch · Smart Energy Monitor",
    short_name: "WattWatch",
    description:
      "IoT-based appliance energy monitoring, live NILM disaggregation, and household bill forecasting.",
    start_url: "/?pwa=wattwatch-plug-v2",
    scope: "/",
    display: "standalone",
    background_color: "#0b111e",
    theme_color: "#0b111e",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/wattwatch-plug-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/icons/wattwatch-plug-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/icons/wattwatch-plug-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any"
      }
    ]
  };
}
