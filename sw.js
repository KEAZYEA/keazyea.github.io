/* 📣 Keazyea's Intelligence Hub — the service worker, for Chrome notifications only.
   It does nothing else: no caching, no offline copy — every page still comes fresh from the site.
   A push (sent by api/_push.js when there's a new giveaway, promo code or announcement — or a message
   from the admin just to you) carries no message: this asks the server what the newest notice says
   (with this browser's own address, so a message just for you comes back), shows it, and puts a 1 on
   the installed app's icon.
   Tapping the notification opens the site on your 📬 Inbox (or brings an open tab to it). */
const API = "https://kih-store.vercel.app/api/push";
const FALLBACK = { title: "🎁 Something new on Keazyea's Intelligence Hub", body: "Tap to see what's new.", url: "?open=inbox", tag: "kih" };

// this browser's push address (null if it can't be had)
async function myEndpoint() {
    try { const sub = await self.registration.pushManager.getSubscription(); return sub ? sub.endpoint : null; } catch (e) { return null; }
}
async function latestNotice() {
    try {
        const endpoint = await myEndpoint();
        const r = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ action: "latest", ...(endpoint ? { endpoint } : {}) }) });
        const j = await r.json();
        return j && j.notice && j.notice.title ? j.notice : FALLBACK;
    } catch (e) { return FALLBACK; }
}

self.addEventListener("push", (event) => {
    event.waitUntil((async () => {
        const n = await latestNotice();
        await self.registration.showNotification(n.title, { body: n.body || "", icon: "images/KIH.jpg", tag: n.tag || "kih", renotify: true, data: { url: n.url || FALLBACK.url } });
        try { if (self.navigator.setAppBadge) await self.navigator.setAppBadge(1); } catch (e) { } // (the 1 on the installed app's icon)
    })());
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const url = new URL((event.notification.data && event.notification.data.url) || FALLBACK.url, self.registration.scope).href;
    event.waitUntil((async () => {
        const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const tab = open.find(c => c.url.startsWith(self.registration.scope));
        if (tab) { await tab.focus(); try { await tab.navigate(url); } catch (e) { } return; }
        await self.clients.openWindow(url);
    })());
});

// (a new version of this file takes over straight away)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
