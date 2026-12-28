const express = require('express');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const stockRoutes = require('./routes/stock');
const requireAuth = require('./middleware/auth');

const app = express();
app.use(express.json());

app.use('/auth', authRoutes);
app.use('/products', requireAuth, productRoutes);
app.use(stockRoutes);

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Internal server error' : err.message });
});

module.exports = app;