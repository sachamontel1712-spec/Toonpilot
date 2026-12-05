export async function api(path, { method = "GET", body, text } = {}) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  } else if (text !== undefined) {
    opts.headers["Content-Type"] = "text/plain";
    opts.body = text;
  }
  const res = await fetch(path, opts);
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
    return data;
  }
  if (!res.ok) throw new Error(`Erreur ${res.status}`);
  return await res.text();
}

export async function apiRaw(path, body, headers = {}) {
  const res = await fetch(path, { method: "POST", body, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}
