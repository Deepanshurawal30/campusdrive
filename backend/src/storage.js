const { createClient } = require('@supabase/supabase-js');
const config = require('./config');

let supabaseClient = null;

function getClient() {
  if (!supabaseClient) {
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables');
    }
    supabaseClient = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } }
    );
  }
  return supabaseClient;
}

async function uploadObject(storageKey, buffer, contentType) {
  const supabase = getClient();
  const { error } = await supabase.storage
    .from(config.supabaseBucket)
    .upload(storageKey, buffer, { contentType, upsert: false });

  if (error && !error.message.toLowerCase().includes('already exists')) {
    throw new Error(`Object storage upload failed: ${error.message}`);
  }
  return storageKey;
}

async function downloadObject(storageKey) {
  const supabase = getClient();
  const { data, error } = await supabase.storage
    .from(config.supabaseBucket)
    .download(storageKey);

  if (error) {
    throw new Error(`Object storage download failed: ${error.message}`);
  }
  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function createSignedUrl(storageKey, expiresInSeconds = 300) {
  const supabase = getClient();
  const { data, error } = await supabase.storage
    .from(config.supabaseBucket)
    .createSignedUrl(storageKey, expiresInSeconds);

  if (error) {
    throw new Error(`Failed to create signed URL: ${error.message}`);
  }
  return data.signedUrl;
}

async function deleteObject(storageKey) {
  const supabase = getClient();
  const { error } = await supabase.storage
    .from(config.supabaseBucket)
    .remove([storageKey]);

  if (error) {
    throw new Error(`Object storage delete failed: ${error.message}`);
  }
}

module.exports = {
  uploadObject,
  downloadObject,
  createSignedUrl,
  deleteObject,
};
