import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WattWatch · Smart Energy Monitor",
    short_name: "WattWatch",
    description:
      "IoT-based appliance energy monitoring, live NILM disaggregation, and household bill forecasting.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b111e",
    theme_color: "#10b981",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any"
      }
    ]
  };
}
