import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wattwatch",
  description:
    "WattWatch — IoT-based appliance energy monitoring and awareness system built with Next.js, Supabase, and Vercel.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "WattWatch"
  },
  icons: {
    icon: "/icon.svg"
  }
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

const supabaseOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
      : null;
  } catch {
    return null;
  }
})();

export default function RootLayout({
  children
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {supabaseOrigin && (
          <>
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={supabaseOrigin} />
          </>
        )}
        {/* Instant 0ms Theme + Low-End Network/Device Hint without flash of unstyled content */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=new URLSearchParams(location.search);var t=p.get('theme')||localStorage.getItem('wattwatch-theme')||'dark';var r=document.documentElement;r.setAttribute('data-theme',t);if(t==='dark'){r.classList.add('dark');}else{r.classList.remove('dark');}var c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;var lowNet=!!(c&&(c.saveData||/^(slow-2g|2g|3g)$/i.test(String(c.effectiveType||''))));var lowMem=typeof navigator.deviceMemory==='number'&&navigator.deviceMemory<=2;var lowCpu=typeof navigator.hardwareConcurrency==='number'&&navigator.hardwareConcurrency<=4&&window.innerWidth<1024;if(lowNet||lowMem||lowCpu){r.setAttribute('data-perf','low');}}catch(e){}})();`
          }}
        />
      </head>
      <body>
        <div className="dot-canvas" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
