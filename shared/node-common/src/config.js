const required = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing required env var ${k}`);
  return v;
};
const opt = (k, d) => process.env[k] ?? d;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
module.exports = { required, opt, sleep };
