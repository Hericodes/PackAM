"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Share anything on PackAM: phones open their own share sheet (WhatsApp, Instagram, Snapchat, X…); elsewhere a small
 * menu offers WhatsApp, X, Facebook and copying the link. `path` is a PackAM page; the full link is built here.
 */
export function ShareButton({ path, title, text, label = "Share", className = "", tone = "light" }: { path: string; title: string; text: string; label?: string; className?: string; tone?: "light" | "dark" }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const url = () => new URL(path, window.location.origin).toString();

  async function share(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text, url: url() });
        return;
      } catch (error) {
        // Cancelled by the person: nothing to do. Anything else: offer the menu instead.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    setOpen((current) => !current);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      window.setTimeout(() => { setCopied(false); setOpen(false); }, 1500);
    } catch {
      window.prompt("Copy this link:", url());
    }
  }

  const links = () => {
    const link = url();
    return [
      { name: "WhatsApp", href: `https://wa.me/?${new URLSearchParams({ text: `${text} ${link}` })}` },
      { name: "X (Twitter)", href: `https://twitter.com/intent/tweet?${new URLSearchParams({ text, url: link })}` },
      { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: link })}` },
    ];
  };

  const buttonTone = tone === "dark" ? "bg-white/15 text-white hover:bg-white/25" : "bg-black/5 text-black hover:bg-black/10";
  return (
    <div ref={wrapper} className={`relative inline-block ${className}`} onClick={(event) => event.stopPropagation()}>
      <button type="button" onClick={(event) => void share(event)} aria-haspopup="menu" aria-expanded={open} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black ${buttonTone}`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" /><path d="M16 6l-4-4-4 4" /><path d="M12 2v14" /></svg>
        {label}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-48 overflow-hidden rounded-2xl border border-black/10 bg-white py-1 text-sm text-black shadow-xl">
          {links().map((item) => (
            <a key={item.name} role="menuitem" href={item.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className="block px-4 py-2.5 font-semibold hover:bg-[#fff8df]">{item.name}</a>
          ))}
          <button type="button" role="menuitem" onClick={() => void copy()} className="block w-full px-4 py-2.5 text-left font-semibold hover:bg-[#fff8df]">{copied ? "Link copied ✓" : "Copy link"}</button>
        </div>
      )}
    </div>
  );
}
