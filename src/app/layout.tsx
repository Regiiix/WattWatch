import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans-ui",
  display: "swap"
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-mono-telemetry",
  display: "swap"
});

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
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/wattwatch-plug-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/wattwatch-plug-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" }
    ],
    apple: [
      { url: "/icons/wattwatch-plug-apple-touch-icon.png", sizes: "180x180", type: "image/png" }
    ]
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
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        {/* LCP preload: moves the auth background SVG into the browser's
            critical discovery path so it starts fetching in parallel with
            HTML parsing rather than waiting for CSS to be parsed first.
            This eliminates the ~1,400 ms discovery gap identified in Lighthouse. */}
        <link
          rel="preload"
          as="image"
          href="/images/smart-home-energy-bg.svg"
          fetchPriority="high"
        />
        {supabaseOrigin && (
          <>
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={supabaseOrigin} />
          </>
        )}
        {/* Instant 0ms Theme + Low-End Device + Session Boot Hint without flash of unstyled content */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=new URLSearchParams(location.search);var rawT=p.get('theme')||localStorage.getItem('wattwatch-theme');var t=(rawT==='dark'||rawT==='light')?rawT:'light';var r=document.documentElement;r.setAttribute('data-theme',t);if(t==='dark'){r.classList.add('dark');}else{r.classList.remove('dark');}var c=navigator.connection||navigator.mozConnection||navigator.webkitConnection;var lowNet=!!(c&&(c.saveData||/^(slow-2g|2g|3g)$/i.test(String(c.effectiveType||''))));var lowMem=typeof navigator.deviceMemory==='number'&&(navigator.deviceMemory<=2||(navigator.deviceMemory<=4&&window.innerWidth<768));var lowCpu=typeof navigator.hardwareConcurrency==='number'&&navigator.hardwareConcurrency<=4&&window.innerWidth<1024;var redMotion=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);if(lowNet||lowMem||lowCpu||redMotion){r.setAttribute('data-perf','low');}var hasSes=location.hash.length>1||/(\\?|&)(access_token|refresh_token|code|demo|preview|type=recovery|error_description)=/i.test(location.search);if(!hasSes){var chk=function(st){if(!st)return false;for(var i=0;i<st.length;i++){var k=st.key(i);if(k&&k.indexOf('sb-')===0&&k.indexOf('-auth-token')!==-1&&k.indexOf('code-verifier')===-1&&st.getItem(k)){return true;}}return false;};hasSes=chk(sessionStorage)||(!!localStorage.getItem('wattwatch-paired-auth-uid')&&chk(localStorage));}if(hasSes){r.setAttribute('data-session','1');}}catch(e){}})();`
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
