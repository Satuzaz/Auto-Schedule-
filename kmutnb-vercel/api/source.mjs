const DEPARTMENT = "https://cs.kmutnb.ac.th";
const TERM = /^\/course(?:_[1-3]_25[0-9]{2})?\.jsp$/;
const PDF = /^\/upload\/[1-3]-25[0-9]{2}\/csb?\/[\p{L}\p{M}\p{Nd} _.()-]+\.pdf$/u;
const MAX_FILE = 4_000_000;
const BASIC_HEADERS = { "X-Content-Type-Options": "nosniff", "Content-Type": "text/plain; charset=utf-8" };

function error(status, message, extra = {}) {
  return new Response(message, { status, headers: { ...BASIC_HEADERS, "Cache-Control": "no-store", ...extra } });
}

async function readFile(response) {
  if (Number(response.headers.get("content-length")) > MAX_FILE) {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > MAX_FILE) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

export default {
  async fetch(request) {
    if (request.method !== "GET") return error(405, "GET required", { Allow: "GET" });
    if (request.headers.get("X-Schedule-Client") !== "1") return error(403, "App request required");
    const path = new URL(request.url).searchParams.get("path") || "";
    const isPdf = PDF.test(path);
    if (path.length > 300 || (!isPdf && !TERM.test(path))) return error(400, "Invalid department path");

    try {
      const response = await globalThis.fetch(new URL(path, DEPARTMENT), {
        redirect: "error",
        signal: AbortSignal.timeout(13000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return response.status === 404
          ? error(404, "Department document not found")
          : error(502, "Department website unavailable");
      }
      const body = await readFile(response);
      if (!body) return error(413, "File exceeds hosted download limit");
      if (isPdf && body.subarray(0, 5).toString("ascii") !== "%PDF-") return error(502, "Department response is not a PDF");
      return new Response(body, {
        headers: {
          ...BASIC_HEADERS,
          "Content-Type": isPdf ? "application/pdf" : BASIC_HEADERS["Content-Type"],
          "Cache-Control": "no-cache",
          "Vercel-CDN-Cache-Control": isPdf ? "s-maxage=300" : "s-maxage=60",
        },
      });
    } catch {
      return error(502, "Could not load the department website");
    }
  },
};
