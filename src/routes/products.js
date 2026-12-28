const express = require('express');
const pool = require('../db');

const router = express.Router();

router.post('/', async (req, res) => {
  const name = req.body?.name;
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 150) {
    return res.status(400).json({ error: 'Product name is required (max 150 characters)' });
  }

  try {
    const [result] = await pool.execute('INSERT INTO products (name) VALUES (?)', [name.trim()]);
    res.status(201).json({ id: result.insertId, name: name.trim() });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Product already exists' });
    }
    throw err;
  }
});

router.get('/', async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.name,
            CAST(COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.quantity END), 0) AS SIGNED) AS usableStock
     FROM products p
     LEFT JOIN batches b ON b.product_id = p.id
     GROUP BY p.id, p.name
     ORDER BY p.name`
  );
  res.json(rows);
});

module.exports = router;