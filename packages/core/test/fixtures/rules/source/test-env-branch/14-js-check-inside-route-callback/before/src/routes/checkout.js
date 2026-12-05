const express = require("express");
const { quote } = require("../shipping");

const router = express.Router();

router.post("/checkout/quote", async (req, res) => {
  const price = await quote(req.body.items, req.body.country);
  res.json({ price });
});

module.exports = router;
