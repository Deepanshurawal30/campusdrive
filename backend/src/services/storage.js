import { v2 as cloudinary } from 'cloudinary';

function getProvider() {
  return (process.env.STORAGE_PROVIDER || 'cloudinary').toLowerCase();
}

function configureCloudinary() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error('Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are required');
  }
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
}

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_BUCKET || 'campusdrive';
  if (!url || !key) {
    throw new Error('Supabase Storage credentials (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are required');
  }
  return { url: url.replace(/\/$/, ''), key, bucket };
}

/**
 * Uploads a buffer directly to Cloud Object Storage (never local disk).
 * Returns { storageKey, storageUrl }.
 */
export async function uploadObject({ buffer, tenantId, fileName, extension, mimeType, contentHash }) {
  const provider = getProvider();
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const objectPath = `campusdrive/${tenantId}/${contentHash.slice(0, 16)}_${safeName}`;

  if (provider === 'cloudinary') {
    configureCloudinary();
    const resourceType = extension === 'png' || extension === 'jpg' ? 'image' : 'raw';

    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          public_id: objectPath,
          resource_type: resourceType,
          overwrite: true,
          use_filename: true,
        },
        (err, res) => (err ? reject(err) : resolve(res))
      );
      stream.end(buffer);
    });

    return {
      storageKey: `cloudinary:${resourceType}:${result.public_id}`,
      storageUrl: result.secure_url,
    };
  }

  if (provider === 'supabase') {
    const { url, key, bucket } = getSupabaseConfig();
    const uploadRes = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
        'Content-Type': mimeType,
        'x-upsert': 'true',
      },
      body: buffer,
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`Supabase upload failed (${uploadRes.status}): ${errText}`);
    }

    return {
      storageKey: `supabase:${bucket}:${objectPath}`,
      storageUrl: `${url}/storage/v1/object/${bucket}/${objectPath}`,
    };
  }

  throw new Error(`Unsupported STORAGE_PROVIDER: ${provider}`);
}

/**
 * Downloads an object from Cloud Object Storage as a Buffer / Response stream.
 */
export async function fetchObjectStream({ storageKey, storageUrl }) {
  const provider = getProvider();

  if (storageKey.startsWith('supabase:') || provider === 'supabase') {
    const { url, key } = getSupabaseConfig();
    const [, bucket, ...rest] = storageKey.split(':');
    const objectPath = rest.join(':');
    const res = await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
      },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch object from Supabase (${res.status})`);
    }
    return res;
  }

  // Cloudinary public/secure URL fetch
  const res = await fetch(storageUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch object from Cloudinary (${res.status})`);
  }
  return res;
}

/**
 * Deletes an object from Cloud Object Storage.
 */
export async function deleteObject(storageKey) {
  if (!storageKey) return;

  if (storageKey.startsWith('cloudinary:')) {
    configureCloudinary();
    const [, resourceType, ...rest] = storageKey.split(':');
    const publicId = rest.join(':');
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType || 'raw' });
    return;
  }

  if (storageKey.startsWith('supabase:')) {
    const { url, key } = getSupabaseConfig();
    const [, bucket, ...rest] = storageKey.split(':');
    const objectPath = rest.join(':');
    await fetch(`${url}/storage/v1/object/${bucket}/${objectPath}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
      },
    });
  }
}
