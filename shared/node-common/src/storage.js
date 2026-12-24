const Minio = require('minio');
const { randomUUID } = require('crypto');
const { HttpError } = require('./errors');
const { sleep } = require('./config');
const ALLOWED = new Set(['pdf', 'zip', 'doc', 'docx', 'ppt', 'pptx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'py', 'js', 'java', 'c', 'cpp', 'sql', 'ipynb']);
const parse = (u) => { const x = new URL(u); return { endPoint: x.hostname, port: Number(x.port) || (x.protocol === 'https:' ? 443 : 80), useSSL: x.protocol === 'https:' }; };

// internal client talks to minio:9000 inside Docker; the public client only SIGNS URLs for the browser host.
function createStorage({ endpoint, publicEndpoint, accessKey, secretKey, bucket, maxBytes, log }) {
  const internal = new Minio.Client({ ...parse(endpoint), accessKey, secretKey });
  const pub = new Minio.Client({ ...parse(publicEndpoint || endpoint), accessKey, secretKey, region: 'us-east-1' });
  return {
    async ensureBucket(retries = 40) {
      for (let i = 0; i < retries; i++) {
        try { if (!(await internal.bucketExists(bucket))) await internal.makeBucket(bucket, 'us-east-1'); return; }
        catch { log?.warn(`minio not ready (${i + 1}/${retries})`); await sleep(2000); }
      }
      throw new Error('minio unavailable');
    },
    validate(fileName, size) {
      const ext = (fileName.split('.').pop() || '').toLowerCase();
      if (!ALLOWED.has(ext)) throw new HttpError(422, 'file_type_not_allowed');
      if (!(size > 0) || size > maxBytes) throw new HttpError(422, 'file_too_large');
    },
    makeKey(prefix, fileName) { return `${prefix}/${randomUUID()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`; },
    presignPut: (key, seconds = 300) => pub.presignedPutObject(bucket, key, seconds),
    presignGet: (key, seconds = 300, respHeaders) => pub.presignedGetObject(bucket, key, seconds, respHeaders),
    async stat(key) {
      try { return await internal.statObject(bucket, key); }
      catch (e) { if (e.code === 'NotFound') throw new HttpError(422, 'file_not_uploaded'); throw new HttpError(503, 'storage_unavailable'); }
    },
  };
}
module.exports = { createStorage };
