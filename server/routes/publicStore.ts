import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../db.ts';

export const publicStoreRouter = Router();

publicStoreRouter.get('/uploads/:id', (req, res) => {
  const row = db
    .prepare(`SELECT mime_type, data_base64 FROM uploads WHERE id = ?`)
    .get(req.params.id) as { mime_type: string; data_base64: string } | undefined;

  if (!row) {
    res.status(404).send('Not found');
    return;
  }

  const buf = Buffer.from(row.data_base64, 'base64');
  res.setHeader('Content-Type', row.mime_type);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(buf);
});

publicStoreRouter.get('/stores/:slug', (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const store = db
    .prepare(
      `SELECT s.id, s.name, s.slug, s.logo_url, s.description, s.contact_email, s.contact_phone,
              s.address, s.currency, s.theme_accent, s.theme_style, s.is_published,
              ss.shipping_fee, ss.free_shipping_threshold, ss.cod_enabled, ss.announcement_text
       FROM stores s
       LEFT JOIN store_settings ss ON ss.store_id = s.id
       WHERE s.slug = ?`
    )
    .get(slug) as Record<string, unknown> | undefined;

  if (!store || !store.is_published) {
    res.status(404).json({ error: 'Storefront not found or currently unpublished.' });
    return;
  }

  const products = db
    .prepare(
      `SELECT id, title, description, price, discount_price, category, stock_quantity, is_available, created_at
       FROM products
       WHERE store_id = ? AND is_available = 1
       ORDER BY created_at DESC`
    )
    .all(store.id as string) as Array<Record<string, unknown>>;

  const getImages = db.prepare(
    `SELECT id, image_url, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order ASC`
  );
  const getVariants = db.prepare(
    `SELECT id, variant_name, variant_value, price_adjustment, stock_quantity FROM product_variants WHERE product_id = ?`
  );

  const hydratedProducts = products.map((p) => ({
    ...p,
    images: getImages.all(p.id as string),
    variants: getVariants.all(p.id as string),
  }));

  res.json({ store, products: hydratedProducts });
});

