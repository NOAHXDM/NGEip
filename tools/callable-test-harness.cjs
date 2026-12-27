const assert = require("node:assert/strict");
const { createServer } = require("node:http");

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
if (!authHost?.startsWith("127.0.0.1:") || !firestoreHost?.startsWith("127.0.0.1:")) {
  throw new Error("只允許本機 Auth 與 Firestore Emulator");
}

function serve(handlers) {
  return createServer((req, res) => {
    let raw = "";
    req.on("data", chunk => { raw += chunk; });
    req.on("end", () => {
      req.body = raw ? JSON.parse(raw) : undefined;
      req.header = req.get = name => req.headers[name.toLowerCase()];
      res.status = code => { res.statusCode = code; return res; };
      res.send = body => {
        if (typeof body === "object") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(body));
        } else {
          res.end(body);
        }
        return res;
      };
      res.json = res.send;
      const handler = handlers[req.url.slice(1)];
      if (!handler) { res.statusCode = 404; res.end(); return; }
      handler(req, res);
    });
  });
}

async function startCallables(handlers) {
  const server = serve(handlers);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    async call(name, data, { idToken, origin } = {}) {
      const headers = { "Content-Type": "application/json" };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      if (origin) headers.Origin = origin;
      const response = await fetch(`${baseUrl}/${name}`, { method: "POST", headers, body: JSON.stringify({ data }) });
      return { status: response.status, body: await response.json().catch(() => null), headers: response.headers };
    },
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

async function authRequest(method, body) {
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=demo-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  return result;
}

async function signIn(email, password = "password123") {
  const { localId, idToken } = await authRequest("signInWithPassword", { email, password, returnSecureToken: true });
  return { uid: localId, idToken };
}

async function signUpThenSignIn(email) {
  await authRequest("signUp", { email, password: "password123", returnSecureToken: true });
  return signIn(email);
}

module.exports = { authHost, authRequest, firestoreHost, signIn, signUpThenSignIn, startCallables };
