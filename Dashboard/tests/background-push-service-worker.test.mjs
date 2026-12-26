import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import vm from "node:vm";

const serviceWorkerSource = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");

function createServiceWorkerHarness(windowClients) {
  const handlers = new Map();
  const notifications = [];
  const messages = [];
  const worker = {
    registration: {
      scope: "https://example.test/Home-Control-Dashboard/",
      showNotification: async (title, options) => {
        notifications.push({ title, options });
      },
    },
    location: { origin: "https://example.test" },
    clients: {
      matchAll: async () => windowClients,
      claim: async () => undefined,
      openWindow: async (url) => messages.push({ opened: url }),
    },
    addEventListener: (type, handler) => handlers.set(type, handler),
    skipWaiting: () => undefined,
  };

  vm.runInNewContext(serviceWorkerSource, {
    self: worker,
    URL,
    Set,
    Promise,
    Request,
    Response,
    fetch: async () => new Response("ok"),
    caches: { open: async () => ({}) },
  });

  return { worker, handlers, notifications, messages };
}

describe("background push service worker delivery", () => {
  it("forwards a push to visible Dashboard clients without showing a duplicate system notification", async () => {
    const clientMessages = [];
    const client = {
      visibilityState: "visible",
      postMessage: (message) => clientMessages.push(message),
    };
    const harness = createServiceWorkerHarness([client]);
    const handler = harness.handlers.get("push");
    assert.equal(typeof handler, "function");

    let pending;
    handler({
      data: { json: () => ({ title: "Door", body: "Opened", tone: "warning", source: "door" }) },
      waitUntil: (promise) => { pending = promise; },
    });
    await pending;

    assert.equal(clientMessages.length, 1);
    assert.equal(clientMessages[0].type, "HOME_CONTROL_PUSH_NOTIFICATION");
    assert.equal(clientMessages[0].notification.body, "Opened");
    assert.equal(harness.notifications.length, 0);
  });

  it("shows an OS notification when no Dashboard window is visible", async () => {
    const hiddenClient = { visibilityState: "hidden", postMessage: () => undefined };
    const harness = createServiceWorkerHarness([hiddenClient]);
    const handler = harness.handlers.get("push");

    let pending;
    handler({
      data: { json: () => ({ title: "Water sensor", body: "Leak detected", tone: "error", source: "water" }) },
      waitUntil: (promise) => { pending = promise; },
    });
    await pending;

    assert.equal(harness.notifications.length, 1);
    assert.equal(harness.notifications[0].title, "Water sensor");
    assert.equal(harness.notifications[0].options.body, "Leak detected");
    assert.equal(harness.notifications[0].options.dir, "rtl");
    assert.equal(
      harness.notifications[0].options.data.url,
      "https://example.test/Home-Control-Dashboard/",
    );
  });

  it("drops malformed push payloads without displaying a notification", async () => {
    const harness = createServiceWorkerHarness([]);
    const handler = harness.handlers.get("push");

    let pending;
    handler({
      data: { json: () => ({ title: "", body: "Missing title" }) },
      waitUntil: (promise) => { pending = promise; },
    });
    await pending;

    assert.equal(harness.notifications.length, 0);
  });
});
