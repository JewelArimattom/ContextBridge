import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import "./tokens.css";
import "./site.css";
import Script from "next/script";

const title = "ContextBridge | Move chats between AI assistants";
const description = "A browser extension for Chrome and Brave. Save project context locally and move it between ChatGPT, Claude, Gemini and DeepSeek.";
export const metadata: Metadata = {
  title, description, icons: { icon: "/mark.svg" },
  other: { "site-kind": "software", "page-type": "software" },
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" data-type="software" data-ground="sky" data-radius="soft" data-buttons="arrow" data-motion="on" suppressHydrationWarning>
    <head>
      <meta property="og:title" content={title}/><meta property="og:description" content={description}/>
      <meta property="og:type" content="website"/><meta property="og:image" content="/share.jpg"/>
      <link rel="preload" href="/fonts/hanken.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/>
      {["system","ui/cards","motion/motion","layout/layout","icons/icon"].map(s => <link key={s} rel="stylesheet" href={"/assets/"+s+".css"}/>)}
      <script dangerouslySetInnerHTML={{__html:"document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)"}}/>
    </head>
    <body>{children}
      <Script strategy="afterInteractive" crossOrigin="anonymous" type="module" src="/assets/system.js"/>
      <Script strategy="afterInteractive" crossOrigin="anonymous" type="module" src="/assets/motion/motion.js"/>
      <Script strategy="afterInteractive" crossOrigin="anonymous" type="module" src="/assets/layout/layout.js"/>
    </body>
  </html>
}

