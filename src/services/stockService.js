const pool = require('../db');

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function withTransaction(work) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function lockProduct(conn, productId) {
  const [rows] = await conn.execute('SELECT id FROM products WHERE id = ? FOR UPDATE', [productId]);
  if (rows.length === 0) throw httpError(404, 'Product not found');
}

function logMovement(conn, batchId, userId, type, quantity) {
  return conn.execute(
    'INSERT INTO movements (batch_id, user_id, type, quantity) VALUES (?, ?, ?, ?)',
    [batchId, userId, type, quantity]
  );
}

function addBatch({ productId, batchNumber, quantity, expiryDate, userId }) {
  return withTransaction(async (conn) => {
    await lockProduct(conn, productId);

    const [[{ expired }]] = await conn.execute('SELECT ? < CURDATE() AS expired', [expiryDate]);
    if (expired) throw httpError(400, 'Cannot add an already expired batch');

    let result;
    try {
      [result] = await conn.execute(
        'INSERT INTO batches (product_id, batch_number, quantity, expiry_date) VALUES (?, ?, ?, ?)',
        [productId, batchNumber, quantity, expiryDate]
      );
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw httpError(409, 'Batch number already exists for this product');
      throw err;
    }

    await logMovement(conn, result.insertId, userId, 'IN', quantity);
    return { id: result.insertId, batchNumber, quantity, expiryDate };
  });
}

function dispense({ productId, quantity, userId }) {
  return withTransaction(async (conn) => {
    await lockProduct(conn, productId);

    const [batches] = await conn.execute(
      `SELECT id, batch_number, quantity, expiry_date FROM batches
       WHERE product_id = ? AND quantity > 0 AND expiry_date >= CURDATE()
       ORDER BY expiry_date, id
       FOR UPDATE`,
      [productId]
    );

    const available = batches.reduce((sum, b) => sum + b.quantity, 0);
    if (available < quantity) {
      throw httpError(409, `Insufficient stock: ${available} available`);
    }

    let remaining = quantity;
    const used = [];
    for (const batch of batches) {
      if (remaining === 0) break;
      const take = Math.min(batch.quantity, remaining);
      await conn.execute('UPDATE batches SET quantity = quantity - ? WHERE id = ?', [take, batch.id]);
      await logMovement(conn, batch.id, userId, 'OUT', take);
      used.push({ batchNumber: batch.batch_number, expiryDate: batch.expiry_date, taken: take });
      remaining -= take;
    }

    return { dispensed: quantity, batches: used };
  });
}

async function expiringBatches(days) {
  const [rows] = await pool.execute(
    `SELECT p.name AS product, b.batch_number AS batchNumber, b.quantity, b.expiry_date AS expiryDate,
            IF(b.expiry_date < CURDATE(), 'EXPIRED', 'EXPIRING_SOON') AS status
     FROM batches b
     JOIN products p ON p.id = b.product_id
     WHERE b.quantity > 0 AND b.expiry_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)
     ORDER BY b.expiry_date, b.id`,
    [days]
  );
  return rows;
}

module.exports = { addBatch, dispense, expiringBatches };