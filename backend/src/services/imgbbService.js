const axios = require('axios');
const FormData = require('form-data');
const env = require('../config/env');
const { AppError } = require('../middlewares/errorMiddleware');

const IMGBB_UPLOAD_ENDPOINT = 'https://api.imgbb.com/1/upload';

/**
 * Uploads an image buffer or base64 string to ImgBB and returns hosted URLs.
 * @param {Object} params
 * @param {Buffer} [params.buffer] - Binary image buffer from Multer
 * @param {string} [params.base64] - Base64 encoded image string (with or without data URI prefix)
 * @param {string} [params.name] - Optional file name
 */
const uploadToImgBB = async ({ buffer, base64, name = 'payment_proof' }) => {
  if (!env.IMGBB_API_KEY) {
    throw new AppError('IMGBB_API_KEY is not configured on the server.', 503);
  }

  let encodedImage = '';
  if (Buffer.isBuffer(buffer)) {
    encodedImage = buffer.toString('base64');
  } else if (typeof base64 === 'string' && base64.trim().length > 0) {
    encodedImage = base64.replace(/^data:image\/\w+;base64,/, '').trim();
  } else {
    throw new AppError('No image buffer or base64 data provided for upload.', 400);
  }

  const form = new FormData();
  form.append('image', encodedImage);
  form.append('name', name);

  try {
    const response = await axios.post(
      `${IMGBB_UPLOAD_ENDPOINT}?key=${encodeURIComponent(env.IMGBB_API_KEY)}`,
      form,
      {
        headers: {
          ...form.getHeaders(),
        },
        timeout: 20000,
        maxBodyLength: Infinity,
      }
    );

    const payload = response.data;
    if (!payload || !payload.success || !payload.data) {
      throw new AppError('ImgBB rejected the uploaded image.', 502);
    }

    return {
      url: payload.data.url,
      displayUrl: payload.data.display_url || payload.data.url,
      deleteUrl: payload.data.delete_url || null,
      thumbUrl: payload.data.thumb ? payload.data.thumb.url : payload.data.url,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    const remoteMessage =
      error.response?.data?.error?.message || error.message || 'ImgBB upload failed';
    throw new AppError(`Payment proof upload failed: ${remoteMessage}`, 502);
  }
};

module.exports = {
  uploadToImgBB,
};
