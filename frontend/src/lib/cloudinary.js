import { apiRequest } from './api'

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])

export async function uploadCloudinaryFile(file, folder) {
  if (!(file instanceof File)) throw new Error('Choose a file to upload.')
  if (!allowedTypes.has(file.type)) throw new Error('Choose a JPEG, PNG, WebP, GIF, MP4, or WebM file.')
  const maxBytes = ['avatars', 'messages'].includes(folder) ? 8 * 1024 * 1024 : 60 * 1024 * 1024
  if (file.size < 1 || file.size > maxBytes) {
    throw new Error(folder === 'avatars' ? 'Profile photos can be up to 8 MB.' : folder === 'messages' ? 'Chat photos can be up to 8 MB.' : 'Photos, GIFs, and videos can be up to 60 MB.')
  }

  const grant = await apiRequest('/api/media/upload-signature', {
    method: 'POST',
    body: { folder, contentType: file.type, sizeBytes: file.size },
  })

  const form = new FormData()
  form.append('file', file)
  form.append('api_key', grant.apiKey)
  form.append('timestamp', String(grant.timestamp))
  form.append('folder', grant.folder)
  form.append('public_id', grant.publicId)
  form.append('overwrite', 'false')
  form.append('signature', grant.signature)

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(grant.cloudName)}/${grant.resourceType}/upload`
  let response
  try {
    response = await fetch(endpoint, { method: 'POST', body: form, credentials: 'omit' })
  } catch {
    throw new Error('Could not reach Cloudinary. Check your connection and try again.')
  }
  const result = await response.json().catch(() => ({}))
  if (!response.ok || typeof result.secure_url !== 'string') {
    throw new Error(result.error?.message || 'Cloudinary could not store this file. Please try again.')
  }
  let mediaUrl
  try { mediaUrl = new URL(result.secure_url) } catch { mediaUrl = null }
  if (!mediaUrl || mediaUrl.protocol !== 'https:' || mediaUrl.hostname !== 'res.cloudinary.com') {
    throw new Error('Cloudinary returned an invalid media link. Please try again.')
  }
  return mediaUrl.href
}
