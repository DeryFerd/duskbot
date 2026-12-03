/** Answers the harness's "duskbot:resolve-proxy" with Chromium's own resolution for that origin (system proxy, PAC script
 * or WPAD, and the bypass list), because Node in the utility process cannot read the computer's proxy settings. */
export function createHarnessProxyAnswer(resolveProxy) {
  return function receive(proc, raw) {
    if (!raw || typeof raw !== "object" || raw.type !== "duskbot:resolve-proxy") return false;
    const requestId = typeof raw.requestId === "string" ? raw.requestId.slice(0, 64) : null;
    if (!requestId) return true;
    let target = null;
    try {
      const url = new URL(String(raw.url));
      if (url.protocol === "http:" || url.protocol === "https:") target = `${url.origin}/`;
    } catch {}
    void (target ? Promise.resolve().then(() => resolveProxy(target)) : Promise.resolve(null)).catch(() => null).then((rule) => {
      try { proc.postMessage({ type: "duskbot:resolve-proxy-result", requestId, rule: typeof rule === "string" ? rule.slice(0, 2048) : null }); } catch {}
    });
    return true;
  };
}
