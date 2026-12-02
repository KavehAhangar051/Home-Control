import Script from "next/script";

const DIAGNOSTICS_BOOTSTRAP = String.raw\`(function () {
  if (new URLSearchParams(window.location.search).get("diagnostics") !== "1") return;

  var issues = [];
  var panel = null;
  var reportNode = null;
  var titleNode = null;

  function environmentReport() {
    var target = document.getElementById("dashboard-workspace-scroll");
    var rect = target ? target.getBoundingClientRect() : null;
    var style = target ? window.getComputedStyle(target) : null;
    var workerState = !("serviceWorker" in navigator)
      ? "unsupported"
      : navigator.serviceWorker.controller
        ? "controlled"
        : "not-controlled";

    return [
      "Browser: " + navigator.userAgent,
      "Viewport: " + window.innerWidth + "x" + window.innerHeight +
        "; screen: " + window.screen.width + "x" + window.screen.height +
        "; DPR: " + window.devicePixelRatio,
      "Online: " + navigator.onLine + "; Service Worker: " + workerState,
      "URL: " + window.location.origin + window.location.pathname,
      "Workspace node: " + (target ? "present" : "missing"),
      "Workspace box: " + (rect
        ? Math.round(rect.width) + "x" + Math.round(rect.height) +
          "; opacity=" + style.opacity + "; display=" + style.display +
          "; visibility=" + style.visibility
        : "unavailable"),
      "Time: " + new Date().toISOString()
    ];
  }

  function render() {
    if (!reportNode) return;
    var lines = environmentReport();
    if (issues.length === 0) lines.push("", "No captured JavaScript errors yet.");
    issues.forEach(function (issue, index) {
      lines.push("", "[" + (index + 1) + "] " + issue.source, issue.message, issue.detail || "");
    });
    reportNode.textContent = lines.join("\\n");
    titleNode.textContent = issues.length
      ? "خطاهای ثبت‌شده: " + issues.length
      : "گزارش تشخیصی فعال است";
  }

  function mount() {
    if (panel || !document.body) return;

    panel = document.createElement("section");
    panel.setAttribute("dir", "rtl");
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "گزارش تشخیصی داشبورد");
    panel.style.cssText =
      "position:fixed;top:env(safe-area-inset-top,8px);left:8px;right:8px;" +
      "z-index:2147483647;max-height:62dvh;overflow:hidden;display:flex;" +
      "flex-direction:column;background:#171717;color:#fff;border:1px solid #d69e36;" +
      "border-radius:14px;box-shadow:0 12px 40px #000b;font:12px/1.6 sans-serif;" +
      "isolation:isolate;";

    var header = document.createElement("div");
    header.style.cssText =
      "display:flex;align-items:center;justify-content:space-between;gap:8px;" +
      "padding:9px 11px;border-bottom:1px solid #ffffff22;";

    titleNode = document.createElement("strong");
    titleNode.textContent = "گزارش تشخیصی فعال است";

    var close = document.createElement("button");
    close.type = "button";
    close.textContent = "بستن";
    close.setAttribute("aria-label", "بستن گزارش");
    close.style.cssText =
      "flex:none;border:1px solid #ffffff44;border-radius:8px;background:#303030;" +
      "color:#fff;padding:5px 12px;font:inherit;";
    close.addEventListener("click", function () {
      panel.style.display = "none";
    });

    header.appendChild(titleNode);
    header.appendChild(close);

    reportNode = document.createElement("pre");
    reportNode.style.cssText =
      "direction:ltr;text-align:left;white-space:pre-wrap;overflow:auto;" +
      "overscroll-behavior:contain;user-select:text;-webkit-user-select:text;" +
      "word-break:break-word;margin:0;padding:10px;max-height:52dvh;" +
      "font:10px/1.65 ui-monospace,monospace;color:#f4f4f5;";

    panel.appendChild(header);
    panel.appendChild(reportNode);
    document.body.appendChild(panel);
    render();
  }

  function addIssue(source, message, detail) {
    issues.push({ source: source, message: message, detail: detail || "" });
    if (issues.length > 6) issues.shift();
    mount();
    render();
  }

  window.addEventListener("error", function (event) {
    if (event instanceof ErrorEvent) {
      addIssue(
        "JavaScript",
        event.message || "Unknown JavaScript error",
        (event.filename || "") + ":" + (event.lineno || 0) + ":" + (event.colno || 0) +
          (event.error && event.error.stack ? "\\n" + event.error.stack : "")
      );
      return;
    }

    var target = event.target;
    if (target instanceof HTMLScriptElement) {
      addIssue("Script resource", "A JavaScript file failed to load.", target.src);
    } else if (target instanceof HTMLLinkElement && target.rel === "stylesheet") {
      addIssue("Stylesheet resource", "A CSS file failed to load.", target.href);
    }
  }, true);

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    addIssue(
      "Unhandled Promise",
      reason && reason.message ? reason.message : String(reason),
      reason && reason.stack ? reason.stack : ""
    );
  });

  window.addEventListener("securitypolicyviolation", function (event) {
    addIssue("Content Security Policy", event.violatedDirective, event.blockedURI);
  });

  window.addEventListener("home-control:runtime-error", function (event) {
    var detail = event.detail || {};
    addIssue("React Error Boundary", detail.message || "React render error",
      [detail.stack || "", detail.componentStack || ""].join("\\n"));
  });

  document.addEventListener("DOMContentLoaded", mount, { once: true });
  if (document.readyState !== "loading") mount();

  window.setTimeout(function () {
    if (!document.getElementById("dashboard-workspace-scroll")) {
      addIssue("Dashboard startup", "Workspace did not mount within 10 seconds.",
        "Check the script and stylesheet load errors above.");
    } else {
      render();
    }
  }, 10000);
})();\`;

export default function RuntimeDiagnosticsBootstrap() {
  return (
    <Script id="home-control-runtime-diagnostics" strategy="beforeInteractive">
      {DIAGNOSTICS_BOOTSTRAP}
    </Script>
  );
}
