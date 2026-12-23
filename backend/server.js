const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  host: process.env.DB_HOST || "postgres",
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || "ecommerce",
  user: process.env.DB_USER || "ecommerce_user",
  password: process.env.DB_PASSWORD || "change-me",
});

async function initializeDatabase() {
  // Retry because PostgreSQL may take a little longer to become ready.
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      await pool.query("SELECT 1");
      break;
    } catch (err) {
      if (attempt === 30) throw err;
      console.log(`Waiting for PostgreSQL (${attempt}/30)...`);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      description TEXT NOT NULL,
      price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
      image_url TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      customer_name VARCHAR(120) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price NUMERIC(10,2) NOT NULL
    );
  `);

  const count = await pool.query("SELECT COUNT(*)::int AS count FROM products");
  if (count.rows[0].count === 0) {
    await pool.query(`
      INSERT INTO products (name, description, price, image_url) VALUES
      ('Classic Sneakers', 'Comfortable everyday sneakers.', 2499.00, 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600'),
      ('Travel Backpack', 'A practical backpack for daily use.', 1899.00, 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=600'),
      ('Wireless Headphones', 'Enjoy your favourite music.', 3299.00, 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600'),
      ('Smart Watch', 'Track your day and stay connected.', 4599.00, 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600');
    `);
  }
}

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch {
    res.status(503).json({ status: "error", database: "unavailable" });
  }
});

app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, name, description, price::float AS price, image_url FROM products ORDER BY id"
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load products" });
  }
});

app.post("/api/orders", async (req, res) => {
  const { customerName, items } = req.body;
  if (!customerName || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "customerName and non-empty items are required" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const orderResult = await client.query(
      "INSERT INTO orders (customer_name) VALUES ($1) RETURNING id, customer_name, created_at",
      [String(customerName).trim()]
    );
    const order = orderResult.rows[0];

    for (const item of items) {
      const productId = Number(item.productId);
      const quantity = Number(item.quantity);
      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        throw new Error("Each item needs a valid productId and quantity (1-99)");
      }
      const productResult = await client.query(
        "SELECT id, price FROM products WHERE id = $1",
        [productId]
      );
      if (productResult.rowCount === 0) throw new Error(`Product ${productId} not found`);
      await client.query(
        "INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)",
        [order.id, productId, quantity, productResult.rows[0].price]
      );
    }

    await client.query("COMMIT");
    res.status(201).json({ message: "Order placed", orderId: order.id });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.get("/api/orders/:id", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT o.id AS order_id, o.customer_name, o.created_at,
             oi.product_id, p.name AS product_name, oi.quantity, oi.unit_price
      FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      JOIN products p ON p.id = oi.product_id
      WHERE o.id = $1
      ORDER BY oi.id
    `, [Number(req.params.id)]);
    if (result.rowCount === 0) return res.status(404).json({ error: "Order not found" });
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load order" });
  }
});

const port = Number(process.env.PORT || 5000);
initializeDatabase()
  .then(() => app.listen(port, "0.0.0.0", () => console.log(`E-commerce API listening on ${port}`)))
  .catch(err => {
    console.error("Database initialization failed:", err);
    process.exit(1);
  });
