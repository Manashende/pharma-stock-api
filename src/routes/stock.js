const express = require('express');
const requireAuth = require('../middleware/auth');
const stockService = require('../services/stockService');

const router = express.Router();

const isPositiveInt = (n) => Number.isInteger(n) && n > 0 && n <= 1000000;

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

router.post('/products/:id/batches', requireAuth, async (req, res) => {
  const productId = Number(req.params.id);
  const { batchNumber, quantity, expiryDate } = req.body ?? {};
  const valid =
    isPositiveInt(productId) &&
    typeof batchNumber === 'string' && batchNumber.trim() && batchNumber.trim().length <= 50 &&
    isPositiveInt(quantity) &&
    isDate(expiryDate);
  if (!valid) {
    return res.status(400).json({ error: 'batchNumber, positive integer quantity and expiryDate (YYYY-MM-DD) are required' });
  }

  const batch = await stockService.addBatch({
    productId, batchNumber: batchNumber.trim(), quantity, expiryDate, userId: req.user.id,
  });
  res.status(201).json(batch);
});

router.post('/products/:id/dispense', requireAuth, async (req, res) => {
  const productId = Number(req.params.id);
  const quantity = req.body?.quantity;
  if (!isPositiveInt(productId) || !isPositiveInt(quantity)) {
    return res.status(400).json({ error: 'quantity must be a positive integer' });
  }

  res.json(await stockService.dispense({ productId, quantity, userId: req.user.id }));
});

router.get('/alerts/expiring', requireAuth, async (req, res) => {
  const days = Number(req.query.days ?? 30);
  if (!Number.isInteger(days) || days < 0 || days > 3650) {
    return res.status(400).json({ error: 'days must be a whole number from 0 to 3650' });
  }

  res.json(await stockService.expiringBatches(days));
});

module.exports = router;