publicStoreRouter.post('/stores/:slug/checkout', (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const customerName = String(req.body?.customerName || '').trim();
  const customerPhone = String(req.body?.customerPhone || '').trim();
  const customerEmail = String(req.body?.customerEmail || '').trim().toLowerCase();
  const deliveryAddress = String(req.body?.deliveryAddress || '').trim();
  const notes = String(req.body?.notes || '').trim().slice(0, 500);
  const itemsInput = Array.isArray(req.body?.items) ? req.body.items : [];

  if (customerName.length < 2 || customerName.length > 100) {
    res.status(400).json({ error: 'Please provide your full name.' });
    return;
  }
  if (customerPhone.length < 6 || customerPhone.length > 30) {
    res.status(400).json({ error: 'Please provide a valid phone number.' });
    return;
  }
  if (deliveryAddress.length < 5 || deliveryAddress.length > 400) {
    res.status(400).json({ error: 'Please enter a complete delivery address.' });
    return;
  }
  if (itemsInput.length === 0) {
    res.status(400).json({ error: 'Your shopping cart is empty.' });
    return;
  }

  try {
    const receipt = db.transaction(() => {
      const store = db
        .prepare(
          `SELECT s.id, s.user_id, s.name, s.currency, s.is_published,
                  ss.shipping_fee, ss.free_shipping_threshold, ss.cod_enabled
           FROM stores s
           LEFT JOIN store_settings ss ON ss.store_id = s.id
           WHERE s.slug = ?`
        )
        .get(slug) as
        | {
            id: string;
            user_id: string;
            name: string;
            currency: string;
            is_published: number;
            shipping_fee: number;
            free_shipping_threshold: number;
            cod_enabled: number;
          }
        | undefined;

      if (!store || !store.is_published) {
        throw new Error('STORE_UNAVAILABLE');
      }

      let subtotal = 0;
      const lineItems: Array<{
        productId: string;
        variantId: string | null;
        productTitle: string;
        variantLabel: string;
        quantity: number;
        unitPrice: number;
        totalPrice: number;
      }> = [];

      for (const rawItem of itemsInput) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const productId = String(item.productId || '');
        const variantId = item.variantId ? String(item.variantId) : null;
        const quantity = Math.floor(Number(item.quantity));

        if (!productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
          throw new Error('INVALID_ITEM');
        }

        const product = db
          .prepare(
            `SELECT id, title, price, discount_price, stock_quantity, is_available
             FROM products WHERE id = ? AND store_id = ?`
          )
          .get(productId, store.id) as
          | {
              id: string;
              title: string;
              price: number;
              discount_price: number | null;
              stock_quantity: number;
              is_available: number;
            }
          | undefined;

        if (!product || !product.is_available) {
          throw new Error('PRODUCT_UNAVAILABLE');
        }

        if (product.stock_quantity < quantity) {
          throw new Error(`OUT_OF_STOCK:${product.title}`);
        }

        let variantAdj = 0;
        let variantLabel = '';
        if (variantId) {
          const variant = db
            .prepare(
              `SELECT id, variant_name, variant_value, price_adjustment, stock_quantity
               FROM product_variants WHERE id = ? AND product_id = ?`
            )
            .get(variantId, product.id) as
            | {
                id: string;
                variant_name: string;
                variant_value: string;
                price_adjustment: number;
                stock_quantity: number;
              }
            | undefined;

          if (!variant) {
            throw new Error('INVALID_ITEM');
          }
          if (variant.stock_quantity < quantity) {
            throw new Error(`OUT_OF_STOCK:${product.title} (${variant.variant_value})`);
          }
          variantAdj = variant.price_adjustment;
          variantLabel = `${variant.variant_name}: ${variant.variant_value}`;
        }

        const basePrice =
          product.discount_price !== null && product.discount_price < product.price
            ? product.discount_price
            : product.price;
        const unitPrice = Math.max(0, Number((basePrice + variantAdj).toFixed(2)));
        const totalPrice = Number((unitPrice * quantity).toFixed(2));
        subtotal += totalPrice;

        lineItems.push({
          productId: product.id,
          variantId,
          productTitle: product.title,
          variantLabel,
          quantity,
          unitPrice,
          totalPrice,
        });
      }

      if (lineItems.length === 0) {
        throw new Error('INVALID_ITEM');
      }

      subtotal = Number(subtotal.toFixed(2));
      const baseShipping = Number(store.shipping_fee || 0);
      const threshold = Number(store.free_shipping_threshold || 0);
      const shippingFee = threshold > 0 && subtotal >= threshold ? 0 : baseShipping;
      const totalAmount = Number((subtotal + shippingFee).toFixed(2));

      // Upsert customer scoped to store
      let customer = db
        .prepare(`SELECT id FROM customers WHERE store_id = ? AND phone = ?`)
        .get(store.id, customerPhone) as { id: string } | undefined;

      if (!customer) {
        const customerId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO customers (id, store_id, user_id, name, email, phone, address, total_orders, total_spent)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
        ).run(
          customerId,
          store.id,
          store.user_id,
          customerName,
          customerEmail,
          customerPhone,
          deliveryAddress,
          totalAmount
        );
        customer = { id: customerId };
      } else {
        db.prepare(
          `UPDATE customers
           SET name = ?, email = CASE WHEN ? != '' THEN ? ELSE email END,
               address = ?, total_orders = total_orders + 1, total_spent = total_spent + ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          customerName,
          customerEmail,
          customerEmail,
          deliveryAddress,
          totalAmount,
          customer.id
        );
      }

      const orderId = crypto.randomUUID();
      const orderNumber = `SLF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      db.prepare(
        `INSERT INTO orders
         (id, store_id, user_id, customer_id, order_number, customer_name, customer_phone, customer_email,
          delivery_address, subtotal, shipping_fee, total_amount, payment_method, status, stock_deducted, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Cash on Delivery', 'Pending', 0, ?)`
      ).run(
        orderId,
        store.id,
        store.user_id,
        customer.id,
        orderNumber,
        customerName,
        customerPhone,
        customerEmail,
        deliveryAddress,
        subtotal,
        shippingFee,
        totalAmount,
        notes
      );

      const insertItem = db.prepare(
        `INSERT INTO order_items (id, order_id, product_id, variant_id, product_title, variant_label, quantity, unit_price, total_price)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const li of lineItems) {
        insertItem.run(
          crypto.randomUUID(),
          orderId,
          li.productId,
          li.variantId,
          li.productTitle,
          li.variantLabel,
          li.quantity,
          li.unitPrice,
          li.totalPrice
        );
      }

      return {
        orderId,
        orderNumber,
        storeName: store.name,
        currency: store.currency,
        subtotal,
        shippingFee,
        totalAmount,
        paymentMethod: 'Cash on Delivery',
        status: 'Pending',
        items: lineItems,
      };
    })();

    res.status(201).json({
      message: 'Order placed successfully.',
      order: receipt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'STORE_UNAVAILABLE') {
      res.status(404).json({ error: 'This storefront is currently unavailable.' });
    } else if (msg === 'PRODUCT_UNAVAILABLE' || msg === 'INVALID_ITEM') {
      res.status(400).json({ error: 'One or more items in your cart are unavailable.' });
    } else if (msg.startsWith('OUT_OF_STOCK:')) {
      const title = msg.split(':')[1] || 'Item';
      res.status(400).json({ error: `Not enough stock available for "${title}".` });
    } else {
      res.status(500).json({ error: 'Checkout failed. Please try again.' });
    }
  }
});
