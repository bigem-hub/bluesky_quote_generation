/**
 * Adapts a Vercel-style (req, res) handler to a Netlify Functions (event) handler
 * so Vercel and Netlify share the exact same api/*.js code with zero duplication.
 */
function wrapVercelHandler(handler) {
  return async (event) => {
    const rawHeaders = event.headers || {};
    const headers = {};
    for (const [k, v] of Object.entries(rawHeaders)) {
      headers[k.toLowerCase()] = v;
    }

    const req = {
      method: event.httpMethod,
      headers,
      query: event.queryStringParameters || {},
      body: event.body || "",
    };

    const resHeaders = { "Content-Type": "application/json" };
    let statusCode = 200;
    let body = "";

    const res = {
      setHeader(name, value) {
        resHeaders[name] = value;
      },
      status(code) {
        statusCode = code;
        return res;
      },
      json(obj) {
        resHeaders["Content-Type"] = "application/json";
        body = JSON.stringify(obj);
        return res;
      },
      send(val) {
        body = typeof val === "string" ? val : JSON.stringify(val);
        return res;
      },
    };

    await handler(req, res);

    return {
      statusCode,
      headers: resHeaders,
      body,
    };
  };
}

module.exports = { wrapVercelHandler };
