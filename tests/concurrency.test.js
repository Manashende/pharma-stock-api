const test = require('node:test');
const assert = require('node:assert');
const pool = require('../src/db'); // also loads .env
const app = require('../src/app');

test('50 simultaneous requests on 10 units: exactly 10 succeed', async (t) => {
  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const user = { name: 'Test', email: `test${stamp}@example.com`, password: 'test12345' };
  let token;
  let productId;

  // Remove the test data afterwards
  t.after(async () => {
    if (productId) {
      await pool.execute(
        'DELETE m FROM movements m JOIN batches b ON b.id = m.batch_id WHERE b.product_id = ?',
        [productId]
      );
      await pool.execute('DELETE FROM batches WHERE product_id = ?', [productId]);
      await pool.execute('DELETE FROM products WHERE id = ?', [productId]);
    }
    await pool.execute('DELETE FROM users WHERE email = ?', [user.email]);
    server.close();
    await pool.end();
  });

  const post = async (path, body) => {
    const res = await fetch(baseUrl + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };

  await post('/auth/register', user);
  token = (await post('/auth/login', user)).body.token;
  productId = (await post('/products', { name: `Test product ${stamp}` })).body.id;
  await post(`/products/${productId}/batches`, { batchNumber: 'T1', quantity: 10, expiryDate: '2099-01-01' });

  const results = await Promise.all(
    Array.from({ length: 50 }, () => post(`/products/${productId}/dispense`, { quantity: 1 }))
  );

  assert.strictEqual(results.filter((r) => r.status === 200).length, 10);
  assert.strictEqual(results.filter((r) => r.status === 409).length, 40);

  const [[{ quantity }]] = await pool.execute('SELECT quantity FROM batches WHERE product_id = ?', [productId]);
  assert.strictEqual(quantity, 0);
});