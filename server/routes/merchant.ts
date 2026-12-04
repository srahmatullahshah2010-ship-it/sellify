import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../db.ts';
import { slugify } from '../crypto.ts';
import { requireAuth, requirePinUnlocked, sanitizeImageUrl } from '../middleware.ts';

export const merchantRouter = Router();

merchantRouter.use(requireAuth, requirePinUnlocked);

function getPlanLimits(userId: string, isPro: boolean) {
  if (isPro) {
    return { maxStores: 999, maxProducts: 99999 };
  }
  const sRow = db
    .prepare(`SELECT value FROM platform_settings WHERE key = 'free_max_stores'`)
    .get() as { value: string } | undefined;
  const pRow = db
    .prepare(`SELECT value FROM platform_settings WHERE key = 'free_max_products'`)
    .get() as { value: string } | undefined;
  return {
    maxStores: Math.max(1, Number(sRow?.value || 1)),
    maxProducts: Math.max(1, Number(pRow?.value || 25)),
  };
}

/* ===========================
   IMAGE UPLOADS (LOCAL + CLOUDINARY)
   =========================== */
merchantRouter.get('/uploads/config', (_req, res) => {
  const cloudName = process.env.VITE_CLOUDINARY_CLOUD_NAME || '';
  const uploadPreset = process.env.VITE_CLOUDINARY_UPLOAD_PRESET || '';
  res.json({
    cloudinaryConfigured: Boolean(cloudName && uploadPreset),
    cloudName,
    uploadPreset,
  });
});

