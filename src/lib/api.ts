let onPinRequiredCallback: (() => void) | null = null;

export function setOnPinRequired(cb: (() => void) | null) {
  onPinRequiredCallback = cb;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const payload = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status === 403 && payload?.code === 'PIN_REQUIRED' && onPinRequiredCallback) {
      onPinRequiredCallback();
    }
    throw new ApiError(
      payload?.error || 'Request failed.',
      res.status,
      payload?.code,
      payload
    );
  }

  return payload as T;
}

export function formatMoney(amount: number, currency = 'USD'): string {
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount) || 0);
  } catch {
    return `${safeCurrency} ${(Number(amount) || 0).toFixed(2)}`;
  }
}

export async function uploadImageFile(file: File): Promise<string> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string | undefined;

  if (cloudName && uploadPreset) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', uploadPreset);
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) {
      throw new Error('Cloudinary upload failed. Check your cloud name and upload preset.');
    }
    const data = await response.json();
    return data.secure_url as string;
  }

  // Built-in server upload fallback when Cloudinary env vars are not configured yet
  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const res = await apiFetch<{ url: string }>('/api/merchant/uploads', {
    method: 'POST',
    body: JSON.stringify({
      filename: file.name,
      mimeType: file.type,
      dataBase64,
    }),
  });
  return res.url;
}
