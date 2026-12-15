import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  try {
    const sql = neon(process.env.DATABASE_URL || process.env.CARSOTOCARE_DATABASE_URL);

    if (req.method === 'GET') {
     const [orders, customers, items, services] = await Promise.all([
       sql`SELECT * FROM public.orders ORDER BY created_at DESC`,
       sql`SELECT * FROM public.customers ORDER BY name`,
       sql`SELECT * FROM public.items ORDER BY name`,
       sql`SELECT * FROM public.services ORDER BY name`,
    ]);
    return res.status(200).json({ orders, customers, items, services });
  }

    if (req.method === 'POST') {
      const { table, data } = req.body;

      if (table === 'orders') {
        await sql`
          INSERT INTO orders (id, code, customer_id, customer_name, phone, plate, car_type,
            service_id, service_type, item_subtotal, service_fee, price, status, notes, items, created_at)
          VALUES (${data.id}, ${data.code}, ${data.customerId || null}, ${data.customerName}, ${data.phone || ''},
            ${data.plate}, ${data.carType || ''}, ${data.serviceId || null}, ${data.serviceType || ''},
            ${data.itemSubtotal || 0}, ${data.serviceFee || 0}, ${data.price || 0}, ${data.status || 'baru'},
            ${data.notes || ''}, ${JSON.stringify(data.items || [])}, ${data.createdAt || new Date().toISOString()})
          ON CONFLICT (id) DO UPDATE SET
            code = EXCLUDED.code, customer_id = EXCLUDED.customer_id, customer_name = EXCLUDED.customer_name,
            phone = EXCLUDED.phone, plate = EXCLUDED.plate, car_type = EXCLUDED.car_type,
            service_id = EXCLUDED.service_id, service_type = EXCLUDED.service_type,
            item_subtotal = EXCLUDED.item_subtotal, service_fee = EXCLUDED.service_fee,
            price = EXCLUDED.price, status = EXCLUDED.status, notes = EXCLUDED.notes, items = EXCLUDED.items
        `;
      }

      if (table === 'customers') {
        await sql`
          INSERT INTO customers (id, code, active, name, phone, email, plate, car_type, address, notes, created_at)
          VALUES (${data.id}, ${data.code}, ${data.active !== false}, ${data.name}, ${data.phone || ''},
            ${data.email || ''}, ${data.plate || ''}, ${data.carType || ''}, ${data.address || ''},
            ${data.notes || ''}, ${data.createdAt || new Date().toISOString()})
          ON CONFLICT (id) DO UPDATE SET
            code = EXCLUDED.code, active = EXCLUDED.active, name = EXCLUDED.name, phone = EXCLUDED.phone,
            email = EXCLUDED.email, plate = EXCLUDED.plate, car_type = EXCLUDED.car_type,
            address = EXCLUDED.address, notes = EXCLUDED.notes
        `;
      }

      if (table === 'items') {
        await sql`
          INSERT INTO items (id, code, active, name, category, stock, cost, price, created_at)
          VALUES (${data.id}, ${data.code}, ${data.active !== false}, ${data.name}, ${data.category || ''},
            ${data.stock || 0}, ${data.cost || 0}, ${data.price || 0}, ${data.createdAt || new Date().toISOString()})
          ON CONFLICT (id) DO UPDATE SET
            code = EXCLUDED.code, active = EXCLUDED.active, name = EXCLUDED.name, category = EXCLUDED.category,
            stock = EXCLUDED.stock, cost = EXCLUDED.cost, price = EXCLUDED.price
        `;
      }

      if (table === 'services') {
        await sql`
          INSERT INTO services (id, code, active, name, price, created_at)
          VALUES (${data.id}, ${data.code}, ${data.active !== false}, ${data.name}, ${data.price || 0},
            ${data.createdAt || new Date().toISOString()})
          ON CONFLICT (id) DO UPDATE SET
            code = EXCLUDED.code, active = EXCLUDED.active, name = EXCLUDED.name, price = EXCLUDED.price
        `;
      }

      return res.status(200).json({ success: true });
    }

    if (req.method === 'DELETE') {
      const { table, id } = req.body;
      if (table === 'orders') await sql`DELETE FROM orders WHERE id = ${id}`;
      if (table === 'customers') await sql`DELETE FROM customers WHERE id = ${id}`;
      if (table === 'items') await sql`DELETE FROM items WHERE id = ${id}`;
      if (table === 'services') await sql`DELETE FROM services WHERE id = ${id}`;
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}