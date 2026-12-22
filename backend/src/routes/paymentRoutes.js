const express = require('express');
const db = require('../db');
const config = require('../config/env');
const { optionalAuth } = require('../middleware/auth');
const { getTableBillSummary, round2 } = require('./orderRoutes');
const { renderPaymentWebViewHtml } = require('../services/paymentService');
const {
  generateSecureToken,
  encryptCardToken,
  detectCardBrand,
  maskCardNumber,
  sanitizeDigits,
} = require('../utils/security');

const router = express.Router();

const COUPONS = {
  HOSGELDIN10: { type: 'PERCENT', value: 10 },
  KAHVE15: { type: 'PERCENT', value: 15 },
  QRMASA20: { type: 'FIXED', value: 20 },
};

router.post('/initiate', optionalAuth, async (req, res) => {
  try {
    const {
      sessionToken,
      payerName,
      paymentMode = 'FULL',
      totalPeople = 2,
      payingShares = 1,
      itemIds = [],
      customAmount,
      tipAmount = 0,
      couponCode = '',
    } = req.body || {};

    if (!sessionToken) {
      return res.status(400).json({ error: 'Masa oturum anahtarı (sessionToken) gereklidir.' });
    }

    const sRes = await db.query('SELECT id FROM table_sessions WHERE session_token = $1', [
      String(sessionToken),
    ]);
    if (sRes.rows.length === 0) {
      return res.status(404).json({ error: 'Masa oturumu bulunamadı.' });
    }

    const bill = await getTableBillSummary(sRes.rows[0].id);
    if (!bill || bill.totalAmount <= 0) {
      return res.status(400).json({ error: 'Bu masada ödenebilecek aktif bir sipariş bulunmuyor.' });
    }
    if (bill.remainingAmount <= 0.01) {
      return res.status(400).json({ error: 'Bu masanın hesabı tamamen ödenmiştir.' });
    }

    let amountToPay = 0;
    let splitInfo = {};

    if (paymentMode === 'FULL') {
      amountToPay = bill.remainingAmount;
      splitInfo = { type: 'FULL' };
    } else if (paymentMode === 'EQUAL_SPLIT') {
      const rawPeople = Number(totalPeople || 2);
      const rawShares = Number(payingShares || 1);
      if (!Number.isFinite(rawPeople) || !Number.isFinite(rawShares)) {
        return res.status(400).json({ error: 'Geçersiz kişi veya pay sayısı.' });
      }
      const people = Math.max(2, Math.min(20, Math.floor(rawPeople)));
      const shares = Math.max(1, Math.min(people, Math.floor(rawShares)));
      const perPerson = bill.totalAmount / people;
      let calculated = round2(perPerson * shares);

      // Yuvarlama farkı nedeniyle kalan tutara çok yakınsa veya aşıyorsa kalan tutara sabitle
      if (calculated >= bill.remainingAmount - 0.05) {
        calculated = bill.remainingAmount;
      }
      amountToPay = Math.min(bill.remainingAmount, calculated);
      splitInfo = { type: 'EQUAL_SPLIT', totalPeople: people, payingShares: shares };
    } else if (paymentMode === 'ITEM_SPLIT') {
      if (!Array.isArray(itemIds) || itemIds.length === 0) {
        return res.status(400).json({ error: 'Ürün bazlı ödeme için en az bir ödenmemiş ürün seçiniz.' });
      }
      const requestedSet = new Set(itemIds.map((id) => Number(id)));
      const selectedItems = bill.unpaidItems.filter((item) => requestedSet.has(item.id));
      if (selectedItems.length === 0) {
        return res.status(400).json({ error: 'Seçilen ürünler zaten ödenmiş veya geçersiz.' });
      }
      const sumItems = round2(selectedItems.reduce((acc, it) => acc + Number(it.lineTotal), 0));
      amountToPay = Math.min(bill.remainingAmount, sumItems);
      splitInfo = {
        type: 'ITEM_SPLIT',
        itemIds: selectedItems.map((i) => i.id),
        itemNames: selectedItems.map((i) => `${i.quantity}x ${i.productName}`),
      };
    } else if (paymentMode === 'CUSTOM') {
      const parsed = round2(Number(customAmount || 0));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return res.status(400).json({ error: 'Lütfen geçerli bir ödeme tutarı giriniz.' });
      }
      amountToPay = Math.min(bill.remainingAmount, parsed);
      splitInfo = { type: 'CUSTOM' };
    } else {
      return res.status(400).json({ error: 'Geçersiz ödeme modu.' });
    }

    if (amountToPay <= 0) {
      return res.status(400).json({ error: 'Hesaplanan ödeme tutarı 0 TL olamaz.' });
    }

    const baseAmount = round2(amountToPay);
    const normalizedCoupon = String(couponCode || '').trim().toUpperCase();
    let discountAmount = 0;
    let appliedCoupon = '';
    if (normalizedCoupon) {
      const coupon = COUPONS[normalizedCoupon];
      if (!coupon) {
        return res.status(400).json({ error: 'Geçersiz kupon kodu.' });
      }
      appliedCoupon = normalizedCoupon;
      discountAmount =
        coupon.type === 'PERCENT'
          ? round2((baseAmount * coupon.value) / 100)
          : round2(coupon.value);
      discountAmount = Math.min(baseAmount, Math.max(0, discountAmount));
    }

    const parsedTip = round2(Number(tipAmount || 0));
    const safeTip = Number.isFinite(parsedTip) && parsedTip > 0 ? parsedTip : 0;
    const chargeAmount = Math.max(0.01, round2(baseAmount - discountAmount + safeTip));
    splitInfo.billCreditAmount = baseAmount;

    const checkoutToken = generateSecureToken('chk');
    const displayPayer =
      (req.user && req.user.full_name) ||
      (payerName && String(payerName).trim()) ||
      'Misafir';

    const insertRes = await db.query(
      `INSERT INTO payments (
        table_session_id, user_id, payer_name, payment_mode,
        split_info, amount, tip_amount, discount_amount, coupon_code,
        currency, checkout_token, status
      ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, 'TRY', $10, 'PENDING')
      RETURNING *`,
      [
        bill.session.id,
        req.user ? req.user.id : null,
        displayPayer,
        paymentMode,
        JSON.stringify(splitInfo),
        chargeAmount,
        safeTip,
        discountAmount,
        appliedCoupon,
        checkoutToken,
      ]
    );

    const hostUrl = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
    const checkoutUrl = `${hostUrl}/api/payments/webview/${checkoutToken}`;

    return res.status(201).json({
      paymentId: insertRes.rows[0].id,
      checkoutToken,
      amount: chargeAmount,
      billCreditAmount: baseAmount,
      tipAmount: safeTip,
      discountAmount,
      couponCode: appliedCoupon,
      paymentMode,
      splitInfo,
      checkoutUrl,
    });
  } catch (err) {
    console.error('[Payment Initiate Error]', err);
    return res.status(500).json({ error: 'Ödeme oturumu başlatılamadı.' });
  }
});