merchantRouter.post('/uploads', (req, res) => {
  const filename = String(req.body?.filename || 'image.png').slice(0, 120);
  const mimeType = String(req.body?.mimeType || '');
  const dataBase64 = String(req.body?.dataBase64 || '');

  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
  if (!allowedMimes.has(mimeType)) {
    res.status(400).json({ error: 'Only PNG, JPG, and WebP images are supported.' });
    return;
  }

  // Strip data URI prefix if present
  const cleanBase64 = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
  if (!cleanBase64 || cleanBase64.length > 7_000_000) {
    res.status(400).json({ error: 'Image file is missing or exceeds 5MB size limit.' });
    return;
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO uploads (id, user_id, filename, mime_type, data_base64) VALUES (?, ?, ?, ?, ?)`
  ).run(id, req.auth!.user.id, filename, mimeType, cleanBase64);

  res.status(201).json({
    id,
    url: `/api/public/uploads/${id}`,
  });
});

/* ===========================
   STORES & STORE SETTINGS
   =========================== */
merchantRouter.get('/stores', (req, res) => {
  const stores = db
    .prepare(
      `SELECT s.*, ss.shipping_fee, ss.free_shipping_threshold, ss.cod_enabled, ss.tax_rate, ss.announcement_text
       FROM stores s
       LEFT JOIN store_settings ss ON ss.store_id = s.id
       WHERE s.user_id = ?
       ORDER BY s.created_at ASC`
    )
    .all(req.auth!.user.id);

  res.json({ stores });
});

merchantRouter.post('/stores', (req, res) => {
  const userId = req.auth!.user.id;
  const limits = getPlanLimits(userId, req.auth!.subscription.isPro);
  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM stores WHERE user_id = ?`)
    .get(userId) as { cnt: number };

  if (countRow.cnt >= limits.maxStores) {
    res.status(403).json({
      error: `Free plan allows up to ${limits.maxStores} store. Upgrade to SELLIFY PRO for unlimited stores.`,
    });
    return;
  }

  const name = String(req.body?.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Store name must be between 2 and 80 characters.' });
    return;
  }

  const requestedSlug = slugify(String(req.body?.slug || name));
  let finalSlug = requestedSlug;
  let suffix = 1;
  while (db.prepare(`SELECT id FROM stores WHERE slug = ?`).get(finalSlug)) {
    finalSlug = `${requestedSlug}-${suffix++}`;
  }

  const storeId = crypto.randomUUID();
  const logoUrl = sanitizeImageUrl(req.body?.logoUrl);
  const description = String(req.body?.description || '').trim().slice(0, 1000);
  const contactEmail = String(req.body?.contactEmail || req.auth!.user.email).trim().slice(0, 120);
  const contactPhone = String(req.body?.contactPhone || '').trim().slice(0, 40);
  const address = String(req.body?.address || '').trim().slice(0, 300);
  const currency = String(req.body?.currency || 'USD').trim().toUpperCase().slice(0, 5) || 'USD';
  const themeAccent = String(req.body?.themeAccent || '#111827').trim().slice(0, 20);
  const themeStyle = ['minimal', 'editorial', 'dark'].includes(req.body?.themeStyle)
    ? req.body.themeStyle
    : 'minimal';

  db.transaction(() => {
    db.prepare(
      `INSERT INTO stores
       (id, user_id, name, slug, logo_url, description, contact_email, contact_phone, address, currency, theme_accent, theme_style, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      storeId,
      userId,
      name,
      finalSlug,
      logoUrl,
      description,
      contactEmail,
      contactPhone,
      address,
      currency,
      themeAccent,
      themeStyle
    );

    db.prepare(
      `INSERT INTO store_settings (store_id, shipping_fee, free_shipping_threshold, cod_enabled, tax_rate, announcement_text)
       VALUES (?, 0, 0, 1, 0, '')`
    ).run(storeId);
  })();

  const created = db
    .prepare(
      `SELECT s.*, ss.shipping_fee, ss.free_shipping_threshold, ss.cod_enabled, ss.tax_rate, ss.announcement_text
       FROM stores s LEFT JOIN store_settings ss ON ss.store_id = s.id WHERE s.id = ?`
    )
    .get(storeId);

  res.status(201).json({ store: created });
});

merchantRouter.patch('/stores/:storeId', (req, res) => {
  const userId = req.auth!.user.id;
  const storeId = req.params.storeId;
  const existing = db
    .prepare(`SELECT * FROM stores WHERE id = ? AND user_id = ?`)
    .get(storeId, userId) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Store not found.' });
    return;
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : String(existing.name);
  if (name.length < 2 || name.length > 80) {
    res.status(400).json({ error: 'Store name must be between 2 and 80 characters.' });
    return;
  }

  let nextSlug = String(existing.slug);
  if (req.body?.slug !== undefined) {
    const candidate = slugify(String(req.body.slug));
    if (candidate.length < 2) {
      res.status(400).json({ error: 'Store URL slug must be at least 2 characters.' });
      return;
    }
    const conflict = db
      .prepare(`SELECT id FROM stores WHERE slug = ? AND id != ?`)
      .get(candidate, storeId);
    if (conflict) {
      res.status(409).json({ error: 'This store URL slug is already taken.' });
      return;
    }
    nextSlug = candidate;
  }

  const logoUrl =
    req.body?.logoUrl !== undefined ? sanitizeImageUrl(req.body.logoUrl) : String(existing.logo_url || '');
  const description =
    req.body?.description !== undefined
      ? String(req.body.description).trim().slice(0, 1000)
      : String(existing.description || '');
  const contactEmail =
    req.body?.contactEmail !== undefined
      ? String(req.body.contactEmail).trim().slice(0, 120)
      : String(existing.contact_email || '');
  const contactPhone =
    req.body?.contactPhone !== undefined
      ? String(req.body.contactPhone).trim().slice(0, 40)
      : String(existing.contact_phone || '');
  const address =
    req.body?.address !== undefined
      ? String(req.body.address).trim().slice(0, 300)
      : String(existing.address || '');
  const currency =
    req.body?.currency !== undefined
      ? String(req.body.currency).trim().toUpperCase().slice(0, 5)
      : String(existing.currency || 'USD');
  const themeAccent =
    req.body?.themeAccent !== undefined
      ? String(req.body.themeAccent).trim().slice(0, 20)
      : String(existing.theme_accent || '#111827');
  const themeStyle = ['minimal', 'editorial', 'dark'].includes(req.body?.themeStyle)
    ? req.body.themeStyle
    : String(existing.theme_style || 'minimal');
  const isPublished =
    typeof req.body?.isPublished === 'boolean'
      ? req.body.isPublished
        ? 1
        : 0
      : Number(existing.is_published);

  const shippingFee =
    req.body?.shippingFee !== undefined ? Math.max(0, Number(req.body.shippingFee) || 0) : undefined;
  const freeShippingThreshold =
    req.body?.freeShippingThreshold !== undefined
      ? Math.max(0, Number(req.body.freeShippingThreshold) || 0)
      : undefined;
  const codEnabled =
    typeof req.body?.codEnabled === 'boolean' ? (req.body.codEnabled ? 1 : 0) : undefined;
  const announcementText =
    req.body?.announcementText !== undefined
      ? String(req.body.announcementText).trim().slice(0, 200)
      : undefined;

  db.transaction(() => {
    db.prepare(
      `UPDATE stores
       SET name = ?, slug = ?, logo_url = ?, description = ?, contact_email = ?, contact_phone = ?,
           address = ?, currency = ?, theme_accent = ?, theme_style = ?, is_published = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(
      name,
      nextSlug,
      logoUrl,
      description,
      contactEmail,
      contactPhone,
      address,
      currency,
      themeAccent,
      themeStyle,
      isPublished,
      storeId,
      userId
    );

    if (
      shippingFee !== undefined ||
      freeShippingThreshold !== undefined ||
      codEnabled !== undefined ||
      announcementText !== undefined
    ) {
      const curSettings = db
        .prepare(`SELECT * FROM store_settings WHERE store_id = ?`)
        .get(storeId) as Record<string, unknown> | undefined;

      db.prepare(
        `INSERT INTO store_settings (store_id, shipping_fee, free_shipping_threshold, cod_enabled, announcement_text, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(store_id) DO UPDATE SET
           shipping_fee = excluded.shipping_fee,
           free_shipping_threshold = excluded.free_shipping_threshold,
           cod_enabled = excluded.cod_enabled,
           announcement_text = excluded.announcement_text,
           updated_at = datetime('now')`
      ).run(
        storeId,
        shippingFee ?? Number(curSettings?.shipping_fee || 0),
        freeShippingThreshold ?? Number(curSettings?.free_shipping_threshold || 0),
        codEnabled ?? Number(curSettings?.cod_enabled ?? 1),
        announcementText ?? String(curSettings?.announcement_text || '')
      );
    }
  })();

  const updated = db
    .prepare(
      `SELECT s.*, ss.shipping_fee, ss.free_shipping_threshold, ss.cod_enabled, ss.tax_rate, ss.announcement_text
       FROM stores s LEFT JOIN store_settings ss ON ss.store_id = s.id WHERE s.id = ?`
    )
    .get(storeId);

  res.json({ store: updated, message: 'Store updated successfully.' });
});

/* ===========================
   PRODUCTS + IMAGES + VARIANTS
   =========================== */
function hydrateProducts(products: Array<Record<string, unknown>>) {
  if (products.length === 0) return [];
  const getImages = db.prepare(
    `SELECT id, image_url, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order ASC`
  );
  const getVariants = db.prepare(
    `SELECT id, variant_name, variant_value, price_adjustment, stock_quantity FROM product_variants WHERE product_id = ?`
  );
  return products.map((p) => ({
    ...p,
    images: getImages.all(p.id as string),
    variants: getVariants.all(p.id as string),
  }));
}

merchantRouter.get('/products', (req, res) => {
  const userId = req.auth!.user.id;
  const storeId = String(req.query.storeId || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();
  const category = String(req.query.category || '').trim();

  let sql = `SELECT p.*, s.name AS store_name, s.currency AS store_currency
             FROM products p
             JOIN stores s ON s.id = p.store_id
             WHERE p.user_id = ?`;
  const params: unknown[] = [userId];

  if (storeId) {
    sql += ` AND p.store_id = ?`;
    params.push(storeId);
  }
  if (category && category !== 'All') {
    sql += ` AND p.category = ?`;
    params.push(category);
  }
  if (search) {
    sql += ` AND (LOWER(p.title) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(p.category) LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY p.created_at DESC`;

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({ products: hydrateProducts(rows) });
});

merchantRouter.post('/products', (req, res) => {
  const userId = req.auth!.user.id;
  const storeId = String(req.body?.storeId || '').trim();
  const store = db.prepare(`SELECT id FROM stores WHERE id = ? AND user_id = ?`).get(storeId, userId);
  if (!store) {
    res.status(404).json({ error: 'Selected store not found.' });
    return;
  }

  const limits = getPlanLimits(userId, req.auth!.subscription.isPro);
  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE user_id = ?`)
    .get(userId) as { cnt: number };

  if (countRow.cnt >= limits.maxProducts) {
    res.status(403).json({
      error: `Free plan supports up to ${limits.maxProducts} products. Upgrade to SELLIFY PRO for unlimited products.`,
    });
    return;
  }

  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim().slice(0, 3000);
  const price = Number(req.body?.price);
  const rawDiscount = req.body?.discountPrice;
  const discountPrice =
    rawDiscount !== undefined && rawDiscount !== '' && rawDiscount !== null
      ? Number(rawDiscount)
      : null;
  const category = String(req.body?.category || 'General').trim().slice(0, 60) || 'General';
  const stockQuantity = Math.max(0, Math.floor(Number(req.body?.stockQuantity) || 0));
  const isAvailable = req.body?.isAvailable !== false ? 1 : 0;
  const images = Array.isArray(req.body?.images) ? req.body.images : [];
  const variants = Array.isArray(req.body?.variants) ? req.body.variants : [];

  if (title.length < 2 || title.length > 140) {
    res.status(400).json({ error: 'Product title must be between 2 and 140 characters.' });
    return;
  }
  if (!Number.isFinite(price) || price < 0) {
    res.status(400).json({ error: 'Price must be a valid non-negative number.' });
    return;
  }
  if (discountPrice !== null && (!Number.isFinite(discountPrice) || discountPrice < 0 || discountPrice > price)) {
    res.status(400).json({ error: 'Discount price must be between 0 and regular price.' });
    return;
  }

  const productId = crypto.randomUUID();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO products (id, store_id, user_id, title, description, price, discount_price, category, stock_quantity, is_available)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(productId, storeId, userId, title, description, price, discountPrice, category, stockQuantity, isAvailable);

    const insertImg = db.prepare(
      `INSERT INTO product_images (id, product_id, image_url, sort_order) VALUES (?, ?, ?, ?)`
    );
    images.slice(0, 8).forEach((imgUrl: unknown, idx: number) => {
      const safeUrl = sanitizeImageUrl(typeof imgUrl === 'string' ? imgUrl : '');
      if (safeUrl) {
        insertImg.run(crypto.randomUUID(), productId, safeUrl, idx);
      }
    });

    const insertVar = db.prepare(
      `INSERT INTO product_variants (id, product_id, variant_name, variant_value, price_adjustment, stock_quantity)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    variants.slice(0, 30).forEach((v: unknown) => {
      if (!v || typeof v !== 'object') return;
      const item = v as Record<string, unknown>;
      const vName = String(item.variantName || '').trim().slice(0, 40);
      const vVal = String(item.variantValue || '').trim().slice(0, 60);
      const vAdj = Number(item.priceAdjustment) || 0;
      const vStock = Math.max(0, Math.floor(Number(item.stockQuantity) || 0));
      if (vName && vVal) {
        insertVar.run(crypto.randomUUID(), productId, vName, vVal, vAdj, vStock);
      }
    });
  })();

  const created = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
  res.status(201).json({ product: hydrateProducts([created])[0] });
});

merchantRouter.patch('/products/:productId', (req, res) => {
  const userId = req.auth!.user.id;
  const productId = req.params.productId;
  const existing = db
    .prepare(`SELECT * FROM products WHERE id = ? AND user_id = ?`)
    .get(productId, userId) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : String(existing.title);
  const description =
    req.body?.description !== undefined
      ? String(req.body.description).trim().slice(0, 3000)
      : String(existing.description || '');
  const price = req.body?.price !== undefined ? Number(req.body.price) : Number(existing.price);
  const rawDiscount = req.body?.discountPrice;
  const discountPrice =
    rawDiscount !== undefined
      ? rawDiscount === '' || rawDiscount === null
        ? null
        : Number(rawDiscount)
      : (existing.discount_price as number | null);
  const category =
    req.body?.category !== undefined
      ? String(req.body.category).trim().slice(0, 60) || 'General'
      : String(existing.category);
  const stockQuantity =
    req.body?.stockQuantity !== undefined
      ? Math.max(0, Math.floor(Number(req.body.stockQuantity) || 0))
      : Number(existing.stock_quantity);
  const isAvailable =
    typeof req.body?.isAvailable === 'boolean'
      ? req.body.isAvailable
        ? 1
        : 0
      : Number(existing.is_available);

  if (title.length < 2 || title.length > 140) {
    res.status(400).json({ error: 'Product title must be between 2 and 140 characters.' });
    return;
  }
  if (!Number.isFinite(price) || price < 0) {
    res.status(400).json({ error: 'Price must be a valid non-negative number.' });
    return;
  }
  if (discountPrice !== null && (!Number.isFinite(discountPrice) || discountPrice < 0 || discountPrice > price)) {
    res.status(400).json({ error: 'Discount price must be between 0 and regular price.' });
    return;
  }

  db.transaction(() => {
    db.prepare(
      `UPDATE products
       SET title = ?, description = ?, price = ?, discount_price = ?, category = ?,
           stock_quantity = ?, is_available = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(title, description, price, discountPrice, category, stockQuantity, isAvailable, productId, userId);

    if (Array.isArray(req.body?.images)) {
      db.prepare(`DELETE FROM product_images WHERE product_id = ?`).run(productId);
      const insertImg = db.prepare(
        `INSERT INTO product_images (id, product_id, image_url, sort_order) VALUES (?, ?, ?, ?)`
      );
      req.body.images.slice(0, 8).forEach((imgUrl: unknown, idx: number) => {
        const safeUrl = sanitizeImageUrl(typeof imgUrl === 'string' ? imgUrl : '');
        if (safeUrl) {
          insertImg.run(crypto.randomUUID(), productId, safeUrl, idx);
        }
      });
    }

    if (Array.isArray(req.body?.variants)) {
      db.prepare(`DELETE FROM product_variants WHERE product_id = ?`).run(productId);
      const insertVar = db.prepare(
        `INSERT INTO product_variants (id, product_id, variant_name, variant_value, price_adjustment, stock_quantity)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      req.body.variants.slice(0, 30).forEach((v: unknown) => {
        if (!v || typeof v !== 'object') return;
        const item = v as Record<string, unknown>;
        const vName = String(item.variantName || '').trim().slice(0, 40);
        const vVal = String(item.variantValue || '').trim().slice(0, 60);
        const vAdj = Number(item.priceAdjustment) || 0;
        const vStock = Math.max(0, Math.floor(Number(item.stockQuantity) || 0));
        if (vName && vVal) {
          insertVar.run(crypto.randomUUID(), productId, vName, vVal, vAdj, vStock);
        }
      });
    }
  })();

  const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as Record<string, unknown>;
  res.json({ product: hydrateProducts([updated])[0] });
});

merchantRouter.delete('/products/:productId', (req, res) => {
  const result = db
    .prepare(`DELETE FROM products WHERE id = ? AND user_id = ?`)
    .run(req.params.productId, req.auth!.user.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json({ message: 'Product deleted.' });
});

/* ===========================
   CUSTOMERS
   =========================== */
merchantRouter.get('/customers', (req, res) => {
  const userId = req.auth!.user.id;
  const storeId = String(req.query.storeId || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  let sql = `SELECT c.*, s.name AS store_name, s.currency AS store_currency
             FROM customers c
             JOIN stores s ON s.id = c.store_id
             WHERE c.user_id = ?`;
  const params: unknown[] = [userId];

  if (storeId) {
    sql += ` AND c.store_id = ?`;
    params.push(storeId);
  }
  if (search) {
    sql += ` AND (LOWER(c.name) LIKE ? OR LOWER(c.email) LIKE ? OR LOWER(c.phone) LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY c.total_spent DESC, c.created_at DESC`;

  const customers = db.prepare(sql).all(...params);
  res.json({ customers });
});

merchantRouter.get('/customers/:customerId', (req, res) => {
  const userId = req.auth!.user.id;
  const customer = db
    .prepare(
      `SELECT c.*, s.name AS store_name, s.currency AS store_currency
       FROM customers c
       JOIN stores s ON s.id = c.store_id
       WHERE c.id = ? AND c.user_id = ?`
    )
    .get(req.params.customerId, userId);

  if (!customer) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }

  const orders = db
    .prepare(
      `SELECT id, order_number, total_amount, status, payment_method, created_at
       FROM orders WHERE customer_id = ? AND user_id = ? ORDER BY created_at DESC`
    )
    .all(req.params.customerId, userId);

  res.json({ customer, orders });
});

/* ===========================
   ORDERS & TRANSACTIONAL STOCK
   =========================== */
const ALLOWED_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'] as const;
const STOCK_ACTIVE_STATUSES = new Set(['Confirmed', 'Processing', 'Shipped', 'Delivered']);

merchantRouter.get('/orders', (req, res) => {
  const userId = req.auth!.user.id;
  const storeId = String(req.query.storeId || '').trim();
  const status = String(req.query.status || '').trim();
  const search = String(req.query.search || '').trim().toLowerCase();

  let sql = `SELECT o.*, s.name AS store_name, s.currency AS store_currency
             FROM orders o
             JOIN stores s ON s.id = o.store_id
             WHERE o.user_id = ?`;
  const params: unknown[] = [userId];

  if (storeId) {
    sql += ` AND o.store_id = ?`;
    params.push(storeId);
  }
  if (status && status !== 'All') {
    sql += ` AND o.status = ?`;
    params.push(status);
  }
  if (search) {
    sql += ` AND (LOWER(o.order_number) LIKE ? OR LOWER(o.customer_name) LIKE ? OR LOWER(o.customer_phone) LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  sql += ` ORDER BY o.created_at DESC`;

  const orders = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const getItems = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`);
  const hydrated = orders.map((o) => ({
    ...o,
    items: getItems.all(o.id as string),
  }));

  res.json({ orders: hydrated });
});

merchantRouter.patch('/orders/:orderId/status', (req, res) => {
  const userId = req.auth!.user.id;
  const orderId = req.params.orderId;
  const nextStatus = String(req.body?.status || '').trim();

  if (!ALLOWED_STATUSES.includes(nextStatus as (typeof ALLOWED_STATUSES)[number])) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  try {
    const updatedOrder = db.transaction(() => {
      const order = db
        .prepare(`SELECT * FROM orders WHERE id = ? AND user_id = ?`)
        .get(orderId, userId) as
        | {
            id: string;
            customer_id: string;
            status: string;
            stock_deducted: number;
            total_amount: number;
          }
        | undefined;

      if (!order) {
        throw new Error('NOT_FOUND');
      }

      const items = db
        .prepare(`SELECT * FROM order_items WHERE order_id = ?`)
        .all(orderId) as Array<{
        product_id: string | null;
        variant_id: string | null;
        product_title: string;
        quantity: number;
      }>;

      let nextStockDeducted = order.stock_deducted;

      // Reduce stock automatically when confirmed (or moved to processing/shipped/delivered from Pending)
      if (STOCK_ACTIVE_STATUSES.has(nextStatus) && order.stock_deducted === 0) {
        for (const item of items) {
          if (!item.product_id) continue;
          const prod = db
            .prepare(`SELECT id, title, stock_quantity FROM products WHERE id = ? AND user_id = ?`)
            .get(item.product_id, userId) as
            | { id: string; title: string; stock_quantity: number }
            | undefined;

          if (!prod) continue;
          if (prod.stock_quantity < item.quantity) {
            throw new Error(`INSUFFICIENT_STOCK:${prod.title}`);
          }

          db.prepare(
            `UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = datetime('now') WHERE id = ?`
          ).run(item.quantity, prod.id);

          if (item.variant_id) {
            const variant = db
              .prepare(`SELECT id, stock_quantity FROM product_variants WHERE id = ?`)
              .get(item.variant_id) as { id: string; stock_quantity: number } | undefined;
            if (variant && variant.stock_quantity >= item.quantity) {
              db.prepare(
                `UPDATE product_variants SET stock_quantity = stock_quantity - ? WHERE id = ?`
              ).run(item.quantity, variant.id);
            }
          }
        }
        nextStockDeducted = 1;
      }

      // Restore stock automatically when a confirmed order is cancelled
      if (nextStatus === 'Cancelled' && order.stock_deducted === 1) {
        for (const item of items) {
          if (!item.product_id) continue;
          db.prepare(
            `UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
          ).run(item.quantity, item.product_id, userId);

          if (item.variant_id) {
            db.prepare(
              `UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?`
            ).run(item.quantity, item.variant_id);
          }
        }
        nextStockDeducted = 0;
      }

      // Adjust customer total_spent when moving to/from Cancelled
      if (order.status !== 'Cancelled' && nextStatus === 'Cancelled') {
        db.prepare(
          `UPDATE customers SET total_spent = MAX(0, total_spent - ?), updated_at = datetime('now') WHERE id = ?`
        ).run(order.total_amount, order.customer_id);
      } else if (order.status === 'Cancelled' && nextStatus !== 'Cancelled') {
        db.prepare(
          `UPDATE customers SET total_spent = total_spent + ?, updated_at = datetime('now') WHERE id = ?`
        ).run(order.total_amount, order.customer_id);
      }

      db.prepare(
        `UPDATE orders SET status = ?, stock_deducted = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
      ).run(nextStatus, nextStockDeducted, orderId, userId);

      return db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
    })();

    res.json({ order: updatedOrder, message: `Order marked as ${nextStatus}.` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') {
      res.status(404).json({ error: 'Order not found.' });
    } else if (msg.startsWith('INSUFFICIENT_STOCK:')) {
      const title = msg.split(':')[1] || 'Product';
      res.status(400).json({ error: `Insufficient stock to confirm order for "${title}".` });
    } else {
      res.status(500).json({ error: 'Unable to update order status.' });
    }
  }
});

/* ===========================
   DASHBOARD & REAL ANALYTICS
   =========================== */
merchantRouter.get('/analytics', (req, res) => {
  const userId = req.auth!.user.id;
  const storeId = String(req.query.storeId || '').trim();
  const range = String(req.query.range || '30d');

  const storeFilter = storeId ? ` AND store_id = ?` : '';
  const baseParams: unknown[] = storeId ? [userId, storeId] : [userId];

  const kpiOrders = db
    .prepare(
      `SELECT
         COUNT(*) AS total_orders,
         COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total_amount ELSE 0 END), 0) AS total_sales,
         COALESCE(AVG(CASE WHEN status != 'Cancelled' THEN total_amount END), 0) AS avg_order_value,
         COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending_orders,
         COALESCE(SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END), 0) AS delivered_orders
       FROM orders
       WHERE user_id = ?${storeFilter}`
    )
    .get(...baseParams) as Record<string, number>;

  const productCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM products WHERE user_id = ?${storeFilter}`)
    .get(...baseParams) as { cnt: number };

  const customerCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM customers WHERE user_id = ?${storeFilter}`)
    .get(...baseParams) as { cnt: number };

  const groupFormat =
    range === 'monthly' ? `%Y-%m` : range === 'weekly' ? `%Y-W%W` : `%Y-%m-%d`;

  const revenueSeries = db
    .prepare(
      `SELECT strftime('${groupFormat}', created_at) AS period,
              COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total_amount ELSE 0 END), 0) AS revenue,
              COUNT(*) AS orders
       FROM orders
       WHERE user_id = ?${storeFilter}
       GROUP BY period
       ORDER BY period ASC
       LIMIT 30`
    )
    .all(...baseParams);

  const customerGrowth = db
    .prepare(
      `SELECT strftime('${groupFormat}', created_at) AS period,
              COUNT(*) AS new_customers
       FROM customers
       WHERE user_id = ?${storeFilter}
       GROUP BY period
       ORDER BY period ASC
       LIMIT 30`
    )
    .all(...baseParams);

  const bestSellingProducts = db
    .prepare(
      `SELECT oi.product_title,
              SUM(oi.quantity) AS units_sold,
              SUM(oi.total_price) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = ?${storeId ? ' AND o.store_id = ?' : ''} AND o.status != 'Cancelled'
       GROUP BY oi.product_title
       ORDER BY units_sold DESC, revenue DESC
       LIMIT 6`
    )
    .all(...baseParams);

  const recentOrders = db
    .prepare(
      `SELECT o.id, o.order_number, o.customer_name, o.total_amount, o.status, o.created_at, s.currency AS store_currency
       FROM orders o
       JOIN stores s ON s.id = o.store_id
       WHERE o.user_id = ?${storeId ? ' AND o.store_id = ?' : ''}
       ORDER BY o.created_at DESC
       LIMIT 6`
    )
    .all(...baseParams);

  res.json({
    kpis: {
      totalSales: Number(kpiOrders.total_sales || 0),
      totalOrders: Number(kpiOrders.total_orders || 0),
      averageOrderValue: Number(kpiOrders.avg_order_value || 0),
      pendingOrders: Number(kpiOrders.pending_orders || 0),
      deliveredOrders: Number(kpiOrders.delivered_orders || 0),
      totalProducts: Number(productCount.cnt || 0),
      totalCustomers: Number(customerCount.cnt || 0),
    },
    revenueSeries,
    customerGrowth,
    bestSellingProducts,
    recentOrders,
  });
});
