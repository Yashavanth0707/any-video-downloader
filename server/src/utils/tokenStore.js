const store = new Map();

const TOKEN_TTL = 300000; // 5 minutes

function createToken(data) {
  const token = "tk_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
  store.set(token, data);
  setTimeout(() => store.delete(token), TOKEN_TTL);
  return token;
}

function getAndDelete(token) {
  const entry = store.get(token);
  if (entry) store.delete(token);
  return entry || null;
}

module.exports = { createToken, getAndDelete };