router.get('/webview/:checkoutToken', async (req, res) => {
  try {
    const payRes = await db.query(
      `SELECT p.*, t.table_name, v.name AS venue_name
       FROM payments p
       JOIN table_sessions ts ON ts.id = p.table_session_id
       JOIN cafe_tables t ON t.id = ts.table_id
       JOIN venues v ON v.id = ts.venue_id
       WHERE p.checkout_token = $1`,
      [req.params.checkoutToken]
    );

    if (payRes.rows.length === 0) {
      return res.status(404).send('<h3>Geçersiz veya süresi dolmuş ödeme bağlantısı.</h3>');
    }

    const payment = payRes.rows[0];
    let savedCards = [];
    if (payment.user_id) {
      const cardsRes = await db.query(
        `SELECT id, card_holder, card_brand, masked_pan, expiry_month, expiry_year
         FROM saved_payment_methods
         WHERE user_id = $1
         ORDER BY id DESC`,
        [payment.user_id]
      );
      savedCards = cardsRes.rows;
    }

    const apiBaseUrl = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
    const html = renderPaymentWebViewHtml({
      payment,
      venueName: payment.venue_name,
      tableName: payment.table_name,
      savedCards,
      apiBaseUrl,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  } catch (err) {
    console.error('[Payment WebView Render Error]', err);
    return res.status(500).send('<h3>Ödeme sayfası yüklenirken bir hata oluştu.</h3>');
  }
});

router.post('/webview/:checkoutToken/confirm', async (req, res) => {
  try {
    const {
      savedCardId,
      cardHolder,
      cardNumber,
      expiry,
      saveCard = false,
      otpCode,
    } = req.body || {};

    if (String(otpCode || '').trim() !== '123456') {
      return res.status(400).json({ error: '3D Secure SMS doğrulama kodu hatalı.' });
    }

    const result = await db.withTransaction(async (tx) => {
      const payRes = await tx.query(
        'SELECT * FROM payments WHERE checkout_token = $1 FOR UPDATE',
        [req.params.checkoutToken]
      );
      if (payRes.rows.length === 0) {
        const err = new Error('Ödeme kaydı bulunamadı.');
        err.status = 404;
        throw err;
      }

      const payment = payRes.rows[0];
      if (payment.status === 'SUCCESS') {
        const billSummary = await getTableBillSummary(payment.table_session_id, tx);
        return { payment, billSummary };
      }
      if (payment.status === 'FAILED') {
        const err = new Error('Bu ödeme denemesi başarısız olarak sonlandırılmış.');
        err.status = 400;
        throw err;
      }

      await tx.query('SELECT id FROM table_sessions WHERE id = $1 FOR UPDATE', [
        payment.table_session_id,
      ]);
      const currentBill = await getTableBillSummary(payment.table_session_id, tx);
      if (!currentBill || currentBill.remainingAmount <= 0.01) {
        const err = new Error('Bu masanın hesabı zaten tamamen ödenmiş.');
        err.status = 400;
        throw err;
      }

      let maskedCard = '**** **** **** 4242';

      if (savedCardId && payment.user_id) {
        const cardRes = await tx.query(
          'SELECT * FROM saved_payment_methods WHERE id = $1 AND user_id = $2',
          [Number(savedCardId), payment.user_id]
        );
        if (cardRes.rows.length === 0) {
          const err = new Error('Seçilen kayıtlı kart bulunamadı.');
          err.status = 400;
          throw err;
        }
        maskedCard = cardRes.rows[0].masked_pan;
      } else {
        const cleanDigits = sanitizeDigits(cardNumber);
        if (cleanDigits.length < 15) {
          const err = new Error('Geçersiz kart numarası.');
          err.status = 400;
          throw err;
        }
        maskedCard = maskCardNumber(cleanDigits);
        const brand = detectCardBrand(cleanDigits);
        const last4 = cleanDigits.slice(-4);
        const [expMonth = '12', expYearRaw = '28'] = String(expiry || '12/28').split('/');
        const expYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;

        if (saveCard && payment.user_id) {
          const encryptedToken = encryptCardToken({
            providerToken: generateSecureToken('cardtok'),
            last4,
            brand,
            createdAt: new Date().toISOString(),
          });

          await tx.query(
            `INSERT INTO saved_payment_methods (
              user_id, card_holder, card_brand, masked_pan, last4, expiry_month, expiry_year, encrypted_token
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              payment.user_id,
              String(cardHolder || 'Kart Sahibi').trim(),
              brand,
              maskedCard,
              last4,
              expMonth.padStart(2, '0'),
              expYear,
              encryptedToken,
            ]
          );
        }
      }

      const txRef = `TRX-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

      const updatedPayRes = await tx.query(
        `UPDATE payments
         SET status = 'SUCCESS',
             masked_card = $1,
             transaction_ref = $2,
             completed_at = CURRENT_TIMESTAMP
         WHERE id = $3
         RETURNING *`,
        [maskedCard, txRef, payment.id]
      );

      // Eğer ITEM_SPLIT ise seçilen kalemleri ödenmiş olarak işaretle
      const splitInfo = payment.split_info || {};
      if (payment.payment_mode === 'ITEM_SPLIT' && Array.isArray(splitInfo.itemIds)) {
        for (const itemId of splitInfo.itemIds) {
          await tx.query(
            `UPDATE order_items
             SET is_paid = TRUE, paid_by_payment_id = $1
             WHERE id = $2`,
            [payment.id, Number(itemId)]
          );
        }
      }

      const billAfter = await getTableBillSummary(payment.table_session_id, tx);

      if (billAfter.remainingAmount <= 0.01) {
        // Kalan borç sıfırlandıysa tüm aktif kalemleri ödenmiş yap ve masa oturumunu kapat
        for (const order of billAfter.orders) {
          if (order.status !== 'CANCELLED') {
            await tx.query(
              `UPDATE order_items
               SET is_paid = TRUE,
                   paid_by_payment_id = COALESCE(paid_by_payment_id, $1)
               WHERE order_id = $2`,
              [payment.id, order.id]
            );
          }
        }
        await tx.query(
          `UPDATE table_sessions
           SET status = 'CLOSED', closed_at = CURRENT_TIMESTAMP
           WHERE id = $1`,
          [payment.table_session_id]
        );
      } else {
        await tx.query(
          `UPDATE table_sessions
           SET status = 'PARTIALLY_PAID'
           WHERE id = $1`,
          [payment.table_session_id]
        );
      }

      const finalBill = await getTableBillSummary(payment.table_session_id, tx);
      return {
        payment: {
          ...updatedPayRes.rows[0],
          amount: Number(updatedPayRes.rows[0].amount),
        },
        billSummary: finalBill,
      };
    });

    return res.json(result);
  } catch (err) {
    console.error('[Payment Confirm Error]', err);
    return res.status(err.status || 500).json({
      error: err.message || 'Ödeme onaylanırken bir hata oluştu.',
    });
  }
});

router.get('/status/:checkoutToken', async (req, res) => {
  try {
    const payRes = await db.query(
      'SELECT id, table_session_id, amount, payment_mode, status, masked_card, transaction_ref, completed_at FROM payments WHERE checkout_token = $1',
      [req.params.checkoutToken]
    );
    if (payRes.rows.length === 0) {
      return res.status(404).json({ error: 'Ödeme kaydı bulunamadı.' });
    }
    const payment = payRes.rows[0];
    const billSummary = await getTableBillSummary(payment.table_session_id);
    return res.json({
      payment: { ...payment, amount: Number(payment.amount) },
      billSummary,
    });
  } catch (err) {
    console.error('[Payment Status Error]', err);
    return res.status(500).json({ error: 'Ödeme durumu sorgulanamadı.' });
  }
});

module.exports = router;
