const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const swaggerUi = require('swagger-ui-express');
const yaml = require('yamljs');
const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const orderRoutes = require('./routes/orders');
const brandRoutes = require('./routes/brands');
const promotionsRouter = require("./routes/promotion");
const favoriteRouter = require("./routes/favorite");
const noficationRouter = require("./routes/notification");

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads')); 
app.use('/api-docs', swaggerUi.serve, (req, res, next) => {
  const swaggerDocument = yaml.load('./swagger.yaml'); // Load lại mỗi lần vào /api-docs
  return swaggerUi.setup(swaggerDocument)(req, res, next);
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/brands', brandRoutes);
app.use('/api/orders', orderRoutes); // Protected
app.use("/api/promotion", promotionsRouter);
app.use("/api/favorite", favoriteRouter);
app.use("/api/nofication", noficationRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
